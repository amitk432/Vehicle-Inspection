# Project Test Audit | Vehicle Inspection AI (Studio v2.0)

**Audit Date:** 17 December 2026 · **Target Build:** Studio v2.0 (`backend/` + `frontend/`, post-ADR 0009 modular cleanup)

---

## 1. Application Module Inventory

### Backend (`backend/app/`)
| Module | Responsibility | Key Symbols |
|---|---|---|
| `main.py` | FastAPI lifecycle, security headers, error envelope (`request_id`), `/api/health` | `app`, `headers`, `validation`, `http_error`, `health` |
| `core/config.py` | Runtime env paths, upload caps (40 MB, 500/batch), session TTL (12 h), NIM preferred list | `DATA_DIR`, `MODELS_DIR`, `BLOB_DIR`, `DERIVED_DIR`, `DB_URL`, `ALLOWED_ORIGINS` |
| `core/security.py` | Argon2id password hashing, SHA-256 opaque sessions, CSRF/Origin validation, RBAC, Fernet key sealing | `hash_password`, `verify_password`, `open_session`, `require`, `audit`, `seal`, `unseal`, `user_nim_key` |
| `core/storage.py` | Pillow decode check (`MAX_IMAGE_PIXELS=60M`), SHA-256 atomic write (`0o444`), camera prefix regex, event creation | `inspect_bytes`, `ingest`, `parse_camera`, `safe_name`, `blob_path`, `derived_path` |
| `db/session.py` | SQLite WAL engine (`foreign_keys=ON`, `busy_timeout=30000`), Alembic programmatic upgrade | `engine`, `SessionLocal`, `Base`, `now`, `get_db`, `migrate` |
| `db/models.py` | 13 SQLAlchemy models, roles (`admin`, `inspector`, `operator`, `viewer`), 9 finding kinds, 28 panel codes | `User`, `Session`, `UserSettings`, `Batch`, `Blob`, `Car`, `Image`, `Finding`, `Report`, `Job`, `Connector`, `SourceFile`, `Audit` |
| `api/auth.py` | Bootstrap setup, rate-limited login (6 fails / 600 s), logout, `/me`, password update | `/api/auth/{state,setup,login,logout,me,password}` |
| `api/intake.py` | Chunked batch upload, image list/file serving (`original`/`thumb`/`redacted`), assign/unassign/retry, jobs, connectors | `/api/batches`, `/api/images*`, `/api/jobs`, `/api/connectors*` |
| `api/cars.py` | Car directory/detail, optimistic-lock `PATCH`, car merge, findings, Local/NIM/Screen scans, approval, reports, catalog, COCO export | `/api/cars*`, `/api/findings/{fid}`, `/api/catalog`, `/api/datasets/findings` |
| `api/settings.py` | Profile/theme, Fernet-sealed NIM key + live vision model probe, admin user management | `/api/settings/{profile,nim,nim/test}`, `/api/users*` |
| `api/system.py` | Model inventory/bytes/licenses, runtime capabilities, SQLite-driven dashboard aggregation | `/api/system`, `/api/dashboard` |
| `services/jobs.py` | Idempotent job enqueue, SQLite lease claim (5 min), owner fencing, 3-attempt retry, heartbeat extend | `enqueue`, `claim`, `fence`, `release_for_retry`, `extend` |
| `services/connectors.py` | Read-only folder scanner inside `VI_WATCH_ROOTS`, 3 s file stability ledger, symlink rejection; `rest`/`s3` planned | `check_path`, `scan`, `KINDS` |
| `services/pipeline.py` | End-to-end worker orchestration: image analysis, plate grouping (`>=0.90` / dist<=2), SigLIP suggestions (`>=0.80`), `similar_groups` (`>=0.92`), damage scan, NIM scan & second-look screening | `analyze_image`, `group`, `suggest`, `identify_car`, `damage_scan`, `screen_findings`, `similar_groups`, `nim_scan` |
| `vision/detect.py` | ONNX CPU `rf-detr-small-512-coco.onnx` (vehicle) & `yolo-v9-t-640-license-plates-end2end.onnx` (plates); fail-closed log trap | `target_vehicle`, `plates`, `overlap_ratio`, `provenance` |
| `vision/measure.py` | K-means body paint colour, Laplacian sharpness/clipping/dark/coverage, `fast-plate-ocr`, irreversible pixelate+Gaussian plate redaction | `colour`, `quality`, `read_plate`, `redact`, `edit_distance` |
| `vision/siglip.py` | Quantized SigLIP vision + text embeddings (normalized float32) | `image_embedding`, `text_embeddings`, `provenance` |
| `vision/catalog.py` | 198-row make/model/body/mm-dimensions catalogue + SigLIP zero-shot cosine ranking | `entries`, `rank`, `lookup`, `dims_for` |
| `vision/damage.py` | Evaluation YOLO11m int8 (`damage-yolo11m-neg-int8.onnx`), letterbox 640, NMS 0.45, thresh 0.25 / 0.60 | `detect`, `installed`, `provenance` |
| `vision/nim.py` | NVIDIA NIM REST client, inline JPEG sizing (`<=175 KB`), model probing (red square), identity/damage/second-look JSON parsing | `vision_models`, `test_key`, `identify`, `damage`, `verify` |
| `workers/worker.py` | Single ML worker daemon polling `jobs` and `connectors`, handling `ModelUnavailable`/`NimError` fail-fast | `run_once`, `scan_connectors`, `main` |

