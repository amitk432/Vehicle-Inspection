"""Real-model pipeline on the local QCD samples, review rules, NIM privacy. Requires `make models`."""

import cv2
import numpy as np
import pytest

from .conftest import SAMPLES, drain

CAR_A = ["FrontLeft-00 (3).jpg", "FrontRight-02.jpg", "FrontRight-03.jpg"]  # plate 8095441
CAR_B = ["FrontLeft-00 (4).jpg", "RearRight-06.jpg", "RearRight-07.jpg"]  # plate GE2W3M


@pytest.fixture(scope="module")
def analysed(client, admin):
    from app.core.config import MODELS_DIR

    if not (MODELS_DIR / "rf-detr-small-512-coco.onnx").exists():
        pytest.skip("model weights not installed (run make models)")
    # Clear any queued jobs from earlier synthetic tests so only real samples run here.
    from app.db import models as m
    from app.db.session import SessionLocal

    with SessionLocal() as db:
        db.query(m.Job).filter(m.Job.status == "queued").update({"status": "done"})
        db.commit()
    files = [("files", (n, (SAMPLES / n).read_bytes(), "image/jpeg")) for n in CAR_A + CAR_B]
    r = client.post("/api/batches", files=files, data={"label": "samples"}, headers=admin)
    assert r.status_code == 200
    drain()
    return r.json()["batch_id"]


def test_real_pipeline_groups_by_plate_and_identifies(client, analysed):
    imgs = client.get("/api/images", params={"batch": analysed}).json()
    assert {i["status"] for i in imgs} == {"done"}
    assert all(i["plates_checked"] and i["vehicle_box"] and i["provenance"]["detect"]["vehicle"]["sha256"] for i in imgs)
    cars = {c["plate_text"]: c for c in client.get("/api/cars").json()}
    assert {"8095441", "GE2W3M"} <= set(cars)
    a = client.get(f"/api/cars/{cars['8095441']['id']}").json()
    assert len(a["images"]) == 3 and all(i["grouping"] == "plate" for i in a["images"])
    assert a["identity_source"] == "siglip" and a["model_candidates"][0]["source"] == "siglip"
    assert a["dims"]["length"] > 3000 and a["dims_source"] in ("catalogue", "body_default")
    assert a["colour_name"] == "White"


def test_redacted_variant_blurs_plate(client, analysed):
    img = next(i for i in client.get("/api/images", params={"batch": analysed}).json() if i["name"] == "FrontRight-02.jpg")
    orig = cv2.imdecode(np.frombuffer(client.get(f"/api/images/{img['id']}/file", params={"variant": "original"}).content, np.uint8), 1)
    red = cv2.imdecode(np.frombuffer(client.get(f"/api/images/{img['id']}/file", params={"variant": "redacted"}).content, np.uint8), 1)
    x1, y1, x2, y2 = (int(v) for v in img["plates"][0][:4])
    def edge(im):
        return cv2.Laplacian(cv2.cvtColor(im[y1:y2, x1:x2], cv2.COLOR_BGR2GRAY), cv2.CV_64F).var()
    assert edge(red) < edge(orig) * 0.1


def test_review_flow_incomplete_precedence_and_amendment(client, admin, analysed):
    car = next(c for c in client.get("/api/cars").json() if c["plate_text"] == "GE2W3M")
    detail = client.get(f"/api/cars/{car['id']}").json()
    img = detail["images"][0]
    f = client.post(f"/api/cars/{car['id']}/findings", json={"image_id": img["id"], "kind": "scratch", "severity": "minor", "panel": "front_bumper", "box": [10, 10, 60, 40]}, headers=admin)
    assert f.status_code == 200 and f.json()["origin"] == "human" and f.json()["status"] == "confirmed"
    assert client.post(f"/api/cars/{car['id']}/findings", json={"image_id": img["id"], "kind": "dent", "severity": "minor", "panel": "hood", "box": [0, 0, 99999, 5]}, headers=admin).status_code == 422
    v = client.get(f"/api/cars/{car['id']}").json()["version"]
    assert client.post(f"/api/cars/{car['id']}/approve", json={"version": v - 1, "coverage_complete": True, "reason": "stale"}, headers=admin).status_code == 409
    r = client.post(f"/api/cars/{car['id']}/approve", json={"version": v, "coverage_complete": False, "reason": "rear camera missing"}, headers=admin).json()
    assert r == {"version": 1, "outcome": "incomplete"}
    rep1 = client.get(f"/api/cars/{car['id']}/reports/1").json()
    assert rep1["snapshot"]["damage_found"] is True  # damage flag preserved under incomplete
    v = client.get(f"/api/cars/{car['id']}").json()["version"]
    p = client.patch(f"/api/cars/{car['id']}", json={"version": v, "reason": "confirmed badge", "make": "Toyota", "model": "RAV4"}, headers=admin).json()
    assert p["status"] == "amended" and p["identity_source"] == "human" and p["dims"]["length"] == 4600
    assert client.get(f"/api/cars/{car['id']}/reports/1").json()["snapshot"]["car"]["make"] != "Toyota"  # immutable
    r2 = client.post(f"/api/cars/{car['id']}/approve", json={"version": p["version"], "coverage_complete": True, "reason": "all views"}, headers=admin).json()
    assert r2 == {"version": 2, "outcome": "damage_found"}


