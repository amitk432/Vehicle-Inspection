# ADR 0009 · Repository cleanup, TripoSR removal, and modular backend layout

Date: 2026-12-17 · Status: Approved by user

## Context
Following the Vehicle Inspection Studio rebuild (ADR 0006), local damage model addition (ADR 0007), and replacement of TripoSR photo meshes with CC0 body-type GLB models in the UI (ADR 0008 Amendment 2 & 3), the workspace accumulated:
- The superseded Phase 0–5 prototype (`apps/`, `packages/`, `services/`, root `migrations/`, `scripts/`, `tests/`, `.venv/`, `data/db/`, `models/manifest.json`) alongside the active Studio codebase (~710 MB).
- Duplicate sample imagery (`data/samples/`, byte-for-byte identical to `QCD Images/`).
- Disabled TripoSR remnants (`backend/third_party/triposr/`, `backend/app/vision/mesh3d.py`, `backend/requirements-3d.txt`, `mesh_car` jobs/endpoints, and 13 MB of cached `.glb` files in `data/studio/derived/meshes/`).
- Ephemeral UI capture and reference artifacts (`screen-capture.webm`, `CODEX_MASTER_PROMPT.md`, `.DS_Store`, caches).
- A flat `backend/app/` package layout and ungrouped report files at the root of `docs/`.

## Decisions
1. **Remove legacy v1 tree.** Delete `apps/`, `packages/`, `services/`, root `migrations/`, legacy `tests/`, root `.venv/`, `requirements.lock`, `vision.lock`, `alembic.ini`, `models/manifest.json`, `models/local/`, `data/db/`, `data/reports/`, and legacy `Makefile` targets. The active application is solely Studio v2 (`backend/` + `frontend/`).
2. **Consolidate sample images and media.** Keep `QCD Images/` (referenced by `docker-compose.yml` and `backend/tests/conftest.py`) and delete the duplicate `data/samples/`. Remove `screen-capture.webm`, `CODEX_MASTER_PROMPT.md`, and OS/cache clutter.
3. **Remove TripoSR code and endpoints.** Remove `backend/third_party/triposr/`, `backend/app/vision/mesh3d.py`, `backend/requirements-3d.txt`, `mesh_car` worker/pipeline handlers, `/api/cars/{cid}/mesh*` routes, the `mesh3d` capability entry, `CarDetail.mesh` on the frontend, and cached `data/studio/derived/meshes/`. The 3D viewer uses CC0 body-type models exclusively (`frontend/public/models/cars/`).
4. **Modularize `backend/app/`.** Organize modules by responsibility:
   - `app/core/`: `config.py`, `security.py`, `storage.py`
   - `app/db/`: `session.py`, `models.py`
   - `app/api/`: `auth.py`, `cars.py`, `intake.py`, `settings.py`, `system.py`
   - `app/services/`: `connectors.py`, `jobs.py`, `pipeline.py`
   - `app/vision/`: `catalog.py`, `damage.py`, `detect.py`, `measure.py`, `nim.py`, `siglip.py`
   - `app/workers/`: `worker.py`, `__main__.py` (`python -m app.workers`)
   - `backend/scripts/fetch_models.py` and `backend/pyproject.toml` (Ruff + Pytest configuration).
5. **Root developer tooling.** Provide Studio-aligned `Makefile` targets (`doctor`, `setup`, `models`, `api`, `worker`, `web`, `dev`, `test`, `lint`, `build`, `up`, `down`, `clean`, plus `studio-*` aliases), `scripts/doctor.py`, `scripts/dev.py`, and `.env.example`.
6. **Organize documentation.** Group `test-results.md`, `dependencies.md`, and `samples.md` under `docs/reports/`, keep `docs/implementation-status.md` and `docs/README.md` at `docs/`, and update `README.md`, `PRD.md`, and engineering/operations specs to match the clean Studio codebase.

## Consequences
- Over 750 MB of unused code, virtualenvs, duplicate samples, and disabled 3D caches are removed while preserving `data/studio/` runtime data, `models/weights/`, and `QCD Images/`.
- Backend imports, `Dockerfile`, `docker-compose.yml`, and tests all target the modular `app.*` package layout.
- If a future phase re-introduces photo-to-3D reconstruction, it should be designed cleanly via a dedicated ADR rather than reviving the removed TripoSR prototype.
