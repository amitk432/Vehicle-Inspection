"""Vehicle + licence-plate detection (ONNX Runtime, CPU). Fails closed: any inference error raises."""

import hashlib
import logging
import threading
from functools import cache

import numpy as np

from ..core.config import MODELS_DIR

VEHICLE_MODEL = "rf-detr-small-512-coco.onnx"
PLATE_MODEL = "yolo-v9-t-640-license-plates-end2end.onnx"
VEHICLE_LABELS = {"car", "truck", "bus"}
CPU = ["CPUExecutionProvider"]  # CoreML EP crashes on empty plate outputs; CPU keeps parity with Docker.

_errors = threading.local()


class _Trap(logging.Handler):
    """open_image_models logs inference errors and returns []. Turn that into a hard failure."""

    def emit(self, record):
        if record.levelno >= logging.WARNING and "error" in record.getMessage().lower():
            _errors.hit = record.getMessage()


logging.getLogger("open_image_models").addHandler(_Trap())


class ModelUnavailable(RuntimeError):
    pass


def sha256_file(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _path(name):
    p = MODELS_DIR / name
    if not p.is_file():
        raise ModelUnavailable(f"Model file {name} is not installed. Run `make models`.")
    return p


@cache
def _vehicle():
    from open_image_models import create_detector
    from open_image_models.detection.core.coco import COCO_CLASSES

    return create_detector(_path(VEHICLE_MODEL), backend="rf_detr", class_labels=COCO_CLASSES, conf_thresh=0.4, providers=CPU)


@cache
def _plates():
    from open_image_models import create_detector

    return create_detector(_path(PLATE_MODEL), backend="yolo_v9", class_labels=("License Plate",), conf_thresh=0.25, providers=CPU)


def _run(detector, img: np.ndarray):
    _errors.hit = None
    out = detector.predict(img)
    if _errors.hit:
        raise RuntimeError(f"Detector failed: {_errors.hit[:300]}")
    return out


def vehicles(img: np.ndarray) -> list[tuple[list[int], float]]:
    res = _run(_vehicle(), img)
    boxes = [([r.bounding_box.x1, r.bounding_box.y1, r.bounding_box.x2, r.bounding_box.y2], float(r.confidence)) for r in res if r.label in VEHICLE_LABELS]
    return sorted(boxes, key=lambda b: (b[0][2] - b[0][0]) * (b[0][3] - b[0][1]), reverse=True)


def plates(img: np.ndarray) -> list[list[float]]:
    res = _run(_plates(), img)
    return [[r.bounding_box.x1, r.bounding_box.y1, r.bounding_box.x2, r.bounding_box.y2, round(float(r.confidence), 3)] for r in res]


def target_vehicle(img: np.ndarray):
    """The booth vehicle is the largest vehicle box. Others are background and are counted, never analysed."""
    found = vehicles(img)
    if not found:
        return None, None, 0
    box, score = found[0]
    return box, score, len(found) - 1


def overlap_ratio(inner, outer) -> float:
    x1, y1 = max(inner[0], outer[0]), max(inner[1], outer[1])
    x2, y2 = min(inner[2], outer[2]), min(inner[3], outer[3])
    area = max(1, (inner[2] - inner[0]) * (inner[3] - inner[1]))
    return max(0, x2 - x1) * max(0, y2 - y1) / area


def provenance() -> dict:
    return {
        "vehicle": {"file": VEHICLE_MODEL, "sha256": sha256_file(_path(VEHICLE_MODEL)), "runtime": "onnxruntime-cpu"},
        "plates": {"file": PLATE_MODEL, "sha256": sha256_file(_path(PLATE_MODEL)), "runtime": "onnxruntime-cpu"},
    }
