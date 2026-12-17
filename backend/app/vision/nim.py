"""NVIDIA NIM (build.nvidia.com) vision-language calls. Opt-in, per-user key, plate-redacted crops only.

VLM outputs are proposals: they carry no calibrated confidence and always need inspector confirmation.
"""

import base64
import json
import re
from concurrent.futures import ThreadPoolExecutor

import cv2
import httpx
import numpy as np

from ..core.config import NIM_BASE
from ..db.models import FINDING_KINDS, PANELS, SEVERITIES

GRADED = tuple(s for s in SEVERITIES if s != "unrated")  # NIM must grade; "unrated" is for the local detector
MAX_INLINE = 175_000  # NIM rejects inline images above ~180 KB


class NimError(RuntimeError):
    pass


def jpeg_inline(bgr: np.ndarray) -> str:
    return _encode(bgr)[0]


def _encode(bgr: np.ndarray) -> tuple[str, int, int]:
    """Base64 JPEG under the inline limit, with the pixel size actually sent (models answer in those pixels)."""
    img = bgr
    if max(img.shape[:2]) > 1024:
        s = 1024 / max(img.shape[:2])
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    for q in (85, 75, 65, 55, 45):
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, q])
        if ok and len(buf) <= MAX_INLINE:
            return base64.b64encode(buf.tobytes()).decode(), img.shape[1], img.shape[0]
    img = cv2.resize(img, None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA)
    return base64.b64encode(cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 60])[1].tobytes()).decode(), img.shape[1], img.shape[0]


def _norm_box(box, w: int, h: int) -> list[float] | None:
    """Models answer in 0..1, in pixels of the sent image, or (Qwen-style) on a 0..1000 grid."""
    if not (isinstance(box, list) and len(box) == 4 and all(isinstance(v, (int, float)) for v in box)):
        return None
    v = [float(x) for x in box]
    if max(v) <= 1.0:
        sx, sy = 1.0, 1.0
    elif max(v[0], v[2]) <= w * 1.02 and max(v[1], v[3]) <= h * 1.02:
        sx, sy = float(w), float(h)
    elif max(v) <= 1000:
        sx = sy = 1000.0
    else:
        return None
    x1, y1, x2, y2 = (min(1.0, max(0.0, a / s)) for a, s in zip(v, (sx, sy, sx, sy), strict=True))
    x1, x2, y1, y2 = min(x1, x2), max(x1, x2), min(y1, y2), max(y1, y2)
    return [x1, y1, x2, y2] if (x2 - x1) * (y2 - y1) > 0 else None


def _chat(key: str, model: str, prompt: str, images: list[str], max_tokens: int = 900, timeout: float = 120) -> str:
    content = [{"type": "text", "text": prompt}] + [{"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b}"}} for b in images]
    body = {"model": model, "messages": [{"role": "user", "content": content}], "max_tokens": max_tokens, "temperature": 0.1,
            # Reasoning models otherwise spend the whole budget thinking and return empty content.
            "chat_template_kwargs": {"enable_thinking": False}}
    r = _post(key, body, timeout)
    if r.status_code == 400 and "chat_template_kwargs" in r.text:  # model without a thinking switch
        body.pop("chat_template_kwargs")
        r = _post(key, body, timeout)
    if r.status_code in (401, 403):
        raise NimError("NIM rejected the API key.")
    if r.status_code == 429:
        raise NimError("NIM rate limit reached; retry later.")
    if r.status_code >= 400:
        raise NimError(f"NIM error {r.status_code}: {r.text[:200]}")
    choice = r.json()["choices"][0]
    out = choice["message"].get("content") or ""
    if not out.strip() and choice.get("finish_reason") == "length":
        raise NimError(f"{model} used its whole token budget reasoning and returned no answer; pick another model.")
    return out


def _post(key: str, body: dict, timeout: float) -> httpx.Response:
    try:
        return httpx.post(f"{NIM_BASE}/chat/completions", headers={"Authorization": f"Bearer {key}", "Accept": "application/json"}, json=body, timeout=timeout)
    except httpx.HTTPError as e:
        raise NimError(f"NIM unreachable: {type(e).__name__}") from e


def _json(text: str):
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S)
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    body = m.group(1) if m else text[text.find("{") if "{" in text else 0 :]
    try:
        return json.loads(body)
    except json.JSONDecodeError:
        start, end = body.find("{"), body.rfind("}")
        try:
            return json.loads(body[start : end + 1])
        except json.JSONDecodeError as e:
            raise NimError("NIM returned unparseable output.") from e


# Families that never take an image chat request (embedders, guards, classifiers, translators, code models).
_NOT_CHAT = re.compile(r"embed|guard|safety|detector|gliner|clip|translate|calibration|starcoder|decider|parse|rerank")


