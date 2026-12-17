from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session as Db

from ..core.config import NIM_DEFAULT_MODEL
from ..core.security import audit, require, user_nim_key
from ..db import models as m
from ..db.session import get_db, now
from ..services import jobs, pipeline
from ..vision import catalog, damage
from .intake import image_out

router = APIRouter(prefix="/api", tags=["cars"])

Kind = Literal["scratch", "dent", "paint_fade", "chip", "crack", "scuff", "rust", "misalignment", "other"]
Severity = Literal["minor", "moderate", "severe"]
Body = Literal["suv", "sedan", "hatchback", "mpv", "pickup", "coupe"]


class Dims(BaseModel):
    length: int = Field(ge=2500, le=7000)
    width: int = Field(ge=1300, le=2600)
    height: int = Field(ge=1000, le=2600)
    wheelbase: int = Field(ge=1800, le=4500)


class CarPatch(BaseModel):
    version: int
    reason: str = Field(min_length=3, max_length=500)
    make: str | None = Field(None, max_length=60)
    model: str | None = Field(None, max_length=80)
    body_type: Body | None = None
    plate_text: str | None = Field(None, max_length=32, pattern=r"^[A-Z0-9]*$")
    colour_name: str | None = Field(None, max_length=32)
    colour_hex: str | None = Field(None, pattern=r"^#[0-9a-fA-F]{6}$")
    dims: Dims | None = None


class Merge(BaseModel):
    other_id: str
    version: int
    reason: str = Field(min_length=3, max_length=500)


class FindingIn(BaseModel):
    image_id: str | None = None
    kind: Kind
    severity: Severity
    panel: str
    box: list[int] | None = Field(None, min_length=4, max_length=4)
    note: str | None = Field(None, max_length=1000)


class FindingPatch(BaseModel):
    status: Literal["confirmed", "rejected"] | None = None
    kind: Kind | None = None
    severity: Severity | None = None
    panel: str | None = None
    note: str | None = Field(None, max_length=1000)
    reason: str = Field(min_length=3, max_length=500)


class NimScan(BaseModel):
    model: str | None = None
    max_images: int = Field(8, ge=1, le=16)


class Approve(BaseModel):
    version: int
    coverage_complete: bool
    reason: str = Field(min_length=3, max_length=1000)


def finding_out(f: m.Finding) -> dict:
    return {"id": f.id, "car_id": f.car_id, "image_id": f.image_id, "kind": f.kind, "severity": f.severity, "panel": f.panel, "box": f.box,
            "note": f.note, "origin": f.origin, "model_ref": f.model_ref, "score": f.score,
            "screen": f.screen, "screen_note": f.screen_note, "status": f.status, "created_at": f.created_at, "updated_at": f.updated_at}


def car_out(c: m.Car, extra: dict | None = None) -> dict:
    return {"id": c.id, "plate_text": c.plate_text, "plate_source": c.plate_source, "make": c.make, "model": c.model, "body_type": c.body_type,
            "identity_source": c.identity_source, "identity_score": c.identity_score, "model_candidates": c.model_candidates or [],
            "colour_name": c.colour_name, "colour_hex": c.colour_hex, "colour_source": c.colour_source, "dims": c.dims, "dims_source": c.dims_source,
            "status": c.status, "outcome": c.outcome, "version": c.version, "created_at": c.created_at, "updated_at": c.updated_at} | (extra or {})


def _car(db: Db, cid: str) -> m.Car:
    c = db.get(m.Car, cid)
    if not c:
        raise HTTPException(404, "Car not found.")
    return c


def _bump(db: Db, car: m.Car, version: int) -> None:
    """Optimistic lock: refuse stale edits."""
    res = db.execute(update(m.Car).where(m.Car.id == car.id, m.Car.version == version).values(version=version + 1, updated_at=now()).execution_options(synchronize_session=False))
    if res.rowcount != 1:
        raise HTTPException(409, "This car was changed by someone else. Reload and try again.")
    car.version = version + 1


def _reopen(car: m.Car) -> None:
    car.reopen()  # approved report stays immutable; a new approval creates the next version


@router.get("/cars")
def list_cars(q: str | None = None, status: str | None = None, user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    stmt = select(m.Car).order_by(m.Car.updated_at.desc())
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(m.Car.plate_text.ilike(like), m.Car.make.ilike(like), m.Car.model.ilike(like)))
    if status:
        stmt = stmt.where(m.Car.status == status)
    cars = db.scalars(stmt.limit(500)).all()
    return [car_out(c, x) for c, x in zip(cars, card_extras(db, [c.id for c in cars]), strict=True)]


