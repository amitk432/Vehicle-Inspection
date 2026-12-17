# Test evidence and verification log

All tests are executed locally on Apple M2 ARM64 (8 GiB unified RAM, macOS 27.3 build 26C62, Python 3.13.5, Node 24.5.0). Isolated temporary databases and directories are used for every test run (`backend/tests/conftest.py`); production/development data in `data/studio/` is never modified by tests.

## Automation Framework Verification · 17 December 2026 (`automation-testing/`)

Executed on Apple M2 ARM64 (8 GiB unified RAM, macOS 27.3 build 26C62, Node 24.5.0, Chrome 159 via Playwright) against isolated ephemeral `VI_DATA_DIR`, `VI_WATCH_ROOTS`, `MockNimServer`, FastAPI `uvicorn`, `app.workers`, and Next.js processes:

| Check | Command | Measured Result | Notes |
|---|---|---|---|
| TypeScript & ESLint | `make qa-lint` | Passed (`0` errors) | Checks `src`, `tests`, `reporting`, `performance` |
| Root App Lint, Unit & Build | `make lint && make test && make build` | Passed (`ruff` clean, `eslint`/`tsc` clean, `13` pytest, `3` Vitest, `8/8` Next build) | Re-verified after `DEF-APP-01`..`DEF-APP-05` fixes |
| Synthetic Golden Gen | `cd automation-testing && npx tsx test_data/scripts/generateGoldenDataset.ts` | Passed (`4` PNG/JPEG fixtures) | Synthetic only; zero client data |
| Full Playwright Suite | `make qa-all` | **66 passed, 0 failed, 0 skipped (100%, 4.4m)** | 41/41 P0, 23/23 P1, 2/2 P2 verified on isolated Chrome 159 + backend + worker stacks |
| OpenAPI Contract Discovery | `TC-API-001` (`reports/api-coverage.json`) | Passed (`46` endpoints discovered) | Zod + Ajv response validation |
| Local Read-API Load Benchmark | `TC-PERF-001` (`reports/performance-metrics.json`) | Passed (0 errors, `/api/health` P95 `2 ms` @ `3653.67 RPS`, `/api/dashboard` P95 `44 ms` @ `196 RPS`, `/api/cars` P95 `13 ms` @ `756.34 RPS`, `/api/system` P95 `11 ms` @ `824.67 RPS`) | M2 dev baseline only; excludes target hardware SLA (`G3`/`G4`) |
| Allure HTML & Unified Report | `make qa-report && make qa-email-preview` | Passed (`GO` software gate) | Generated 10 reports/matrices, Allure HTML (`allure-html`), PNG charts, and `[PASS]` dry-run EML (`deployment_email_preview.eml`) |

---

## Current Studio verification · 17 December 2026 (after modular cleanup & ADR 0009)

Verified after reorganizing `backend/app/` into modular packages (`core/`, `db/`, `api/`, `services/`, `vision/`, `workers/`), removing legacy v1 code, removing TripoSR remnants, and updating build/script tooling:

| Command | Scope | Result |
|---|---|---|
| `make doctor` | Host OS/arch, Python/Node/SQLite versions, ONNX Runtime providers, OpenCV/FastAPI/SQLAlchemy, 9 model weights, 103 `QCD Images` | Passed (`arm64`, 8 GiB, 84 GiB free) |
| `make lint` | `ruff check app tests scripts ../scripts`, `eslint app components lib`, `tsc --noEmit` | Passed (0 errors) |
| `make test` | `pytest -q` (13 real-model & platform tests) + `vitest run` (3 geometry tests) + ESLint + TypeScript | Passed (13 Python + 3 Vitest) |
| `make models` | SHA-256 verification of all 9 local model/config files in `models/weights/` | Passed (9 `ok`) |
| `make build` | Next.js production standalone build (`next build`) | Passed (Next.js 16.4.6 Turbopack, 8/8 static pages + dynamic routes) |

### Automated backend test coverage (`backend/tests/`)

