# Vehicle Inspection AI — Enterprise Automation Framework (TypeScript + Playwright)

100% **TypeScript + Playwright + Node.js** automation testing framework for **Vehicle Inspection Studio v2.0**:
- **UI, E2E, Cross-Browser, Responsive & Visual (`@playwright/test`):** Page Object Model (POM), Component Object Model (COM), Three.js `Car3D` validation, SVG bounding-box annotation, and deterministic screenshot baselines.
- **Accessibility (`@axe-core/playwright`):** Automated WCAG 2.2 AA scans across light and dark themes plus keyboard navigation checks.
- **API & OpenAPI Contracts (`APIRequestContext`, `zod`, `ajv`):** Endpoint discovery, schema validation, optimistic locking (`409`), CSRF/Origin enforcement, and 4-role RBAC matrices.
- **AI/ML & Computer Vision Oracles (`onnxruntime-node`, `sharp`, `fast-check`):** Real ARM64 CPU ONNX model loading/inference checks, model licence & SHA-256 governance, independent pixel/blur/Laplacian/IoU/letterbox math oracles, and property-based testing.
- **Database & Evidence Integrity (`node:sqlite`, `node:crypto`):** SQLite WAL pragmas, migrations `0001`–`0003`, FK constraints, SHA-256 immutability, P0 plate redaction gates, and worker lease-fencing verification.
- **Performance & Security (`autocannon`, static probes):** Concurrent HTTP benchmarks, secret scanning, and OWASP API security probes.
- **Unified Reporting & Gmail SMTP (`allure-playwright`, `sharp`, `nodemailer`):** Dual **Custom QA Engineering Report** + **Allure Interactive Report** deployed separately via GitHub Pages (`/` hub, `/custom/`, `/allure/`) with synced Allure trend history, HTML/CSV/JSON summaries, Requirements Traceability Matrix (`RTM`), static PNG charts, and privacy-sanitized Gmail HTML deployment emails.

Live Portal: `https://amitk432.github.io/Vehicle-Inspection/` · Custom: `/custom/` · Allure: `/allure/`

See [docs/testing/TEST_EXECUTION_GUIDE.md](../docs/testing/TEST_EXECUTION_GUIDE.md) and [docs/testing/CICD_PIPELINE_GUIDE.md](../docs/testing/CICD_PIPELINE_GUIDE.md) for setup and usage.
