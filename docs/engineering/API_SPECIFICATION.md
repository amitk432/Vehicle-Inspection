# API specification | Studio v2 & Enterprise Contract

## 1. Implemented Studio v2.0 API (`backend/app/api/`, prefix `/api`)

Same-origin cookie authentication (`vi_session` HttpOnly/SameSite=Lax + `x-csrf-token` header + `Origin` allowlist check for unsafe methods). Next.js proxies `/api/*` from `127.0.0.1:3088` to FastAPI `127.0.0.1:8088`. Role hierarchy: `viewer < operator < inspector < admin`. Error responses return `{"detail": "...", "request_id": "..."}` with `X-Request-ID` header and no stack traces.

| Method & path | Min role | Purpose |
|---|---|---|
| `GET /api/health` | public | Process health check (`{"ok": true}`) |
| `GET /api/auth/state` | public | Returns `{"needs_setup": bool}` for first-admin bootstrap |
| `POST /api/auth/setup` | public (once) | Creates initial `admin` user when DB has zero users (409 thereafter) |
| `POST /api/auth/login` | public (rate-limited) | Authenticates credentials, sets session cookie + returns CSRF token |
| `POST /api/auth/logout` | session | Revokes active session and clears cookie |
| `GET /api/auth/me` | session | Current user identity + CSRF token |
| `POST /api/auth/password` | viewer | Changes current user password |
| `GET /api/dashboard` | viewer | Live DB KPIs, 30-day activity, calendar, breakdowns, queue, disk usage, capabilities |
| `GET /api/system` | viewer | Installed model file status/bytes/licenses, capabilities, runtime info |
| `GET /api/catalog` | viewer | Built-in vehicle catalogue (make, model, body type, dimensions in mm) |
| `GET/POST /api/batches` | viewer / operator | List batches; multipart upload up to 500 files/chunk (40 MB/file), SHA-256 blob dedupe, per-event images |
| `GET /api/images`, `GET /api/images/{id}` | viewer | Filter images (`car`, `status`, `batch`, `unassigned`); read metadata, boxes, plates, quality, provenance |
| `GET /api/images/{id}/file` | viewer | Serves `variant=original` \| `thumb` \| `redacted` (409 if `plates_checked` is false) |
| `POST /api/images/{id}/assign`, `/unassign`, `/retry` | operator | Assign to existing/new car, unassign, or requeue failed/no-vehicle image |
| `POST /api/images/accept-suggestions`, `/assign-bulk` | operator | Confirm grouping suggestions or bulk-assign selected photos with audit reason |
| `GET /api/jobs` | viewer | Pending/running/done/failed job counts and recent failure details |
| `GET/POST /api/connectors`, `PATCH /api/connectors/{id}`, `POST /api/connectors/{id}/scan` | viewer / admin / operator | Read-only watch folder management & stability scans (`rest`/`s3` return 422 planned) |
| `GET /api/cars`, `GET /api/cars/{id}` | viewer | Search/filter vehicles; inspect full images, similarity groups, findings, reports, active jobs |
| `PATCH /api/cars/{id}`, `POST /api/cars/{id}/merge` | inspector | Version-checked (`version`) metadata/dims/identity update or car merge; reopens approved car as `amended` |
| `POST /api/cars/{id}/findings`, `PATCH /api/findings/{id}` | inspector | Create bounded human finding (`origin=human`, `status=confirmed`) or decide/edit AI proposal |
| `POST /api/cars/{id}/damage-scan`, `/nim-scan`, `/screen` | inspector | Queue local YOLO11m scan, opt-in plate-redacted NIM scan, or NIM second-look screening |
| `POST /api/cars/{id}/approve`, `GET /api/cars/{id}/reports/{version}` | inspector / viewer | Approve immutable versioned report snapshot (`incomplete` takes precedence); read snapshot |
| `GET /api/datasets/findings` | admin | Export confirmed boxed findings in COCO JSON format |
| `GET/PUT /api/settings/profile` | viewer | Update display name and theme preference (`system`, `dark`, `light`) |
| `GET/PUT/DELETE /api/settings/nim`, `POST /api/settings/nim/test` | viewer | Manage Fernet-encrypted per-user NIM key, enable toggle, model selection, and live vision probe |
| `GET/POST /api/users`, `PATCH /api/users/{id}` | admin | Manage local user accounts, roles, and activation status |

---

## 2. Target Enterprise / Pilot API Contract (`/api/v1` and SSE)

Base `/api/v1`, JSON UTF-8 unless multipart/binary. Generate OpenAPI from FastAPI/Pydantic; generate TS types/client and CI diff. This section defines the planned enterprise contract for future pilot/production phases (resumable SSE outbox, dedicated PDF/CSV/XLSX export workers, dataset/model governance endpoints, and scoped integration tokens):

