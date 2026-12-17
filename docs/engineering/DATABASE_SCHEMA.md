# Database schema and persistence contract

Use SQLAlchemy 2.x and Alembic; SQLite WAL on local disk (`PRAGMA foreign_keys=ON`, `busy_timeout=30000`), PostgreSQL for future production scale.

## 1. Implemented Studio v2.0 schema (`backend/app/db/models.py`, migrations `0001`–`0003`)

| Table | Key columns | Constraints / notes |
|---|---|---|
| `users` | `id`, `username`, `display_name`, `role`, `password_hash`, `active`, `created_at` | `username` unique lowercase; Argon2id; roles `admin`, `inspector`, `operator`, `viewer` |
| `sessions` | `token_hash` (PK), `user_id`, `csrf`, `expires_at`, `created_at` | SHA-256 token hash only; cascade delete on user |
| `user_settings` | `user_id` (PK), `theme`, `nim_key_enc`, `nim_key_hint`, `nim_enabled`, `nim_model`, `nim_last_test` | Per-user Fernet-sealed NIM key (`DATA_DIR/.secret_key`, mode `0600`) |
| `connectors` | `id`, `kind`, `name`, `config`, `enabled`, `last_scan_at`, `last_result` | `folder` active; `rest`/`s3` planned |
| `batches` | `id`, `source`, `label`, `connector_id?`, `created_by?`, `created_at` | `source`: `upload` \| `folder` \| `api` |
| `blobs` | `sha256` (PK), `size`, `mime`, `width`, `height`, `created_at` | Immutable content-addressed original bytes (`blobs/{sha[:2]}/{sha}.bin`) |
| `cars` | `id`, `plate_text?`, `plate_source?`, `make?`, `model?`, `body_type?`, `identity_source?`, `identity_score?`, `model_candidates?`, `colour_name?`, `colour_hex?`, `colour_source?`, `dims?`, `dims_source?`, `embedding?`, `status`, `outcome?`, `version` | `status`: `pending_review` \| `approved` \| `amended`; `outcome`: `damage_found` \| `no_damage_found` \| `incomplete`; optimistic lock `version` |
| `images` | `id`, `batch_id`, `sha256`, `original_name`, `camera?`, `received_at`, `status`, `error?`, `car_id?`, `grouping?`, `suggested_car_id?`, `suggestion_score?`, `vehicle_box?`, `vehicle_score?`, `other_vehicles?`, `plates?`, `plates_checked`, `plate_text?`, `plate_prob?`, `colour_hex?`, `colour_name?`, `quality?`, `embedding?`, `provenance?` | Capture event distinct from `blobs`; `plates_checked` fail-closed gate before redaction/NIM |
| `findings` | `id`, `car_id`, `image_id?`, `kind`, `severity`, `panel`, `box?`, `note?`, `origin`, `screen?`, `screen_note?`, `score?`, `model_ref?`, `status`, `created_by?`, `decided_by?` | `origin`: `human` \| `nim` \| `local`; `status`: `proposed` \| `confirmed` \| `rejected`; `score` only for uncalibrated local detector (`0002`); `screen` second-look verdict (`0003`) |
| `reports` | `id`, `car_id`, `version`, `outcome`, `snapshot`, `reason`, `approved_by`, `approved_at` | `UniqueConstraint("car_id", "version")`; immutable JSON snapshot |
| `jobs` | `id`, `kind`, `ref`, `payload?`, `status`, `attempts`, `lease_owner?`, `lease_until?`, `error?` | Durable lease-fenced queue (`analyze_image`, `identify_car`, `damage_scan`, `screen_findings`, `nim_scan`) |
| `source_files` | `id`, `connector_id`, `rel_path`, `size`, `mtime_ns`, `state`, `image_id?`, `updated_at` | `UniqueConstraint("connector_id", "rel_path", "size", "mtime_ns")`; stability ledger |
| `audit` | `id`, `user_id?`, `action`, `entity`, `entity_id?`, `reason?`, `detail?`, `at` | Append-only audit log for auth, assignments, scans, finding edits, approvals, exports |

---

## 2. Target enterprise / pilot persistence specification

The full production entity specification below governs upcoming pilot and production phases (multi-lane sessions, panel coverage state, training dataset versioning, model registry/rollback, retention holds, and PostgreSQL migration):

UTC ISO8601 on API; timezone-aware timestamps or normalized SQLite UTC, convert to `Asia/Kolkata` for display. JSON portable via SQLAlchemy JSON; validate Pydantic schema. Enums via portable text/check constraints, not implicit arbitrary strings. Foreign keys restrict deletion for approved evidence; service-level retention handles dependencies. All mutable domain rows have `created_at`, `updated_at`, `version` optimistic-lock integer unless immutable. `id` means UUID PK; `*_id` foreign keys. Fields marked `?` nullable. All booleans default false unless noted. Sensitive columns never in unrestricted projections.

