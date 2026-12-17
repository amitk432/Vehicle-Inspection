"""Read-only watch-folder connector with a stable-file check. REST/S3 connectors are declared but not implemented."""

import os
from datetime import timedelta
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session as Db

from ..core.config import ROOT
from ..core.storage import ingest
from ..db import models as m
from ..db.session import now

EXTS = {".jpg", ".jpeg", ".png", ".webp"}
STABLE_FOR = timedelta(seconds=3)
PER_SCAN = 500
WATCH_ROOTS = [Path(p).resolve() for p in os.getenv("VI_WATCH_ROOTS", str(ROOT)).split(os.pathsep) if p]
KINDS = {"folder": "available", "rest": "planned", "s3": "planned"}


def check_path(raw: str) -> Path:
    p = Path(raw).expanduser().resolve()
    if not any(p == r or p.is_relative_to(r) for r in WATCH_ROOTS):
        raise HTTPException(422, f"Folder must be inside an allowed watch root: {', '.join(map(str, WATCH_ROOTS))}")
    if not p.is_dir():
        raise HTTPException(422, "Folder does not exist or is not a directory.")
    return p


def scan(db: Db, conn: m.Connector) -> dict:
    root = check_path(conn.config["path"])
    result = {"seen": 0, "ingested": 0, "rejected": 0, "waiting": 0}
    batch = None
    for path in sorted(root.rglob("*")):
        if result["ingested"] >= PER_SCAN:
            break
        if path.suffix.lower() not in EXTS or path.is_symlink() or not path.is_file():
            continue
        st = path.stat()
        rel = str(path.relative_to(root))
        row = db.scalars(select(m.SourceFile).where(m.SourceFile.connector_id == conn.id, m.SourceFile.rel_path == rel, m.SourceFile.size == st.st_size, m.SourceFile.mtime_ns == st.st_mtime_ns)).first()
        if row is None:  # first sighting (or changed): wait one more scan for the file to settle
            db.add(m.SourceFile(connector_id=conn.id, rel_path=rel, size=st.st_size, mtime_ns=st.st_mtime_ns, state="seen"))
            result["waiting"] += 1
            continue
        result["seen"] += 1
        if row.state != "seen" or row.updated_at > now() - STABLE_FOR:
            continue
        if batch is None:
            batch = m.Batch(source="folder", label=f"{conn.name} · {now():%d %b %H:%M}", connector_id=conn.id)
            db.add(batch)
            db.flush()
        try:
            img = ingest(db, batch, path.name, path.read_bytes())
            row.state, row.image_id = "ingested", img.id
            result["ingested"] += 1
        except HTTPException:
            row.state = "rejected"
            result["rejected"] += 1
    conn.last_scan_at, conn.last_result = now(), result
    return result
