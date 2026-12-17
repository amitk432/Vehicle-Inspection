"""Worker-side analysis. Every output is measured or model-derived and traceable; nothing is synthesised."""

from collections import Counter
from collections.abc import Callable
from functools import lru_cache

import cv2
import numpy as np
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as Db

from ..core.config import NIM_DEFAULT_MODEL
from ..core.security import audit, user_nim_key
from ..core.storage import blob_path, derived_path
from ..db import models as m
from ..vision import catalog, damage, detect, measure, nim, siglip
from . import jobs

PLATE_AUTO_PROB = 0.9  # plate reads at or above this group automatically (inspector still confirms)
SUGGEST_SIM = 0.80  # appearance similarity needed to *suggest* a car; never auto-assigns


def load_bgr(sha: str) -> np.ndarray:
    data = np.frombuffer(blob_path(sha).read_bytes(), np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Stored blob no longer decodes.")
    return img


def _vec(b: bytes | None) -> np.ndarray | None:
    return np.frombuffer(b, np.float32) if b else None


def analyze_image(db: Db, image_id: str, beat: Callable[[], None]) -> None:
    img = db.get(m.Image, image_id)
    if not img or img.status in ("done", "no_vehicle"):
        return
    bgr = load_bgr(img.sha256)
    box, score, others = detect.target_vehicle(bgr)
    img.plates = detect.plates(bgr)  # raises on inference failure -> retried, never "no plate"
    img.plates_checked = True
    img.other_vehicles = others
    img.quality = measure.quality(bgr, box)
    img.provenance = {"detect": detect.provenance(), "siglip": siglip.provenance(), "plate_ocr": measure.OCR_MODEL}
    if box is None:
        img.status = "no_vehicle"
        return
    img.vehicle_box, img.vehicle_score = [int(v) for v in box], round(score, 3)
    crop = bgr[box[1] : box[3], box[0] : box[2]]
    img.embedding = siglip.image_embedding(crop).tobytes()
    img.colour_name, img.colour_hex = measure.colour(crop)
    beat()
    for p in sorted((p for p in img.plates if detect.overlap_ratio(p, box) > 0.6), key=lambda p: -p[4]):
        text, prob = measure.read_plate(bgr, p)
        if text:
            img.plate_text, img.plate_prob = text, prob
            break
    img.status = "done"
    group(db, img)


def _plate_near(db: Db, text: str, max_dist: int) -> m.Car | None:
    best = None
    for c in db.scalars(select(m.Car).where(m.Car.plate_text.is_not(None))):
        if len(c.plate_text) == len(text) and (d := measure.edit_distance(c.plate_text, text)) <= max_dist and (best is None or d < best[0]):
            best = (d, c)
    return best[1] if best else None


def group(db: Db, img: m.Image) -> None:
    """A confident, unique plate read groups automatically. Everything else only suggests (a human assigns)."""
    if img.car_id:
        return
    text, strong = img.plate_text, (img.plate_prob or 0) >= PLATE_AUTO_PROB
    exact = db.scalars(select(m.Car).where(m.Car.plate_text == text)).first() if text else None
    if strong and exact:
        car = exact
    elif strong and not _plate_near(db, text, 2):
        car = m.Car(plate_text=text, plate_source="ocr")
        db.add(car)
        db.flush()
    else:
        near = exact or (_plate_near(db, text, 2) if text else None)
        if near:  # weak or near-miss plate read: propose, never merge silently
            img.suggested_car_id, img.suggestion_score = near.id, None
        else:
            suggest(db, [img])
        return
    img.car_id, img.grouping, img.suggested_car_id = car.id, "plate", None
    jobs.enqueue(db, "identify_car", car.id)


def suggest(db: Db, images: list[m.Image]) -> None:
    # ponytail: O(images x assigned images) dot products; index embeddings if this passes ~50k images
    rows = db.execute(select(m.Image.car_id, m.Image.embedding).where(m.Image.car_id.is_not(None), m.Image.embedding.is_not(None))).all()
    if not rows:
        return
    cars = [r[0] for r in rows]
    mat = np.stack([_vec(r[1]) for r in rows])
    for img in images:
        v = _vec(img.embedding)
        if v is None or img.car_id or (img.suggested_car_id and img.suggestion_score is None):
            continue  # keep plate-based suggestions
        sims = mat @ v
        i = int(np.argmax(sims))
        img.suggested_car_id, img.suggestion_score = (cars[i], round(float(sims[i]), 4)) if sims[i] >= SUGGEST_SIM else (None, None)


def identify_car(db: Db, car_id: str, beat: Callable[[], None]) -> None:
    car = db.get(m.Car, car_id)
    if not car:
        return
    imgs = db.scalars(select(m.Image).where(m.Image.car_id == car.id, m.Image.status == "done")).all()
    vecs = [_vec(i.embedding) for i in imgs if i.embedding]
    if vecs:
        mean = np.mean(vecs, axis=0)
        mean /= np.linalg.norm(mean)
        car.embedding = mean.astype(np.float32).tobytes()
        ranked = catalog.rank(mean)
        kept = [c for c in (car.model_candidates or []) if c.get("source") != "siglip"]
        car.model_candidates = kept + ranked
        if car.identity_source not in ("human", "nim"):
            top = ranked[0]
            car.make, car.model, car.body_type = top["make"], top["model"], top["body_type"]
            car.identity_source, car.identity_score = "siglip", top["similarity"]
    names = [i.colour_name for i in imgs if i.colour_name]
    if names and car.colour_source != "human":
        name = Counter(names).most_common(1)[0][0]
        hexes = sorted(i.colour_hex for i in imgs if i.colour_name == name)
        car.colour_name, car.colour_hex, car.colour_source = name, hexes[len(hexes) // 2], "estimate"
    if car.dims_source != "human":
        car.dims, car.dims_source = catalog.dims_for(car.make, car.model, car.body_type)
    beat()
    db.flush()
    suggest(db, list(db.scalars(select(m.Image).where(m.Image.car_id.is_(None), m.Image.status == "done"))))
    if damage.installed():
        jobs.enqueue(db, "damage_scan", car.id)  # membership changed: rescan this car's photos



def damage_scan(db: Db, car_id: str, beat: Callable[[], None], payload: dict | None = None) -> None:
    payload = payload or {}
    """Local detector over every analysed photo of the car. Replaces earlier *proposed* local findings;
    a detection overlapping one an inspector already confirmed or rejected is not proposed again."""
    car = db.get(m.Car, car_id)
    if not car:
        return
    imgs = _unique([i for i in db.scalars(select(m.Image).where(m.Image.car_id == car.id, m.Image.status == "done")) if i.vehicle_box])
    ref = f"local:{damage.FILE}@{damage.provenance()['sha256'][:12]}"
    found = []
    for img in imgs:  # model phase: no DB writes
        x1, y1, x2, y2 = img.vehicle_box
        for d in damage.detect(load_bgr(img.sha256)[y1:y2, x1:x2]):
            bx = d["box"]
            found.append((img.id, d, [bx[0] + x1, bx[1] + y1, bx[2] + x1, bx[3] + y1]))
        beat()
    decided = {}
    for f in db.scalars(select(m.Finding).where(m.Finding.car_id == car.id, m.Finding.status != "proposed", m.Finding.box.is_not(None))):
        decided.setdefault(f.image_id, []).append(f.box)
    db.execute(delete(m.Finding).where(m.Finding.car_id == car.id, m.Finding.origin == "local", m.Finding.status == "proposed"))
    new = [m.Finding(car_id=car.id, image_id=iid, kind=d["kind"], severity="unrated", panel="unspecified", box=box, score=d["score"],
                     note=None if d["kind"] != "other" else d["label"].replace("_", " "), origin="local", model_ref=ref, status="proposed")
           for iid, d, box in found if not any(detect.overlap_ratio(box, b) > 0.5 for b in decided.get(iid, []))]
    db.add_all(new)
    audit(db, None, "damage_scan", "car", car.id, None, images=len(imgs), proposals=len(new), model=ref)
    if new and payload.get("user_id") and user_nim_key(db, payload["user_id"])[0]:
        jobs.enqueue(db, "screen_findings", car.id, {"user_id": payload["user_id"]})



def _context_crop(bgr: np.ndarray, box: list[int]) -> np.ndarray:
    """The proposal with 1.5x its size of surroundings each side (min 320 px square), outlined in red."""
    h, w = bgr.shape[:2]
    x1, y1, x2, y2 = box
    r = max(160, int(max(x2 - x1, y2 - y1) * 2))
    cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
    ox, oy = max(0, cx - r), max(0, cy - r)
    crop = bgr[oy : min(h, cy + r), ox : min(w, cx + r)].copy()
    cv2.rectangle(crop, (x1 - ox, y1 - oy), (x2 - ox, y2 - oy), (0, 0, 255), max(2, r // 120))
    return crop


def screen_findings(db: Db, car_id: str, payload: dict, beat: Callable[[], None]) -> None:
    """Second look by the user's NIM model at every unscreened model proposal (local or NIM) that has a box.
    A non-damage verdict files the proposal as filtered; it stays a proposal until an inspector rejects it."""
    key, st = user_nim_key(db, payload["user_id"])
    if not key:
        raise nim.NimError("NVIDIA NIM is not enabled for the requesting user.")
    model = (st.nim_model if st else None) or NIM_DEFAULT_MODEL
    todo = list(db.scalars(select(m.Finding).where(m.Finding.car_id == car_id, m.Finding.status == "proposed", m.Finding.screen.is_(None),
                                                   m.Finding.origin.in_(("local", "nim")), m.Finding.box.is_not(None))))
    imgs = {i.id: i for i in db.scalars(select(m.Image).where(m.Image.id.in_({f.image_id for f in todo})))}
    verdicts, errors, streak = {}, 0, 0
    for f in todo:  # network phase: no DB writes
        img = imgs.get(f.image_id)
        if not img or not img.plates_checked:
            continue  # fail-closed: never send an unchecked plate
        try:
            verdicts[f.id] = nim.verify(key, model, _context_crop(measure.redact(load_bgr(img.sha256), img.plates or []), f.box), f.kind)
            streak = 0
        except nim.NimError as e:
            errors, streak = errors + 1, streak + 1
            if streak >= 2 and not verdicts:  # NIM down or saturated: fail fast instead of waiting out every timeout
                raise nim.NimError(f"NIM did not answer ({e}). Try the AI check again later.") from e
        beat()
    for f in todo:
        if f.id in verdicts:
            f.screen, f.screen_note = verdicts[f.id]["verdict"], f"{verdicts[f.id]['reason']} (nvidia-nim:{model})"
    kept = sum(v["verdict"] in nim.KEEP for v in verdicts.values())
    audit(db, None, "findings_screened", "car", car_id, None, checked=len(verdicts), kept=kept, filtered=len(verdicts) - kept, errors=errors, model=model)
    if todo and not verdicts and errors:
        raise nim.NimError(f"NIM could not check any of {len(todo)} proposals.")


SIMILAR = 0.92  # thumbnail correlation; consecutive burst frames of a parked/slow car measure 0.93-0.99, a moved car < 0.9


@lru_cache(maxsize=8192)
def _thumb_sig(image_id: str) -> np.ndarray | None:
    """48x27 grey thumbnail, zero-mean unit vector: a cheap 'same scene' fingerprint."""
    g = cv2.imread(str(derived_path(image_id, "thumb")), cv2.IMREAD_GRAYSCALE)
    if g is None:
        return None
    v = cv2.resize(g, (48, 27), interpolation=cv2.INTER_AREA).astype(np.float32).ravel()
    v -= v.mean()
    return v / (np.linalg.norm(v) + 1e-6)


def similar_groups(imgs: list[m.Image]) -> dict[str, list[m.Image]]:
    """Representative image id -> its group. First identical bytes (re-uploads) collapse, then near-identical
    consecutive frames from the same camera (compared with the group's first frame, so a burst cannot drift
    into a different view). The sharpest frame represents the group."""
    groups: list[list[m.Image]] = []
    by_sha: dict[str, list[m.Image]] = {}
    for i in sorted(imgs, key=lambda i: (i.camera or "", i.original_name, i.received_at)):
        if i.sha256 in by_sha:
            by_sha[i.sha256].append(i)
            continue
        g = groups[-1] if groups else None
        a, b = (_thumb_sig(g[0].id) if g else None), _thumb_sig(i.id)
        if g and g[0].camera == i.camera and a is not None and b is not None and float(a @ b) >= SIMILAR:
            g.append(i)
        else:
            groups.append([i])
        by_sha[i.sha256] = groups[-1]
    return {max(g, key=lambda i: (i.quality or {}).get("sharpness", 0)).id: g for g in groups}


def _unique(imgs: list[m.Image]) -> list[m.Image]:
    """One frame per group of identical or near-identical photos: analyse each scene once."""
    reps = similar_groups(imgs)
    return [i for i in imgs if i.id in reps]


def _pick_views(imgs: list[m.Image], limit: int) -> list[m.Image]:
    imgs = _unique(imgs)
    best: dict[str | None, m.Image] = {}
    for i in sorted(imgs, key=lambda i: -(i.quality or {}).get("sharpness", 0)):
        best.setdefault(i.camera, i)
    rest = [i for i in sorted(imgs, key=lambda i: -(i.quality or {}).get("vehicle_coverage_pct", 0)) if i not in best.values()]
    return (list(best.values()) + rest)[:limit]


def nim_scan(db: Db, car_id: str, payload: dict, beat: Callable[[], None]) -> None:
    car = db.get(m.Car, car_id)
    key, st = user_nim_key(db, payload["user_id"])
    if not car:
        return
    if not key:
        raise nim.NimError("NVIDIA NIM is not enabled for the requesting user.")
    model = payload.get("model") or (st.nim_model if st else None) or NIM_DEFAULT_MODEL  # never send a request without a model
    imgs = [i for i in db.scalars(select(m.Image).where(m.Image.car_id == car.id, m.Image.status == "done")) if i.plates_checked and i.vehicle_box]
    views = _pick_views(imgs, int(payload.get("max_images", 8)))
    if not views:
        raise nim.NimError("No analysed, plate-checked images for this car.")
    crops = []
    for i in views:
        x1, y1, x2, y2 = i.vehicle_box
        red = measure.redact(load_bgr(i.sha256), i.plates or [])  # fail-closed: only plate-checked images reach here
        crops.append((i, (x1, y1), red[y1:y2, x1:x2]))
    # Network phase first: no DB writes yet, so the API is never blocked by a held SQLite write lock.
    ident = nim.identify(key, model, [c[2] for c in crops[:3]])
    beat()
    proposals = []
    for img, (ox, oy), crop in crops:
        for f in nim.damage(key, model, crop, img.camera):
            box = None
            if f["box_norm"]:
                h, w = crop.shape[:2]
                nx1, ny1, nx2, ny2 = f["box_norm"]
                box = [int(ox + nx1 * w), int(oy + ny1 * h), int(ox + nx2 * w), int(oy + ny2 * h)]
            proposals.append(m.Finding(car_id=car.id, image_id=img.id, kind=f["kind"], severity=f["severity"], panel=f["panel"], box=box,
                                       note=f["note"], origin="nim", model_ref=f"nvidia-nim:{model}", status="proposed"))
        beat()
    # Write phase.
    cand = {"make": ident.get("make"), "model": ident.get("model"), "body_type": ident.get("body_type"), "years": ident.get("generation_or_years"),
            "certainty": ident.get("certainty"), "evidence": ident.get("evidence"), "source": "nim", "provider_model": model}
    car.model_candidates = [cand] + [c for c in (car.model_candidates or []) if c.get("source") != "nim"]
    if car.identity_source != "human" and cand["make"] and cand["model"]:
        car.make, car.model, car.identity_source, car.identity_score = cand["make"], cand["model"], "nim", None
        if cand["body_type"] in catalog.BODY_DEFAULTS:
            car.body_type = cand["body_type"]
        if car.dims_source != "human":
            car.dims, car.dims_source = catalog.dims_for(car.make, car.model, car.body_type)
    db.execute(delete(m.Finding).where(m.Finding.car_id == car.id, m.Finding.origin == "nim", m.Finding.status == "proposed"))
    db.add_all(proposals)
    audit(db, None, "nim_scan", "car", car.id, None, images=len(crops), proposals=len(proposals), model=model, requested_by=payload["user_id"])
    if any(p.box for p in proposals):
        jobs.enqueue(db, "screen_findings", car.id, {"user_id": payload["user_id"]})
