"""Evidence intake: validate, hash, store original bytes immutably, record a distinct image event, enqueue analysis."""

import hashlib
import io
import os
import re
import tempfile
from pathlib import Path

from fastapi import HTTPException
from PIL import Image as PILImage
from sqlalchemy.orm import Session as Db

from ..db import models as m
from ..services import jobs
from .config import BLOB_DIR, DERIVED_DIR, MAX_UPLOAD_BYTES

PILImage.MAX_IMAGE_PIXELS = 60_000_000
FORMATS = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
_CAMERA = re.compile(r"^(front[-_ ]?left|front[-_ ]?right|rear[-_ ]?left|rear[-_ ]?right|front|rear|left|right|top|under)(?=[-_ .(0-9])", re.I)


def blob_path(sha: str) -> Path:
    return BLOB_DIR / sha[:2] / f"{sha}.bin"


def derived_path(image_id: str, kind: str) -> Path:
    return DERIVED_DIR / image_id[:2] / f"{image_id}.{kind}.jpg"


def parse_camera(name: str) -> str | None:
    hit = _CAMERA.match(Path(name).name)
    return re.sub(r"[-_ ]", "", hit.group(1)).lower() if hit else None


def safe_name(name: str) -> str:
    return re.sub(r"[^\w.() -]", "_", Path(name or "upload").name)[:200] or "upload"


def _atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)
    os.chmod(path, 0o444)


def inspect_bytes(data: bytes) -> tuple[str, int, int]:
    """Decode fully; reject partial, corrupt or unsupported files."""
    if not data:
        raise HTTPException(422, "Empty file.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File exceeds 40 MB.")
    try:
        with PILImage.open(io.BytesIO(data)) as im:
            fmt = im.format
            im.load()  # truncated JPEGs raise here
            w, h = im.size
    except Exception as e:  # noqa: BLE001 - any decoder failure is a rejection
        raise HTTPException(422, "Not a readable JPEG, PNG or WebP image.") from e
    if fmt not in FORMATS:
        raise HTTPException(422, f"Unsupported format {fmt}.")
    return FORMATS[fmt], w, h


def ingest(db: Db, batch: m.Batch, name: str, data: bytes) -> m.Image:
    mime, w, h = inspect_bytes(data)
    sha = hashlib.sha256(data).hexdigest()
    if not db.get(m.Blob, sha):
        p = blob_path(sha)
        if not p.exists():
            _atomic_write(p, data)
        db.add(m.Blob(sha256=sha, size=len(data), mime=mime, width=w, height=h))
        db.flush()
    img = m.Image(batch_id=batch.id, sha256=sha, original_name=safe_name(name), camera=parse_camera(name))
    db.add(img)
    db.flush()
    jobs.enqueue(db, "analyze_image", img.id)
    return img
