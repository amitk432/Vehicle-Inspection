# Requirements baseline and decision register

Date 2026-12-12. Source: user-confirmed questionnaire rounds and final sign-off in this conversation. `Confirmed` means the user selected it; `Proposed` is an engineering choice; `Deferred` is intentionally not yet approved. The following records preserve all decisions, including superseded initial alternatives.

## Confirmed baseline
| Area | Decisions |
|---|---|
| Business | Automotive service centre in India; single-client enterprise, one site initially; passenger cars/SUVs; working name not decided |
| Source | 3–4 fixed cameras, nominal 1 image/s, shared folder later, no upstream code/API or vehicle/session metadata; one active vehicle at a time, stops at camera positions, images only when present |
| Current development | Manual downloads now; live folder integration later; first version supports manual upload AND simulated live folder ingestion |
| Files | User confirms globally unique source filenames; actual naming sample camera prefix + frame number; timestamps not known; design robust to collisions and replays; dynamic camera configuration |
| Session | Automatic exit detection with timeout and manual override; automatic start/finish; plate unreadable → manual correction or temporary ID |
| Coverage | Front, rear, left and right exterior; mark invisible panels not inspected and allow manual evidence upload; roof/underbody not required |
| Damage | All standard exterior damages plus panel inconsistencies and unknown anomalies; severity minor/moderate/severe; approximate size categories; minimum detectable damage size after feasibility |
| Review | Human verification every inspection; add/remove/modify with audit; outcomes damage found/no damage detected/incomplete/needs review |
| Metadata | Number plate required capability, make/model/colour/body type; no prior-damage comparison until future phase |
| Reports | English, configurable company logo/name/contact; PDF, CSV, Excel and API integration; repair cost later; specific external integrations undecided |
| AI | Self-hosted; free/open-source pretrained models first, custom training later; cameras/lighting fixed; can collect more images; internal training reuse with appropriate authorization; retraining after configurable approved-label count, scheduled with approval |
| Evaluation | Per-class precision/recall targets after feasibility; sample 20 images may not be same vehicle, damage labels unknown |
| Infrastructure | <100 vehicles/day; 30 s after final image for AI draft; on-prem, no dedicated GPU, internet available; original retention configurable; training environment after POC |
| UI & roles | Web/PWA; dark and light themes; admin, operator, inspector, manager |
| Dev hardware | Native MacBook Air M2, 8 GB unified RAM, 100 GB available; user-reported macOS 27.2.1 (26B131), verify via `sw_vers`; budget not decided |
| Release | Complete confirmed scope incrementally, no requirement to buy hardware immediately |

## Proposed engineering decisions (not new user confirmations)
| ADR | Choice and rationale | Alternative / change condition |
|---|---|---|
| ADR-01 | Modular monolith, separate native inference worker; minimal operational overhead | Split services only if measured scale/failure isolation demands |
| ADR-02 | SQLite WAL on local disk for dev, PostgreSQL prod; SQLAlchemy/Alembic | Do not place SQLite WAL on network share |
| ADR-03 | DB durable job queue with leases, local content-addressed evidence; no Redis/RabbitMQ initially | Add broker only if throughput or distributed workers require |
| ADR-04 | Native ARM64 Python + Node; ONNX CPU baseline, optional CoreML/MPS | GPU runtime after compatibility benchmark |
| ADR-05 | REST `/api/v1` + resumable SSE; same-origin UI proxy | No WebSocket required unless collaborative editor scope changes |
| ADR-06 | Configurable camera parser, ROI profiles, one active collecting session per lane; uncertain assets unassigned | Add capture metadata if upstream becomes available |
| ADR-07 | Workflow status separate from business outcome; immutable approval revisions | Incomplete outcome takes precedence; damage flags retained |
| ADR-08 | Source bytes content hash separate from event identity; no destructive dedupe | Hard links permitted only within trusted evidence storage |
| ADR-09 | Real generic detector first, damage segmentation adapters with explicit unsupported status | Choose exact weights only after compatibility, licensing and test gate |
| ADR-10 | Original evidence restricted; redacted training derivative preferred, authorization recorded | Use originals for training only where separately authorized |
| ADR-11 | Manual confirmation for historical import; replay isolated; no arbitrary cross-camera timestamp synthesis | Align only when live evidence supports ordering |
| ADR-12 | Provisional local development defaults: 2 stable stat checks 1 s apart, 10 s idle timeout in replay, 2 s grace after positive exit, 60 s scan reconciliation, 3 retries, 20 MB/file and 24 MP cap, single worker | Tune from traces; timeout not proof of exit and must fit 30 s budget; dev defaults not live approval |
| ADR-13 | Local account auth, Argon2id, opaque cookie sessions; HTTPS for LAN; avoid heavyweight identity provider initially | Add OIDC if client requires |
| ADR-14 | Suggested admin retention default: 90 days originals, disabled automatic deletion until policy approved; preserve linked reports/holds/training eligibility | Client chooses retention by data class and applicable law |
| ADR-15 | Provisional UI/performance/recovery targets documented; production sign-off separate | Do not interpret planning figures as measured results |

