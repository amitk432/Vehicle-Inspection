"""Single AI worker process: `python -m app.workers`. Keeps all ML out of the API process."""

import logging
import os
import signal
import socket
import time
from uuid import uuid4

from sqlalchemy import select

from ..db import models as m
from ..db.session import SessionLocal, migrate, now
from ..services import jobs
from ..services.connectors import scan
from ..services.pipeline import analyze_image, damage_scan, identify_car, nim_scan, screen_findings
from ..vision.detect import ModelUnavailable
from ..vision.nim import NimError

log = logging.getLogger("worker")
OWNER = f"{socket.gethostname()}:{os.getpid()}:{uuid4().hex[:6]}"
SCAN_EVERY = float(os.getenv("VI_SCAN_SECONDS", "10"))
_stop = False


def _handle(db, job: m.Job):
    def beat() -> None:
        jobs.extend(job.id, OWNER)

    if job.kind == "analyze_image":
        analyze_image(db, job.ref, beat)
    elif job.kind == "identify_car":
        identify_car(db, job.ref, beat)
    elif job.kind == "damage_scan":
        damage_scan(db, job.ref, beat, job.payload or {})
    elif job.kind == "screen_findings":
        screen_findings(db, job.ref, job.payload or {}, beat)
    elif job.kind == "nim_scan":
        nim_scan(db, job.ref, job.payload or {}, beat)
    else:
        raise ValueError(f"Unknown job kind {job.kind}")


def _fail_image(db, job: m.Job, msg: str) -> None:
    if job.kind == "analyze_image" and (img := db.get(m.Image, job.ref)):
        img.status, img.error = "failed", msg[:500]


def run_once() -> bool:
    with SessionLocal() as db:
        job = jobs.claim(db, OWNER)
    if not job:
        return False
    try:
        with SessionLocal() as db:
            job = db.get(m.Job, job.id)
            _handle(db, job)
            if not jobs.fence(db, job, OWNER, "done"):
                db.rollback()
                log.warning("lease lost for job %s; results discarded", job.id)
                return True
            db.commit()
    except (ModelUnavailable, NimError) as e:  # configuration problems: fail now, do not burn retries
        with SessionLocal() as db:
            job = db.get(m.Job, job.id)
            if jobs.fence(db, job, OWNER, "failed", str(e)):
                _fail_image(db, job, str(e))
            db.commit()
    except Exception as e:
        log.exception("job %s failed", job.id)
        with SessionLocal() as db:
            job = db.get(m.Job, job.id)
            if jobs.release_for_retry(db, job, OWNER, f"{type(e).__name__}: {e}") == "failed":
                _fail_image(db, job, f"{type(e).__name__}: {e}")
            db.commit()
    return True


def scan_connectors() -> None:
    with SessionLocal() as db:
        for conn in db.scalars(select(m.Connector).where(m.Connector.enabled.is_(True), m.Connector.kind == "folder")):
            try:
                scan(db, conn)
            except Exception as e:  # a broken share must not stop the queue
                conn.last_scan_at, conn.last_result = now(), {"error": str(getattr(e, "detail", e))[:300]}
            db.commit()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    migrate()
    signal.signal(signal.SIGTERM, lambda *_: globals().__setitem__("_stop", True))
    log.info("worker %s started", OWNER)
    last_scan = 0.0
    while not _stop:
        if time.monotonic() - last_scan > SCAN_EVERY:
            scan_connectors()
            last_scan = time.monotonic()
        if not run_once():
            time.sleep(1.0)


if __name__ == "__main__":
    main()
