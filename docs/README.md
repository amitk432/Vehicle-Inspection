# Documentation Index

[Run the project](../README.md) · [Implementation Status](implementation-status.md) · [Test Results](reports/test-results.md) · [Sample Inventory](reports/samples.md) · [Dependencies](reports/dependencies.md) · [Architecture Decisions](adr/)

All project documentation is organized by domain below.

## Product

- [PRD.md](product/PRD.md) — Product scope, user roles, Studio v2.0 capabilities, FR-01..28 requirements, inspection semantics, NFRs, and release gates
- [DECISIONS.md](product/DECISIONS.md) — Confirmed business baseline, engineering defaults, and deferred decision register (D01–D17)
- [ROADMAP.md](product/ROADMAP.md) — Phased implementation roadmap, current Studio status, and definitions of done
- [UI_UX_SPECIFICATION.md](product/UI_UX_SPECIFICATION.md) — Glass design system, routes, inspection workspace, 3D viewer, and accessibility rules

## Engineering

- [ARCHITECTURE.md](engineering/ARCHITECTURE.md) — Modular Studio architecture (`backend/app/{core,db,api,services,vision,workers}` + `frontend/`), ingestion, job leases, and persistence
- [DATABASE_SCHEMA.md](engineering/DATABASE_SCHEMA.md) — Active Studio v2 SQLite WAL schema (`0001`–`0003`) and target enterprise schema contracts
- [API_SPECIFICATION.md](engineering/API_SPECIFICATION.md) — Studio v2 REST endpoints (`/api/*`), CSRF/cookie auth, and target enterprise `/api/v1` contract
- [SECURITY.md](engineering/SECURITY.md) — Privacy, Argon2id/CSRF auth, Fernet key sealing, plate redaction, threat model, and RBAC matrix

## Vision & AI

- [AI_ENGINE.md](vision/AI_ENGINE.md) — Active ONNX models, NVIDIA NIM opt-in & second-look screening, adapter contracts, and licensing constraints
- [IMAGE_PROCESSING.md](vision/IMAGE_PROCESSING.md) — Decode limits, quality metrics, similarity grouping, plate redaction, and source coordinates
- [IMAGE_FEASIBILITY.md](vision/IMAGE_FEASIBILITY.md) — Direct file inspection measurements and limitations of the baseline 24 WebP fixtures
- [DATASET_STRATEGY.md](vision/DATASET_STRATEGY.md) — Annotation taxonomy, data authorization, COCO export, splits, and training governance
- [MODEL_EVALUATION.md](vision/MODEL_EVALUATION.md) — Evaluation metrics, Apple Silicon feasibility protocol, and gates G0–G4
- [REFERENCES.md](vision/REFERENCES.md) — Upstream model/library references and licensing notices

## Operations

- [MACOS_SETUP.md](operations/MACOS_SETUP.md) — Native Apple Silicon (M2 8 GiB) setup, Makefile targets, and troubleshooting
- [DEPLOYMENT.md](operations/DEPLOYMENT.md) — Docker Compose local runtime and target on-premise Linux production topology
- [TEST_PLAN.md](operations/TEST_PLAN.md) — QA matrix, functional cases (T01–T30), security/performance testing, and release criteria

## Architecture Decision Records (ADRs)

- [0001-native-foundation.md](adr/0001-native-foundation.md) — Native ARM64 Python/Node foundation and session security
- [0002-manual-evidence.md](adr/0002-manual-evidence.md) — Manual intake, hashing, and quality measurements
- [0003-replay-and-sessions.md](adr/0003-replay-and-sessions.md) — Simulated capture and session rules
- [0004-reference-car-and-crop-ocr.md](adr/0004-reference-car-and-crop-ocr.md) — 3D reference geometry and experimental crop OCR
- [0005-glassy-ui-nim-and-3d-replica.md](adr/0005-glassy-ui-nim-and-3d-replica.md) — Glassy UI theme, profile NIM key sealing, and 3D replicas
- [0006-studio-rebuild.md](adr/0006-studio-rebuild.md) — Studio v2 rebuild (`backend/` + `frontend/`), local ONNX models, and Docker
- [0007-local-damage-model-and-nim-discovery.md](adr/0007-local-damage-model-and-nim-discovery.md) — Evaluation YOLO11m damage detector and NIM vision model probing
- [0008-triposr-photo-mesh.md](adr/0008-triposr-photo-mesh.md) — TripoSR experiment and subsequent replacement with CC0 body models
- [0009-repo-cleanup-and-modular-structure.md](adr/0009-repo-cleanup-and-modular-structure.md) — Legacy removal, TripoSR code cleanup, modular backend structure, and organized docs

## Reports

- [dependencies.md](reports/dependencies.md) — Verified Python, Node, ONNX weight, and 3D asset license/version inventory
- [samples.md](reports/samples.md) — Local `QCD Images/` sample fixture inventory
- [test-results.md](reports/test-results.md) — Executed verification commands and test coverage

## Testing & Quality Engineering

- [PROJECT_TEST_AUDIT.md](testing/PROJECT_TEST_AUDIT.md) — Repository module, route, database, and defect audit
- [TEST_GAP_ANALYSIS.md](testing/TEST_GAP_ANALYSIS.md) — Coverage gap analysis mapped to Playwright TypeScript suites
- [REQUIREMENTS_DISCREPANCIES.md](testing/REQUIREMENTS_DISCREPANCIES.md) — Studio v2.0 implementation vs enterprise PRD reconciliation
- [AUTOMATION_IMPLEMENTATION_PLAN.md](testing/AUTOMATION_IMPLEMENTATION_PLAN.md) — Phased pure TypeScript implementation roadmap
- [PRODUCT_RISK_REGISTER.md](testing/PRODUCT_RISK_REGISTER.md) — P0–P2 product, privacy, evidence, and approval risk register
- [AUTOMATION_FRAMEWORK_GUIDE.md](testing/AUTOMATION_FRAMEWORK_GUIDE.md) — Pure TypeScript + Playwright POM/COM framework architecture
- [AI_MODEL_VALIDATION_GUIDE.md](testing/AI_MODEL_VALIDATION_GUIDE.md) — Independent CV oracles, ONNX governance, and NIM screening safety
- [CICD_PIPELINE_GUIDE.md](testing/CICD_PIPELINE_GUIDE.md) — GitHub Actions CI/CD workflows, security, and gated deployment
- [GMAIL_REPORTING_GUIDE.md](testing/GMAIL_REPORTING_GUIDE.md) — Consolidated HTML/CSV/Allure reporting and Gmail SMTP notification service
- [PERFORMANCE_AND_RELIABILITY_GUIDE.md](testing/PERFORMANCE_AND_RELIABILITY_GUIDE.md) — M2 8 GiB execution profile, Autocannon benchmarks, and chaos recovery
- [SECURITY_AND_PRIVACY_TESTING_GUIDE.md](testing/SECURITY_AND_PRIVACY_TESTING_GUIDE.md) — OWASP probes, fail-closed redaction, and secret sanitization
- [0010-playwright-typescript-automation.md](adr/0010-playwright-typescript-automation.md) — ADR adopting 100% TypeScript + Playwright for automation testing

## Contract precedence

Confirmed business decisions in [DECISIONS.md](product/DECISIONS.md) and [PRD.md](product/PRD.md) govern scope and safety rules; [ARCHITECTURE.md](engineering/ARCHITECTURE.md), [DATABASE_SCHEMA.md](engineering/DATABASE_SCHEMA.md), and [API_SPECIFICATION.md](engineering/API_SPECIFICATION.md) define system boundaries; ADRs record approved deviations and architectural evolution.