## Deferred decision register
| ID | Decision / missing evidence | Owner and gate | Interim behaviour |
|---|---|---|---|
| D01 | Actual live folder path, SMB/NFS/local, read rights, transfer completion protocol, access owner | Service-centre IT before live pilot | Manual import/replay only |
| D02 | Filename uniqueness and camera prefix/suffix across inspections, timestamp availability, index reset/wrap, write rate | IT + engineering; inspect full live trace | Configurable parser; preserve original names, flag conflicts |
| D03 | Camera positions/ROIs, exit view, calibrated lens if available, true coverage across 3–4 views | Site operator + engineering before pilot | Dynamic mapping; unknown camera/view unassigned |
| D04 | Actual stops, max pause, intervehicle gap, late arrival and ordering | Operator + engineering; complete capture traces | Timeout provisional, manual override; ambiguous end needs review |
| D05 | Whether samples are same vehicle; actual damage ground truth, plate evidence | Inspector before evaluation | Unlabelled, no forced grouping or accuracy claim |
| D06 | Minimum visible defect size/contrast, panel suitability with fixed lighting | AI lead + inspector after feasibility | Unknown/poor quality; no size guarantee |
| D07 | Exact licensed weights, training datasets, ANPR model and make/model accuracy | AI lead + licence review before model enablement | Real approved generic model baseline; unsupported tasks explicit |
| D08 | Per-class acceptance thresholds, sample sizes, validation confidence bounds | Client + AI lead before production | No production accuracy claim; candidate labelled experimental |
| D09 | Budget, GPU/CPU, training compute and storage/backup hardware | Client + IT after benchmarks | Mac native dev, no purchases |
| D10 | Retention for originals, reports, training, backups; deletion and holds | Client privacy owner before live data | Configurable; no destructive retention task enabled |
| D11 | Authority record for actual images and reuse, notices, access/retention obligations | Client privacy owner before training or production | Authorized only; missing record means ineligible |
| D12 | ERP/CRM/DMS/API consumers, SSO, certificate/DNS, SLA, RPO/RTO | IT + client before rollout | Local auth and read-only API contract; proposed targets only |
| D13 | macOS build and available versions/architecture, actual memory/storage | Developer Phase 0 | Run environment doctor, lock supported versions |
| D14 | Severity and size rubric calibrated to visible examples, panel applicability | Inspector + client before damage pilot | Manual `unknown` permitted, no mm |
| D15 | Final brand, logo, colours/contact info | Client before branded production report | Neutral working title, configurable |
| D16 | Training minimum count, frequency, model promotion and rollback authority | AI lead/manager before candidate training | Proposed 200 approved annotations minimum trigger only, configurable; never train just because count reached |
| D17 | Operational acceptance for incomplete reports and escalation | Manager before production | Allow explicitly incomplete approval with reason; no clean label |

D01–D17 do not block baseline software development unless the affected action would violate authorization or license. Production pilot/release must close applicable blockers with evidence, named approver and timestamp. Changes to confirmed scope require explicit user approval; record in ADR instead of silently rewriting baseline.