## Entity dictionary
| Table | Key fields beyond id | Constraints / notes |
|---|---|---|
| users | username, password_hash, display_name, active, last_login_at? | normalized username unique; Argon2id |
| roles | code, name | code unique: admin/operator/inspector/manager |
| user_roles | user_id, role_id | composite PK; audit grants |
| auth_sessions | user_id, token_hash, expires_at, idle_expires_at, revoked_at? | token hash unique, never raw |
| api_credentials | name, token_hash, scopes_json, expires_at?, revoked_at?, last_used_at? | scoped integration credential |
| settings | key, value_json, version, updated_by | unique key; schema and audit |
| sites | name, timezone, active | seed single site |
| lanes | site_id, name, active | unique site/name; row lock for session claim |
| sources | lane_id, name, mode, root_path, parser_config_json, active, last_seen_at?, health_code | mode manual/replay/live; configured root restricted |
| cameras | lane_id, code, label, active | unique lane/code; dynamic |
| camera_profiles | camera_id, revision, aliases_json, roi_json, calibration_json?, thresholds_json, entry_role, exit_role, direction_json?, created_by | unique camera/revision; immutable; camera current profile stored on cameras as current_profile_id? |
| vehicles | temp_code, plate_normalized?, plate_raw?, plate_state, make?, model?, colour?, body_type?, field_sources_json | temp_code unique, plate nonunique; state unknown/candidate/verified/temporary; do not auto-link on OCR alone |
| inspections | lane_id, vehicle_id?, inspection_code, source_mode, status, outcome, has_confirmed_damage, parent_inspection_id?, revision_no, first_observed_at?, last_observed_at?, closed_at?, draft_ready_at?, approved_at?, approved_by?, close_reason?, close_confidence?, coverage_warning?, active_run_id?, assigned_inspector_id? | inspection_code unique per revision via composite unique(code,revision_no); active lane collecting/finalizing uniqueness via partial index (live/replay lanes isolated); state constraints in ARCHITECTURE |
| import_batches | source_id?, created_by?, mode, client_key?, state, item_count, manifest_json? | client key unique per user when present; manual/replay/live contexts isolated |
| replay_runs | source_id, batch_id?, state, manifest_json, cadence_ms, created_by, started_at?, finished_at?, error_code? | isolated replay, never live; manifest records explicit simulated order and grouping |
| idempotency_records | actor_key, route, client_key, request_hash, status_code?, response_json?, expires_at | unique actor_key/route/client_key; concurrent duplicate guarded, different payload conflict |
| blobs | sha256, storage_key, byte_size, format, width, height, orientation, created_at | sha256 unique; immutable; private storage key; refcount derived |
| capture_assets | blob_id, source_id?, batch_id?, original_name, source_relpath?, generation, camera_id?, frame_index?, observed_at, accepted_at?, captured_at?, timestamp_origin, ingestion_state, transform_json, upload_item_key?, provenance_json | capture event independent of blob; timestamp_origin observed/manual/embedded/replay/unknown; no plate in path |
| source_ledger | source_id, relative_path, generation, asset_id, sha256, observed_size, observed_mtime?, disposition | unique source/path/generation; conflict generation recorded |
| inspection_assets | inspection_id, asset_id, assigned_by?, assigned_at, assignment_method, confidence?, active, reason? | unique inspection/asset; at most one active inspection assignment per asset except explicitly copied amendment evidence; audit history separate |
| processing_runs | inspection_id, run_number, status, model_set_json, config_digest, start_at?, finish_at?, failure_code? | unique inspection/run_number; immutable config; previous runs kept |
| jobs | dedupe_key, kind, payload_json, schema_version, state, priority, attempts, max_attempts, next_run_at, lease_token?, lease_expires_at?, heartbeat_at?, error_code?, run_id?, asset_id? | dedupe_key unique, job lease fencing |
| stage_results | run_id, asset_id?, task, stage_key, run_state, capability, model_version_id?, backend?, config_digest, elapsed_ms?, warnings_json, error_code?, result_json | stage_key unique; explicit no-run vs succeeded |
| artifacts | asset_id?, run_id?, type, storage_key, sha256, byte_size, width?, height?, transform_json?, created_at | immutable; type thumbnail/crop/mask/quality_overlay/report/dataset/model; no raw path exposure |
| quality_metrics | asset_id, run_id?, panel_code?, metric_version, metrics_json, flags_json, quality_state, region_json? | index asset/run, region coordinates canonical |
| plate_candidates | asset_id, run_id, raw_text?, normalized_text?, raw_score?, crop_artifact_id?, model_version_id?, state | background rejected; no plaintext in logs |
| panel_observations | run_id, asset_id, panel_code, viewpoint, bbox_json?, mask_artifact_id?, visibility, quality_state, confidence?, model_version_id?, source | multiple views/partial masks |
| panel_coverage | inspection_id, run_id?, panel_code, applicability, state, evidence_refs_json, human_verified, reviewer_id?, note? | unique inspection/panel; coverage not damage status |
| damage_observations | run_id, asset_id, panel_code, damage_code, bbox_json, mask_artifact_id?, raw_score?, calibrated_probability?, model_version_id?, origin, quality_flags_json | immutable raw prediction / explicit manual source; original prediction never edited |
| findings | inspection_id, current_revision_id?, state, created_by?, created_at | state proposed/accepted/rejected/merged; current pointer |
| finding_revisions | finding_id, revision, damage_code, panel_code, severity, size_category, geometry_json, rationale?, decision, author_id?, origin, prior_revision_id?, created_at | unique finding/revision; immutable; decision review status; coordinates linked to asset |
| finding_observations | finding_id, observation_id, linked_by?, method, reason?, active | composite PK; merge/split audited |
| review_events | inspection_id, user_id, action, entity_type, entity_id, before_json?, after_json?, reason?, created_at | immutable; don't store credential data |
| reports | inspection_id, revision_no, snapshot_json, snapshot_sha256, status, created_by, approved_at?, created_at | unique inspection/revision; immutable approved snapshot; status draft/approved/superseded |
| report_artifacts | report_id, format, artifact_id, generated_at | unique report/format; generation retry separate |
| data_authorizations | scope_type, scope_id, purpose, granted_by, reference, granted_at, expires_at?, revoked_at? | purpose inspection/training; current authority checked at export and training |
| annotations | asset_id, finding_revision_id?, taxonomy_version, label_json, status, approved_by?, approved_at?, authorization_id?, created_at | reviewed labels; uninspectable/negative/positive distinct |
| datasets | name, created_by, description | logical collection |
| dataset_versions | dataset_id, revision, manifest_hash, manifest_artifact_id?, state, created_by, created_at | unique dataset/revision; immutable after freeze |
| dataset_items | dataset_version_id, asset_id, annotation_id?, split, group_key, derivative_artifact_id? | unique dataset/version asset+annotation via explicit item key; group_key stable across split; train/val/test |
| model_versions | task, name, version_label, artifact_id?, checksum, license_json, provenance_json, input_output_json, runtime_json, capability, state, eval_report_id?, created_at | unique task/name/version; state candidate/approved/active/retired/rejected |
| model_activations | task, model_version_id, previous_model_id?, approved_by, activated_by, activated_at, reason | current active per task via separate active_models pointer or transaction; immutable history |
| active_models | task, model_version_id, config_digest | task PK; atomically changed |
| training_runs | dataset_version_id, base_model_id?, state, trigger_reason, scheduled_at?, approved_by?, config_json, result_model_id?, logs_artifact_id?, started_at?, finished_at? | queued/pending_approval/running/completed/failed/cancelled; separate runner |
| evaluation_reports | model_version_id, dataset_version_id, metrics_json, thresholds_json, decision, artifact_id?, reviewer_id?, created_at | held-out results immutable |
| retention_holds | entity_type, entity_id, reason, created_by, expires_at?, released_at? | hold overrides deletion |
| audit_events | actor_id?, actor_type, action, resource_type, resource_id, request_id?, detail_json, created_at | append-only application policy; restrict DB write access; no secrets |
| event_outbox | seq integer PK, event_type, entity_id, entity_version?, payload_json, created_at | resumable SSE; retention with snapshot fallback |