def vision_models(key: str) -> list[str]:
    """Models on this key that really read images: each must name the colour of a solid red test square.
    The catalogue lists models a key cannot call (404) and text-only ones, so names alone are not trusted."""
    try:
        r = httpx.get(f"{NIM_BASE}/models", headers={"Authorization": f"Bearer {key}"}, timeout=30)
        r.raise_for_status()
    except httpx.HTTPError as e:
        raise NimError(f"Could not list NIM models: {type(e).__name__}") from e
    ids = sorted(x["id"] for x in r.json().get("data", []) if not _NOT_CHAT.search(x["id"]))
    red = np.zeros((64, 64, 3), np.uint8)
    red[:] = (0, 0, 255)
    probe_img = jpeg_inline(red)

    def reads_images(model: str) -> bool:
        try:
            return "red" in _chat(key, model, "What colour fills this image? Answer with one word.", [probe_img], max_tokens=300, timeout=45).lower()
        except NimError:
            return False

    with ThreadPoolExecutor(8) as ex:
        return [mid for mid, ok in zip(ids, ex.map(reads_images, ids), strict=True) if ok]


def test_key(key: str, model: str) -> dict:
    out = _chat(key, model, "Reply with the single word OK.", [], max_tokens=8)
    return {"ok": True, "model": model, "reply": out.strip()[:40]}


def identify(key: str, model: str, crops: list[np.ndarray]) -> dict:
    prompt = (
        "These photos show ONE vehicle from different booth cameras. Licence plates are blurred for privacy. "
        "Identify it. Respond with JSON only: "
        '{"make": str, "model": str, "generation_or_years": str, "body_type": one of ["suv","sedan","hatchback","mpv","pickup","coupe"], '
        '"colour": str, "certainty": one of ["low","medium","high"], "evidence": str}. Use null when unsure; never guess a plate.'
    )
    data = _json(_chat(key, model, prompt, [jpeg_inline(c) for c in crops[:3]]))
    if not isinstance(data, dict):
        raise NimError("NIM identity response was not an object.")
    return data


def damage(key: str, model: str, crop: np.ndarray, camera: str | None) -> list[dict]:
    view = f"Camera position: {camera}. " if camera else ""
    b64, w, h = _encode(crop)
    prompt = (
        f"{view}This is a vehicle photographed in an inspection booth. Licence plates are blurred. "
        "List visible exterior body imperfections only: scratches, dents, paint fade or oxidation, chips, cracks, scuffs, rust, panel misalignment. "
        "Ignore reflections, specular highlights, dirt, water drops, shadows and background objects. If none are clearly visible return an empty list. "
        "Respond with JSON only: {\"findings\": [{\"kind\": one of " + json.dumps(list(FINDING_KINDS)) + ", \"severity\": one of " + json.dumps(list(GRADED))
        + ", \"panel\": one of " + json.dumps(list(PANELS)) + ", \"box\": [x1,y1,x2,y2] in pixels of this " + f"{w}x{h}" + " image, \"note\": short reason}]}"
    )
    data = _json(_chat(key, model, prompt, [b64], max_tokens=1200))
    items = data.get("findings", []) if isinstance(data, dict) else []
    out = []
    for f in items if isinstance(items, list) else []:
        if not isinstance(f, dict) or f.get("kind") not in FINDING_KINDS:
            continue
        box = _norm_box(f.get("box"), w, h)
        out.append({
            "kind": f["kind"],
            "severity": f.get("severity") if f.get("severity") in GRADED else "minor",
            "panel": f.get("panel") if f.get("panel") in PANELS else "unspecified",
            "box_norm": box,
            "note": str(f.get("note") or "")[:300],
        })
    return out


# Second look at one model proposal. Anything but "damage"/"unclear" files it under "filtered" for the inspector.
SCREEN_VERDICTS = ("damage", "reflection", "shadow", "badge_or_decal", "panel_gap_or_design_line", "trim_handle_or_light",
                   "dirt_or_water", "background", "unclear")
KEEP = ("damage", "unclear")


def verify(key: str, model: str, crop: np.ndarray, kind: str) -> dict:
    """crop: plate-redacted context around the proposal with the proposal drawn as a red rectangle."""
    prompt = (
        f"An automatic detector flagged the area inside the red rectangle as possible '{kind}' on a vehicle in an inspection booth "
        "with bright overhead lights. Detectors often confuse reflections, shadows, badges, door handles, panel gaps, body lines and lamps with damage. "
        "Look only inside the rectangle and say what it really is. Respond with JSON only: "
        '{"verdict": one of ' + json.dumps(list(SCREEN_VERDICTS)) + ', "reason": short}. Use "damage" only for a real scratch, dent, chip, crack, scuff, rust or paint fault.'
    )
    data = _json(_chat(key, model, prompt, [jpeg_inline(crop)], max_tokens=300, timeout=60))
    v = data.get("verdict") if isinstance(data, dict) else None
    if v not in SCREEN_VERDICTS:
        raise NimError("NIM returned no usable verdict.")
    return {"verdict": v, "reason": str(data.get("reason") or "")[:300]}
