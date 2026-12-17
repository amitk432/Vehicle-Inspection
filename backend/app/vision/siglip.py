"""SigLIP base/16-224 (Apache-2.0, quantized ONNX) image + text embeddings for zero-shot make/model ranking."""

from functools import cache

import cv2
import numpy as np

from ..core.config import MODELS_DIR
from .detect import ModelUnavailable, sha256_file

FILES = {"vision": "siglip_vision_quantized.onnx", "text": "siglip_text_quantized.onnx", "tokenizer": "siglip_tokenizer.json"}


def _p(key):
    p = MODELS_DIR / FILES[key]
    if not p.is_file():
        raise ModelUnavailable(f"{FILES[key]} is not installed. Run `make models`.")
    return p


@cache
def _sessions():
    import onnxruntime as ort
    from tokenizers import Tokenizer

    cpu = ["CPUExecutionProvider"]
    tok = Tokenizer.from_file(str(_p("tokenizer")))
    tok.enable_padding(length=64, pad_id=1)  # SigLIP pads to 64 with </s>
    tok.enable_truncation(64)
    return ort.InferenceSession(str(_p("vision")), providers=cpu), ort.InferenceSession(str(_p("text")), providers=cpu), tok


def _norm(v: np.ndarray) -> np.ndarray:
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def image_embedding(bgr: np.ndarray) -> np.ndarray:
    vis, _, _ = _sessions()
    x = cv2.resize(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), (224, 224), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255.0
    x = ((x - 0.5) / 0.5).transpose(2, 0, 1)[None]
    return _norm(vis.run(None, {"pixel_values": x})[1][0]).astype(np.float32)


def text_embeddings(texts: list[str]) -> np.ndarray:
    _, txt, tok = _sessions()
    out = []
    for i in range(0, len(texts), 32):
        ids = np.array([e.ids for e in tok.encode_batch([t.lower() for t in texts[i : i + 32]])], dtype=np.int64)  # SigLIP vocab is lowercase
        out.append(txt.run(None, {"input_ids": ids})[1])
    return _norm(np.concatenate(out)).astype(np.float32)


def provenance() -> dict:
    return {k: {"file": f, "sha256": sha256_file(_p(k))} for k, f in FILES.items() if k != "tokenizer"} | {"source": "Xenova/siglip-base-patch16-224 (google/siglip-base-patch16-224, Apache-2.0)"}
