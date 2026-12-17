from typing import Literal

import cv2
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session as Db

from ..core.config import MAX_FILES_PER_BATCH, MAX_UPLOAD_BYTES
from ..core.security import audit, require
from ..core.storage import _atomic_write, blob_path, derived_path, ingest
from ..db import models as m
from ..db.session import get_db, now
from ..services import jobs
from ..services.connectors import KINDS, check_path, scan
from ..services.pipeline import load_bgr
from ..vision.measure import redact

router = APIRouter(prefix="/api", tags=["intake"])


def image_out(i: m.Image) -> dict:
    return {
        "id": i.id, "batch_id": i.batch_id, "name": i.original_name, "camera": i.camera, "sha256": i.sha256, "received_at": i.received_at,
        "status": i.status, "error": i.error, "car_id": i.car_id, "grouping": i.grouping, "suggested_car_id": i.suggested_car_id,
        "suggestion_score": i.suggestion_score, "vehicle_box": i.vehicle_box, "vehicle_score": i.vehicle_score, "other_vehicles": i.other_vehicles,
        "plates": i.plates, "plates_checked": i.plates_checked, "plate_text": i.plate_text, "plate_prob": i.plate_prob,
        "colour_name": i.colour_name, "colour_hex": i.colour_hex, "quality": i.quality, "provenance": i.provenance,
    }


class Assign(BaseModel):
    car_id: str | None = None  # None => new car
    reason: str = Field(min_length=3, max_length=500)


class AcceptSuggestions(BaseModel):
    image_ids: list[str] = Field(min_length=1, max_length=1000)
    reason: str = Field(min_length=3, max_length=500)


class BulkAssign(BaseModel):
    image_ids: list[str] = Field(min_length=1, max_length=1000)
    car_id: str | None = None  # None => one new car for all
    reason: str = Field(min_length=3, max_length=500)


class ConnectorIn(BaseModel):
    kind: Literal["folder", "rest", "s3"]
    name: str = Field(min_length=1, max_length=120)
    config: dict
    enabled: bool = False


@router.post("/batches")
async def upload(files: list[UploadFile] = File(...), label: str = Form(""), batch_id: str = Form(""),
                 user: m.User = Depends(require("operator")), db: Db = Depends(get_db)):
    """Upload files; pass batch_id to append further chunks of the same batch."""
    if len(files) > MAX_FILES_PER_BATCH:
        raise HTTPException(413, f"At most {MAX_FILES_PER_BATCH} files per request.")
    if batch_id:
        batch = db.get(m.Batch, batch_id)
        if not batch or batch.created_by != user.id or batch.source != "upload":
            raise HTTPException(404, "Batch not found.")
    else:
        batch = m.Batch(source="upload", label=label.strip()[:200] or f"Upload · {now():%d %b %H:%M}", created_by=user.id)
        db.add(batch)
        db.flush()
    results = []
    for f in files:
        data = await f.read(MAX_UPLOAD_BYTES + 1)
        try:
            with db.begin_nested():
                img = ingest(db, batch, f.filename or "upload", data)
            results.append({"name": f.filename, "image_id": img.id, "sha256": img.sha256})
        except HTTPException as e:
            results.append({"name": f.filename, "error": e.detail})
    audit(db, user, "batch_uploaded", "batch", batch.id, files=len(files), accepted=sum("image_id" in r for r in results))
    db.commit()
    return {"batch_id": batch.id, "label": batch.label, "results": results}