### Frontend (`frontend/`)
| Route / Component | Responsibility |
|---|---|
| `app/login/page.tsx` | First-admin setup (`/api/auth/setup`) when `needs_setup=true`; local login (`/api/auth/login`) thereafter |
| `app/(studio)/page.tsx` | Dashboard: operator tile, recent cars, KPI totals, monthly calendar, review inbox, 30-day multi-series charts, defect breakdowns, system capabilities & disk gauge, audit log |
| `app/(studio)/intake/page.tsx` | Drag/drop & picker chunked upload (8 files/chunk) with XHR progress bar, rejected file banners, live batch progress |
| `app/(studio)/review/page.tsx` | Pending approval list, unassigned photo groups (near-plate / SigLIP suggestion vs no suggestion), multi-select bulk assign modal, failed/no-vehicle retry |
| `app/(studio)/cars/page.tsx` | Searchable (`q`), status-filtered (`pending_review`, `amended`, `approved`) vehicle tile grid |
| `app/(studio)/cars/[id]/page.tsx` | Vehicle workspace: identity editor & SigLIP/NIM candidates, body type & mm dimension sliders, `Car3D` viewer, similarity-collapsed photo gallery, `PhotoCarousel`, `FindingReview`, `Annotator`, Local/NIM/AI-check triggers, `MergeModal`, `ApproveModal`, report links |
| `app/(studio)/cars/[id]/report/[version]/page.tsx` | Immutable approved report snapshot view with outcome, findings table, SHA-256 evidence manifest, disclaimer, browser `print()` |
| `app/(studio)/settings/page.tsx` | 6 tabs: `profile`, `nim`, `connectors`, `models`, `users` (admin), `data` (admin COCO export) |
| `components/shell.tsx` | Sticky topbar nav, `ThemeButton`, `QueueBell` modal (`/api/jobs`), `SearchButton` (`Ctrl+K`), `UserMenu`, offline banner |
| `components/car3d.tsx` | Three.js WebGL renderer loading CC0 GLBs (`/models/cars/*.glb`), live paint recolouring, mm scaling, ray-cast finding pins, camera cones, keyboard orbit/zoom |
| `components/annotator.tsx` | Full-res image + SVG canonical-pixel bounding-box drawer + manual coordinate inputs + severity/panel/note form |
| `components/finding-review.tsx` | Zoomed context crop + full-frame preview modal with `←`/`→`/`C`/`R` keyboard shortcuts & screen badges |

---

## 2. Database Entities & Alembic Revisions
- **Migrations (`backend/migrations/versions/`):** `0001_schema_v1` (13 tables), `0002_finding_score` (`findings.score`), `0003_finding_screen` (`findings.screen`, `findings.screen_note`).
- **Tables (13):** `users`, `sessions`, `user_settings`, `connectors`, `batches`, `blobs`, `cars`, `images`, `findings`, `reports`, `jobs`, `source_files`, `audit`.

---

## 3. Existing Test Baseline (Verified 17 Dec 2026)
- **Backend (`backend/tests/`):** 13 pytest tests (`test_platform.py`: 4 tests; `test_inspection.py`: 9 tests) covering auth/CSRF/RBAC, upload validation & blob dedupe, lease fencing, folder connector stability, real ONNX pipeline on `QCD Images`, redaction edge-variance check, incomplete precedence & immutable report amendment, mocked NIM privacy & screening, real `damage-yolo11m` output, dashboard DB reconciliation, and `similar_groups`.
- **Frontend (`frontend/lib/geometry.test.ts`):** 3 Vitest tests covering 3D body dimensions, left/right `-Z`/`+Z` orientation, and panel/camera anchor lookup.
- **Static checks:** `ruff` clean, `eslint` clean, `tsc --noEmit` clean, `next build` clean.