Use same-origin cookie auth (opaque session, CSRF token for unsafe methods); integration token scoped to approved reports. UTC ISO8601 timestamps, UUID IDs, source-oriented pixels, enums from PRD/DB. `X-Request-ID` generated/validated, never expose stack traces. Cursor pagination `limit` default 25 max 100, `cursor`, stable sort by timestamp+ID, response `{items,next_cursor,total?}`. Query filters validated. Role abbreviations A admin, O operator, I inspector, M manager; explicit multi-role grants. Authenticated reads scoped to site and assignment policy. Admin does not automatically approve inspections.

## Endpoints
| Method/path (relative to base) | Role | Request/result |
|---|---|---|
| POST /auth/login | public rate-limited | username/password; session cookie + CSRF; 200 user |
| POST /auth/logout | all | revoke session, 204 |
| GET /auth/me | all | identity, roles, capabilities |
| GET/POST /users | A | list/create, never hash returned |
| PATCH /users/{id} | A | active/roles/password reset workflow, version |
| GET /dashboard | all | date range/mode, defined KPIs and health |
| GET/POST /sources | A (O read) | mode, root, parser, enabled; no arbitrary client path |
| PATCH /sources/{id} | A | validated config, version |
| POST /sources/{id}/scan | A/O | async scan job, 202 |
| GET /sources/{id}/health | A/O | last scan/seen/error/backlog |
| GET/POST /cameras | A/O read, A write | dynamic registry, ROI and aliases |
| PATCH /cameras/{id} | A | versioned profile, not destructive rename of historic source |
| POST /imports | O/I | create batch, mode manual, 201 |
| POST /imports/{id}/assets | O/I | multipart one file + item_key, optional camera/capture time; 202 |
| POST /imports/{id}/complete | O/I | finish batch, 202; does not auto-assume same vehicle |
| GET /imports/{id} | O/I/A/M | accepted/rejected/queued asset outcomes |
| GET /assets | O/I/A | filter batch, camera, assignment, quality |
| GET /assets/{id} | authorized | metadata, quality, provenance, links to permitted evidence |
| GET /assets/{id}/original | authorized evidence | private binary, no-store, safe content-type |
| GET /artifacts/{id}/content | authorized evidence | private derived bytes |
| PATCH /assets/{id}/mapping | O/I | camera, frame, optional timestamp provenance; audit |
| POST /replays | A/O (dev only) | allowlisted sample set, cadence, manifest, isolated lane; 202 |
| GET /replays/{id} | A/O | progress, stop status |
| POST /replays/{id}/cancel | A/O | explicit stop, not approved reports |
| GET/POST /inspections | all read, O/I create | filters; create manual/live-override session, 201 |
| GET /inspections/{id} | all scoped | session, coverage, findings, run/capability |
| PATCH /inspections/{id}/vehicle | O/I | vehicle attrs, plate state, expected version |
| POST /inspections/{id}/assets | O/I | assign asset IDs, reason; invalidate review |
| POST /inspections/{id}/finish | O/I | close reason; 202, version |
| POST /inspections/{id}/cancel | O/I | reason; preapproval only |
| POST /inspections/{id}/split | O/I | asset IDs, reason, version; transactional |
| POST /inspections/{id}/merge | O/I | target/source versions and reason; no approved sessions |
| POST /inspections/{id}/process | O/I | async new run; explicit requested tasks, no hidden retraining |
| GET /inspections/{id}/runs | all scoped | history and pinned config |
| GET /inspections/{id}/coverage | all scoped | panel statuses and evidence |
| PATCH /inspections/{id}/coverage/{panel} | I | status, verification, evidence, reason |
| GET/POST /inspections/{id}/findings | all read, I create | human annotation with original coords |
| PATCH /findings/{id} | I | revision of type/panel/geometry/severity/size/decision/reason |
| POST /findings/{id}/merge | I | linked evidence, source IDs, versions, reason |
| GET /findings/{id}/revisions | all scoped | prior immutable records |
| POST /inspections/{id}/approve | I | version, coverage acknowledgement, incomplete reason if needed; 202 |
| POST /inspections/{id}/amend | I | reason; creates draft revision, 201 |
| GET /reports | all scoped, integration approved scope | approved/draft filter according to role |
| GET /reports/{id} | all scoped (integration approved only) | snapshot metadata, statuses, authorized content |
| POST /reports/{id}/exports | I/M/A/O (O approved only, scoped) | format pdf/csv/xlsx; 202 if not already rendered |
| GET /reports/{id}/exports/{format} | authorized | binary 200, 409 not ready; integration approved only |
| GET /vehicles | all scoped | plate/temp metadata search, no cross-visit damage comparison |
| GET /jobs/{id} | scoped A/O/I | progress, retries, safe error |
| POST /jobs/{id}/retry | A/O scoped | retry permitted dead/transient jobs, 202 |
| GET /events | all scoped | SSE authorized event feed |
| GET/POST /annotations | I (A/M read) | create annotation from reviewed finding or verified normal/unknown |
| POST /annotations/{id}/approve | I | eligibility, authority, quality check |
| GET/POST /datasets | A/M | collection/version management |
| POST /datasets/{id}/versions | A/M | selection, group split seed, 201 |
| POST /dataset-versions/{id}/freeze | A/M | validate no leakage and auth, immutable |
| POST /dataset-versions/{id}/export | A/M | authorized COCO + manifest, async |
| GET/POST /models | A/M read, A register | metadata and reviewed artifact; no arbitrary remote URL execution |
| GET /models/{id}/evaluation | A/M | metrics and gate decision |
| POST /models/{id}/approve | M | signed evaluation evidence, reason |
| POST /models/{id}/activate | A | manager approval required, atomic pointer |
| POST /models/{id}/rollback | A | previously approved version, reason |
| GET/POST /training-runs | A/M | create pending approval schedule |
| POST /training-runs/{id}/approve | M | explicit authorization, no Mac concurrent training |
| POST /training-runs/{id}/cancel | A/M | cancel job and preserve logs |
| GET/PATCH /settings | A | versioned settings, branding, retention dry-run policy |
| POST /retention/preview | A | candidate IDs/bytes, no deletion |
| POST /retention/execute | A | approved policy/preview token, audit, holds checked again |
| GET /audit | A/M | filtered paginated restricted audit |
| GET /health/live | local health | minimal process up |
| GET /health/ready | local health | dependencies, readiness; no secrets |
| GET /capabilities | all | model/task state, reason, model version, supported classes |

