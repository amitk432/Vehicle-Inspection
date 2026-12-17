# ADR 0010 · Pure TypeScript + Playwright + Node.js Automation Architecture

Date: 2026-12-17 · Status: Approved by user

## Context
The Enterprise Automation Master Plan calls for comprehensive UI/E2E, API contract, accessibility, visual regression, responsive, AI/ONNX validation, computer vision / image-processing oracles, privacy redaction gates, SQLite WAL integrity, load benchmarking, security probes, Allure reporting, GitHub Actions CI/CD, and automated Gmail HTML reporting.

The user explicitly directed:
1. Build the Automation Testing Framework using **TypeScript and Playwright**.
2. **Do not use Python for automation testing** (`automation-testing/` must be 100% TypeScript / Node.js).
3. Keep `frontend/` product scope clean (only add non-invasive `data-testid` hooks; do not add a `/testing` production UI route).

## Decisions
1. **100% TypeScript Automation Stack (`automation-testing/`):**
   - **UI / E2E / API / Cross-Browser / Visual / Responsive:** `@playwright/test` (`1.66.0`), `allure-playwright`, `pixelmatch` / `pngjs`.
   - **Accessibility:** `@axe-core/playwright` (`4.14.1`) + keyboard focus/shortcut checks.
   - **API Schema & OpenAPI Contracts:** Playwright `APIRequestContext` + `zod` + `ajv`.
   - **AI/ONNX Validation:** `onnxruntime-node` (`1.31.1`) loading actual weights from `models/weights/` on CPU Execution Provider.
   - **Computer Vision & Image-Processing Oracles:** `sharp` (`0.35.6`) + pure TypeScript pixel math (Laplacian sharpness, brightness, near-white/near-dark clipping, plate redaction blur verification, IoU, letterbox inverse transforms, edit distance).
   - **Database Integrity:** Built-in Node 24 `node:sqlite` (`DatabaseSync`) checking SQLite WAL pragmas, migrations `0001`–`0003`, foreign keys, and table invariants.
   - **Property-Based Testing & Factories:** `fast-check` (`4.11.0`) and `@faker-js/faker` (`10.6.0`).
   - **Mock Services & Performance:** Built-in `node:http` mock NVIDIA NIM server + `autocannon` (`9.0.0`) concurrent load runner.
   - **Reporting & Gmail SMTP:** TypeScript scripts via `tsx` + `sharp` (SVG→PNG static charts) + `nodemailer` (`10.6.7`) + Allure CLI (`allure generate`).
2. **Existing `backend/tests/` Preserved:** The 13 existing Python tests inside `backend/tests/` remain part of the backend repository per Rule #27, while all new enterprise automation under `automation-testing/` is 100% TypeScript.
3. **Zero Duplicate UI Frameworks:** Playwright + TypeScript is the single authoritative UI automation framework (superseding earlier Selenium references).

## Consequences
- Every test, Page Object, Component Object, AI/CV oracle, DB check, load script, and Gmail reporting script under `automation-testing/` runs uniformly on Node 24.5.0 + TypeScript with strict `tsc --noEmit` and ESLint validation.
- No Python virtual environment is needed or created inside `automation-testing/`.
