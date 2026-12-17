# Installed dependency & model inventory

Generated from the active Studio environment (`backend/.venv`, `frontend/package.json` + `frontend/package-lock.json`, `models/weights`, and `frontend/public/models/cars/LICENSE.md`). Declared metadata only; review transitive licenses before commercial distribution.

## Backend Python dependencies (`backend/requirements.txt` & `requirements-dev.txt`)

| Package | Version | Role | License |
|---|---|---|---|
| `fastapi` | 0.168.1 | REST API framework | MIT |
| `uvicorn` | 0.57.0 | ASGI server | BSD-3-Clause |
| `pydantic` | 2.14.4 | Request/response validation | MIT |
| `SQLAlchemy` | 2.1.10 | ORM and SQLite WAL persistence | MIT |
| `alembic` | 1.20.1 | Database schema migrations | MIT |
| `argon2-cffi` | 25.1.0 | Argon2id password hashing | MIT |
| `cryptography` | 51.0.1 | Fernet sealing for NIM API keys | Apache-2.0 OR BSD-3-Clause |
| `httpx` | 0.29.0 | NVIDIA NIM API client & ASGI testing | BSD-3-Clause |
| `python-multipart` | 0.0.34 | Multipart batch image uploads | Apache-2.0 |
| `pillow` | 13.0.0 | Image decode/validation | MIT-CMU |
| `opencv-python-headless` | 5.1.0.95 | Image resize, Laplacian sharpness, colour, redaction, NMS | Apache-2.0 |
| `numpy` | 2.5.5 | Tensor and vector math | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 |
| `onnxruntime` | 1.32.0 | Local CPU ONNX inference | MIT |
| `open-image-models` | 0.6.0 | RF-DETR-S vehicle & YOLOv9-t plate wrappers | MIT |
| `fast-plate-ocr` | 1.1.0 | `cct_s_v2_global` plate OCR | MIT |
| `tokenizers` | 0.23.3 | SigLIP text tokenization | Apache-2.0 |
| `pytest` (dev) | 9.2.0 | Backend test runner | MIT |
| `ruff` (dev) | 0.17.7 | Python linter & import check | MIT |

## Frontend JavaScript dependencies (`frontend/package.json`)

| Package | Version | Scope | License |
|---|---|---|---|
| `next` | 16.4.6 | App Router UI & API proxy | MIT |
| `react` | 19.3.1 | UI runtime | MIT |
| `react-dom` | 19.3.1 | DOM renderer | MIT |
| `three` | 0.187.0 | 3D vehicle body & pin viewer | MIT |
| `typescript` | 5.9.3 | devDependency | Apache-2.0 |
| `eslint` | 9.39.2 | devDependency | MIT |
| `typescript-eslint` | 8.50.0 | devDependency | MIT |
| `vitest` | 2.1.9 | devDependency | MIT |
| `@types/node` | 24.10.4 | devDependency | MIT |
| `@types/react` | 19.3.0 | devDependency | MIT |
| `@types/react-dom` | 19.3.0 | devDependency | MIT |
| `@types/three` | 0.187.0 | devDependency | MIT |

## Local AI weights (`models/weights/`, verified by `backend/scripts/fetch_models.py`)

| File | Task | License & provenance |
|---|---|---|
| `rf-detr-small-512-coco.onnx` | Booth foreground vehicle isolation | Apache-2.0 (`open-image-models` assets) |
| `yolo-v9-t-640-license-plates-end2end.onnx` | Licence plate detection (blurring & OCR crop) | MIT package (`open-image-models`); verify weights terms before commercial use |
| `cct_s_v2_global.onnx` + `cct_s_v2_global_plate_config.yaml` | Plate OCR for grouping | MIT (`fast-plate-ocr` / `ankandrew/cnn-ocr-lp`) |
| `siglip_vision_quantized.onnx` + `siglip_text_quantized.onnx` + `siglip_tokenizer.json` + `siglip_preprocessor.json` | Zero-shot make/model ranking & similarity | Apache-2.0 (`Xenova/siglip-base-patch16-224`) |
| `damage-yolo11m-neg-int8.onnx` | Local damage proposals (dent, scratch, crack, glass, lamp, tyre) | **AGPL-3.0 weights** trained partly on **CarDD** (non-commercial research only); personal/evaluation use only (see [ADR 0007](../adr/0007-local-damage-model-and-nim-discovery.md)) |

## 3D body models (`frontend/public/models/cars/`)

Six generic vehicle body-type GLBs (`suv.glb`, `sedan.glb`, `hatchback.glb`, `mpv.glb`, `pickup.glb`, `coupe.glb`) sourced from mint.gg under **CC0 1.0 Universal** (public domain). Full SHA-256 digests and source URLs are recorded in [LICENSE.md](../../frontend/public/models/cars/LICENSE.md).
