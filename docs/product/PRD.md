# Product Requirements Document (PRD) | Vehicle Inspection AI (Studio v2.0)

**Version:** 2.0 · **Date:** 17 December 2026 · **Status:** Active Studio v2.0 local implementation; pilot and production gates governed by [DECISIONS.md](DECISIONS.md), [ROADMAP.md](ROADMAP.md), and [ADRs 0001–0009](../adr/).

---

## 1. Executive Summary

**Vehicle Inspection AI** ("Vehicle Inspection Studio") is a private, on-premise, AI-assisted exterior vehicle inspection platform built for automotive service centres in India (and adaptable to multi-region booths). It ingests multi-angle still images captured by fixed inspection-booth cameras (or uploaded manually), isolates the target vehicle, detects and redacts licence plates, groups vehicle views, ranks make/model/colour/dimensions, surfaces candidate exterior imperfections via local ONNX models and optional opt-in Vision-Language Models (VLMs), visualizes findings on interactive 3D body-type replicas and full-resolution photographs, and enforces **mandatory human inspector review** before issuing immutable, versioned inspection reports.

The system is designed to eliminate silent frame drops, duplicate-file confusion, background-vehicle contamination, and unverified automated claims ("clean car" hallucinations). It runs natively on Apple Silicon (verified on Apple MacBook Air M2, 8 GiB unified RAM) with CPU ONNX Runtime and SQLite WAL, and packages cleanly into CPU-only Docker containers (`api`, `worker`, `web`).

### 1.1 Core Product Guarantees
1. **Mandatory human approval:** No automated detector or VLM can approve an inspection or certify a vehicle as damage-free. Every AI finding enters as `proposed` and requires explicit inspector confirmation or rejection.
2. **Incomplete coverage precedence:** Missing, obscured, or unverified views yield an `incomplete` approval outcome even when confirmed damage exists; `damage_found` truth is always preserved independently.
3. **Immutable evidence & auditability:** Original image bytes are SHA-256 content-addressed (`blobs`), decoupled from individual capture events (`images`), and never altered. Every mutation (assignments, identity overrides, finding decisions, approvals) records an actor, timestamp, and reason in the `audit` log.
4. **Fail-closed privacy & capability honesty:** Plate detection (`plates_checked`) must run before any redacted image or optional outbound NVIDIA NIM request is permitted. Disabled, missing, or uncalibrated capabilities are explicitly surfaced rather than returning empty success.

### 1.2 Success Outcomes & Metrics
- **Zero silent data loss:** Every accepted upload or watch-folder image is hashed, stored atomically, and processed via durable lease-fenced jobs.
- **Operator/inspector efficiency:** Similarity grouping (`similar_groups`) deduplicates exact re-uploads and near-identical burst frames (`>= 0.92` thumbnail correlation) so inspectors review distinct views while preserving all raw originals.
- **Target latency (Pilot/Production gate):** Draft readiness within `<= 30 s` after the final image arrives (measured P50/P95/P99 against real capture traces on target hardware; not claimed on M2 development hardware).
- **Model quality telemetry (Pilot/Production gate):** Per-class precision/recall, missed defect rate, false-positive rate per vehicle (especially booth lighting reflections), grouping accuracy, and inspector correction rate — established only on frozen, vehicle-disjoint, human-adjudicated ground truth ([MODEL_EVALUATION.md](../vision/MODEL_EVALUATION.md)).

---

## 2. Scope, Operating Context & Boundaries

### 2.1 Target Operating Environment
- **Site & throughput:** Single-client enterprise, single service-centre site initially; `< 100` passenger cars/SUVs per day; one active vehicle in the inspection booth at a time (parked/background vehicles may appear in frame).
- **Cameras:** 3–4 fixed corner/booth cameras (`FrontLeft`, `FrontRight`, `RearLeft`, `RearRight`, plus extensible prefixes) operating at ~1 FPS nominal during vehicle presence; fixed indoor overhead lighting.
- **Intake modes:**
  - **Implemented (Studio v2.0):** Chunked multipart browser upload (`/intake`) and read-only local/mounted watch-folder connector (`folder` kind with 3-second file stability checks).
  - **Planned (Connector framework):** REST webhook push (`rest`) and S3/MinIO object storage polling (`s3`), plus production SMB/NFS mount integration.
