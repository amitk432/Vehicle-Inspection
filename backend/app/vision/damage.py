"""Local damage detector: YOLO11m fine-tune (dent/scratch/crack/glass/lamp/tyre), ONNX int8, CPU.

Licence: AGPL-3.0 weights, trained partly on CarDD (non-commercial research only). Personal/evaluation use.
Outputs are proposals with the raw (uncalibrated) model score; an inspector confirms or rejects each one.
"""

import hashlib
from functools import cache

import cv2
import numpy as np

from ..core.config import MODELS_DIR
from .detect import ModelUnavailable

FILE = "damage-yolo11m-neg-int8.onnx"
LABELS = ("dent", "scratch", "crack", "glass_shatter", "lamp_broken", "tire_flat")
# Model label -> finding kind. Glass, lamp and tyre have no dedicated kind: "other" + note keeps the label.
KIND = {"dent": "dent", "scratch": "scratch", "crack": "crack"}
THRESHOLD = 0.25  # author: 4 % false alarms on clean cars at 0.25 (0.10 tuned on their own test set)
MIN_BY_CLASS = {"lamp_broken": 0.6, "tire_flat": 0.6}
NMS_IOU = 0.45
SIZE = 640


class DamageModelMissing(ModelUnavailable):
    pass


@cache
def _session():
    import onnxruntime as ort

    path = MODELS_DIR / FILE
    if not path.exists():
        raise DamageModelMissing(f"{FILE} not installed; run `make models`.")
    return ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])


def installed() -> bool:
    return (MODELS_DIR / FILE).is_file()


@cache
def provenance() -> dict:
    return {"file": FILE, "sha256": hashlib.sha256((MODELS_DIR / FILE).read_bytes()).hexdigest(), "licence": "AGPL-3.0", "runtime": "onnxruntime CPU"}


def detect(bgr: np.ndarray) -> list[dict]:
    """Detections in the input image's pixel coordinates: {label, kind, score, box:[x1,y1,x2,y2]}."""
    h, w = bgr.shape[:2]
    s = SIZE / max(h, w)
    nh, nw = round(h * s), round(w * s)
    canvas = np.full((SIZE, SIZE, 3), 114, np.uint8)
    top, left = (SIZE - nh) // 2, (SIZE - nw) // 2
    canvas[top : top + nh, left : left + nw] = cv2.resize(bgr, (nw, nh), interpolation=cv2.INTER_AREA)
    x = cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB).transpose(2, 0, 1)[None].astype(np.float32) / 255
    sess = _session()
    out = sess.run(None, {sess.get_inputs()[0].name: x})[0][0].T  # (8400, 10)
    cls = out[:, 4:].argmax(1)
    score = out[np.arange(len(out)), 4 + cls]
    keep = score >= THRESHOLD
    out, cls, score = out[keep], cls[keep], score[keep]
    boxes = [[float(cx - bw / 2), float(cy - bh / 2), float(bw), float(bh)] for cx, cy, bw, bh in out[:, :4]]
    dets = []
    for i in np.array(cv2.dnn.NMSBoxes(boxes, score.tolist(), THRESHOLD, NMS_IOU)).flatten().tolist() if boxes else []:
        label = LABELS[cls[i]]
        if score[i] < MIN_BY_CLASS.get(label, 0):
            continue
        bx, by, bw, bh = boxes[i]
        x1, y1 = max(0, (bx - left) / s), max(0, (by - top) / s)
        x2, y2 = min(w, (bx + bw - left) / s), min(h, (by + bh - top) / s)
        if x2 - x1 >= 4 and y2 - y1 >= 4:
            dets.append({"label": label, "kind": KIND.get(label, "other"), "score": round(float(score[i]), 3), "box": [int(x1), int(y1), int(x2), int(y2)]})
    return dets