## Example contracts (illustrative only, no actual predictions)
`POST /imports` with `Idempotency-Key: <client-generated UUID>` body `{"mode":"manual","label":"Sample import"}`. Upload multipart `file`, `item_key`, optional `camera_code`, `captured_at`, `timestamp_origin=manual`. Accept returns 202 `{asset_id,job_id,state:"queued"}`; reject item 415/413/422 without discarding other accepted items. Batch completion returns accepted/rejected/unknown counts. Manual upload default unassigned.

`GET /inspections/{id}` example shape:
```json
{
  "id":"<uuid>","inspection_code":"INS-20261212-000001","revision_no":1,"version":4,
  "source_mode":"manual","status":"needs_review","outcome":"needs_review",
  "has_confirmed_damage":false,"vehicle":{"plate_state":"temporary","plate_normalized":null,"make":null,"model":null,"colour":null,"body_type":null},
  "coverage":[{"panel_code":"left_front_door","state":"partial","human_verified":false,"evidence_asset_ids":[]}],
  "tasks":[{"task":"damage","capability":"unavailable","run_state":"not_run","reason":"MODEL_NOT_CONFIGURED"}],
  "findings":[],"deadline":{"last_observed_at":null,"draft_ready_at":null,"elapsed_ms":null,"missed":null}
}
```
Human finding create: `{asset_id,panel_code,damage_code,geometry:{type:"polygon",coordinate_space:"canonical_source_px",points:[[100,120],[130,125],[125,140]]},severity:"minor",size_category:"unknown",rationale:"Inspector observed visible mark"}`. Validate polygon bounds, nonzero area, finite coordinates, asset membership, enum and reason. Response origin human, confidence null. AI observation fields separate from editable finding; mask ID not user path. `PATCH` and transitions use `If-Match: "4"` (version); response ETag updated, stale 412, invalid transition 409. `POST .../approve` body `{acknowledge_review:true,identity_confirmed:true,incomplete_reason:null}`; server computes outcome rather than trusts requested outcome. Returns `{report_id,job_id,status:"approved"}` once snapshot committed; export pending independently.

Error envelope `{error:{code:"SOURCE_UNAVAILABLE",message:"Source folder is unavailable",details:{},request_id:"..."}}`. 400 bad request, 401 unauth, 403 forbidden, 404 absent/hidden, 409 conflict/state, 412 stale version, 413 too large, 415 unsupported, 422 invalid fields, 429 rate, 503 unavailable. 507 insufficient storage when appropriate. Never 200 empty result on stage failure. Retry only idempotent transient actions. Idempotency key scope user+route+body hash; same key different payload → 409; persist response and expiry; job-level dedupe independent.

SSE `id: 123`, `event: inspection.updated`, `data: {"id":"<uuid>","version":5,"status":"processing"}`. Event types source.health, asset.ingested, job.updated, inspection.updated, review.required, report.ready, capability.updated, training.updated. No pixels/plate in event payload. Authorize per entity, heartbeat, reconnect Last-Event-ID, if retention gap emit reset and client refetch. Poll fallback. Long tasks always return 202 with job reference; no HTTP connection held for inference. API integration initially read-only approved reports with token scopes `reports:read`, `reports:export` and revocation; customer-specific outbound webhooks/CRM deferred. Rate limiting and audit exports.
