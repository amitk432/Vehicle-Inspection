# Automation Framework Guide (TypeScript + Playwright)

**Framework Root:** `automation-testing/`  
**Decision Record:** [ADR 0010](../adr/0010-playwright-typescript-automation.md)

## 1. Architecture Summary

The Vehicle Inspection Studio v2.0 automation framework is implemented in **100% TypeScript + Playwright + Node.js 24** with zero Python inside `automation-testing/`:

- `config/` — `local`, `test`, `ci`, `staging` JSON environment configs, `browser_config.ts`, `quality-gates.yml`
- `src/core/` — `environmentGuard.ts` (blocks access to `data/studio/` and `QCD Images/`), `basePage.ts`, `baseComponent.ts`, `browserFactory.ts`, `testLogger.ts`, `artifactManager.ts`, `testMeta.ts`
- `src/schemas/` — Zod strict runtime schemas (`apiSchemas.ts`)
- `src/api/` — `ApiClient`, `AuthClient`, `IntakeClient`, `CarClient`, `SettingsClient`, `SystemClient`
- `src/pages/` & `src/components/` — Page Object Model (`LoginPage`, `AdminSetupPage`, `DashboardPage`, `IntakePage`, `ReviewPage`, `CarsPage`, `CarInspectionPage`, `InspectionReportPage`, `SettingsPage`) + reusable Component Objects (`Navigation`, `Upload`, `Car3DViewer`, `ImageAnnotator`, `FindingReviewer`, `ApprovalModal`, `Settings` tabs)
- `src/workflows/` — Decoupled multi-step business journeys (`InspectionWorkflows`, `bootstrapActorsViaApi`)
- `src/fixtures/studioFixture.ts` — Ephemeral isolated subprocess orchestrator (`IsolatedStudioStack`) spawning disposable `VI_DATA_DIR`, `VI_WATCH_ROOTS`, `MockNimServer`, FastAPI `uvicorn`, `app.workers`, and Next.js web server on free local ports
- `src/ai/`, `src/db/`, `src/factories/`, `src/mocks/`, `src/assertions/` — `sharp` synthetic image factories, independent CV math/edge oracles, `onnxruntime-node` model governance, `node:sqlite` WAL/lease inspector, deterministic `MockNimServer`, SHA-256 immutability assertions

## 2. Suite Execution Commands

```bash
cd automation-testing
npm ci
npm run lint
npm run typecheck
npm run test:smoke
npm run test:e2e
npm run test:all
npm run report:generate -- --email-dry-run
```

Or via the root repository `Makefile`:

```bash
make qa-lint
make qa-smoke
make qa-all
make qa-report
make qa-email-preview
```

## 3. Environment Safety Guards

Every test runs against a newly created disposable directory under `automation-testing/.tmp-runs/`. `assertSafeDataDir()` rejects execution if any path resolves to production/dev runtime `data/studio/` or read-only `QCD Images/`.
