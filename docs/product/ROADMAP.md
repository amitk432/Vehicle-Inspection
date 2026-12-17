# Incremental implementation roadmap

No fixed budget or timeline approved. Each phase delivers runnable, tested increments on Mac; production deployment later. Codex should implement one vertical slice at a time, report blockers and actual test results; no placeholder screens passed off as functionality. Dependencies and gates below define order, not a promise of completion time.

| Phase | Build scope | Status / Exit evidence |
|---|---|---|
| 0 | Repo discovery, baseline docs, native environment doctor, sample feasibility, license review | Done (reorganized Dec 17) |
| 1 | FastAPI/Next.js/SQLite WAL/Alembic foundation, Argon2id auth, CSRF, RBAC, first-admin setup | Done (Studio v2.0) |
| 2 | Bulk upload, SHA-256 content-addressed blobs, per-event images, camera prefix parsing, quality metrics, similarity grouping | Done (Studio v2.0) |
| 3 | Durable lease-fenced DB job queue, read-only watch-folder connector with stable-file checks | Done (Studio v2.0; REST/S3 planned) |
| 4 | Local ONNX Runtime CPU pipeline: RF-DETR-S vehicle isolation, YOLOv9-t plate detection + redaction, `cct_s_v2_global` OCR grouping, SigLIP zero-shot ranking & similarity suggestions, colour estimate | Done (Studio v2.0) |
| 5 | Glassy Studio UI, CC0 3D body-type viewer with ray-cast pins, full-res SVG box annotator, modal finding reviewer, approval with incomplete precedence, immutable versioned reports & print/PDF | Done (Studio v2.0; CSV/XLSX exports pending) |
| 6 | Evaluation YOLO11m local damage detector (personal/eval only), opt-in plate-redacted NVIDIA NIM scan & second-look screening | Done for eval/personal POC (commercial/licensed model pending) |
| 7 | COCO confirmed-finding export (`GET /api/datasets/findings`); dataset versioning, formal data authorizations, scheduled training runner, model registry/rollback | COCO export done; training & dataset governance pending |
| 8 | Live database dashboard, settings & user admin; Selenium E2E for Studio, PWA offline shell, retention dry-run, backup/restore, audit viewer | Dashboard & user/model/connector settings done; Selenium/PWA/retention pending |
| 9 | Feasibility & pilot: complete capture traces, live folder/REST/S3 integration, camera ROI map, real labeled dataset, 30s benchmark | Pending (G1–G3) |
| 10 | Production hardening, PostgreSQL migration, TLS, backup/restore, monitoring, signed acceptance | Pending (G4) |
| Later | Previous inspection change detection, repair estimates, specific DMS/CRM/ERP, expanded coverage | Deferred |

## Priorities and dependency rules
POC vertical slice: Phase 0–5 plus basic UI and health. Do not wait for labelled data to implement manual review. Phase 6 damage inference depends on licensed weights and evaluation; absence does not block POC but does block claims of automated damage detection. Phase 7 training runner can be explicitly unavailable until compute and authorizations exist. Phase 8 UI should not hide unsupported capabilities. Live integration only Phase 9 after access; do not automate downloading from third-party app without explicit permission and interface. Production gate includes all confirmed scope or written exception with disabled/unavailable feature; no quiet scope reduction. Budget, hardware and accuracy sign-off remain deferred.

## Definition of done per phase
- Code runs locally using documented commands, actual tests executed and results recorded; no stale mocks, no fake progress or hardcoded metrics.
- Typed API, DB migration, error/loading/empty states, accessibility, permission checks and audit for feature; docs updated.
- Sample evidence and credentials not committed; models/license verified; resource usage measured where relevant.
- New ADR for changed technical decision; update traceability FR IDs and test IDs; report unresolved blockers with manual fallback.
- Deliver a concise handoff: implemented files, commands to start/test, measured results, limitations, next phase. Do not claim future work completed.
