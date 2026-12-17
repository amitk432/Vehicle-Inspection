# ADR 0006 · Studio rebuild: new backend/frontend, licensed local models, NIM opt-in, Docker

Date: 2026-12-15 · Status: Approved by user · Supersedes the analysis parts of ADR 0005

## Context
The user asked to rebuild the application from scratch, with a new architecture, backend, frontend and Docker. The UI follows the glassy dashboard reference. The user approved three changes:
1. Remove the heuristic "damage analyzer". It produced made-up confidences, against the AGENTS.md rules.
2. Add SigLIP as an approved local model for ranking the make and model.
3. Build one 3D replica per car from a catalogue of approximate dimensions.

Booth facts from `QCD Images`:
- 103 JPEGs at 1920×1080 from four fisheye corner cameras.
- Kuwait plates.
- Filenames name the camera only. They contain no per-car sequence and no defect labels.

## Decisions
- **Layout.** New code lives in `backend/` and `frontend/`. The legacy `apps/`, `packages/`, `services/`, `migrations/` and `tests/` stay untouched and still run with the old `make dev`.
- **Backend.**
  - FastAPI, SQLAlchemy 2 and Alembic on SQLite WAL.
  - Content-addressed immutable blobs, kept separate from per-upload image events.
  - A DB job queue with leases, owner fencing and heartbeats.
  - One worker process does all ML. The API process never loads a model.
- **Local models.** All run on ONNX Runtime CPU. `backend/fetch_models.py` fetches them and checks SHA-256.

  | Model | Role | Licence |
  |---|---|---|
  | RF-DETR-S COCO | booth-vehicle isolation | Apache-2.0 |
  | YOLOv9-t | plate detection | MIT |
  | fast-plate-ocr `cct_s_v2_global` | plate reading | MIT |
  | SigLIP base-patch16-224, quantized (Xenova) | make/model ranking and appearance similarity | Apache-2.0 |

  CoreML is not used: its provider crashed on empty plate outputs, and the library swallowed the error. Detection fails closed instead.
- **Damage detection.**
  - There is no licensed local damage model, so the capability shows as *unavailable* and inspectors mark findings by hand. Manual findings carry no confidence.
  - NIM proposals come in with status `proposed`. They have no score and block approval until an inspector decides on each one.
- **Car grouping.**
  - A plate read with mean character probability of at least 0.9 auto-groups. All other matches are only suggestions: a near plate within edit distance 2, or appearance cosine of at least 0.80.
  - Membership is never inferred from filename or appearance alone.
- **NVIDIA NIM.**
  - Opt-in for each user. The key is entered in Settings, sealed with Fernet (key file `DATA_DIR/.secret_key`, mode 0600) and only a hint is shown. It is never read from `.env`.
  - Only vehicle crops from plate-checked images are sent, with every detected plate pixelated and blurred.
- **3D.** The replica is a procedural Three.js body. It uses catalogue dimensions (or body-type defaults), the body type and the estimated paint colour. Finding pins sit on panel anchors, and their positions are indicative only. There is no photogrammetry.
- **Docker.**
  - `docker-compose.yml` runs three services: api, worker and web. Only web is published, on 127.0.0.1:3088.
  - Model weights are mounted read-only from `models/weights`. They are not baked into the images.
  - The watch folder is mounted read-only.
  - Docker runs CPU-only. The native run remains the main development path on the M2.

## Consequences
- The make/model identity is a weak suggestion: raw SigLIP similarity is about 0.1 and uncalibrated. The UI labels it "suggested" until an inspector confirms it or NIM proposes one.
- Colour is an estimate from k-means, and dimensions are approximate catalogue values.
- Damage detection stays manual until a licensed or locally trained damage model exists. Training it needs reviewed labels, which the studio can export as COCO.