def nim_default():
    from app.core.config import NIM_DEFAULT_MODEL

    return NIM_DEFAULT_MODEL


def test_nim_key_sealed_and_scan_sends_only_redacted(client, admin, analysed, monkeypatch):
    from app.db import models as m
    from app.db.session import SessionLocal
    from app.vision import nim

    key = "nvapi-" + "T3stKeyValue" * 3
    r = client.put("/api/settings/nim", json={"api_key": key, "enabled": True}, headers=admin).json()
    assert r["enabled"] and key not in str(r) and r["hint"].endswith(key[-4:])
    with SessionLocal() as db:
        st = db.query(m.UserSettings).first()
        assert key.encode() not in st.nim_key_enc

    sent = []
    models_used = []
    monkeypatch.setattr(nim, "identify", lambda k, model, crops: models_used.append(model) or sent.extend(crops) or {"make": "Geely", "model": "Starray", "body_type": "suv", "certainty": "medium"})
    monkeypatch.setattr(nim, "damage", lambda k, model, crop, cam: sent.append(crop) or [{"kind": "scratch", "severity": "minor", "panel": "front_bumper", "box_norm": [0.1, 0.1, 0.2, 0.2], "note": "test"}])
    car = next(c for c in client.get("/api/cars").json() if c["plate_text"] == "8095441")
    assert client.post(f"/api/cars/{car['id']}/nim-scan", json={}, headers=admin).status_code == 200
    drain()
    d = client.get(f"/api/cars/{car['id']}").json()
    assert d["identity_source"] == "nim" and d["make"] == "Geely" and d["dims_source"] == "catalogue"
    props = [f for f in d["findings"] if f["origin"] == "nim"]
    assert models_used == [nim_default()]  # no model chosen in settings -> the default, never null
    assert props and all(f["status"] == "proposed" and f["model_ref"] == f"nvidia-nim:{nim_default()}" for f in props)
    # every crop that left the process has its plate pixels destroyed
    img = next(i for i in d["images"] if i["name"] == "FrontRight-02.jpg")
    bx1, by1 = img["vehicle_box"][:2]
    px1, py1, px2, py2 = (int(v) for v in img["plates"][0][:4])
    for crop in sent:
        if crop.shape[:2] == (img["vehicle_box"][3] - by1, img["vehicle_box"][2] - bx1):
            patch = cv2.cvtColor(crop[py1 - by1 : py2 - by1, px1 - bx1 : px2 - bx1], cv2.COLOR_BGR2GRAY)
            assert cv2.Laplacian(patch, cv2.CV_64F).var() < 50
    # approval blocked while proposals are undecided
    assert client.post(f"/api/cars/{car['id']}/approve", json={"version": d["version"], "coverage_complete": True, "reason": "x" * 5}, headers=admin).status_code == 409


def test_nim_discovery_picks_best_and_validates_choice(client, admin, monkeypatch):
    from app.vision import nim

    monkeypatch.setattr(nim, "test_key", lambda k, model: {"ok": True, "model": model})
    monkeypatch.setattr(nim, "vision_models", lambda k: ["acme/other-vl", "qwen/qwen4-35b-a3b"])
    r = client.post("/api/settings/nim/test", headers=admin).json()
    assert r["models"] == ["acme/other-vl", "qwen/qwen4-35b-a3b"] and r["recommended"] == "qwen/qwen4-35b-a3b"
    assert r["model"] == "qwen/qwen4-35b-a3b"  # previous model is not on this key -> best available
    assert client.put("/api/settings/nim", json={"model": "acme/other-vl"}, headers=admin).json()["model"] == "acme/other-vl"
    assert client.put("/api/settings/nim", json={"model": "made/up"}, headers=admin).status_code == 422


