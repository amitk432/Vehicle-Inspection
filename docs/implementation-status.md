# Implementation status · 17 December 2026

Studio v2.0 is the active application (`backend/` + `frontend/`), modularized and cleaned up per [ADR 0009](adr/0009-repo-cleanup-and-modular-structure.md). All legacy v1 prototype folders (`apps/`, `packages/`, `services/`, `migrations/`, `tests/`, `.venv/`, `data/db/`) and duplicate/disabled assets (`data/samples/`, `screen-capture.webm`, TripoSR remnants) have been removed. No Git repository exists in this checkout, so no commit ID is available. [ADR index](adr/) · [Dependency report](reports/dependencies.md) · [Sample inventory](reports/samples.md) · [Test evidence](reports/test-results.md).

## Foundation scope and traceability

- Phase 0, FR05/07/08, partial T06/T10. Read all baseline documents, checked host, added environment pins, lockfiles, doctor, private data exclusions, and measured all 103 local JPEGs. See samples.md for deviations. No import or vehicle grouping.
- Phase 1, FR01/26, T01. SQLAlchemy and Alembic revision 0001, local WAL with foreign keys, seeded site and four roles, first-admin CLI, Argon2id, session expiry/revocation, request IDs, origin and CSRF validation, throttling, audit records and admin-only site directory. Role assignment beyond first admin, account lifecycle/reset and restricted audit UI remain for administration work.
- FR25, partial T11. Authenticated task list reports unavailable and not_run. No approved weights. REFERENCES.md lists OpenCV Zoo as Apache-2.0 at repository level. NanoDet and YOLOX remain generic candidates only. Artifact rights, dataset provenance, hash, backend and evaluation all pending. No CarDD, downloads, training or inference.
- FR27, partial T26. Next.js shell, local SVG, theme preference, responsive navigation, session checks, account directory and offline/error handling. Only implemented routes are linked. No service worker or persistent private cache. Browser UX, keyboard, contrast, screen sizes, installability and PWA acceptance remain open.
- FR28, partial T27. Generated FastAPI OpenAPI and typed TS requests. No report tokens or external integrations.

## Foundation verification

Apple M2 ARM64, 8 GiB, macOS 27.2.1 (26B131), Xcode developer tools, Python 3.13.5, SQLite 3.54.1, Node 24.5.0, npm 11.5.1. Disk available 34 GiB initially and 32 GiB after setup/build, close to the proposed 30 GiB reserve. Swap sysctl denied. Preserve reserve before adding models. No ONNX Runtime, PyTorch or local ONNX weights.

This checkout has dependencies and a migrated database. First administrator initialized. Run `make dev` in a loopback-enabled terminal. See README for clean setup. Verify browser sign-in, themes, navigation, logout and proxy cookie handling before closing Phase 1. Sandbox denies binding localhost. Selenium and ChromeDriver missing. Registry access blocked, clean online install, dependency advisory scan and license sign-off pending.


## Phase 2 · Manual intake

- FR02/05/07/08/26/27. Alembic 0002, schema_v2, manual intake service, storage, API routes, generated client, operator grants, gallery, mapping and grouping. See [development decisions](adr/0002-manual-evidence.md). Native quality process added to make dev.
- T02 partial. All 103 available JPEGs exercised through isolated HTTP uploads and worker, with 101 unique blobs. Exact WebP fixture unavailable. T03 format, validation and mixed item tests. T06 numeric order, gaps and mapping. T10 local near-white match, OpenCV and calibration pending. T28 partial lease replacement and stale commit rejection.
- Local DB integrity ok, zero development capture assets and one administrator without operator access. Explicit grant in Accounts required for upload. Disk about 31 GiB free. CLI login bootstrap verified. Browser host unavailable and port binding denied. No server was launched by the Phase 2 tests. No screenshots or Selenium acceptance.
- Remaining Phase 2 work includes browser acceptance, reviewed OpenCV installation and parity, reference WebP comparison, optional capture-time overrides, expanded MIME parser and decoder isolation. Batch list shows the latest 25 own batches. Full history, inspector assignments, operational queue controls and inspection sessions remain future work.


