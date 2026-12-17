# GitHub Actions CI/CD & Dual GitHub Pages Pipeline Guide

All workflows reside under `.github/workflows/` with least-privilege permissions (`contents: read` default, zero `pull_request_target` untrusted code execution, and job-scoped `pages: write` / `id-token: write` strictly inside the reusable publishing workflow).

## Live GitHub Pages URLs (Updated Automatically After Every Trusted Run)

| Report | Live URL | Purpose |
|---|---|---|
| **Dual Reports Hub** | `https://amitk432.github.io/Vehicle-Inspection/` | Landing page with executive KPIs and side-by-side launchers for both reports |
| **Custom QA Engineering Report** | `https://amitk432.github.io/Vehicle-Inspection/custom/` | Studio Dusk full-width report, P0 safety pillars, Read-API telemetry, PNG infographics, domain HTML reports, CSVs & RTM |
| **Allure Interactive Report** | `https://amitk432.github.io/Vehicle-Inspection/allure/` | Full Allure 2 UI with Epic/Feature/Story behaviors, severity, categories, step timelines & synced build trends |

*(Alias redirect paths `/custom-report/` and `/allure-report/` also resolve cleanly to `/custom/` and `/allure/`.)*

## Shared Reporting & Deployment Architecture

- **Composite Action** — `.github/actions/generate-qa-reports/action.yml`: installs Allure CLI `2.32.2`, syncs prior `allure/history/*.json` trend files from live GitHub Pages, writes `environment.properties`, `categories.json`, and `executor.json`, generates the Custom Report (`npm run report:generate -- --require-allure`) + Allure HTML + dual `pages-site/` bundle, and runs a dry-run email check.
- **Reusable Workflow** — `.github/workflows/_publish-qa-reports.yml`: downloads raw results from any test workflow, invokes the composite action, uploads sanitized archive artifacts (including private traces where kept), deploys `pages-site/` to GitHub Pages (`actions/deploy-pages@v4`), and optionally dispatches the consolidated Gmail QA email with **Live Reports Hub**, **Custom QA Report**, and **Allure Interactive Report** links.
- **Playwright Allure Listener** — `automation-testing/reporting/allureIntegration.ts` wired into `playwright.config.ts` attaches `epic`, `feature`, `story` (`TC-*`/`E2E-*`), `severity` (`P0→blocker`, `P1→critical`, `P2→normal`, `P3→minor`), `owner`, `layer`, and domain failure categories on every test run.

## Workflow Matrix

| Workflow File | Trigger | Updates Pages? | Sends Email? |
|---|---|---|---|
| `automation-regression.yml` | Push to `main`/`master`, weekday cron & manual | Yes (separate Custom + Allure) | Yes |
| `automation-smoke.yml` | Manual dispatch | Yes (configurable) | Configurable |
| `nightly-testing.yml` | Nightly cron (`20:30 UTC`) & manual | Yes | Yes |
| `ai-model-validation.yml` | AI/vision pushes to `main`/`master` & manual | Yes | Optional |
| `security-testing.yml` | Weekly cron (`02:00 UTC Sun`) & manual | Yes | Yes |
| `deploy-staging.yml` | Manual (`vars.STAGING_ENABLED == 'true'`) | Yes | Yes |
| `ci-quality.yml` | Pull Request & manual | No (uploads PR preview artifact only) | No |
| `docker-build.yml` | Docker/deps changes & manual | No | No |
| `deploy-production.yml` | Manual (`production` approval + `YES_AUTHORIZED`) | No | Optional |
| `deployment-report.yml` | Manual dispatch | No | Optional |

> **Security Note:** Untrusted pull-request workflows (`ci-quality.yml`) never deploy to live GitHub Pages or access Gmail SMTP secrets. They upload the dual `pages-site` preview bundle as a read-only workflow artifact. Public GitHub Pages omits Playwright `.zip` trace archives; traces remain solely inside restricted GitHub Actions artifacts.

## Required Repository Secrets

- `QA_GMAIL_ADDRESS` — Gmail sender account
- `QA_GMAIL_APP_PASSWORD` — 16-character Google App Password
- `QA_REPORT_RECIPIENTS` — Primary recipient list (comma-separated)
- `QA_REPORT_CC` *(optional)* — CC list
- `QA_REPORT_BCC` *(optional)* — BCC list