- **Hardware baseline (Development):** Apple MacBook Air M2 ARM64, 8 GiB unified RAM, CPU ONNX Runtime, single AI worker (`python -m app.workers`).

### 2.2 Explicit Out-of-Scope Boundaries (Release 1 / Studio v2.0)
- Roof interior, underbody, cabin interior, engine bay, mechanical, or structural safety diagnosis.
- Roadworthiness certification ("safe to drive") or exact physical millimetre defect sizing without camera calibration.
- Automated repair cost estimation or insurance claims adjudication.
- Automatic cross-visit prior-damage comparison (prior reports are stored, comparison is future scope).
- Multi-tenant SaaS hosting, direct RTSP camera streaming, or modifications to third-party capture software.
- Commercial deployment of AGPL-3.0 / CarDD-trained evaluation damage weights without replacing them via clean Apache-2.0 fine-tuning.

---

## 3. User Roles & Permissions

Studio v2.0 enforces server-side RBAC on every API endpoint (`viewer < operator < inspector < admin` hierarchy in `backend/app/core/security.py`). Target enterprise deployments separate `manager` approval for datasets/models from `admin` activation ([SECURITY.md](../engineering/SECURITY.md)).

| Role | Implemented Studio v2.0 Permissions | Planned Enterprise Additions |
|---|---|---|
| **Viewer** | Read dashboard, cars, photos, findings, approved reports, capabilities, catalogue; manage own profile, theme, password, and personal NVIDIA NIM key | Scoped site/history read filters |
| **Operator** | All Viewer rights + upload image batches, trigger watch-folder scans, accept grouping suggestions, bulk-assign/unassign images, retry failed/no-vehicle images | Start/close live booth sessions, split/merge pre-approval sessions |
| **Inspector** | All Operator rights + edit vehicle identity/dimensions/plate, merge duplicate car records, add manual findings (`origin=human`), confirm/reject/edit AI proposals, trigger Local/NIM/AI-screen scans, approve immutable report versions | Panel-by-panel applicability & coverage checklist verification |
| **Admin** | All Inspector rights + manage local user accounts/roles/activation, configure read-only watch-folder connectors, export confirmed boxed findings as COCO JSON (`/api/datasets/findings`) | Configure cameras/ROIs, retention dry-runs/holds, backup/restore, model activation/rollback, read full audit filters |
| **Manager** *(Enterprise target)* | *(Covered by Admin in Studio v2.0)* | Approve frozen datasets, training schedules, and evaluated model promotions without holding inspector edit rights |

---

## 4. Studio v2.0 Implemented Architecture & Capabilities

### 4.1 Ingestion, Storage & Job Queue
- **Bulk Upload (`POST /api/batches`):** Accepts JPEG, PNG, and WebP files in chunked multipart uploads (up to 40 MB/file, 500 files/request). Each file is decoded completely with Pillow (`MAX_IMAGE_PIXELS = 60,000,000`) to reject truncated, corrupt, or unsupported files per item without aborting valid items in the batch.
- **Content-Addressed Storage (`backend/app/core/storage.py`):** Original bytes are hashed (SHA-256) and atomically written (`fsync` + `os.replace` + `0o444`) under `data/studio/blobs/{sha[:2]}/{sha}.bin`. Identical files share one `blobs` record while each upload or folder sighting creates a distinct `images` event row.
- **Read-Only Watch-Folder Connector (`backend/app/services/connectors.py`):** Scans configured directories inside `VI_WATCH_ROOTS` without modifying source files. Tracks `(connector_id, rel_path, size, mtime_ns)` in `source_files` and waits until a file remains unchanged for `STABLE_FOR = 3 s` before ingesting.
- **Durable Lease-Fenced Worker Queue (`backend/app/services/jobs.py` & `app/workers/worker.py`):** Single background ML process claims jobs (`analyze_image`, `identify_car`, `damage_scan`, `nim_scan`, `screen_findings`) with a 5-minute lease, periodic heartbeats, up to 3 attempts, and owner fencing on commit so stalled workers cannot overwrite newer results.