## Phase 3 · Simulated capture

- FR03/07/22, T04–05/T28. New replay writer, polling scanner, source ledger, stable-file verification, content generation tracking and durable quality recovery. The scanner works only on an isolated simulated source. See [ADR 0003](adr/0003-replay-and-sessions.md).
- FR06/17/26, T08–09. Single active lane constraint per mode, explicit start, assignment, idle warning, late-frame handling, finish, split, merge, cancellation and version checks. Every accepted change requires an audit reason. All outcomes remain pending human review.
- FR21/27/28, partial T22/T26. Capture page, scoped SSE with reconnect, polling, actual quality and source counts, generated client, protected job status and retry. No production KPIs or live source.
- Organization. Moved 17 baseline specifications to [four indexed folders](README.md). Root setup, rules and master prompt retained. The private database, first-admin file and source samples remain in place.
- Local rollout. API and quality worker held the development database at 0002. No process was terminated or active database migrated. Verified 0003 twice against a temporary SQLite backup, plus a fresh and populated fixture. Stop the previous server before running make dev. Free space fell below the existing 30 GiB minimum. Intake requires additional disk space. The reserve is unchanged.
- Open. Native event notification support, true foreground/exit evidence (T07), network share tests, browser verification, and later review/model invalidation remain pending. Phase 4 starts with an approved, licensed generic model and real CPU measurements. No weights were downloaded or models trained.

Phase 3 verification included 22 Python tests and 7 frontend tests passed, plus lint, typecheck and build. See [test results](reports/test-results.md) for commands, coverage and blocked checks.

## Phase 4 · In progress

- FR09, partial T11. Human target bounds, profile validation, camera-zone guidance, pinned configurations and server-side crop containment. No approved vehicle weights or ONNX Runtime. Automated vehicle selection, parked-vehicle exclusion, provider benchmarks and T11 acceptance remain blocked.
- FR10, partial T12. Audited plate or temporary ID, unknown attributes, manual corrections and inspector-triggered experimental Tesseract. Background exclusion depends on correct human selection. Real plate evaluation remains open.
- FR15/16/26/27, partial T16/T26. GSAP transitions throughout the shell, Three.js viewer, role controls, evidence-linked human points for scratch, dent, chip and scuff with withdrawal history. No automated damage predictions. Full panel annotation, coverage, review approval and exports remain Phase 5.
- Implementation files include apps/web/app/vehicle, review-desk.tsx, motion.ts, page.tsx, style.css, apps/api/vehicle.py, imports.py, packages/domain/review.py, schema_v4.py, migration 0004, services/ingestion, services/worker/ocr.py, services/vision/provider.py, models/manifest.json and regenerated contracts. See [ADR 0004](adr/0004-reference-car-and-crop-ocr.md) and [verification](reports/test-results.md).
- Next work requires an authorized vehicle checkpoint and runtime, camera calibration and labelled test evidence. Verify the browser on the native host. The active 0002 database needs a coordinated restart via make dev. Free more than the 30 GiB reserve before new intake.

## Phase 5 · Glassy Studio, Bulk Imperfection Scan, 3D Replicas & NVIDIA NIM (15 December 2026)