---

## 4. Missing Automation Coverage Identified
1. **Browser E2E / UI Automation:** Zero automated Playwright/Selenium browser tests exist for Studio v2 routes (`/login`, `/`, `/intake`, `/review`, `/cars`, `/cars/[id]`, `/cars/[id]/report/[version]`, `/settings`).
2. **Page Object & Component Object Layer:** None implemented yet; frontend lacked stable `data-testid` attributes on interactive widgets, modals, switches, and overlays.
3. **API Contract & Fuzzing:** No automated OpenAPI schema validation, Schemathesis contract fuzzing, or systematic 4-role RBAC matrix testing across all 30+ endpoints.
4. **Independent CV & Image Oracles:** `test_inspection.py` tests the pipeline using application helpers rather than independent reference math for Laplacian sharpness, near-white/dark clipping, letterbox inverse mapping, IoU, edit distance, and Gaussian/pixelate blur verification.
5. **AI Artifact & Governance Gates:** No automated checks enforcing SHA-256 manifest parity, ONNX tensor signature contracts, AGPL-3.0/CarDD non-commercial production packaging guardrails, or synthetic dataset split leak checks.
6. **Database Migration & Concurrency Tests:** No automated fresh-vs-upgrade test across `0001 -> 0002 -> 0003`, FK constraint enforcement, or concurrent WAL contention suite.
7. **Security, Accessibility, Visual, Responsive, Performance, Reliability:** No Axe-core WCAG scans, viewport checks (`390`–`1920`), Three.js WebGL failure/visual checks, Locust load profiles, Bandit/secret scanning, or chaos tests.
8. **CI/CD & Reporting:** No `.github/workflows/*.yml`, no Allure unified aggregation, no Requirement Traceability Matrix (RTM), and no privacy-sanitized Gmail deployment reporting service.

---

## 5. Remediated Defects & Open Observations (Verified 17 Dec 2026)

| ID | Test Case | Priority | Component | Issue & Resolution |
|---|---|---|---|---|
| `DEF-APP-01` | `TC-AUTH-002` | P0 | `backend/app/api/auth.py` (`setup`) | **Fixed:** Serialized first-admin check-and-insert under `_setup_lock` (`threading.Lock`) so concurrent `POST /api/auth/setup` calls return `200` for one admin and `409` for duplicates. |
| `DEF-APP-02` | `TC-APPR-003` | P0 | `backend/app/api/intake.py`, `backend/app/db/models.py` | **Fixed:** Added `Car.reopen()` and invoked it inside `_assign()` and `unassign()` so late photo additions/reassignments on an `approved` car transition `status -> "amended"` while keeping `v1` reports immutable. |
| `DEF-APP-03` | `TC-SET-001` | P1 | `backend/app/api/cars.py` (`export_dataset`) | **Fixed:** Added `isinstance(f.box, list) and len(f.box) == 4` filter in `export_dataset()` so SQLite JSON `null` values on confirmed unboxed findings never cause `TypeError` HTTP `500`. |
| `DEF-APP-04` | `TC-A11Y-001` | P1 | `frontend/app/(studio)/page.tsx` (`Calendar`) | **Fixed:** Wrapped calendar weekday headers (`role="columnheader"`) and 7-day week groups inside `<div role="row" style={{ display: "contents" }}>`, resolving critical Axe-core `aria-required-children` / `aria-required-parent`. |
| `DEF-APP-05` | `TC-RESP-001` | P2 | `frontend/app/globals.css`, `page.tsx`, `settings/page.tsx`, `review/page.tsx` | **Fixed:** Switched responsive media-query tracks to `minmax(0, 1fr)`, added `.g-settings` / `.g-review`, wrapped `.card-head` / radiogroups, and clamped card widths so `390px` viewports render with zero horizontal overflow. |
| `DEF-APP-06` | `TC-INGEST-001` | P2 | `backend/app/api/intake.py` (`upload`) | **Open (Minor):** DB `images.original_name` strips traversal safely (`FrontRight_02.png`), while `/api/batches` JSON summary still echoes raw `f.filename`. |
| `DEF-APP-07` | Observed | P3 | `frontend/app/globals.css` | **Open (Minor):** `@media print` does not define `.no-print { display: none !important; }` for the report print button. |
| `DEF-APP-08` | Observed | P3 | `backend/app/main.py` | **Open (Minor):** Unauthenticated `/api/health` returns `{"ok": true}` without verifying SQLite connectivity or Alembic head. |