def test_local_damage_model_on_real_photo():
    from app.vision import damage, detect

    bgr = cv2.imread(str(SAMPLES / "FrontLeft-03 (1).jpg"))
    x1, y1, x2, y2 = detect.target_vehicle(bgr)[0]
    dets = damage.detect(bgr[y1:y2, x1:x2])
    assert any(d["label"] == "dent" and d["score"] >= 0.5 for d in dets)  # regression on real output; visually this hit is a reflection near the mirror, not a confirmed dent
    assert all(0 <= d["box"][0] < d["box"][2] <= x2 - x1 and 0 <= d["box"][1] < d["box"][3] <= y2 - y1 for d in dets)


def test_local_scan_proposes_and_respects_decisions(client, admin, analysed, monkeypatch):
    from app.vision import damage, nim

    car = next(c for c in client.get("/api/cars").json() if c["plate_text"] == "GE2W3M")
    monkeypatch.setattr(damage, "detect", lambda crop: [{"label": "scratch", "kind": "scratch", "score": 0.77, "box": [10, 10, 60, 40]}])
    seen = []
    def verify(key, model, crop, kind):  # second look: first proposal is real, the rest are the booth's reflections
        assert crop.ndim == 3 and kind == "scratch"
        seen.append(1)
        return {"verdict": "damage" if len(seen) == 1 else "reflection", "reason": "test"}
    monkeypatch.setattr(nim, "verify", verify)
    assert client.post(f"/api/cars/{car['id']}/damage-scan", headers=admin).status_code == 200
    drain()
    local = [f for f in client.get(f"/api/cars/{car['id']}").json()["findings"] if f["origin"] == "local"]
    assert local and all(f["status"] == "proposed" and f["severity"] == "unrated" and f["score"] == 0.77 and f["model_ref"].startswith("local:") for f in local)
    # NIM is enabled for admin (earlier test), so the scan chained a screen: verdicts recorded, nothing auto-decided.
    assert sorted(f["screen"] for f in local) == sorted(["damage"] + ["reflection"] * (len(local) - 1))
    assert all(f["screen_note"].startswith("test") for f in local)
    v = client.get(f"/api/cars/{car['id']}").json()["version"]
    r = client.post(f"/api/cars/{car['id']}/approve", json={"version": v, "coverage_complete": True, "reason": "try approving"}, headers=admin)
    assert r.status_code == 409 and "propos" in r.text.lower()  # undecided proposals block approval
    for f in local:
        assert client.patch(f"/api/findings/{f['id']}", json={"status": "rejected", "reason": "false alarm"}, headers=admin).status_code == 200
    client.post(f"/api/cars/{car['id']}/damage-scan", headers=admin)
    drain()
    again = [f for f in client.get(f"/api/cars/{car['id']}").json()["findings"] if f["origin"] == "local"]
    assert {f["status"] for f in again} == {"rejected"}  # rescan does not re-propose what an inspector rejected


def test_dashboard_reflects_database(client, analysed):
    d = client.get("/api/dashboard").json()
    assert d["totals"]["cars"] >= 2 and d["totals"]["images"] >= 6
    assert d["findings_by_origin"].get("human", 0) >= 1
    assert any(c["key"] == "damage_local" and c["state"] == "available" for c in d["capabilities"])
    assert sum(a["images"] for a in d["activity"]) == d["totals"]["images"]


def test_similar_groups_dedupe_then_bursts(monkeypatch):
    """Identical bytes collapse first, then near-identical frames of one camera; the sharpest frame represents a group."""
    from types import SimpleNamespace as N

    import numpy as np

    from app.services import pipeline

    a, b = np.array([1.0, 0, 0]), np.array([0, 1.0, 0])
    sig = {"f1": a, "f2": a * 0.99 + b * 0.05, "f3": b, "r1": a, "d1": a}
    monkeypatch.setattr(pipeline, "_thumb_sig", lambda i: sig[i] / np.linalg.norm(sig[i]))

    def img(i, cam, sha, sharp):
        return N(id=i, camera=cam, sha256=sha, original_name=i, received_at=i, quality={"sharpness": sharp})
    imgs = [img("f1", "frontleft", "s1", 5), img("f2", "frontleft", "s2", 9), img("f3", "frontleft", "s3", 1),
            img("d1", "frontleft", "s1", 7), img("r1", "rearleft", "s4", 1)]
    groups = {rep: sorted(x.id for x in g) for rep, g in pipeline.similar_groups(imgs).items()}
    assert groups == {"f2": ["d1", "f1", "f2"], "f3": ["f3"], "r1": ["r1"]}  # same view, other view, other camera