- **UI/UX:** Implemented the Glassy Dashboard v57 frosted-glass design across the web shell (`apps/web/app/page.tsx`, `style.css`, `motion.ts`, `dashboard-view.tsx`, `settings-panel.tsx`), with `System` / `Dark` / `Light` theme switching, glass blur/tint/accent sliders, floating top pill navigation, left icon rail, and GSAP blur-to-sharp transitions.
- **Dashboard & Connectors:** Added `GET /api/v1/dashboard/summary` and `GET /api/v1/connectors` (`apps/api/studio.py`), surfacing real SQLite metrics, batch activity bars, defect/severity breakdowns, recent audit activity, storage reserve health, and staged connector placeholders (`REST API`, `S3/MinIO`, `SMB`) for future live integration.
- **Bulk Imperfection & 3D Replica Pipeline:** Added `POST /api/v1/analyses/bulk` and `services/vision/analyzer.py` combining offline Python (`Pillow` + `NumPy`) paint-fade/scratch anomaly detection with optional NVIDIA NIM Vision API (`integrate.api.nvidia.com`, license plates Gaussian-blurred before sending). Updated Three.js `Showroom` (`geometry.ts`, `stage.ts`, `showroom.tsx`) to scale/tint by detected `body_type` and `colour_hex` and plot per-car imperfections in 3D.
- **Profile NIM Key Storage:** Added Alembic migration `0005` (`packages/persistence/schema_v5.py`, `migrations/versions/0005_studio_nim.py`) and `packages/domain/secrets.py` (Fernet encryption via `data/db/.local_key`), allowing users to save/test/remove their NVIDIA NIM key in Settings → Profile & NVIDIA NIM without `.env`.
- **Verification:** `make migrate` (`0005`), `make contracts`, `pytest -q` (`28 passed`), `eslint app` (clean), `tsc --noEmit` (clean), and `vitest run` (`6 files, 9 passed`). See [ADR 0005](adr/0005-glassy-ui-nim-and-3d-replica.md).

## Studio rebuild · 15 December 2026

New `backend/` + `frontend/` per [ADR 0006](adr/0006-studio-rebuild.md). Legacy tree untouched. No Git repository, so no commit ID. Host: Apple M2 ARM64 8 GiB, Python 3.13 (backend/.venv), Node 24, Docker 29.9.3 arm64.

Implemented:
- Auth: first-admin setup, Argon2id, opaque sessions, CSRF, origin allowlist and server-side roles.
- Bulk upload with event identity.
- Lease-fenced worker.
- Read-only folder connector with stable-file checks. REST and S3 connectors are shown as planned.
- Plate detection, blur and OCR grouping, plus suggestions.
- SigLIP make/model ranking.
- Colour and quality measures.
- Manual findings.
- Opt-in NIM proposals, with plates blurred.
- Approval with incomplete-outcome precedence, immutable reports and amendments.
- COCO export.
- Dashboard built from the database.
- Per-car 3D replica.

Evidence:
- Backend: `pytest` 9 passed, using real models on QCD samples.
- `ruff` is clean.
- Frontend: ESLint, `tsc`, vitest 3/3 and `next build` all pass.
- Full 103-image native run, after the grouping changes: 109 jobs in 60 s, all 103 images `done`, 6 plate-keyed cars (the earlier UG95441 misread now becomes a suggestion, not a duplicate car). 18 images were auto-assigned, 18 got suggestions, and 67 had no suggestion; most of these are views where the plate is not visible.
- Docker: `docker compose build` succeeded, using a scratch data dir. 4 uploads reached `done` in 9 s, plates were read, the identify jobs filled make, model and colour, and the redacted variant returned 200.
- Browser: checked with headless Chromium against a scratch DB. Pages checked: dashboard, car detail with 3D, annotator, review and settings, in both themes.
  - Fixed: glass blur was lost for two reasons. Lightning CSS kept only `-webkit-backdrop-filter`, and the `rise` animation left `filter: blur(0)`, which made each wrapper a backdrop root.
  - Fixed: the rail highlighted items whose query string did not match, and some labels were singular where they should be plural.

Open:
- Selenium E2E.
- Real-device and PWA checks.
- A local damage model. None is licensed; training needs reviewed labels.
- SigLIP identity calibration.
- REST and S3 connectors (endpoints needed).
- Better grouping for plate-less views (67 of 103 images need manual assignment).

