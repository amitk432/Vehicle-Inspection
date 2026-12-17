# Automation Implementation Plan | Vehicle Inspection AI

**Date:** 17 December 2026

## Architecture & Toolchain (100% TypeScript + Node.js)
- **UI, E2E, Visual, Responsive & Accessibility (`automation-testing/`):** TypeScript + Playwright (`@playwright/test`), `@axe-core/playwright`, `zod`, `ajv`, `allure-playwright`, `pixelmatch`, `pngjs`. Implements Page Object Model (`src/pages/`), Component Object Model (`src/components/`), API helpers (`src/api/`), and typed workflows (`src/workflows/`).
- **AI/ML, CV Oracles, DB, Properties, Performance & Gmail Reporting (Pure TypeScript in `automation-testing/`):** `onnxruntime-node`, `sharp`, Node 24 `node:sqlite`, `fast-check`, `@faker-js/faker`, `node:http` mock NIM server, `autocannon`, and `nodemailer` + `tsx`. Zero Python files in `automation-testing/`.
- **Execution Isolation:** All test runs launch disposable SQLite databases (`VI_DATA_DIR`), temporary watch roots (`VI_WATCH_ROOTS`), isolated API/Web ports (`8188`/`3188` or dynamic), and mock NIM HTTP servers so `data/studio/` and `QCD Images/` remain untouched.

## Rollout Phases
1. **Phase 1 — Audit & Reconciliation:** Audit repository, reconcile PRD vs Studio v2.0, establish risk register and ADR 0010.
2. **Phase 2 — Framework Foundation:** Scaffold `automation-testing/` (100% TypeScript + Playwright + Node.js), create environment guards, synthetic image/plate/defect factories (`sharp`), mock NIM server (`node:http`), and test compose file.
3. **Phase 3 — POM/COM & Functional UI/E2E:** Add non-invasive `data-testid` hooks to `frontend/`, implement 9 Page Objects & 21 Component Objects, build smoke/sanity/regression/E2E suites (`E2E-001`..`E2E-012`).
4. **Phase 4 — AI/ML & CV Validation (TypeScript):** Build independent CV math oracles (`sharp` Laplacian, brightness, clipping, IoU, letterbox inverse, edit distance), `onnxruntime-node` contract checks, grouping boundary tests (`0.90`, `edit<=2`, `cosine>=0.80`, `burst>=0.92`), and P0 privacy redaction suite.
5. **Phase 5 — Critical Business Guarantees:** Enforce P0 tests for SHA-256 immutability (`node:crypto`), mandatory human approval, `incomplete` precedence preserving `damage_found`, immutable reports & amendments, lease fencing (`node:sqlite` + API), and RBAC matrix.
6. **Phase 6 — Advanced Quality Engineering:** Add `fast-check` property tests, state-machine tests, OpenAPI/`ajv` contract tests, `@axe-core/playwright` accessibility, responsive viewports (`390`–`1920`), Three.js visual/WebGL checks, `autocannon` performance scripts, and security/reliability tests.
7. **Phase 7 — GitHub Actions CI/CD:** Author `.github/workflows/` (`ci-quality.yml`, `automation-smoke.yml`, `automation-regression.yml`, `ai-model-validation.yml`, `nightly-testing.yml`, `security-testing.yml`, `docker-build.yml`, `deploy-staging.yml`, `deploy-production.yml`, `deployment-report.yml`).
8. **Phase 8 — Unified Reporting & Gmail:** Build result aggregator, PNG chart generator, CSV/HTML RTM & catalog generators, artifact sanitizer, Allure report builder, and Gmail SMTP HTML reporter with dry-run validation.
9. **Phase 9 — Execution & Handover:** Execute all runnable suites locally, generate actual Allure & HTML/CSV/EML reports, document remaining environment blockers (`docker` daemon / external credentials), and compile final documentation under `docs/testing/`.