### 4.2 Vision & AI Pipeline (`backend/app/vision/`)

| Stage / Model | Artifact (`models/weights/`) | Role & Behaviour | Licence & Governance |
|---|---|---|---|
| **Booth Vehicle Isolation** | `rf-detr-small-512-coco.onnx` | Detects `car`/`truck`/`bus`; selects largest box as foreground booth target; counts other detections as `other_vehicles` (ignored) | Apache-2.0 (`open-image-models`) |
| **Plate Detection & Redaction** | `yolo-v9-t-640-license-plates-end2end.onnx` | Locates plates across the full image; sets `plates_checked=True` fail-closed gate; generates irreversible pixelated + Gaussian-blurred crops (`variant=redacted` & NIM payloads) | MIT package (`open-image-models`); review weights terms before commercial rollout |
| **Plate OCR & Grouping** | `cct_s_v2_global.onnx` + YAML config | Reads plate characters on crops overlapping the foreground vehicle (`overlap > 0.6`); auto-groups to existing/new `Car` if mean char probability `>= 0.90` and no fuzzy match (`edit_distance <= 2`) exists; weaker/ambiguous reads create a `suggested_car_id` | MIT (`fast-plate-ocr`) |
| **Make/Model Ranking & Similarity** | `siglip_vision_quantized.onnx` + `siglip_text_quantized.onnx` | Computes 768-d normalized embeddings for the vehicle crop; ranks top-5 candidates from the 198-vehicle catalogue (`catalog.py`, uncalibrated cosine ~0.1, labelled `suggested`); suggests unassigned frames to cars at cosine `>= 0.80` | Apache-2.0 (`Xenova/siglip-base-patch16-224`) |
| **Colour & Quality Metrics** | OpenCV + NumPy | K-means (k=4) paint colour estimate across the central body band (handling booth reflections & dark tyres/glass); Laplacian sharpness, brightness, `clipped_pct` (`>=250`), `dark_pct` (`<=10`), `vehicle_coverage_pct` | Apache-2.0 / BSD |
| **Local Damage Detector (Eval)** | `damage-yolo11m-neg-int8.onnx` | Scans representative vehicle crops (letterboxed to 640, NMS IoU 0.45, thresh 0.25, 0.60 for lamp/tyre); creates `proposed` findings (`origin="local"`, `severity="unrated"`, raw `score`); skips boxes overlapping (`> 0.5`) already confirmed/rejected findings | **AGPL-3.0 weights**, CarDD non-commercial data — **personal/evaluation use only** ([ADR 0007](../adr/0007-local-damage-model-and-nim-discovery.md)) |
| **NVIDIA NIM VLM (Opt-in)** | `integrate.api.nvidia.com` | User enters personal key in Settings (Fernet-sealed in DB). `Test & find vision models` probes `/v1/models` with a red square test image. `nim_scan` sends max 8 plate-redacted representative crops for identity + located damage proposals (`origin="nim"`, `status="proposed"`) | Opt-in external API; user-supplied key; never active without consent |
| **Second-Look AI Screening** | NIM (`screen_findings`) | Automatically chains after local/NIM scans when user NIM is enabled; sends plate-redacted context crop with red bounding box to classify false positives (`reflection`, `shadow`, `badge_or_decal`, `panel_gap_or_design_line`, `trim_handle_or_light`, `dirt_or_water`, `background`, `unclear`, `damage`); non-damage hits file under `filtered` for 1-click bulk rejection by inspector | Assistive triage only; never auto-rejects or auto-confirms |