@router.get("/batches")
def list_batches(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    counts = db.execute(select(m.Image.batch_id, m.Image.status, func.count()).group_by(m.Image.batch_id, m.Image.status)).all()
    by: dict[str, dict] = {}
    for b, s, n in counts:
        by.setdefault(b, {})[s] = n
    return [{"id": b.id, "label": b.label, "source": b.source, "created_at": b.created_at, "counts": by.get(b.id, {})}
            for b in db.scalars(select(m.Batch).order_by(m.Batch.created_at.desc()).limit(50))]


@router.get("/images")
def list_images(car: str | None = None, status: str | None = None, batch: str | None = None, unassigned: bool = False,
                user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    q = select(m.Image).order_by(m.Image.received_at.desc(), m.Image.original_name)
    if car:
        q = q.where(m.Image.car_id == car)
    if unassigned:
        q = q.where(m.Image.car_id.is_(None))
    if status:
        q = q.where(m.Image.status == status)
    if batch:
        q = q.where(m.Image.batch_id == batch)
    return [image_out(i) for i in db.scalars(q.limit(1000))]


@router.get("/images/{iid}")
def get_image(iid: str, user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    i = db.get(m.Image, iid)
    if not i:
        raise HTTPException(404, "Image not found.")
    return image_out(i)


@router.get("/images/{iid}/file")
def image_file(iid: str, variant: Literal["original", "thumb", "redacted"] = "thumb", user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    i = db.get(m.Image, iid)
    if not i:
        raise HTTPException(404, "Image not found.")
    headers = {"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"}
    if variant == "original":
        blob = db.get(m.Blob, i.sha256)
        return FileResponse(blob_path(i.sha256), media_type=blob.mime, headers=headers)
    if variant == "redacted" and not i.plates_checked:
        raise HTTPException(409, "Plate detection has not run for this image yet.")
    p = derived_path(i.id, variant)
    if not p.exists():
        bgr = load_bgr(i.sha256)
        if variant == "redacted":
            bgr = redact(bgr, i.plates or [])
        else:
            s = 640 / max(bgr.shape[:2])
            bgr = cv2.resize(bgr, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else bgr
        _atomic_write(p, cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 84])[1].tobytes())
    return FileResponse(p, media_type="image/jpeg", headers=headers)


def _assign(db: Db, img: m.Image, car: m.Car, user: m.User, reason: str) -> None:
    old = img.car_id
    if old and old != car.id and (prev_car := db.get(m.Car, old)):
        prev_car.reopen()
    img.car_id, img.grouping, img.suggested_car_id, img.suggestion_score = car.id, "human", None, None
    car.reopen()
    for cid in {old, car.id} - {None}:
        jobs.enqueue(db, "identify_car", cid)
    audit(db, user, "image_assigned", "image", img.id, reason, car_id=car.id, previous=old)


@router.post("/images/{iid}/assign")
def assign(iid: str, body: Assign, user: m.User = Depends(require("operator")), db: Db = Depends(get_db)):
    img = db.get(m.Image, iid)
    if not img:
        raise HTTPException(404, "Image not found.")
    if img.status != "done":
        raise HTTPException(409, "Only analysed vehicle images can be assigned.")
    if body.car_id:
        car = db.get(m.Car, body.car_id)
        if not car:
            raise HTTPException(404, "Car not found.")
    else:
        car = m.Car(plate_text=img.plate_text, plate_source="ocr" if img.plate_text else None)
        db.add(car)
        db.flush()
    _assign(db, img, car, user, body.reason)
    db.commit()
    return {"car_id": car.id}


@router.post("/images/accept-suggestions")
def accept_suggestions(body: AcceptSuggestions, user: m.User = Depends(require("operator")), db: Db = Depends(get_db)):
    done = 0
    for img in db.scalars(select(m.Image).where(m.Image.id.in_(body.image_ids), m.Image.car_id.is_(None), m.Image.suggested_car_id.is_not(None))):
        _assign(db, img, db.get(m.Car, img.suggested_car_id), user, body.reason)
        done += 1
    db.commit()
    return {"assigned": done}


@router.post("/images/assign-bulk")
def assign_bulk(body: BulkAssign, user: m.User = Depends(require("operator")), db: Db = Depends(get_db)):
    imgs = db.scalars(select(m.Image).where(m.Image.id.in_(body.image_ids), m.Image.status == "done")).all()
    if not imgs:
        raise HTTPException(422, "No analysed images selected.")
    if body.car_id:
        car = db.get(m.Car, body.car_id)
        if not car:
            raise HTTPException(404, "Car not found.")
    else:
        plate = next((i.plate_text for i in imgs if i.plate_text), None)
        car = m.Car(plate_text=plate, plate_source="ocr" if plate else None)
        db.add(car)
        db.flush()
    for img in imgs:
        _assign(db, img, car, user, body.reason)
    db.commit()
    return {"car_id": car.id, "assigned": len(imgs)}


@router.post("/images/{iid}/unassign")
def unassign(iid: str, body: Assign, user: m.User = Depends(require("operator")), db: Db = Depends(get_db)):
    img = db.get(m.Image, iid)
    if not img or not img.car_id:
        raise HTTPException(404, "Image is not assigned.")
    old, img.car_id, img.grouping = img.car_id, None, None
    if old_car := db.get(m.Car, old):
        old_car.reopen()
    jobs.enqueue(db, "identify_car", old)
    audit(db, user, "image_unassigned", "image", img.id, body.reason, previous=old)
    db.commit()
    return {"ok": True}


@router.post("/images/{iid}/retry")
def retry(iid: str, user: m.User = Depends(require("operator")), db: Db = Depends(get_db)):
    img = db.get(m.Image, iid)
    if not img or img.status not in ("failed", "no_vehicle"):
        raise HTTPException(409, "Only failed or no-vehicle images can be retried.")
    img.status, img.error = "queued", None
    jobs.enqueue(db, "analyze_image", img.id)
    audit(db, user, "image_retry", "image", img.id)
    db.commit()
    return {"ok": True}


@router.get("/jobs")
def job_summary(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    rows = db.execute(select(m.Job.kind, m.Job.status, func.count()).group_by(m.Job.kind, m.Job.status)).all()
    failed = db.scalars(select(m.Job).where(m.Job.status == "failed").order_by(m.Job.updated_at.desc()).limit(10)).all()
    return {"counts": [{"kind": k, "status": s, "count": n} for k, s, n in rows],
            "recent_failures": [{"id": j.id, "kind": j.kind, "ref": j.ref, "error": j.error, "at": j.updated_at} for j in failed]}


def connector_out(c: m.Connector) -> dict:
    return {"id": c.id, "kind": c.kind, "name": c.name, "config": c.config, "enabled": c.enabled, "availability": KINDS[c.kind],
            "last_scan_at": c.last_scan_at, "last_result": c.last_result}


@router.get("/connectors")
def list_connectors(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    return {"kinds": KINDS, "items": [connector_out(c) for c in db.scalars(select(m.Connector).order_by(m.Connector.created_at))]}


@router.post("/connectors")
def create_connector(body: ConnectorIn, user: m.User = Depends(require("admin")), db: Db = Depends(get_db)):
    if KINDS[body.kind] != "available":
        raise HTTPException(422, f"{body.kind} connectors are planned; provide the endpoint details to enable them.")
    body.config = {"path": str(check_path(str(body.config.get("path", ""))))}
    c = m.Connector(kind=body.kind, name=body.name, config=body.config, enabled=body.enabled)
    db.add(c)
    db.flush()
    audit(db, user, "connector_created", "connector", c.id, **body.config)
    db.commit()
    return connector_out(c)


@router.patch("/connectors/{cid}")
def toggle_connector(cid: str, enabled: bool, user: m.User = Depends(require("admin")), db: Db = Depends(get_db)):
    c = db.get(m.Connector, cid)
    if not c:
        raise HTTPException(404, "Connector not found.")
    c.enabled = enabled
    audit(db, user, "connector_enabled" if enabled else "connector_disabled", "connector", c.id)
    db.commit()
    return connector_out(c)


@router.post("/connectors/{cid}/scan")
def scan_now(cid: str, user: m.User = Depends(require("operator")), db: Db = Depends(get_db)):
    c = db.get(m.Connector, cid)
    if not c or c.kind != "folder":
        raise HTTPException(404, "Folder connector not found.")
    res = scan(db, c)
    audit(db, user, "connector_scanned", "connector", c.id, **res)
    db.commit()
    return connector_out(c)
