# On-premise deployment and operations

## 1. Studio local container runtime (`docker-compose.yml`) and production topology

For local containerized testing on CPU-only (`docker-compose.yml`), three services run under project `vistudio`:
- `api`: `backend/Dockerfile` running `uvicorn app.main:app --host 0.0.0.0 --port 8088 --no-access-log`
- `worker`: `backend/Dockerfile` running `python -m app.workers` (single ML worker, CPU ONNX Runtime)
- `web`: `frontend/Dockerfile` (Next.js standalone server on `127.0.0.1:3088`, proxying `/api/*` to `http://api:8088`)

Model weights (`./models/weights:/models:ro`) and sample/watch folder (`${WATCH_DIR:-./QCD Images}:/watch:ro`) are mounted read-only; runtime data lives at `${VI_DATA:-./data/studio}:/data`. Run `make models && make up` to start.

Initial production proposal (not purchase specification): one Ubuntu LTS Linux host, LAN TLS reverse proxy (Nginx/Caddy), Next.js web, FastAPI, watcher/reconciliation, isolated inference worker(s), PostgreSQL on local SSD, private filesystem/NAS evidence store, backup volume off host, optional separate training machine. Docker Compose for Linux only; native Mac dev. Source share mounted read-only and dedicated service account; DB not on SMB/NFS. Only HTTPS exposed to trusted LAN, internal services no public ports. GPU runtime optional NVIDIA Container Toolkit/CUDA/ONNX/TensorRT after benchmark; CPU-only deployment possible if meets 30s target, not assumed. No cloud inference required. Single-host outage is a single point of failure; UPS and tested recovery needed, high availability only if agreed.

| Item | Candidate starting point, verify before procurement |
|---|---|
| CPU | 8–16 modern cores |
| RAM | 32–64 GB |
| GPU | optional NVIDIA 12–24 GB VRAM depending segmentation/tile benchmarks, no GPU chosen |
| Disk | 1–2 TB SSD initial candidate plus independent backup/NAS; actual retention and size determine |
| LAN | reliable wired, source share access and time sync; verify throughput |
| OS | supported Ubuntu LTS, patched, exact release/driver compatibility verified |

Sizing formula raw GB/day = cameras × FPS × capture seconds × vehicles/day × mean bytes / 1e9. With 4×1×30×100×63,397 =0.761 GB/day, 90 days 68.5 GB; 365 days 277.7 GB. Higher resolutions/long captures change this. Multiply by measured derivative/training overhead, backup count and headroom (suggest >=30% free); retention classes separate. Peak processing at 4 incoming frames/s (if rate per camera verified), GPU requirement from actual pipeline and queue deadline, not generic benchmark. Target <100 vehicles/day, use 100 for load scenario. Budget undecided; no hardware purchase authorized.

## 2. Production configuration and rollout
1. Verify D01–D17 gates: read-only share, actual file naming/arrival and capture trace, camera profiles and entry/exit, authorization and retention, validated models, acceptance thresholds and workload, approved hardware and network/HTTPS, backup RPO/RTO. Set unique site/lane, local accounts, manager/admin roles, branding and certificate. No external integrations enabled by default.
2. Provision OS, service user, firewall, time synchronization, disk encryption/backups, Docker/Compose compatible versions, optional NVIDIA runtime. Store secrets with restricted permissions, not Git. Mount `/incoming` read-only, `/var/lib/inspection` writable, DB volume local SSD, model artifacts read-only after approval. Health checks and resource limits, restart policy, graceful worker leases. Configure source allowlist and polling, file stability and scan interval from trace.
3. Build pinned images from reviewed commit and lockfiles, scan dependencies, sign/checksum release, back up existing data. `docker compose config`, apply Alembic migration once, bootstrap first admin interactively, start services. Template commands only after actual Compose defined:
```bash
docker compose config
docker compose up -d db
docker compose run --rm api alembic upgrade head
docker compose up -d web api worker ingestion proxy
docker compose ps
```
4. Verify readiness, actual inference provider and model checksum, folder access (read only), upload/replay smoke isolated, login/RBAC, approval and PDF; test source outage and recovery, backup/restore. Pilot in parallel with existing workflow; no automated decisions. Collect complete traces and inspector feedback; validate model release gates and 30s latency. Sign pilot report; activate approved models and production lane only after authorization.
5. Production start: disable replay unless explicitly isolated admin environment, set retention policy approved, configure alerts and backup schedule, train users, document rollback. No direct upstream modification.

## 3. Observability and runbooks
| Alert | Initial action / escalation |
|---|---|
| Source inaccessible / scan errors | Check mount/read permissions and source host; show degraded; retry and reconcile; operator uses manual import only if authorized |
| No images | Distinguish expected idle from share outage via scan health; don't infer camera failure solely from vehicle-triggered silence |
| Backlog/deadline | Inspect oldest job, stage timings, worker heartbeat/model provider; reduce optional work without hiding coverage, scale after benchmark |
| Worker crash/lease expired | Supervisor restart, requeue expired lease; verify idempotent result and no source loss |
| Disk low | warn at proposed <30% free, block new intake at configured critical reserve, notify admin; retention dry-run only; never delete source |
| Model checksum/compatibility | disable task, expose unavailable/manual review, rollback to previous approved version |
| Bad OCR/background false association | quarantine session, manual split/correction, audit, review camera ROI; block wrong-vehicle report |
| Report export fails | approved snapshot remains, retry renderer, verify artifact hash |
| Security incident | revoke credentials, isolate host, preserve logs, notify privacy/IT owners, recover according to SECURITY |

Metrics export optional Prometheus/Grafana after operational need; structured logs + health dashboard baseline. Track actual queue/inference/deadline/quality/review data. No external telemetry by default. Proposed service availability 99.9% and RPO 24h/RTO 4h are planning targets only; confirm SLA. Set operating hours and on-call owner.

## 4. Backup, restore, migration and upgrades
Nightly proposed consistent DB backup (SQLite backup API during dev, pg_dump or managed physical backup in prod) and content-addressed evidence manifest; capture snapshot boundary so referenced blobs included, copy immutable blobs/report/model manifests and configs, encrypt backup, off-host copy, restrict access; include audit and authorization records, secrets separately. Verify checksums and restore monthly (proposed) to isolated environment; no private evidence in shared logs. Restore DB, blob paths/ownership, config/model versions, check counts/foreign keys/hash and approved reports, run smoke, only then cutover. Retention for backup separately approved. SQLite→PG migration in DB doc; preserve IDs and UTC. Upgrade: test staging, back up, pause intake or durable source scan, migrate, deploy pinned release, smoke and reconcile. Rollback app only if schema compatible; otherwise restore backup with explicit loss-window decision and rescan. Model rollback independent of app, prior in-flight runs pinned. No irreversible changes without approval. Document exact deployment commands, service accounts, paths, cert rotation and tested rollback once implementation exists.