### 4.3 Glassy Workspace, 3D Viewer & Review UX (`frontend/`)
- **Visual Design:** Frosted-glass UI (`globals.css`) supporting `System`, `Dark`, and `Light` themes with zero decorative fake metrics — all dashboard counts, 30-day activity charts, calendars, breakdowns, disk usage, and capability chips read live from SQLite.
- **3D Body-Type Visualization (`Car3D`):** Renders 6 generic **CC0 1.0** body-type GLB models (`suv`, `sedan`, `hatchback`, `mpv`, `pickup`, `coupe`), recolours saturated paint pixels to the car's paint, stretches to catalogue or inspector-adjusted mm dimensions (`length`, `width`, `height`, `wheelbase`), displays booth camera angle cones, and ray-casts severity pins onto the body surface (`wireframe` for proposals, solid spheres for confirmed findings).
- **Review & Annotation Workflow:**
  - **Similarity-collapsed Gallery & Carousel:** Groups identical files and near-identical bursts (`similar_groups`), showing view counts (`×N`) and opening a full-size `PhotoCarousel` (`←`/`→`, thumbnail strip).
  - **Modal Reviewer (`FindingReview`):** Zoomed context crop + full frame, keyboard shortcuts (`←`, `→`, `C` confirm, `R` reject), origin/score/screen badges.
  - **Full-Resolution Annotator (`Annotator`):** SVG overlay in canonical source pixels (`[x1, y1, x2, y2]`) with drag-to-box and numeric coordinate inputs, vehicle/plate overlay indicators, kind/severity/panel selectors, and notes.

---

## 5. User Journeys

### 5.1 Primary Inspection Journey
1. **First-time setup / Login (`/login`):** On an empty database, the first visitor creates the initial `admin` account (10+ character password, Argon2id hashed). Subsequent visits require login; admins provision `operator`, `inspector`, and `viewer` accounts in `/settings?tab=users`.
2. **Intake (`/intake` or Watch Folder):** Operator drags and drops booth photos (or enables a watch-folder connector in `/settings?tab=connectors`). Images upload with byte-level XHR progress and enter the `queued` state.
3. **Automated Triage (Worker):** Worker isolates the booth vehicle, detects & blurs plates, runs OCR, computes SigLIP embeddings & colour/quality metrics, auto-groups high-confidence plates (`>= 0.90`), suggests near-plates/similar vehicles, and runs `identify_car` + `damage_scan` (plus `screen_findings` if NIM is enabled).
4. **Unassigned Grouping (`/review`):** Operator reviews unassigned plate-less photos grouped by AI similarity/near-plate suggestions, previews full images if needed, and assigns confirmed same-vehicle photos with an audit reason.
5. **Vehicle Inspection (`/cars/[id]`):** Inspector verifies or corrects make/model/body type/plate/paint/dimensions, optionally merges split vehicle records, reviews AI/local/NIM proposals (including `filtered` reflection candidates) via `FindingReview`, adds missed defects via `Annotator`, and checks camera coverage.
6. **Approval & Immutable Report (`/cars/[id]/report/[version]`):** Once zero `proposed` findings remain and identity is set, Inspector opens **Approve**, marks whether all required views were inspected (`coverage_complete`), enters an audit reason, and issues an immutable snapshot (`v1`). Any later edit changes status to `amended`, leaving `v1` untouched and requiring a new approval (`v2`).
7. **Training Dataset Export (`/settings?tab=data`):** Admin exports all `confirmed` boxed findings as COCO JSON to curate future Apache-2.0 RF-DETR fine-tuning datasets.

### 5.2 Exception & Failure Journeys
- **Corrupt/Unsupported Upload:** Rejected individually (`413`/`422`) without discarding valid files in the batch; source watch files marked `rejected` in `source_files` and never modified.
- **Missing/Disabled Models:** Worker fails the stage cleanly and records the error; `/settings?tab=models` and `/api/dashboard` show capability `missing`/`off`; manual photo review and reporting continue unobstructed.
- **Unreadable Plate:** Vehicle record receives no guessed plate (`Plate not read`); inspector assigns photos manually and enters plate or confirms make/model manually.
- **NIM Outage / Rate Limit:** `screen_findings` stops after 2 consecutive failures; `nim_scan` preserves last error banner on the car page and leaves local proposals/manual review usable.
- **Concurrent Edit Conflict:** `PATCH /api/cars/{id}`, `POST .../merge`, and `POST .../approve` enforce optimistic locking via `version` and return HTTP `409` on stale updates.

