import shutil
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session as Db

from ..core.config import DATA_DIR, MODELS_DIR
from ..core.security import require
from ..db import models as m
from ..db.session import get_db, now
from ..vision import damage, detect, measure, siglip
from .cars import car_out, card_extras

router = APIRouter(prefix="/api", tags=["system"])

MODEL_FILES = [
    {"task": "Vehicle detection (booth car vs background)", "file": detect.VEHICLE_MODEL, "license": "Apache-2.0 (RF-DETR), COCO-trained", "source": "open-image-models assets"},
    {"task": "Licence-plate detection (for blurring)", "file": detect.PLATE_MODEL, "license": "MIT package; weights for personal/evaluation use", "source": "open-image-models assets"},
    {"task": "Plate reading", "file": measure.OCR_MODEL, "license": "MIT (fast-plate-ocr)", "source": "ankandrew/cnn-ocr-lp"},
    {"task": "Make/model ranking (zero-shot)", "file": siglip.FILES["vision"], "license": "Apache-2.0 (google/siglip-base-patch16-224)", "source": "Xenova ONNX export"},
    {"task": "Make/model text encoder", "file": siglip.FILES["text"], "license": "Apache-2.0", "source": "Xenova ONNX export"},
    {"task": "Damage detection (dent, scratch, crack, glass, lamp, tyre)", "file": damage.FILE,
     "license": "AGPL-3.0 weights; CarDD training data non-commercial. Personal/evaluation use", "source": "sosa123454321/cekicin-damage-yolo11m-neg-onnx"},
]


def _count(db: Db, *where, model=m.Image) -> int:
    return db.scalar(select(func.count()).select_from(model).where(*where)) or 0


def _groups(db: Db, col) -> dict:
    return {k or "unknown": n for k, n in db.execute(select(col, func.count()).group_by(col)).all()}


def capabilities(user_id: str | None = None, db: Db | None = None) -> list[dict]:
    present = {f["file"]: (MODELS_DIR / f["file"]).is_file() for f in MODEL_FILES}
    nim_on = False
    if db is not None and user_id:
        st = db.get(m.UserSettings, user_id)
        nim_on = bool(st and st.nim_enabled and st.nim_key_enc)
    return [
        {"key": "vehicle", "label": "Booth vehicle isolation", "state": "available" if present[detect.VEHICLE_MODEL] else "missing"},
        {"key": "plates", "label": "Plate detection & blurring", "state": "available" if present[detect.PLATE_MODEL] else "missing"},
        {"key": "plate_ocr", "label": "Plate reading for car grouping", "state": "available" if present[measure.OCR_MODEL] else "missing"},
        {"key": "identity", "label": "Make/model ranking", "state": "available" if present[siglip.FILES["vision"]] else "missing"},
        {"key": "damage_local", "label": "Local damage detection", "state": "available" if present[damage.FILE] else "missing",
         "reason": "YOLO11m: dent, scratch, crack, glass, lamp, tyre. No paint-fade class. Proposals need inspector confirmation. "
                   "AGPL-3.0 weights trained partly on CarDD: personal/evaluation use only."},
        {"key": "damage_nim", "label": "NVIDIA NIM damage proposals", "state": "enabled" if nim_on else "off",
         "reason": None if nim_on else "Add and enable your NIM key in Settings."},
    ]


