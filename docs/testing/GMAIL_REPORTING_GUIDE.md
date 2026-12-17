# Automated QA Gmail Reporting Guide

## 1. Architecture (`automation-testing/reporting/`)

- `aggregateResults.ts`: Deduplicates Playwright JSON execution results, classifies failure domains, evaluates `config/quality-gates.yml`, reconciles OpenAPI coverage & Autocannon latency metrics.
- `generateRtm.ts`: Generates `Requirements_Traceability_Matrix.csv`, `Master_Test_Case_Catalog.csv`, `AUTOMATION_COVERAGE_REPORT.md`, `RELEASE_GATE_STATUS.md`, and `DEFERRED_DECISION_STATUS.md`.
- `generateCharts.ts`: Rasterizes static PNG charts (`suite_breakdown.png`, `priority_breakdown.png`) using `sharp` so Gmail displays visual summaries without JavaScript.
- `generateSummary.ts`: Produces sanitized HTML domain reports and renders `templates/deployment_report.html` into `Test_Execution_Summary.html`.
- `sanitizeArtifacts.ts`: Redacts secrets (`nvapi-*`, `Bearer`, `vi_session`), protects against local path disclosure, and rejects unsafe attachments (raw `QCD Images/`, `data/studio/`, or vehicle JPEGs).
- `sendEmail.ts`: Sends STARTTLS Gmail SMTP mail via `nodemailer`, enforces `QA_REPORT_MAX_ATTACHMENT_MB` (default `15`), deduplicates runs using `.email_ledger.json`, and supports offline preview generation (`--dry-run` -> `reports/deployment_email_preview.eml`).

## 2. Required Environment Secrets & Variables

Set as GitHub Actions Secrets before enabling live Gmail delivery:
- `QA_GMAIL_ADDRESS` — Sender Gmail address
- `QA_GMAIL_APP_PASSWORD` — Google App Password (never commit or echo)
- `QA_REPORT_RECIPIENTS` — Comma-separated recipient list

Optional variables: `QA_REPORT_CC`, `QA_REPORT_BCC`, `QA_SMTP_HOST=smtp.gmail.com`, `QA_SMTP_PORT=587`, `QA_SMTP_USE_TLS=true`, `QA_REPORT_TIMEZONE=Asia/Kolkata`, `QA_REPORT_MAX_ATTACHMENT_MB=15`.
