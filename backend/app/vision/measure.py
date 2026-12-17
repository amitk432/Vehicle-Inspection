"""Measured (not inferred) image properties, plate OCR and plate redaction."""

import re
from functools import cache

import cv2
import numpy as np

OCR_MODEL = "cct_s_v2_global.onnx"
OCR_CONFIG = "cct_s_v2_global_plate_config.yaml"

PALETTE = {
    "White": (236, 236, 236), "Pearl White": (226, 228, 222), "Silver": (178, 182, 186), "Grey": (110, 114, 120),
    "Black": (24, 24, 26), "Red": (170, 30, 36), "Maroon": (100, 24, 32), "Blue": (36, 74, 156), "Navy": (26, 36, 72),
    "Green": (40, 100, 60), "Beige": (200, 184, 150), "Brown": (100, 70, 48), "Orange": (220, 110, 30), "Yellow": (230, 190, 40),
}


def colour(bgr_crop: np.ndarray) -> tuple[str, str]:
    """Estimated paint colour under booth lighting (uncalibrated).

    Tyres, glass and grilles form dark clusters on every car, so a light body is declared when bright
    clusters cover at least a third of the body band; otherwise the dominant cluster wins.
    """
    h, w = bgr_crop.shape[:2]
    band = bgr_crop[int(h * 0.15) : int(h * 0.7), int(w * 0.05) : int(w * 0.95)]
    px = cv2.resize(band, (96, 64)).reshape(-1, 3).astype(np.float32)
    _, lab, cen = cv2.kmeans(px, 4, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0), 3, cv2.KMEANS_PP_CENTERS)
    share = np.bincount(lab.ravel(), minlength=4) / len(lab)
    bright = [i for i in range(4) if cen[i].max() >= 140]
    pick = max(bright, key=lambda i: share[i]) if bright and share[bright].sum() >= 0.33 else int(np.argmax(share))
    b, g, r = (int(v) for v in cen[pick])
    return colour_name((r, g, b)), f"#{r:02x}{g:02x}{b:02x}"


def colour_name(rgb: tuple[int, int, int]) -> str:
    r, g, b = rgb
    if max(rgb) - min(rgb) < 70:  # achromatic under a blue-ish booth cast
        v = max(rgb)
        return "White" if v >= 200 else "Silver" if v >= 140 else "Grey" if v >= 70 else "Black"
    return min(PALETTE, key=lambda k: sum((a - c) ** 2 for a, c in zip(PALETTE[k], rgb, strict=True)))


def quality(img: np.ndarray, box: list[int] | None) -> dict:
    h, w = img.shape[:2]
    roi = img[box[1] : box[3], box[0] : box[2]] if box else img
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    return {
        "sharpness": round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 1),
        "brightness": round(float(gray.mean()), 1),
        "clipped_pct": round(float((gray >= 250).mean() * 100), 2),
        "dark_pct": round(float((gray <= 10).mean() * 100), 2),
        "vehicle_coverage_pct": round(((box[2] - box[0]) * (box[3] - box[1]) / (w * h)) * 100, 1) if box else 0.0,
        "width": w,
        "height": h,
    }


@cache
def _ocr():
    from fast_plate_ocr import LicensePlateRecognizer

    from .detect import _path

    return LicensePlateRecognizer(onnx_model_path=_path(OCR_MODEL), plate_config_path=_path(OCR_CONFIG), providers=["CPUExecutionProvider"])


def read_plate(img: np.ndarray, plate_box) -> tuple[str | None, float | None]:
    """fast-plate-ocr (MIT, cct-s-v2 global, Latin characters only). Returns (text, mean char probability)."""
    x1, y1, x2, y2 = (int(v) for v in plate_box[:4])
    crop = img[max(0, y1) : y2, max(0, x1) : x2]
    if crop.size == 0:
        return None, None
    pred = _ocr().run_one(crop, return_confidence=True)
    text = re.sub(r"[^0-9A-Z]", "", (pred.plate or "").upper())
    prob = round(float(pred.char_probs.mean()), 3) if pred.char_probs is not None and len(pred.char_probs) else None
    return (text, prob) if 4 <= len(text) <= 10 else (None, prob)


def redact(img: np.ndarray, plate_boxes: list) -> np.ndarray:
    """Irreversibly pixelate + blur plate regions (with margin) on a copy. Never applied to originals."""
    out = img.copy()
    h, w = out.shape[:2]
    for b in plate_boxes:
        x1, y1, x2, y2 = (int(v) for v in b[:4])
        mx, my = int((x2 - x1) * 0.2) + 4, int((y2 - y1) * 0.3) + 4
        x1, y1, x2, y2 = max(0, x1 - mx), max(0, y1 - my), min(w, x2 + mx), min(h, y2 + my)
        roi = out[y1:y2, x1:x2]
        if roi.size:
            small = cv2.resize(roi, (max(1, roi.shape[1] // 16), max(1, roi.shape[0] // 16)), interpolation=cv2.INTER_AREA)
            out[y1:y2, x1:x2] = cv2.GaussianBlur(cv2.resize(small, (roi.shape[1], roi.shape[0]), interpolation=cv2.INTER_NEAREST), (31, 31), 0)
    return out


def edit_distance(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]