def card_extras(db: Db, ids: list[str]) -> list[dict]:
    """Per-car tile data: image count, finding status counts, best cover image, camera views."""
    imgs = dict(db.execute(select(m.Image.car_id, func.count()).where(m.Image.car_id.in_(ids)).group_by(m.Image.car_id)).all())
    fnd: dict[str, dict] = {}
    for cid, st, n in db.execute(select(m.Finding.car_id, m.Finding.status, func.count()).where(m.Finding.car_id.in_(ids)).group_by(m.Finding.car_id, m.Finding.status)):
        fnd.setdefault(cid, {})[st] = n
    covers: dict[str, tuple[str, float]] = {}
    cams: dict[str, set] = {}
    for cid, iid, q, cam in db.execute(select(m.Image.car_id, m.Image.id, m.Image.quality, m.Image.camera).where(m.Image.car_id.in_(ids), m.Image.status == "done")):
        c = (q or {}).get("vehicle_coverage_pct", 0)
        if c > covers.get(cid, ("", -1.0))[1]:
            covers[cid] = (iid, c)
        if cam:
            cams.setdefault(cid, set()).add(cam)
    out = []
    for cid in ids:
        f = fnd.get(cid, {})
        out.append({"image_count": imgs.get(cid, 0), "findings": f, "cover_image_id": covers.get(cid, (None,))[0], "cameras": sorted(cams.get(cid, ())),
                    "decided": f.get("confirmed", 0) + f.get("rejected", 0), "total": sum(f.values())})
    return out