---

## 6. Functional Requirements Traceability (FR-01 – FR-28)

Priority: **P0** = foundational first release; **P1** = incremental scope; **P2** = future/experimental. Status reflects verified implementation as of 17 December 2026.

| ID | Requirement | Priority | Studio v2.0 Status & Acceptance Mapping |
|---|---|---|---|
| **FR-01** | Local auth, Argon2id, opaque sessions, CSRF, Origin check, RBAC, first-admin setup | **P0** | **Implemented.** `/login` first-admin bootstrap when DB empty, rate-limited login (`429`), `vi_session` HttpOnly cookie + `x-csrf-token` + `Origin` check, server-side 4-role RBAC (`401`/`403`). Verified in `test_setup_once_and_csrf_roles`. |
| **FR-02** | Multi-image manual upload with per-item validation, preview, and explicit grouping | **P0** | **Implemented.** Chunked upload (`POST /api/batches`, JPEG/PNG/WebP, 40 MB limit), per-item Pillow decode validation, unassigned default for plate-less frames, bulk assign with audit reason. Verified in `test_upload_validation_and_event_identity`. |
| **FR-03** | Watch approved local directory with stability check, retries, and durable ledger | **P0** | **Implemented (watch folder); Replay retired.** `connectors.py` scans allowlisted `VI_WATCH_ROOTS` read-only with 3 s `source_files` stability check, no symlink escapes, single-ingest guarantee. Verified in `test_folder_connector_stable_and_no_duplicates`. |
| **FR-04** | Production network share (SMB/NFS) & external REST/S3 source integration | **P1** | **Partial (Staged).** `rest` and `s3` connectors appear as `planned` (return `422` until endpoints configured); production SMB mount requires pilot access (D01). |
| **FR-05** | Dynamic camera prefix parsing & editable view/panel handling | **P0** | **Implemented (Prefix parser).** `storage.parse_camera` extracts normalized camera codes (`frontleft`, `frontright`, `rearleft`, `rearright`, `front`, `rear`, `left`, `right`, `top`, `under`) without hardcoding a fixed 4-camera list; full dynamic ROI polygon registry remains target pilot scope. |
| **FR-06** | Session/vehicle grouping lifecycle, manual split/merge, late-frame handling | **P0** | **Implemented (Car-centric grouping + merge + amendment).** Confident plates (`>=0.90`) auto-group; ambiguous/plate-less frames require human assignment; `POST /api/cars/{id}/merge` combines split cars (blocking merge-away of approved cars); post-approval edits reopen car as `amended`. Live single-lane entry/exit timeout automation deferred to live camera traces (D04). |
| **FR-07** | SHA-256 content integrity, non-destructive dedupe, durable lease-fenced jobs | **P0** | **Implemented.** Immutable `blobs` keyed by SHA-256 separate from `images` event rows; 5-minute lease fencing & retry backoff (`MAX_ATTEMPTS=3`). Verified in `test_lease_fencing_and_idempotent_enqueue`. |
| **FR-08** | Real image quality metrics (sharpness, brightness, clipping, dark %, coverage) | **P0** | **Implemented.** `measure.quality` computes Laplacian variance, mean luminance, near-white `>=250` %, near-dark `<=10` %, and target vehicle area %; originals and derived JPEG variants kept strictly separate. |
| **FR-09** | Foreground vehicle detection & parked-background exclusion | **P0** | **Implemented.** `rf-detr-small-512-coco.onnx` isolates booth vehicle (largest box) and records `other_vehicles` count; never analyses background vehicles. Calibrated lane ROI polygons remain pilot work (D03). |
| **FR-10** | ANPR plate detection, redaction, OCR, make/model/colour/body candidates | **P0/P1** | **Implemented.** YOLOv9-t plate detection + `cct_s_v2_global` OCR + SigLIP zero-shot catalogue ranking + OpenCV k-means colour + inspector manual overrides with source provenance (`ocr`/`siglip`/`nim`/`human`/`estimate`). |
| **FR-11** | Panel segmentation, view labels, and independent per-panel coverage | **P1** | **Partial (Manual panel + overall coverage).** 28-panel taxonomy (`PANELS`) selectable per finding and visualized on 3D anchors; overall `coverage_complete` switch enforced at approval. Pixel-level automated panel segmentation deferred until RTMDet-Ins/part dataset available. |
| **FR-12** | Known damage detection with provenance, raw score, and explicit capability state | **P1** | **Implemented (Evaluation YOLO11m + opt-in NIM).** `damage-yolo11m-neg-int8.onnx` (personal/eval AGPL-3.0/CarDD) + opt-in NIM proposals; explicit capability status in `/api/system`; commercial licensed model requires clean fine-tuning (ADR 0007). |
| **FR-13** | Unknown anomaly candidate flagging without unvalidated defect claims | **P1** | **Deferred (`unavailable`).** `other` kind supports inspector/model notes; dedicated unsupervised PatchCore/Anomalib model remains future work. |
| **FR-14** | Multi-frame deduplication and best-frame view selection | **P1** | **Implemented (`similar_groups`).** Deduplicates identical SHA-256s and near-identical bursts (`>= 0.92` thumbnail correlation), selecting sharpest representative for local/NIM scans while preserving every original file. Cross-frame defect instance merging remains manual. |
| **FR-15** | Severity grading (`minor`/`moderate`/`severe`/`unrated`) and visual size notes | **P0/P1** | **Implemented.** Human findings require `minor`/`moderate`/`severe` + text notes; uncalibrated local detector outputs `unrated`; no fabricated mm dimensions. |
| **FR-16** | Interactive review: full-res box drawing, keyboard review, zoom, audit | **P0** | **Implemented.** `Annotator` (canonical pixel SVG box + coordinate inputs), `PhotoCarousel`, `FindingReview` (zoomed crop + `←`/`→`/`C`/`R` keys), `PATCH /api/findings/{id}` with mandatory audit reason and immutable `origin`. |
| **FR-17** | Canonical outcomes, mandatory human review, incomplete precedence | **P0** | **Implemented.** Server computes `incomplete` (if `coverage_complete=False`), `damage_found`, or `no_damage_found`; blocks approval (`409`) if any `proposed` finding or missing identity exists. Verified in `test_review_flow_incomplete_precedence_and_amendment`. |
| **FR-18** | Supplement missing views & reopen via amendment | **P0** | **Implemented.** Uploading/assigning new images or editing/adding findings on an `approved` car transitions `status` to `amended` (`_reopen`), preserving prior report versions intact and requiring new approval. |
| **FR-19** | Searchable vehicle/inspection directory & history | **P0** | **Implemented.** `/cars` + `GET /api/cars` filter by status (`pending_review`, `amended`, `approved`) and search plate/make/model (`Ctrl/Cmd+K` global search). |
| **FR-20** | Branded English report view, snapshot hash/evidence, print/PDF, CSV/XLSX | **P0** | **Partial.** Immutable versioned report page (`/cars/[id]/report/[version]`) with outcome, confirmed findings, original SHA-256 evidence manifest, disclaimer, and browser **Print / PDF** (`no-print` styling). Server-side PDF/CSV/XLSX export generator & branding settings remain pending for enterprise release. |
| **FR-21** | Live database dashboard & processing queue visibility | **P0** | **Implemented.** `/api/dashboard` & `/api/jobs` drive real-time polling KPIs, 30-day multi-series charts, monthly calendar, breakdowns, queue bell, disk free bar (30 GiB reserve alert), and audit feed. SSE stream (`GET /api/v1/events`) planned for high-volume pilot. |
| **FR-22** | Admin source/connector configuration & health diagnostics | **P0** | **Implemented (Watch folders + system view).** `/settings?tab=connectors` & `/settings?tab=models` expose watch-folder allowlist, scan results, model files, and capabilities. |
| **FR-23** | Annotation review, training eligibility, and COCO export | **P1** | **Partial.** `GET /api/datasets/findings` + `/settings?tab=data` export confirmed boxed findings in COCO JSON with authorization notice; formal dataset version freeze & data authorization table planned for Phase 7. |
| **FR-24** | Retraining triggers, offline training runner, candidate eval & rollback | **P1** | **Pending (Phase 7).** Scheduled retraining/evaluation/rollback outside MacBook Air M2 awaits curated dataset and training GPU environment. |
| **FR-25** | Model inventory, SHA-256 verification, capability flags, runtime provenance | **P0/P1** | **Implemented.** `backend/scripts/fetch_models.py` enforces SHA-256 checksums; `images.provenance` and `findings.model_ref` pin model/hash per artifact; `/api/system` reports live capability states (`available`/`missing`/`enabled`/`off`). |
| **FR-26** | Append audit log, retention dry-run/holds, backups | **P0** | **Partial.** `audit` table logs auth, uploads, scans, assignments, edits, approvals, exports. Retention dry-run/holds and automated backup/restore scripts remain pending for Phase 8/10. |
| **FR-27** | Responsive, accessible dark/light web workspace & PWA shell | **P0** | **Partial.** Responsive CSS grids, `System`/`Dark`/`Light` themes, focus-trapped modals, keyboard navigation (`←`/`→`/`C`/`R`, `Ctrl+K`), reduced-motion support, `Cache-Control: private` on image/report binaries. PWA manifest/service worker and full WCAG/screen-size audit remain open. |
| **FR-28** | External integration-ready scoped API | **P1** | **Planned.** Read-only scoped integration tokens (`reports:read`, `reports:export`) deferred until client ERP/CRM/DMS contract (D12). |