- **`test_platform.py`**
  - `test_setup_once_and_csrf_roles`: One-time admin bootstrap, wrong-password rejection (401), CSRF enforcement (403), foreign `Origin` rejection (403), admin role provisioning, server-side role RBAC enforcement (403 on viewer upload).
  - `test_upload_validation_and_event_identity`: Multipart batch upload, identical SHA-256 content producing distinct image event IDs, truncated/corrupt file rejection without crashing batch, camera prefix parsing (`frontleft`).
  - `test_lease_fencing_and_idempotent_enqueue`: Idempotent `(kind, ref)` job enqueue, lease expiry steal by second worker, stale lease fencing refusal on commit.
  - `test_folder_connector_stable_and_no_duplicates`: Path allowlist enforcement (`VI_WATCH_ROOTS`), stable-file waiting scan, single-ingest guarantee, planned `s3` rejection (422).
- **`test_inspection.py`** (runs real ONNX models on `QCD Images` samples)
  - `test_real_pipeline_groups_by_plate_and_identifies`: Real RF-DETR-S vehicle isolation, YOLOv9-t plate detection, `cct_s_v2_global` OCR grouping (`8095441`, `GE2W3M`), SigLIP identity candidates, catalogue dimensions, paint colour estimate, and model provenance hashes.
  - `test_redacted_variant_blurs_plate`: Verifies `variant=redacted` sharply reduces Laplacian edge variance in detected plate boxes while keeping `variant=original` untouched.
  - `test_review_flow_incomplete_precedence_and_amendment`: Manual finding creation + bounds validation, optimistic lock conflict (409), approval with `coverage_complete=False` producing `outcome="incomplete"` while preserving `damage_found=True`, immutable report v1 snapshot, post-approval identity edit setting `status="amended"` and creating v2 report.
  - `test_nim_key_sealed_and_scan_sends_only_redacted`: Fernet encryption of NIM key (plaintext absent in DB/API responses), mocked NIM network call receiving **only** plate-redacted vehicle crops, default model fallback, NIM proposals blocking approval until reviewed.
  - `test_nim_discovery_picks_best_and_validates_choice`: Model probe selection preferring `qwen/qwen4-35b-a3b` and rejecting invalid model IDs (422).
  - `test_local_damage_model_on_real_photo`: Real `damage-yolo11m-neg-int8.onnx` inference on `FrontLeft-03 (1).jpg` verifying bounded coordinates and deterministic output.
  - `test_local_scan_proposes_and_respects_decisions`: Local damage scan proposals (`severity="unrated"`, raw `score`), chained NIM second-look screening (`screen` verdicts without auto-rejection), approval block on undecided proposals, and non-reproposal of rejected findings on rescan.
  - `test_dashboard_reflects_database`: Verifies `/api/dashboard` aggregates strictly from SQLite tables (`cars`, `images`, `findings_by_origin`, `capabilities`, `activity`).
  - `test_similar_groups_dedupe_then_bursts`: Verifies byte-identical deduplication followed by thumbnail-correlation burst grouping (`>= 0.92`), selecting the sharpest representative.

### Automated frontend test coverage (`frontend/lib/geometry.test.ts`)

- `per-car body geometry` (3 Vitest tests): real catalogue mm-to-metre scaling, vehicle-relative left (`-Z`) vs right (`+Z`) panel anchors, all 6 body type profiles (`suv`, `sedan`, `hatchback`, `mpv`, `pickup`, `coupe`), unknown panel fallback, and booth camera positions.

## Open / manual verification items

- **Selenium E2E suite:** Not yet re-written for Studio v2 routes (previously checked manually via headless Chromium on 15 Dec 2026 in both light and dark themes across `/`, `/cars/[id]`, annotator, `/review`, and `/settings`).
- **Docker Compose runtime smoke:** Rebuild and verify `make up` after the modular `app.workers` / `backend/scripts/fetch_models.py` layout changes when Docker daemon is active.
- **Pilot & Production gates (G1–G4):** Real site multi-camera sequences, labelled ground truth dataset, calibrated per-class precision/recall thresholds, and 30 s end-to-end SLA remain open per [TEST_PLAN.md](../operations/TEST_PLAN.md).

---

## Historical v1 checkpoint summary (12 December 2026)

Prior to the ADR 0006 rebuild, Phases 0–5 of the v1 prototype passed 28 legacy pytest tests, 9 Vitest tests, ESLint, TypeScript, and Next.js build on isolated SQLite fixtures (`0001`–`0005`), plus local sample inventory validation of all 103 JPEGs. Those legacy modules were retired and removed on 17 December 2026 ([ADR 0009](../adr/0009-repo-cleanup-and-modular-structure.md)).
