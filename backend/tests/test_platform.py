"""Auth, intake, queue and connector behaviour. Uses an isolated temp database."""

import io
import time

from PIL import Image as PILImage

from .conftest import WATCH, login


def _jpeg(color=(200, 10, 10), size=(64, 48)) -> bytes:
    buf = io.BytesIO()
    PILImage.new("RGB", size, color).save(buf, "JPEG")
    return buf.getvalue()


def test_setup_once_and_csrf_roles(client, admin):
    assert client.post("/api/auth/setup", json={"username": "x" * 3, "display_name": "X", "password": "0123456789"}).status_code == 409
    assert client.post("/api/auth/login", json={"username": "admin", "password": "wrong-password"}).status_code == 401
    # mutation without CSRF header is refused
    assert client.put("/api/settings/profile", json={"theme": "dark"}).status_code == 403
    # foreign origin refused even with token
    assert client.put("/api/settings/profile", json={"theme": "dark"}, headers=admin | {"origin": "https://evil.example"}).status_code == 403
    assert client.put("/api/settings/profile", json={"theme": "dark"}, headers=admin).status_code == 200
    r = client.post("/api/users", json={"username": "viewer1", "display_name": "V", "role": "viewer", "password": "viewer-pass-1"}, headers=admin)
    assert r.status_code == 200
    v = login(client, "viewer1", "viewer-pass-1")
    up = client.post("/api/batches", files=[("files", ("a.jpg", _jpeg(), "image/jpeg"))], headers=v)
    assert up.status_code == 403  # server-side role enforcement
    admin.update(login(client, "admin", "correct-horse-1"))


def test_upload_validation_and_event_identity(client, admin):
    good = _jpeg()
    files = [
        ("files", ("FrontLeft-01.jpg", good, "image/jpeg")),
        ("files", ("FrontLeft-01 (1).jpg", good, "image/jpeg")),  # same bytes, new event
        ("files", ("broken.jpg", good[: len(good) // 2], "image/jpeg")),  # truncated
        ("files", ("note.jpg", b"not an image", "image/jpeg")),
    ]
    r = client.post("/api/batches", files=files, data={"label": "validation"}, headers=admin)
    assert r.status_code == 200, r.text
    res = r.json()["results"]
    ok = [x for x in res if "image_id" in x]
    assert len(ok) == 2 and ok[0]["sha256"] == ok[1]["sha256"] and ok[0]["image_id"] != ok[1]["image_id"]
    assert all("error" in x for x in res[2:])
    img = client.get(f"/api/images/{ok[0]['image_id']}").json()
    assert img["camera"] == "frontleft" and img["status"] == "queued"


def test_lease_fencing_and_idempotent_enqueue(client):
    from datetime import timedelta

    from app.db import models as m
    from app.db.session import SessionLocal, now
    from app.services import jobs

    with SessionLocal() as db:
        a = jobs.enqueue(db, "identify_car", "lease-test")
        assert jobs.enqueue(db, "identify_car", "lease-test") is a
        db.commit()
        db.query(m.Job).filter(m.Job.id != a.id, m.Job.status == "queued").update({"status": "done"})
        db.commit()
        got = jobs.claim(db, "worker-A")
        assert got.id == a.id
        db.query(m.Job).filter(m.Job.id == a.id).update({"lease_until": now() - timedelta(seconds=1)})  # A stalls
        db.commit()
        stolen = jobs.claim(db, "worker-B")
        assert stolen.id == a.id
        assert not jobs.fence(db, got, "worker-A", "done")  # stale owner cannot commit
        assert jobs.fence(db, stolen, "worker-B", "done")
        db.commit()


def test_folder_connector_stable_and_no_duplicates(client, admin, monkeypatch):
    from app.services import connectors

    monkeypatch.setattr(connectors, "WATCH_ROOTS", [WATCH.resolve()])
    monkeypatch.setattr(connectors, "STABLE_FOR", __import__("datetime").timedelta(0))
    (WATCH / "lane1").mkdir()
    (WATCH / "lane1" / "RearLeft-02.jpg").write_bytes(_jpeg((10, 200, 10)))
    bad = client.post("/api/connectors", json={"kind": "folder", "name": "Escape", "config": {"path": "/etc"}}, headers=admin)
    assert bad.status_code == 422
    c = client.post("/api/connectors", json={"kind": "folder", "name": "Lane 1", "config": {"path": str(WATCH / "lane1")}}, headers=admin).json()
    first = client.post(f"/api/connectors/{c['id']}/scan", headers=admin).json()["last_result"]
    assert first["waiting"] == 1 and first["ingested"] == 0  # not yet proven stable
    time.sleep(0.05)
    second = client.post(f"/api/connectors/{c['id']}/scan", headers=admin).json()["last_result"]
    assert second["ingested"] == 1
    third = client.post(f"/api/connectors/{c['id']}/scan", headers=admin).json()["last_result"]
    assert third["ingested"] == 0
    assert client.post("/api/connectors", json={"kind": "s3", "name": "Bucket", "config": {}}, headers=admin).status_code == 422