---

## 7. Inspection Semantics, Outcomes & Taxonomy

### 7.1 Car Lifecycle & Outcomes
- **Workflow Status (`cars.status`):** `pending_review` → `approved` (creates immutable `Report` version `N`) → `amended` (on any subsequent photo/identity/finding change; requires re-approval as version `N+1`).
- **Approval Outcome (`cars.outcome` & `reports.outcome`):**
  1. `incomplete`: assigned whenever `coverage_complete` is `false` (overrides everything else).
  2. `damage_found`: assigned when `coverage_complete` is `true` and `>= 1` finding has `status == "confirmed"`.
  3. `no_damage_found`: assigned when `coverage_complete` is `true` and `0` findings are `confirmed`.
- **Preserved Damage Flag:** `snapshot["damage_found"]` stays `true` even when `outcome == "incomplete"`.
- **Approval Guards:** Server rejects approval (`409`) if any `Finding` for the car still has `status == "proposed"` or if `make`/`model` is unset.

### 7.2 Finding Kinds, Severities & Panels
- **Studio v2.0 Finding Kinds (`FINDING_KINDS`):** `scratch`, `dent`, `paint_fade`, `chip`, `crack`, `scuff`, `rust`, `misalignment`, `other` (with free-text `note` for glass shatter, broken lamp, flat tyre, missing trim, or unknown anomaly). *Target enterprise expansion adds `deformation`, `missing_component`, `colour_mismatch`, `alloy_damage`, `mirror_trim_damage`, `unknown_anomaly`.*
- **Severity (`SEVERITIES`):** `minor`, `moderate`, `severe`, `unrated` (`unrated` restricted to uncalibrated local detector proposals; NIM/human findings grade minor/moderate/severe).
- **28 Panel Codes (`PANELS`):**
  - Front/Rear/Top: `front_bumper`, `hood`, `windshield`, `roof`, `rear_windshield`, `trunk`, `rear_bumper`
  - Left side (driver/vehicle-left `-Z`): `front_left_fender`, `front_left_door`, `rear_left_door`, `rear_left_quarter`, `left_mirror`, `left_sill`
  - Right side (vehicle-right `+Z`): `front_right_fender`, `front_right_door`, `rear_right_door`, `rear_right_quarter`, `right_mirror`, `right_sill`
  - Wheels & Lamps: `front_left_wheel`, `front_right_wheel`, `rear_left_wheel`, `rear_right_wheel`, `headlight_left`, `headlight_right`, `taillight_left`, `taillight_right`
  - Fallback: `unspecified` (displayed on camera-side panel anchor in 3D without altering stored `panel` value).