## Invariants / indexes
- `inspections(status,source_mode,created_at)`, `(vehicle_id,created_at)`, `(approved_at,outcome)`, `(assigned_inspector_id,status)`; `vehicles(plate_normalized)` not unique; `capture_assets(camera_id,frame_index)`, `(source_id,observed_at)`, `(batch_id)`; `jobs(state,next_run_at,priority)` and lease expiry; `findings(inspection_id,state)`, `panel_coverage(inspection_id,state)`, `audit_events(resource_type,resource_id,created_at)`, `annotations(status,approved_at)`, `source_ledger(source_id,relative_path)`. Index FK columns used for queries. Use SQLAlchemy dialect-specific partial unique index for active live lane sessions, or enforce with locked lane + active pointer and integration test; never rely on UI.
- Approval transaction: lock inspection version/status; require reviewer role, every applicable panel reviewed or explicit incomplete reason, no unresolved proposed finding (accept/reject/defer with incomplete reason), identity verified or temp ID, current run unchanged; snapshot findings/coverage/vehicle/brand/model versions/evidence hashes; set status approved/outcome; append audit/event and report generation job. Existing approved report cannot be mutated. Report artifact creation is retryable independently.
- Update metadata/annotation/assignment with `If-Match` version; on conflict return 409/412 current revision, do not overwrite. Audit prior/new values without sensitive overlogging. Every mutation and event same transaction where possible.
- Job claim/lease and stage commit require matching lease token. Store output blob then commit refs; orphan sweep after grace. No deletion of shared blobs until all approved evidence, holds, dataset versions and other references are resolved. Retention dry-run + approval + audit; purge derived artifacts consistently, retain minimal tombstone if policy permits.
- SQLite → Postgres migration: create schema via Alembic, maintenance mode, consistent backup, export typed rows in FK order, preserve UUIDs/UTC/hash, reset sequence, verify row counts and sample/full blob hashes, run acceptance tests, switch config and retain rollback backup. Test fresh migration and upgrade on both DBs.
