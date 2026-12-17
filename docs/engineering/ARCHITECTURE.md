# Software architecture

## 1. Architecture decision
A modular monolith (FastAPI domain/application layers) with separate ingestion and inference processes sharing a durable database queue is recommended for one site and low volume. Avoid distributed microservices, Kafka, Kubernetes, Redis and dedicated broker initially. Next.js serves the PWA; same-origin proxy to API. Keep ML dependencies out of API process; native ARM64 inference on Mac and portable model interfaces for Linux CPU/GPU. Production can independently scale workers using PostgreSQL without altering domain logic. See DECISIONS ADR-01–15.

```mermaid
flowchart TD
 A[Manual upload] --> I[Ingestion service]
 B[Replay writer / future read-only share] --> W[Watcher + periodic reconciliation]
 W --> I
 I --> E[Immutable originals and thumbnails]
 I --> D[(SQLite local / PostgreSQL prod)]
 D --> Q[Persistent leased jobs]
 Q --> V[Native vision worker]
 V --> E
 V --> D
 D --> S[Session and inspection domain]
 S --> R[Review / report / dataset modules]
 R --> D
 D --> API[FastAPI REST + SSE]
 E --> API
 API --> UI[Next.js PWA]
 R --> T[Separate authorized training runner]
 T --> M[Model registry + approval]
 M --> V
```

## 2. Boundaries and repository
```text
backend/
  app/
    main.py                FastAPI entrypoint (`uvicorn app.main:app`); no ML dependencies loaded
    core/                  config, Argon2id/CSRF/Fernet security, immutable content-addressed storage
    db/                    SQLAlchemy WAL engine/migrations helper and ORM models
    api/                   FastAPI routers (auth, intake, cars, settings, system)
    services/              watch-folder connector, lease-fenced job queue, vision orchestration pipeline
    vision/                ONNX CPU adapters (RF-DETR-S, YOLOv9-t, fast-plate-ocr, SigLIP, YOLO11m), CV metrics, NIM client, vehicle catalogue
    workers/               single AI worker (`python -m app.workers`) with lease fencing & heartbeats
  migrations/              Alembic schema revisions (0001–0003)
  scripts/                 model weight downloader + SHA-256 verification (`fetch_models.py`)
  tests/                   isolated pytest + HTTPX + real ONNX integration suite
  pyproject.toml           Ruff and Pytest configuration
frontend/
  app/                     Next.js 16 App Router (glassy Studio shell, dashboard, cars, intake, review, settings, report print)
  components/              Three.js CC0 3D viewer, full-res SVG annotator, carousel, modal reviewer, charts
  lib/                     typed fetch/XHR upload client, 3D geometry anchors, formatters, TypeScript API contracts
  public/models/cars/      CC0 1.0 generic body-type GLBs (`suv`, `sedan`, `hatchback`, `mpv`, `pickup`, `coupe`)
scripts/                   native Mac diagnostics (`doctor.py`) and multi-process launcher (`dev.py`)
models/weights/            gitignored SHA-256 verified ONNX weights and configs
QCD Images/                gitignored local booth sample JPEGs (read-only watch/test fixture)
data/studio/               gitignored runtime SQLite WAL DB, immutable blobs, derived thumbnails/redactions, Fernet key
docs/                      product, engineering, vision, operations specs, ADRs (0001–0009), and reports
```
One backend Python package (`backend/app`) serves both API and worker processes with strict boundary separation: `app.main` never imports ML inference modules (`onnxruntime`, `open_image_models`, `fast_plate_ocr`). Frontend runs Next.js on `127.0.0.1:3088` and proxies `/api/*` to FastAPI on `127.0.0.1:8088` so cookies and CSRF tokens stay first-party. Native processes run directly on Mac via `make dev`; Docker Compose (`docker-compose.yml`) provides reproducible CPU-only deployment.

## 3. Intake contract and reliability
Manual upload creates batch; each item has original name, bytes, optional user-supplied capture time/camera, batch ID, observed UTC time. For watched sources, validate configured root, regular file only, extension and magic/decode, no symlink escapes; wait until stable size/mtime twice one second apart (provisional), copy into controlled temporary file, hash, verify source stat unchanged, decode with limits, fsync and atomic rename, then transactionally persist blob, capture asset, ingestion event and job. Blob key `sha256/ab/cd/<fullhash>`; original bytes immutable. Crash before DB commit leaves orphan for delayed reconciliation; crash after commit is handled by durable job. Re-scan interval default 60s and on startup/reconnect. Local native events; polling for network shares, periodic scan is authoritative. Don't trust filesystem mtime as capture time; store separately. Never move/delete upstream files. Quarantine corrupted/unsupported assets with error, no repeated infinite retries. Disk-low stop accepting work with visible error and recovery path. Use persistent source ledger keyed by source and relative path plus content generation; file overwrite new content raises conflict/new generation, never silently replaces original. Same bytes can occur in different sessions, so dedupe storage by hash, not observation. Same source event retry is idempotent. Manual upload key batch/item + client idempotency. Replay source isolated under data/replay-inbox; generate manifest with camera/frame ordering and simulated schedule, mark time provenance replay; no actual capture timestamps synthesized.

