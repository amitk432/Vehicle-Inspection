# Vehicle Inspection AI (Studio v2.0)

Private, on-premise, AI-assisted exterior vehicle inspection studio for automotive service centres. Designed to run locally on Apple Silicon (M2 8 GiB) or in CPU-only Docker containers, combining local ONNX vision models, optional plate-redacted NVIDIA NIM vision analysis, an interactive 3D body-type viewer, and mandatory human inspector approval before issuing immutable reports.

[Documentation Index](docs/README.md) · [PRD v2.0](docs/product/PRD.md) · [Architecture](docs/engineering/ARCHITECTURE.md) · [Implementation Status](docs/implementation-status.md) · [Test Results](docs/reports/test-results.md) · [Live QA Reports Hub](https://amitk432.github.io/Vehicle-Inspection/) ([Custom](https://amitk432.github.io/Vehicle-Inspection/custom/) · [Allure](https://amitk432.github.io/Vehicle-Inspection/allure/))

---

## Key Features

- **Evidence-First Ingestion:** Chunked drag-and-drop bulk upload (`/intake`) and read-only watch-folder connectors (`/settings?tab=connectors`) with 3-second file stability checks. Originals are SHA-256 content-addressed and stored immutably (`0o444`), separate from individual capture events.
- **Local ONNX Vision Pipeline (Single AI Worker):**
  - Foreground booth vehicle isolation (**RF-DETR-S**, Apache-2.0) — ignores parked/background vehicles.
  - Licence plate detection (**YOLOv9-t**) and irreversible plate pixelation + Gaussian blur (`variant=redacted`).
  - Plate OCR (**fast-plate-ocr `cct_s_v2_global`**, MIT) — auto-groups high-confidence plates (`>= 0.90` mean char prob) and flags fuzzy/near-miss matches as suggestions.
  - Zero-shot make/model ranking & similarity suggestions (**SigLIP base-patch16-224**, Apache-2.0) against a 198-vehicle dimension catalogue, plus OpenCV paint colour and image quality metrics.
  - Evaluation local damage proposals (**YOLO11m int8**, AGPL-3.0 / CarDD non-commercial — personal/evaluation use only).
  - Burst & duplicate view deduplication (`similar_groups`) so identical and near-identical same-camera frames are analysed once at sharpest quality while keeping all uploads stored.
- **Opt-In NVIDIA NIM Vision & Second-Look Screening:** Per-user API keys stored Fernet-encrypted in SQLite (never `.env`). Probes live vision models on your key and sends **only** plate-blurred vehicle crops (`plates_checked` enforced). Supports automatic second-look screening to separate booth reflections, shadows, badges, and seams from real damage.
- **Interactive 3D & Full-Res Inspection Workspace:** Frosted-glass dark/light UI featuring CC0 generic 3D body models (`suv`, `sedan`, `hatchback`, `mpv`, `pickup`, `coupe`) painted and scaled to car dimensions, ray-cast finding pins, photo carousel, keyboard-driven pop-up reviewer (`←`, `→`, `C`, `R`), and full-resolution SVG box annotation.
- **Mandatory Human Approval & Immutable Reports:** Optimistic concurrency (`version`), mandatory audit reasons, server-enforced `incomplete` precedence (preserving `damage_found` flags), versioned immutable report snapshots (`/cars/[id]/report/[version]`), amendment workflow, and admin **COCO JSON** export for training clean local models.

---

## Project Structure

```text
VehicleInspectionAI/
├── backend/                     # FastAPI API + AI worker + Vision + Alembic + Tests
│   ├── app/
│   │   ├── main.py              # FastAPI entrypoint (no ML loaded in API process)
│   │   ├── core/                # config.py, security.py (Argon2id/CSRF/Fernet), storage.py
│   │   ├── db/                  # session.py (SQLite WAL + Alembic), models.py
│   │   ├── api/                 # auth, cars, intake, settings, system routers
│   │   ├── services/            # connectors.py, jobs.py (lease queue), pipeline.py
│   │   ├── vision/              # detect, siglip, catalog, measure, damage, nim
│   │   └── workers/             # Single ML worker (`python -m app.workers`)
│   ├── migrations/              # Alembic revisions (0001–0003)
│   ├── scripts/fetch_models.py  # SHA-256 verified model downloader
│   ├── tests/                   # Isolated pytest + HTTPX + real ONNX test suite
│   ├── pyproject.toml           # Ruff & Pytest configuration
│   ├── requirements.txt         # Runtime dependencies
│   ├── requirements-dev.txt     # Test & lint dependencies (pytest, ruff)
│   └── Dockerfile
├── frontend/                    # Next.js 16 + React 19 + TypeScript + Three.js
│   ├── app/                     # App Router pages (/, /login, /cars, /intake, /review, /settings)
│   ├── components/              # Car3D viewer, Annotator, FindingReview, PhotoCarousel, Shell, Charts
│   ├── lib/                     # API client, geometry anchors, formatters, TypeScript types
│   ├── public/models/cars/      # CC0 1.0 generic body-type GLB models + LICENSE.md
│   └── Dockerfile
├── scripts/
│   ├── doctor.py                # Native environment, provider & model diagnostics
│   └── dev.py                   # Multi-process local launcher (`make dev`)
├── models/weights/              # Downloaded SHA-256 verified ONNX weights (gitignored)
├── QCD Images/                  # Sample booth JPEG fixtures (read-only watch/test source, gitignored)
├── data/studio/                 # Runtime SQLite WAL DB, immutable blobs, derived images (gitignored)
├── docs/                        # Product, engineering, vision, operations specs, ADRs & reports
├── docker-compose.yml           # CPU-only multi-service orchestration (api, worker, web)
├── Makefile                     # Unified developer & Docker targets
└── .env.example                 # Optional local environment variable overrides
```

---

## Prerequisites & Quickstart

### Requirements
- **Native macOS (Apple Silicon M2+):** Python `3.13.5` (`.python-version`), Node `24.5.0` (`.nvmrc`), Xcode Command Line Tools.
- **Containerized (optional):** Docker Engine / Docker Desktop with Compose v2.

### 1. Native Development Setup (Recommended on Mac)

```sh
make doctor      # Check OS, ARM64, RAM, disk, Python/Node, and model status
make setup       # Create backend/.venv, install Python deps, and run frontend npm ci
make models      # Download & SHA-256 verify all 9 local ONNX/config files into models/weights/
make dev         # Start API (:8088), AI worker, and Next.js UI (:3088); Ctrl+C stops all
```

Or run the three processes in separate terminals:
```sh
make api         # Terminal 1: FastAPI on http://127.0.0.1:8088
make worker      # Terminal 2: Single AI worker (`python -m app.workers`)
make web         # Terminal 3: Next.js UI on http://127.0.0.1:3088
```

Open **`http://127.0.0.1:3088`**. On first launch with an empty database, `/login` prompts you to create the initial **admin** account (minimum 10-character password).

### 2. Docker Compose (CPU-Only)

```sh
make models      # Weights are mounted read-only into containers (not baked into images)
make up          # Builds and starts api, worker, and web -> http://127.0.0.1:3088
make down        # Stops containers
```

Override storage or watch directory paths if needed:
```sh
VI_DATA=./data/studio WATCH_DIR="./QCD Images" make up
```

---

## Local AI Models & Licensing

`backend/scripts/fetch_models.py` downloads and verifies the SHA-256 digest of every local artifact before saving it to `models/weights/`:

| Model File(s) | Role | Licence & Notes |
|---|---|---|
| `rf-detr-small-512-coco.onnx` | Booth vehicle detection | Apache-2.0 (`open-image-models`) |
| `yolo-v9-t-640-license-plates-end2end.onnx` | Plate detection for blur & OCR | MIT package (`open-image-models`) |
| `cct_s_v2_global.onnx` + YAML | Plate text OCR (`fast-plate-ocr`) | MIT (`ankandrew/cnn-ocr-lp`) |
| `siglip_vision_quantized.onnx` + `siglip_text_quantized.onnx` + tokenizer/preprocessor | Make/model ranking & similarity | Apache-2.0 (`Xenova/siglip-base-patch16-224`) |
| `damage-yolo11m-neg-int8.onnx` | Local damage proposals (6 classes) | **AGPL-3.0** weights, CarDD non-commercial training data (**personal/evaluation use only**; see [ADR 0007](docs/adr/0007-local-damage-model-and-nim-discovery.md)) |

> **Important:** The local damage model has no paint-fade class and produces reflection false positives under bright booth lighting. Treat all AI detections as proposals pending human review. Export confirmed findings from **Settings → Data** (`GET /api/datasets/findings`) to train a clean Apache-2.0 RF-DETR model on authorized data.

---

## Configuration & Security

- Copy `.env.example` to `.env` only if overriding paths or ports (`VI_DATA_DIR`, `VI_MODELS_DIR`, `VI_WATCH_ROOTS`, `VI_ALLOWED_ORIGINS`, `VI_SECURE_COOKIES`, `VI_SCAN_SECONDS`, `VI_API_URL`).
- **NVIDIA NIM Keys:** Enter your `build.nvidia.com` API key inside **Settings → NVIDIA NIM** (never in `.env`). Keys are encrypted with Fernet using `data/studio/.secret_key` (`0600`), masked in UI responses, and only plate-blurred vehicle crops are ever sent.
- **Session & CSRF Protection:** Next.js proxies `/api/*` to FastAPI on the same origin; mutations verify both `x-csrf-token` and `Origin` allowlist. Passwords use Argon2id; image and report endpoints set private cache headers.

---

## Testing, Linting & Building

```sh
make test        # Run backend pytest (real ONNX + HTTPX), ESLint, TypeScript check, and Vitest
make lint        # Run Ruff (backend + scripts), ESLint, and tsc --noEmit
make build       # Build production Next.js standalone bundle
make clean       # Remove .DS_Store, __pycache__, .pytest_cache, .ruff_cache, tsconfig.tsbuildinfo
```

*(Legacy `make studio-*` aliases remain supported in the `Makefile`.)*

---

## Documentation

| Area | Key Documents |
|---|---|
| **Product** | [PRD (v2.0)](docs/product/PRD.md) · [Decisions Register](docs/product/DECISIONS.md) · [Roadmap](docs/product/ROADMAP.md) · [UI/UX Spec](docs/product/UI_UX_SPECIFICATION.md) |
| **Engineering** | [Architecture](docs/engineering/ARCHITECTURE.md) · [API Spec](docs/engineering/API_SPECIFICATION.md) · [Database Schema](docs/engineering/DATABASE_SCHEMA.md) · [Security](docs/engineering/SECURITY.md) |
| **Vision & AI** | [AI Engine](docs/vision/AI_ENGINE.md) · [Image Processing](docs/vision/IMAGE_PROCESSING.md) · [Dataset Strategy](docs/vision/DATASET_STRATEGY.md) · [Model Evaluation](docs/vision/MODEL_EVALUATION.md) |
| **Operations** | [macOS Setup](docs/operations/MACOS_SETUP.md) · [Deployment](docs/operations/DEPLOYMENT.md) · [Test Plan](docs/operations/TEST_PLAN.md) |
| **ADRs & Reports** | [ADRs 0001–0009](docs/adr/) · [Implementation Status](docs/implementation-status.md) · [Test Results](docs/reports/test-results.md) · [Dependencies](docs/reports/dependencies.md) · [Samples](docs/reports/samples.md) |
