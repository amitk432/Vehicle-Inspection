import os
import shutil
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="vi-test-"))
os.environ["VI_DATA_DIR"] = str(_TMP / "data")
os.environ["VI_WATCH_ROOTS"] = str(_TMP / "watch")
(_TMP / "watch").mkdir()

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

SAMPLES = Path(__file__).resolve().parents[2] / "QCD Images"
WATCH = _TMP / "watch"


@pytest.fixture(scope="session")
def client():
    from app.main import app

    with TestClient(app, base_url="http://localhost:8088") as c:
        yield c
    shutil.rmtree(_TMP, ignore_errors=True)


def login(client, username, password):
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return {"x-csrf-token": r.json()["csrf"]}


@pytest.fixture(scope="session")
def admin(client):
    r = client.post("/api/auth/setup", json={"username": "admin", "display_name": "Admin", "password": "correct-horse-1"})
    assert r.status_code == 200, r.text
    return {"x-csrf-token": r.json()["csrf"]}


def drain():
    from app.workers.worker import run_once

    n = 0
    while run_once():
        n += 1
        assert n < 500
    return n
