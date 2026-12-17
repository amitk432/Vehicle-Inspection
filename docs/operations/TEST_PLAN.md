# QA, automation and release test plan

## 1. Strategy
Test pyramid: pytest for pure domain, ingestion, image math and jobs; HTTPX integration against FastAPI + temporary local SQLite; PostgreSQL integration in CI; Vitest/React Testing Library for frontend; Selenium WebDriver for desktop workflow (browser drivers matched to installed browser, screenshots on failure); Locust for ingestion/review load, Python benchmark for model memory and latency. Use synthetic nonpersonal image fixtures for deterministic behavior and approved original samples kept out of Git; unit-test mocks only, never inject simulated results into normal application. Real model smoke test gated by reviewed weights; if missing report skipped/blocked, not passed. Test data reset by isolated test DB/temp roots; no destructive commands against user source. CI lint/typecheck/format, migrations, unit/integration, frontend build, security/dependency/license checks, E2E smoke. Log actual executed commands and results. Store reports and screenshots without private data unless authorized.

## 2. Functional acceptance cases
| Test | Requirements | Scenario / expected result |
|---|---|---|
| T01 | FR01,26 | bootstrap admin, login, wrong password/rate, logout, disabled account; no default password; role and CSRF enforced |
| T02 | FR02,05,07 | import 20 named files; 20 events and blobs, actual 1920×1080, camera groups 10/10, RearLeft 04 possible gap, unknown cross-camera group |
| T03 | FR02,07 | upload JPG/PNG/WebP, truncated/corrupt/animation/oversize, MIME mismatch; accepted persist, reject individually, no crash |
| T04 | FR03,04,07 | replay atomic writes at manifest cadence, incomplete write, rename, duplicate event, overwrite same name different hash; one event per generation, safe retry, source unchanged |
| T05 | FR03,04 | watcher crash/restart and network reconnect; rescan reconciles, no lost accepted file or duplicate jobs |
| T06 | FR05,22 | camera unknown/custom prefix/numeric sort (2 before 10)/case, dynamic mapping, parser invalid; no hardcoded four names |
| T07 | FR06,09 | target enters ROI, background parked car remains; no false active session; partial cropped vehicle candidate routed correctly |
| T08 | FR06 | stop between cameras, out-of-order/late frame, timeout/manual finish, next vehicle; no unsafe forced grouping, reason/audit, at most one active live session |
| T09 | FR06,17 | split/merge unapproved, concurrent start; transactional membership, review invalidated, approved immutable |
| T10 | FR08 | actual near-white metric >=250 per channel and blur/quality flags; test known pixels, reproduce 15.84%/0.30% group averages within rounding; full-frame not panel |
| T11 | FR09,25 | approved generic detector actual output on sample; provider and model hash saved; missing/invalid model returns unavailable/failed, no fake boxes |
| T12 | FR10 | readable/unreadable/conflicting plate crops, background plate, nonstandard format; no invented characters, temp ID and manual correction |
| T13 | FR11,18 | panel not visible, partial/poor quality, manual supplementary evidence; coverage remains incomplete until reviewed usable |
| T14 | FR12,13 | authorized damage model produces actual outputs if configured; unsupported class explicit, anomaly not confirmed damage; no empty success on error |
| T15 | FR14 | near-identical frames and distinct defects; preserve originals, no false destructive merges, inspector override |
| T16 | FR15,16 | polygon/box at multiple zoom/pan/resizes, inverse transforms, manual confidence null, severity unknown allowed, undo and audit |
| T17 | FR16,17 | accept/reject/add/modify, conflicting two inspectors; stale 412, no lost edits, prior AI evidence immutable |
| T18 | FR17 | complete reviewed with damage → damage_found; complete reviewed no damage → no_damage_detected; missing view + damage → incomplete + has_confirmed_damage true; no auto approval |
| T19 | FR17,18,20 | late asset after approval requires amendment; prior snapshot/hash/PDF unchanged; new approved revision supersedes |
| T20 | FR20 | English branded PDF/CSV/XLSX correct findings, coverage, provenance, revision, reviewer; formula injection cells escaped; draft watermark, export auth |
| T21 | FR19,21 | dashboard metrics from DB, filter modes/dates, zero/stale/error; replay excluded default, pagination stable |
| T22 | FR21 | SSE events reconnect with Last-Event-ID, gap reset, unauthorized entity not emitted; poll fallback |
| T23 | FR23 | approval and authorization required, revocation blocks export, group split no leakage, COCO shape valid, uncertain labels excluded |
| T24 | FR24,25 | annotation threshold creates pending request, no unapproved training/activation, candidate failure preserves active, rollback pinned versions |
| T25 | FR26 | retention dry-run/execute, hold and report dependency, backup restore hashes, no upstream delete |
| T26 | FR27 | dark/light, 1440/1280/768/390 view, keyboard-only, focus, contrast, reduced motion, PWA shell offline private content not cached |
| T27 | FR28 | scoped integration token only approved reports, expired/revoked forbidden, versioned OpenAPI contracts |
| T28 | FR07,25,26 | worker crash mid job, lease expiry, duplicate worker stale lease, disk full, DB locked; no silent loss, retry/dead visible, old lease fenced |
| T29 | FR17,20 | report renderer fails after approval; snapshot remains approved, retry export creates consistent artifact, no duplicate approval |
| T30 | FR04,06,12 | real site pilot trace 3–4 cameras, stop/exit/no vehicle, actual 30s measurement, no wrong session, quality and unsupported classes visible |