---

## 8. Nonfunctional Requirements

### 8.1 Performance & Resource Constraints
- **M2 8 GiB Development Baseline:** Single AI worker process (`app.workers`), batch size 1, lazy ONNX session caching (`@cache`), CPUExecutionProvider (avoiding CoreML provider bugs on empty plate outputs), bounded thumbnails (`640px` long edge), 30 GiB free disk warning indicator on `/`.
- **Measured Local Benchmarks (15 Dec 2026 on M2 CPU, `QCD Images`):**
  - Full 103-image ingestion + vehicle/plate/OCR/SigLIP/identify pipeline: 109 jobs completed in ~60 s (`all 103 done`).
  - Local `damage-yolo11m-neg-int8` scan: ~0.56 s per photo (including vehicle isolation).
- **Production SLA Target (Pending Pilot Hardware):** P95 draft readiness `<= 30 s` from final image arrival; read API P95 `<= 500 ms` excluding image binaries/inference.

### 8.2 Reliability & Failure Handling
- SQLite WAL mode with `foreign_keys=ON` and `busy_timeout=30000`; network phases (NVIDIA NIM calls) execute strictly outside DB write transactions to avoid SQLite lock contention.
- Corrupt/truncated uploads return `422`; oversized files (`> 40 MB`) return `413`; stalled jobs recover automatically after 5-minute lease expiry.