### Queue
`jobs` row created in same transaction as asset/session changes, unique logical `dedupe_key`, payload schema version, priority, state `queued/running/succeeded/retry_wait/dead/cancelled`, lease token/expiry, attempts, next_run, heartbeat and error code. Single dev worker claims under SQLite short `BEGIN IMMEDIATE`; prod uses PostgreSQL `FOR UPDATE SKIP LOCKED` with conditional update. Commit before doing work, use lease fencing on result commit; expired job requeued; stages idempotent on `(asset/run, stage, model/config digest)`; old worker cannot overwrite new result. Retry transient IO/OOM (lower-cost retry if safe) with capped backoff; invalid data dead immediately; failed jobs visible/requeue authorized. Limit parallelism, bounded queue, disk alerts; don't silently drop accepted work. Transactional event outbox with monotonic sequence and polling/SSE, replay on reconnect, retention and snapshot fallback. Store per-stage timing; process lightweight frames as they arrive; heavy work prioritized for novel panel evidence; finalization waits only bounded time, deadline misses explicitly surfaced.

## 4. Session identity and boundaries
Separate source camera identity (filename prefix) from vehicle viewpoint and panel. Regex configurable with anchored named captures e.g. `^(?P<camera>[A-Za-z][A-Za-z0-9_-]*?)-(?P<frame>\d+)\.(webp|jpg|jpeg|png)$` (case-insensitive). Unknowns retain original and go to mapping queue. Dynamic camera profiles include ROI polygon, direction/entry/exit role, aliases, optional calibration, ordering and quality overrides; versioned. Sort indices within verified capture context only, not across vehicles/cameras. Gaps are warnings, not evidence of lost frames. For manual download, no cross-camera sync or reliable capture time; default unassigned batch, user creates/selects session or splits batch. Never merge the supplied 20 by appearance alone.

Live lane state: only one `collecting` or `finalizing` session (DB constraint or locked lane row); review of prior sessions can overlap. Entry: target in configured entry zone with temporal/foreground evidence, or manual start; initial asset staged until association confident. A cropped vehicle may be missed by detector, so use ROI occupancy/background reference/previous track as supporting evidence; uncertain classification goes to inbox. Association combines source, camera sequence, arrival times, ROI, plate evidence, appearance and operator review. Parked car presence is not an entry signal. Plate text never unique inspection key. Exit: configured exit-camera ROI clearance and trajectory if reliable, corroborated by inactivity, or manual finish. If no exit evidence, timeout is provisional finalization with warning, not confirmed exit. Pauses at cameras can exceed timeout; validate max pause and intervehicle gaps before pilot. Proposed replay idle 10s, positive-exit grace 2s; tune; if ambiguity, require operator confirmation and preserve both candidate sessions. Manual override reason required. Deadline clock begins at the first observed arrival of the final received source file (not inferred capture or post-validation time), includes finalization wait, stable copy and queue; store first observation and stable acceptance separately. For manual mode use arrival of final uploaded item and record operator-trigger delay separately; live SLA is evaluated only on verified live/replay traces. Late files during finalizing can reopen and reset last-arrival; after draft, new processing run invalidates review; after approval, route to unassigned/amendment. No silent modification of final result.

```mermaid
stateDiagram-v2
 [*] --> collecting
 collecting --> finalizing: exit / timeout / manual
 finalizing --> collecting: correlated late frame
 finalizing --> processing: close candidate
 processing --> needs_review: draft ready or degraded
 processing --> failed: unrecoverable integrity error
 failed --> processing: retry
 collecting --> cancelled: reason
 needs_review --> processing: supplement / rerun
 needs_review --> approved: inspector verifies
 approved --> superseded: approved amendment
```
Session outcome remains needs_review until approval; cancelled/failed not clean. Manual-only review allowed if AI unsupported and evidence adequate; model capability visible. Approved amendment creates new inspection revision linked to original, copies evidence and findings into draft, final approval supersedes predecessor only after new immutable snapshot exists. Split/merge only unapproved sessions with membership events, reason and new processing run; invalidate affected predictions/review.

## 5. Storage, processing and scale
SQLite local WAL foreign keys on, busy timeout, short transactions; never WAL DB on SMB. PostgreSQL production, UTC timestamps, UUIDs, portable schemas. Original bytes content-addressed; derivative keys include source hash, pipeline version, transform and model digest. Store preview thumbnails separately; full-resolution fetch authenticated, no public URL. RLE/PNG mask and bounding box coordinate in original oriented source space, transform version recorded. Save snapshot before rendering report; re-render from same immutable snapshot or serve exact report artifact. Separate model registry with checksum, per-task capability and approval; pin versions in each run. Production disk sizing example: 4×1 FPS×30 s×100×63.4 kB ≈0.761 GB/day raw, 68.5 GB/90 days; actual capture duration and image byte distribution matter; include derivatives, backup, database, training, free space. Dev storage quotas conservative; no live retention on laptop.

## 6. Operational telemetry and failure design
Structured logs: request ID, batch/asset/session/run/job IDs, stage, latency, code, model version; no plate text, credentials or pixels. Metrics: source last_seen, scan errors, queue age/depth, retries, decode failures, disk free, inference wall time, worker heartbeat, model health, draft deadline misses, coverage/incomplete rate, review corrections. Liveness API and readiness DB/storage; task capability independent (API can serve manual review if model unavailable). SSE event `id`, `type`, timestamp, entity/revision, minimal payload, authorization per event. Clients refetch canonical state; reconnect with Last-Event-ID. Worker/host restart recovery tested. Backups coherent DB+immutable blobs and model manifests; check restore hashes and permissions. See DEPLOYMENT for procedures.