## Local damage model and NIM discovery · 15 December 2026

See [ADR 0007](adr/0007-local-damage-model-and-nim-discovery.md).

- Local YOLO11m damage detector added for personal and evaluation use (AGPL-3.0; CarDD-trained). It runs as the `damage_scan` job and as the **Local scan** button.
  - Its findings are proposals that carry the raw model score; severity is `unrated` and panel is `unspecified`.
  - Migration 0002 adds `findings.score`.
- NIM Test connection now probes which models on the key really accept images.
  - 8 of 33 models qualified for the current key.
  - gemma-3-12b and cosmos-reason2 returned 404, so they were removed from the defaults.
- Next proxy timeout raised to 300 s; model discovery had been cut off at the 30 s default.
- Evidence:
  - Backend pytest: 11 passed, including the real-model detector and the rule that rescans don't re-propose rejected findings.
  - The detector produced 37 detections on 103 photos at 0.56 s per image.
  - The two top hits were reflections when checked visually, so expect many false positives in this booth.

## 2026-12-15 — NIM model choice, photo mesh, car page fixes
- **NIM:** vision models are discovered for the key, and 8 of them pass a probe. They show in the Settings dropdown, and the best is pre-selected: `qwen/qwen4-35b-a3b` (benchmark: 12 s per image, no failures, the only model that reported located damage). Re-scanning all 6 cars produced 17 proposals; 3 image calls failed with "unparseable output" and are listed in the failed jobs. Identities changed from the Nemotron run on 4 of the 6 cars, so treat identity as a proposal (ADR 0007).
- **TripoSR photo mesh (ADR 0008):** a `mesh_car` job and `POST /api/cars/{id}/mesh` + `GET …/mesh.glb`. All 6 cars are built (about 30–45k vertices each). In the viewer, "Photo mesh" is the default and "Replica" the alternative; there is also a Rebuild button. `fetch_models.py` now verifies the TripoSR files too.
- **Car page:**
  - Findings: proposals are grouped by kind, with bulk confirm/reject per kind, and the list scrolls.
  - Buttons wrap; the duplicate note line is removed.
  - Byte-identical uploads collapse to one tile marked ×N.
  - Pins with no panel are placed by the photo's camera side (display only), or left out.
  - The header subtitle has a frosted backing.
- **Checks:** backend pytest 12 passed; ruff (E,F,W,B) clean; frontend tsc, ESLint and vitest pass. Browser screenshot checked on GE2W3M.
- **Known limits:**
  - Mesh sides are inferred.
  - Pins use the replica's panel anchors, so on the photo mesh some sit inside the surface.
  - The local damage model gives many reflection false positives in this booth.

## 2026-12-15 (later): one 3D view, reviewer pop-up, AI check of proposals, no side rail
- **3D:** a single view, the photo mesh, with pins moved onto its surface.
  - The source photo is the front view whose car box clears the frame edges by the widest margin; there must be at least 2 % on every side. No qualifying photo → no mesh (any old mesh is deleted), and the dimension body is shown with that reason (902329).
  - The cut-out is filled with its convex hull, so the dark grille, glass and tyres stay in.
  - RAV4 mesh rebuilt from FrontRight-02.
- **Imperfections:** a compact list plus a pop-up reviewer: zoomed crop with the box, the full frame, Confirm/Reject, and keys ← → C R. Pins open the reviewer.
- **Gallery and suggestions:** the gallery shows 12 photos with "Show all"; suggestions are collapsed.
- **AI check (`screen_findings`, migration 0003):**
  - The user's NIM model looks again at each model proposal, using a plate-blurred crop with the box drawn on it. It labels each one as damage, reflection, shadow, badge, seam, trim, dirt, background or unclear.
  - Proposals not labelled damage or unclear are filed as "filtered". They are not auto-rejected: an inspector rejects them, including with one click for all of them.
  - The check chains after a local scan or NIM scan the user requests. It gives up after 2 consecutive NIM failures.
  - **Not yet run on real data:** every NIM inference call (all models) timed out from 17:00 to 17:50 UTC, while `/v1/models` answered in 0.2 s.