### 8.3 Security & Data Privacy
- **Passwords & Sessions:** Argon2id password hashes (`>= 10` chars); random 256-bit session tokens stored SHA-256 hashed; 12-hour session expiry; `HttpOnly`, `SameSite=Lax`, optional `VI_SECURE_COOKIES=1` in HTTPS production.
- **Request Protection:** Per-session `x-csrf-token` header + `ALLOWED_ORIGINS` verification on all state-changing HTTP methods; rate-limited login (6 failures / 600 s window -> `429`); `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`; no stack traces leaked (`X-Request-ID` logged server-side).
- **Secret Handling:** NVIDIA NIM keys encrypted with Fernet (`DATA_DIR/.secret_key`, permissions `0600`), never stored in `.env` or returned in plaintext.
- **Outbound Redaction:** Only vehicle crops from `plates_checked=True` images with every detected plate pixelated and Gaussian-blurred (`measure.redact`) are transmitted when a user explicitly invokes NIM.
- **India DPDP Act Readiness:** Local processing by default; formal privacy notices, retention schedules, and training authorizations must be finalized by the client privacy owner before production (D10, D11).

---

## 9. Release Gates & Roadmap Alignment

| Gate | Requirement Summary | Current Status |
|---|---|---|
| **G0 · Engineering Feasibility** | Native ARM64 runnable app, real ONNX models on `QCD Images`, human review & immutable reports, test suite green | **Passed (Studio v2.0)** — Selenium E2E & Docker smoke remain to re-run after Dec 17 cleanup |
| **G1 · Data Readiness** | Authorized multi-camera vehicle sequences, inspector ground truth, frozen vehicle-disjoint test split | **Open** (Blocked on client data collection & D05/D11) |
| **G2 · Model Candidate** | Replace AGPL/CarDD evaluation detector with clean Apache-2.0 fine-tuned model (e.g., RF-DETR on CC0 HITL + authorized COCO exports); verify per-class precision/recall & low reflection FPs | **Open** |
| **G3 · Operational Pilot** | Live read-only share / REST / S3 intake, dynamic camera ROIs, real `<= 30 s` P95 trace measurement, operator sign-off | **Open** (D01–D04, D14, D17) |
| **G4 · Production Sign-Off** | Signed accuracy thresholds, PostgreSQL migration, TLS proxy, backup/restore verification, retention policy, hardware sizing | **Open** (D08–D16) |