## 3. Security and performance tests
- IDOR across image/artifact/report/inspection/SSE, role tampering, token expiry, CSRF, XSS via names/notes, SQL injection, symlink/root traversal, malicious model hash, image decompression bomb, CSV formula injection and hidden raw paths. No raw OCR/credentials in logs. Test logout cache purge, no PWA private cache. All critical/high findings fixed or deployment blocked.
- Replay nominal 3–4 images/sec at 1 FPS/camera, with 30s/long pause/late/out-of-order/corrupt/duplicate/faster burst; use representative file sizes and real model config; manual review load concurrently. Track arrival → stable → accepted → queue → stages → draft timestamps and deadline; proposed P95<=30 s on target production hardware, every violation visible. Run sustained test covering 100 vehicle/day equivalent and burst, record queue max depth/age, memory, disk, CPU/GPU, no loss. M2 development benchmark separately, no production claim. Use approved image sets only. Measure API p95 and frontend load under target LAN conditions; provisional read p95 <=500 ms excluding image downloads/inference, UI usable <=2s; tune after pilot.
- Recovery: kill worker after writing temp artifact/before commit and after commit, reboot simulated; lease rescan; restore isolated backup DB+blobs, validate row counts, hashes, reports and RBAC. Network outage source mounted read-only; source content hashes unchanged. Disk quota failure safe; report/job retries. PostgreSQL migration and downgrade/restore procedure tested.

## 4. Test evidence and release criteria
Each case ID, preconditions, test data manifest, steps, actual result, status pass/fail/blocked/skipped, commit, environment, screenshot/log location and defect ID. No invented test result. Severity P0 integrity/security/wrong-vehicle/false clean = release blocker; P1 workflow/major degradation; P2 cosmetic. Exit POC: all foundation tests relevant to phases pass, missing AI classes explicit, real generic model smoke evidence, manual review and PDF round-trip. Pilot: T30 plus authorized model candidate evaluation, session boundary/coverage verified, operator sign-off. Production: all applicable P0/P1 functional cases, model gates G1–G4, performance/recovery/privacy/hardware sign-off, no critical/high defects. Human approval never removed to speed up processing. Traceability table above links all FR01–28; maintain in code [test-results.md](../reports/test-results.md) and test annotations as features implemented.
