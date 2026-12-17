"""Download the approved local model files into VI_MODELS_DIR and verify their SHA-256.

Usage: python -m scripts.fetch_models   (stdlib only; existing files with the right hash are skipped)
A hash mismatch deletes the download and exits non-zero: nothing unverified is ever loaded.
"""
import hashlib
import os
import sys
import urllib.request
from pathlib import Path

OIM = "https://github.com/ankandrew/open-image-models/releases/download/assets"
OCR = "https://github.com/ankandrew/cnn-ocr-lp/releases/download/arg-plates"
SIGLIP = "https://huggingface.co/Xenova/siglip-base-patch16-224/resolve/4649052661e53c7000355844105f8a1792088239"

# name: (url, sha256, licence)
MODELS = {
    "rf-detr-small-512-coco.onnx": (f"{OIM}/rf-detr-small-512-coco.onnx", "674fb2fe151f49f569de3f3e91f512cb2b8159ad37c65223334a5cc3dc40febd", "Apache-2.0"),
    "yolo-v9-t-640-license-plates-end2end.onnx": (f"{OIM}/yolo-v9-t-640-license-plates-end2end.onnx", "c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076", "MIT"),
    "cct_s_v2_global.onnx": (f"{OCR}/cct_s_v2_global.onnx", "384bbbd2cea3ef54761d3df70822ef3a349ee1a112aeafddbe0e3ba06bc6e47b", "MIT"),
    "cct_s_v2_global_plate_config.yaml": (f"{OCR}/cct_s_v2_global_plate_config.yaml", "0335c74a305173bb6f393efed0fde03cadeaa0b649ed8e19f431016d8232d0a6", "MIT"),
    "siglip_vision_quantized.onnx": (f"{SIGLIP}/onnx/vision_model_quantized.onnx", "ef14a954f3d57e1806666432bd9785004c1dc27100aa260eee0cb0f10a5de058", "Apache-2.0"),
    "siglip_text_quantized.onnx": (f"{SIGLIP}/onnx/text_model_quantized.onnx", "ad0329b1f35acc66d8953ff2559ce358da8eb0a7011794cf951523d63a4dbce2", "Apache-2.0"),
    "siglip_tokenizer.json": (f"{SIGLIP}/tokenizer.json", "4a17c975210be5ab4c36b47d8dae4eefb866dbfb1e676e394aad85dc30a3ae08", "Apache-2.0"),
    # AGPL-3.0 weights, CarDD (non-commercial) training data: personal/evaluation use. See ADR 0007.
    "damage-yolo11m-neg-int8.onnx": ("https://huggingface.co/sosa123454321/cekicin-damage-yolo11m-neg-onnx/resolve/ee27c2556a5c873ce2ff959eb7e491bad60c23a8/model_quant.onnx",
                                     "8ce4fd14a2bdfde54dda0aab3ebc1f8b58e23ce1f5d6429337e4675338b4e75c", "AGPL-3.0"),
    "siglip_preprocessor.json": (f"{SIGLIP}/preprocessor_config.json", "21ee046a8a52a65e5f9c177bf840bfb39ea66c9c54cf2760630efd58e0a3ec80", "Apache-2.0"),
    # TripoSR (ADR 0008) weights were removed on 2026-12-15 to free disk; the UI uses CC0 body models instead.
}


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    out = Path(os.environ.get("VI_MODELS_DIR", Path(__file__).resolve().parents[2] / "models" / "weights"))
    out.mkdir(parents=True, exist_ok=True)
    bad = 0
    for name, (url, digest, licence) in MODELS.items():
        dest = out / name
        if dest.exists() and sha256(dest) == digest:
            print(f"ok      {name}")
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        print(f"fetch   {name} ({licence})", flush=True)
        urllib.request.urlretrieve(url, tmp)
        if sha256(tmp) != digest:
            tmp.unlink()
            print(f"MISMATCH {name}: download discarded", file=sys.stderr)
            bad += 1
            continue
        tmp.replace(dest)
        print(f"ok      {name}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