@router.get("/cars/{cid}")
def get_car(cid: str, user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    c = _car(db, cid)
    imgs = db.scalars(select(m.Image).where(m.Image.car_id == c.id).order_by(m.Image.camera, m.Image.original_name)).all()
    fs = db.scalars(select(m.Finding).where(m.Finding.car_id == c.id).order_by(m.Finding.created_at)).all()
    reports = db.scalars(select(m.Report).where(m.Report.car_id == c.id).order_by(m.Report.version.desc())).all()
    suggested = db.scalars(select(m.Image).where(m.Image.suggested_car_id == c.id, m.Image.car_id.is_(None))).all()
    pending = db.scalars(select(m.Job).where(m.Job.ref == c.id, m.Job.status.in_(("queued", "running")))).all()
    last_nim = db.scalars(select(m.Job).where(m.Job.ref == c.id, m.Job.kind == "nim_scan").order_by(m.Job.updated_at.desc())).first()
    groups = pipeline.similar_groups([i for i in imgs if i.status == "done"])  # duplicates, then near-identical frames
    rep = {x.id: r for r, g in groups.items() for x in g}
    size = {r: len(g) for r, g in groups.items()}
    return car_out(c, {
        "images": [image_out(i) | {"group": rep.get(i.id), "group_size": size.get(i.id, 1)} for i in imgs], "findings": [finding_out(f) for f in fs], "suggested_images": [image_out(i) for i in suggested],
        "reports": [{"id": r.id, "version": r.version, "outcome": r.outcome, "approved_at": r.approved_at, "reason": r.reason} for r in reports],
        "jobs": [{"kind": j.kind, "status": j.status} for j in pending],
        "last_nim_scan": {"status": last_nim.status, "error": last_nim.error, "at": last_nim.updated_at} if last_nim else None,
        "panels": list(m.PANELS),
    })


@router.patch("/cars/{cid}")
def patch_car(cid: str, body: CarPatch, user: m.User = Depends(require("inspector")), db: Db = Depends(get_db)):
    c = _car(db, cid)
    _bump(db, c, body.version)
    changed = body.model_dump(exclude_unset=True, exclude={"version", "reason"})
    if "make" in changed or "model" in changed or "body_type" in changed:
        c.make, c.model = changed.get("make", c.make), changed.get("model", c.model)
        hit = catalog.lookup(c.make, c.model)
        c.body_type = changed.get("body_type") or (hit["body_type"] if hit else c.body_type)
        c.identity_source, c.identity_score = "human", None
        if "dims" not in changed and c.dims_source != "human":
            c.dims, c.dims_source = catalog.dims_for(c.make, c.model, c.body_type)
    if "plate_text" in changed:
        c.plate_text, c.plate_source = body.plate_text or None, "human"
    if "colour_name" in changed or "colour_hex" in changed:
        c.colour_name, c.colour_hex, c.colour_source = changed.get("colour_name", c.colour_name), changed.get("colour_hex", c.colour_hex), "human"
    if body.dims:
        c.dims, c.dims_source = body.dims.model_dump(), "human"
    _reopen(c)
    audit(db, user, "car_updated", "car", c.id, body.reason, changes=list(changed))
    db.commit()
    return car_out(c)


@router.post("/cars/{cid}/merge")
def merge(cid: str, body: Merge, user: m.User = Depends(require("inspector")), db: Db = Depends(get_db)):
    c, other = _car(db, cid), _car(db, body.other_id)
    if c.id == other.id:
        raise HTTPException(422, "Cannot merge a car into itself.")
    if db.scalar(select(func.count()).select_from(m.Report).where(m.Report.car_id == other.id)):
        raise HTTPException(409, "The other car has approved reports; it cannot be merged away.")
    _bump(db, c, body.version)
    db.execute(update(m.Image).where(m.Image.car_id == other.id).values(car_id=c.id, grouping="human"))
    db.execute(update(m.Image).where(m.Image.suggested_car_id == other.id).values(suggested_car_id=c.id))
    db.execute(update(m.Finding).where(m.Finding.car_id == other.id).values(car_id=c.id))
    if not c.plate_text and other.plate_text:
        c.plate_text, c.plate_source = other.plate_text, other.plate_source
    db.delete(other)
    _reopen(c)
    jobs.enqueue(db, "identify_car", c.id)
    audit(db, user, "cars_merged", "car", c.id, body.reason, merged=other.id)
    db.commit()
    return car_out(c)


@router.post("/cars/{cid}/findings")
def add_finding(cid: str, body: FindingIn, user: m.User = Depends(require("inspector")), db: Db = Depends(get_db)):
    c = _car(db, cid)
    if body.panel not in m.PANELS:
        raise HTTPException(422, "Unknown panel.")
    if body.image_id:
        img = db.get(m.Image, body.image_id)
        if not img or img.car_id != c.id:
            raise HTTPException(422, "Image does not belong to this car.")
        if body.box:
            w, h = (img.quality or {}).get("width", 1 << 15), (img.quality or {}).get("height", 1 << 15)
            x1, y1, x2, y2 = body.box
            if not (0 <= x1 < x2 <= w and 0 <= y1 < y2 <= h):
                raise HTTPException(422, "Box is outside the image.")
    elif body.box:
        raise HTTPException(422, "A box needs an image.")
    f = m.Finding(car_id=c.id, image_id=body.image_id, kind=body.kind, severity=body.severity, panel=body.panel, box=body.box, note=body.note,
                  origin="human", status="confirmed", created_by=user.id, decided_by=user.id)
    db.add(f)
    _reopen(c)
    db.flush()
    audit(db, user, "finding_added", "finding", f.id, None, car_id=c.id, kind=f.kind)
    db.commit()
    return finding_out(f)


@router.patch("/findings/{fid}")
def patch_finding(fid: str, body: FindingPatch, user: m.User = Depends(require("inspector")), db: Db = Depends(get_db)):
    f = db.get(m.Finding, fid)
    if not f:
        raise HTTPException(404, "Finding not found.")
    if body.panel and body.panel not in m.PANELS:
        raise HTTPException(422, "Unknown panel.")
    for k in ("status", "kind", "severity", "panel", "note"):
        if getattr(body, k) is not None:
            setattr(f, k, getattr(body, k))
    if body.status:
        f.decided_by = user.id
    _reopen(db.get(m.Car, f.car_id))
    audit(db, user, "finding_updated", "finding", f.id, body.reason, **body.model_dump(exclude_unset=True, exclude={"reason"}))
    db.commit()
    return finding_out(f)


@router.post("/cars/{cid}/nim-scan")
def request_nim(cid: str, body: NimScan, user: m.User = Depends(require("inspector")), db: Db = Depends(get_db)):
    c = _car(db, cid)
    key, st = user_nim_key(db, user.id)
    if not key:
        raise HTTPException(422, "Enable NVIDIA NIM with your API key in Settings first.")
    job = jobs.enqueue(db, "nim_scan", c.id, {"user_id": user.id, "model": body.model or st.nim_model or NIM_DEFAULT_MODEL, "max_images": body.max_images})
    audit(db, user, "nim_scan_requested", "car", c.id)
    db.commit()
    return {"job_id": job.id, "status": job.status}


@router.post("/cars/{cid}/damage-scan")
def request_damage_scan(cid: str, user: m.User = Depends(require("inspector")), db: Db = Depends(get_db)):
    c = _car(db, cid)
    if not damage.installed():
        raise HTTPException(422, "Local damage model not installed. Run `make models`.")
    job = jobs.enqueue(db, "damage_scan", c.id, {"user_id": user.id})  # the user's NIM key, if enabled, screens the proposals
    audit(db, user, "damage_scan_requested", "car", c.id)
    db.commit()
    return {"job_id": job.id, "status": job.status}


@router.post("/cars/{cid}/screen")
def request_screen(cid: str, user: m.User = Depends(require("inspector")), db: Db = Depends(get_db)):
    """Second look by NIM at unscreened model proposals: separates reflections, shadows, badges and seams from damage."""
    c = _car(db, cid)
    if not user_nim_key(db, user.id)[0]:
        raise HTTPException(422, "Enable your NVIDIA NIM key in Settings to check proposals.")
    job = jobs.enqueue(db, "screen_findings", c.id, {"user_id": user.id})
    audit(db, user, "screen_requested", "car", c.id)
    db.commit()
    return {"job_id": job.id, "status": job.status}


@router.post("/cars/{cid}/approve")
def approve(cid: str, body: Approve, user: m.User = Depends(require("inspector")), db: Db = Depends(get_db)):
    c = _car(db, cid)
    fs = db.scalars(select(m.Finding).where(m.Finding.car_id == c.id)).all()
    if any(f.status == "proposed" for f in fs):
        raise HTTPException(409, "Confirm or reject every proposed finding before approval.")
    if not c.make or not c.model:
        raise HTTPException(409, "Set the vehicle identity before approval.")
    _bump(db, c, body.version)
    confirmed = [f for f in fs if f.status == "confirmed"]
    damage = bool(confirmed)
    outcome = "incomplete" if not body.coverage_complete else ("damage_found" if damage else "no_damage_found")
    imgs = db.scalars(select(m.Image).where(m.Image.car_id == c.id)).all()
    version = (db.scalar(select(func.max(m.Report.version)).where(m.Report.car_id == c.id)) or 0) + 1
    snapshot = {
        "car": car_out(c) | {"created_at": c.created_at.isoformat(), "updated_at": now().isoformat()},
        "findings": [finding_out(f) | {"created_at": f.created_at.isoformat(), "updated_at": f.updated_at.isoformat()} for f in confirmed],
        "images": [{"id": i.id, "sha256": i.sha256, "camera": i.camera, "name": i.original_name} for i in imgs],
        "damage_found": damage, "coverage_complete": body.coverage_complete, "outcome": outcome,
        "approved_by": {"id": user.id, "name": user.display_name}, "approved_at": now().isoformat(),
        "disclaimer": "Visual inspection record. No physical size, structural safety or repair cost is asserted.",
    }
    db.add(m.Report(car_id=c.id, version=version, outcome=outcome, snapshot=snapshot, reason=body.reason, approved_by=user.id))
    c.status, c.outcome = "approved", outcome
    audit(db, user, "car_approved", "car", c.id, body.reason, version=version, outcome=outcome)
    db.commit()
    return {"version": version, "outcome": outcome}


@router.get("/cars/{cid}/reports/{version}")
def get_report(cid: str, version: int, user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    r = db.scalars(select(m.Report).where(m.Report.car_id == cid, m.Report.version == version)).first()
    if not r:
        raise HTTPException(404, "Report not found.")
    return {"version": r.version, "outcome": r.outcome, "reason": r.reason, "approved_at": r.approved_at, "snapshot": r.snapshot}


@router.get("/catalog")
def get_catalog(user: m.User = Depends(require("viewer"))):
    return catalog.entries()


@router.get("/datasets/findings")
def export_dataset(user: m.User = Depends(require("admin")), db: Db = Depends(get_db)):
    """COCO-style export of human-confirmed boxed findings, for a future locally trained damage model."""
    rows = db.execute(select(m.Finding, m.Image).join(m.Image, m.Finding.image_id == m.Image.id).where(m.Finding.status == "confirmed", m.Finding.box.is_not(None))).all()
    images, anns = {}, []
    cats = {k: i + 1 for i, k in enumerate(m.FINDING_KINDS)}
    for f, i in rows:
        if not isinstance(f.box, list) or len(f.box) != 4:
            continue  # SQLite stores Python None as JSON 'null', which passes SQL IS NOT NULL
        images.setdefault(i.id, {"id": i.id, "file_name": f"{i.sha256}.jpg", "width": (i.quality or {}).get("width"), "height": (i.quality or {}).get("height")})
        x1, y1, x2, y2 = f.box
        anns.append({"id": f.id, "image_id": i.id, "category_id": cats[f.kind], "bbox": [x1, y1, x2 - x1, y2 - y1], "area": (x2 - x1) * (y2 - y1),
                     "iscrowd": 0, "attributes": {"severity": f.severity, "panel": f.panel, "origin": f.origin}})
    audit(db, user, "dataset_exported", "dataset", None, None, annotations=len(anns))
    db.commit()
    return {"info": {"description": "Vehicle Inspection AI confirmed findings", "date_created": now().isoformat(),
                     "note": "Training reuse requires recorded authority for these images."},
            "categories": [{"id": v, "name": k} for k, v in cats.items()], "images": list(images.values()), "annotations": anns}