- **Navigation:** the side rail is removed; the header nav is the only menu and stays visible on small screens.
- **Checks:** pytest 12 passed; ruff clean; tsc, ESLint and vitest 3/3 pass. Browser screenshots checked (GE2W3M, RAV4, reviewer).

## 2026-12-15 (evening): realistic body models, photo grouping, glossy theme
- **3D:** realistic CC0 body-type models, one each for SUV, sedan, hatchback, MPV, pickup and coupe (mint.gg; sources and SHA-256 in `frontend/public/models/cars/LICENSE.md`).
  - Each is turned to face +X, stretched to the catalogue dimensions and repainted: saturated texture pixels are recoloured to the car's estimated paint.
  - Pins are ray-cast onto the model.
  - The TripoSR photo mesh and the procedural replica are no longer shown. The TripoSR backend job and endpoint remain (ADR 0008).
- **Photos:** `pipeline.similar_groups` merges identical files first (same SHA-256), then near-identical frames from the same camera (48x27 thumbnail correlation ≥ 0.92 against the group's first frame). The sharpest frame represents each group.
  - Local and NIM scans analyse representatives only. Measured on the RAV4: 60 uploads → 51 views, local proposals 29 → 25.
  - The gallery shows 4 views; "Browse all" opens a full-size carousel (← →, thumbnail strip, open to annotate).
- **UI:**
  - Identity rows stack the note under the value.
  - The scenic backdrop is replaced by a plain theme gradient with soft light pools.
  - A gloss layer (sheen + inner highlight) covers cards, pills, buttons, chips, rows, inputs, thumbnails, the viewer and modals, in both themes.
- **AI check:** still blocked. NIM inference timed out on every model again (`/v1/models` answers).
- **Checks:** pytest 13 passed (new `test_similar_groups_dedupe_then_bursts`); ruff, tsc, ESLint and vitest pass. Screenshots checked: light, dark and the carousel.

## 2026-12-17 · Repository cleanup, modular backend, and docs update (ADR 0009)
- **Cleanup:** Removed legacy v1 code (`apps/`, `packages/`, `services/`, root `migrations/`, `tests/`, `.venv/`, `data/db/`, legacy lockfiles), duplicate `data/samples/` (keeping `QCD Images/`), `screen-capture.webm`, `CODEX_MASTER_PROMPT.md`, disabled TripoSR remnants (`backend/third_party/triposr/`, `mesh3d.py`, `requirements-3d.txt`, `mesh_car` handlers/endpoints, cached `meshes/`), and OS/build caches.
- **Modular structure:** Organized `backend/app/` into `core/`, `db/`, `api/`, `services/`, `vision/`, and `workers/`; moved `fetch_models.py` to `backend/scripts/fetch_models.py`; added `backend/pyproject.toml` (Ruff + Pytest) and `scripts/{doctor,dev}.py`; unified `Makefile` targets (`doctor`, `setup`, `models`, `api`, `worker`, `web`, `dev`, `test`, `lint`, `build`, `up`, `down`, `clean`).
- **Documentation:** Grouped report files under `docs/reports/`, added [ADR 0009](adr/0009-repo-cleanup-and-modular-structure.md), updated [README.md](../README.md), [PRD.md](product/PRD.md), [ARCHITECTURE.md](engineering/ARCHITECTURE.md), [API_SPECIFICATION.md](engineering/API_SPECIFICATION.md), [DATABASE_SCHEMA.md](engineering/DATABASE_SCHEMA.md), and [MACOS_SETUP.md](operations/MACOS_SETUP.md).
- **Checks:** `make doctor` (`macOS 27.3 build 26C62`, `arm64`, 8 GiB RAM, 84 GiB free), `make lint` (`ruff` clean, `eslint` clean, `tsc` clean), `make test` (`pytest` 13 passed, `vitest` 3 passed), and `make build` verified after final edits. See [test results](reports/test-results.md).

## 2026-12-17 (later) · Pure TypeScript + Playwright Enterprise Automation, CI/CD & Reporting (ADR 0010)
- **Architecture:** Implemented pure TypeScript + Playwright + Node.js 24 framework under `automation-testing/` ([ADR 0010](adr/0010-playwright-typescript-automation.md), zero Python inside `automation-testing/`) using `@playwright/test@1.66.0`, `allure-playwright@3.16.0`, `@axe-core/playwright@4.14.1`, `zod@4.6.7`, `ajv@8.20.0`, `sharp@0.35.6`, `onnxruntime-node@1.31.1`, `fast-check@4.11.0`, `nodemailer@10.6.7`, `autocannon@9.0.0`, `pixelmatch@8.0.0`, and Node 24 built-in `node:sqlite`.
- **Application Hooks:** Added non-invasive `data-testid` attributes in `frontend/` and optional `VI_NIM_BASE` env override in `backend/app/core/config.py` (preserving `"https://integrate.api.nvidia.com/v1"` default) so real isolated subprocess tests exercise local mock NIM endpoints without network calls.
- **POM / COM & Test Suites:** Built 9 Page Objects, 7 modular Component Object modules (covering Navigation/Search/Bell, Upload/Batch Progress, Gallery/Carousel, Car3D Viewer, Annotator/Identity/FindingReview, Approval/Merge/NimModals, Settings tabs), `InspectionWorkflows`, `IsolatedStudioStack`, `MockNimServer`, and 66 Playwright test cases across Smoke, Sanity, Auth, RBAC, Dashboard, Ingestion, Watch-Folders, Grouping, 3D/Carousel, Annotator, Approval, Reports, Settings, OpenAPI Discovery (46 endpoints), SQLite WAL Migrations (`0003`), Evidence Immutability, Plate Privacy Redaction, ONNX Governance/Evaluation, CV Oracles/Property-Based Geometry (`fast-check`), Lease Chaos, OWASP Security, WCAG Accessibility, Responsive Viewports, Visual Regression, Autocannon Load Benchmarks, E2E-001..E2E-012, and Deployment Reporting Dry-Run.
- **CI/CD & Reporting:** Added 10 `.github/workflows/*.yml` definitions, sanitized Allure HTML (`reports/allure-html`), HTML/CSV/JSON domain reports, static PNG charts, RTM/Catalog CSVs, Release Gate/Decision registers, and Gmail SMTP + `--dry-run` EML generation (`reports/deployment_email_preview.eml`).
- **Defect Remediation & G0 Software Readiness Verification:** Remediated `DEF-APP-01`..`DEF-APP-05` across `backend/app/{api/auth.py,api/intake.py,api/cars.py,db/models.py}` and `frontend/app/{globals.css,(studio)/page.tsx,(studio)/settings/page.tsx,(studio)/review/page.tsx}`; wired safe CLI `.env` loading in `reporting/runPipeline.ts` and `reporting/sendEmail.ts` (respecting `.gitignore`). Re-ran `make qa-lint && make lint && make test && make build` (all passing) and `make qa-all && make qa-report && make qa-email-preview` -> **66 / 66 Playwright tests passed (100%, 0 failed, 0 skipped, 4.4 min)**, software engineering gate **G0 = GO**, and Gmail `[PASS]` dry-run EML generated at `automation-testing/reports/deployment_email_preview.eml`. Live SMTP credentials are saved locally in `automation-testing/.env` (`QA_REPORT_ENABLED=false` locally); local Docker daemon binary has no installed `/Applications/Docker.app`, and gates G1–G4 remain explicitly open/blocked per [DECISIONS.md](product/DECISIONS.md).