@router.get("/system")
def system(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    models = [f | {"installed": (MODELS_DIR / f["file"]).is_file(), "bytes": (MODELS_DIR / f["file"]).stat().st_size if (MODELS_DIR / f["file"]).is_file() else None} for f in MODEL_FILES]
    return {"models": models, "capabilities": capabilities(user.id, db), "runtime": "onnxruntime CPU (worker process)"}


@router.get("/dashboard")
def dashboard(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    t = now()
    since = t - timedelta(days=29)
    day = func.date(m.Image.received_at)
    images_by_day = dict(db.execute(select(day, func.count()).where(m.Image.received_at >= since).group_by(day)).all())
    fday = func.date(m.Finding.created_at)
    findings_by_day = dict(db.execute(select(fday, func.count()).where(m.Finding.created_at >= since, m.Finding.status != "rejected").group_by(fday)).all())
    rday = func.date(m.Report.approved_at)
    approvals_by_day = dict(db.execute(select(rday, func.count()).where(m.Report.approved_at >= since).group_by(rday)).all())
    days = [(since + timedelta(days=i)).date().isoformat() for i in range(30)]
    month_start = t.replace(day=1).date().isoformat()
    cday = func.date(m.Car.created_at)
    cars_by_day = dict(db.execute(select(cday, func.count()).where(func.date(m.Car.created_at) >= month_start).group_by(cday)).all())

    live = m.Finding.status != "rejected"
    recent_cars = db.scalars(select(m.Car).order_by(m.Car.updated_at.desc()).limit(6)).all()
    rc_x = card_extras(db, [c.id for c in recent_cars])
    queue_cars = db.scalars(select(m.Car).where(m.Car.status != "approved").order_by(m.Car.updated_at.desc()).limit(6)).all()
    q_x = card_extras(db, [c.id for c in queue_cars])
    audit_rows = db.execute(select(m.Audit, m.User.display_name).outerjoin(m.User, m.Audit.user_id == m.User.id).order_by(m.Audit.at.desc()).limit(8)).all()
    disk = shutil.disk_usage(DATA_DIR)
    blob_bytes = db.scalar(select(func.coalesce(func.sum(m.Blob.size), 0)))

    return {
        "generated_at": t,
        "totals": {
            "cars": _count(db, model=m.Car), "images": _count(db), "unique_blobs": _count(db, model=m.Blob),
            "findings": _count(db, live, model=m.Finding), "confirmed": _count(db, m.Finding.status == "confirmed", model=m.Finding),
            "proposed": _count(db, m.Finding.status == "proposed", model=m.Finding),
            "unassigned": _count(db, m.Image.car_id.is_(None), m.Image.status == "done"),
            "with_suggestion": _count(db, m.Image.car_id.is_(None), m.Image.suggested_car_id.is_not(None)),
            "pending_review": _count(db, m.Car.status != "approved", model=m.Car), "approved": _count(db, m.Car.status == "approved", model=m.Car),
            "reports": _count(db, model=m.Report),
        },
        "images_by_status": _groups(db, m.Image.status),
        "cars_by_outcome": {k: n for k, n in db.execute(select(m.Car.outcome, func.count()).where(m.Car.outcome.is_not(None)).group_by(m.Car.outcome)).all()},
        "findings_by_kind": {k: n for k, n in db.execute(select(m.Finding.kind, func.count()).where(live).group_by(m.Finding.kind)).all()},
        "findings_by_severity": {k: n for k, n in db.execute(select(m.Finding.severity, func.count()).where(live).group_by(m.Finding.severity)).all()},
        "findings_by_panel": {k: n for k, n in db.execute(select(m.Finding.panel, func.count()).where(live).group_by(m.Finding.panel).order_by(func.count().desc()).limit(8)).all()},
        "findings_by_origin": {k: n for k, n in db.execute(select(m.Finding.origin, func.count()).where(live).group_by(m.Finding.origin)).all()},
        "makes": {k: n for k, n in db.execute(select(m.Car.make, func.count()).where(m.Car.make.is_not(None)).group_by(m.Car.make).order_by(func.count().desc()).limit(8)).all()},
        "activity": [{"day": d, "images": images_by_day.get(d, 0), "findings": findings_by_day.get(d, 0), "approvals": approvals_by_day.get(d, 0)} for d in days],
        "calendar": {"month": t.strftime("%Y-%m"), "today": t.day, "cars_by_day": {int(k[-2:]): v for k, v in cars_by_day.items()}},
        "recent_cars": [car_out(c, x) for c, x in zip(recent_cars, rc_x, strict=True)],
        "review_queue": [car_out(c, x) for c, x in zip(queue_cars, q_x, strict=True)],
        "activity_feed": [{"action": a.action, "entity": a.entity, "entity_id": a.entity_id, "reason": a.reason, "at": a.at, "by": name or "System"} for a, name in audit_rows],
        "queue": {s: n for s, n in db.execute(select(m.Job.status, func.count()).group_by(m.Job.status)).all()},
        "storage": {"free_bytes": disk.free, "total_bytes": disk.total, "evidence_bytes": blob_bytes},
        "capabilities": capabilities(user.id, db),
    }
