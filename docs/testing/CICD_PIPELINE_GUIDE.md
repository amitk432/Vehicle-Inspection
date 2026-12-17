# GitHub Actions CI/CD & GitHub Pages Pipeline Guide

All workflows reside under `.github/workflows/` with least-privilege permissions (`contents: read` default, zero `pull_request_target` untrusted code execution, and job-scoped `pages: write` / `id-token: write` strictly inside the GitHub Pages deploy job).

## Automatic Push to `main` Flow

Every `git push` to `main` automatically runs [automation-regression.yml](../../.github/workflows/automation-regression.yml):
1. **`app-quality-gates`**: Backend Ruff & Pytest, Frontend ESLint/TypeScript/Vitest/build, Automation ESLint & `tsc --noEmit`.
2. **`full-automation-suite`**: Restores/verifies approved ONNX weights via `backend/scripts/fetch_models.py` (never committed to Git), installs Playwright Chromium & Allure CLI, runs all **66** Playwright E2E/API/AI/Security/Visual specs, builds all **10** HTML/CSV/JSON/RTM deliverables + **3** PNG infographics + **Allure HTML**, and prepares the sanitized GitHub Pages site (`automation-testing/reports/pages-site/` with `.nojekyll`).
3. **`publish-github-pages`**: Deploys the sanitized QA Portal (`index.html`), Allure Interactive Report (`/allure/`), all domain HTML reports, CSVs, RTM, and infographic PNGs live via `actions/deploy-pages@v4`.
4. **`send-qa-email`**: Re-renders the summary with live GitHub Pages & Allure links embedded and dispatches the consolidated HTML + PNG + CSV/HTML/RTM bundle via Gmail SMTP to the configured recipients.

| Workflow File | Trigger | Scope & Purpose |
|---|---|---|
| `automation-regression.yml` | Push to `main`/`master`, weekday cron & manual | Full 66-test automation suite + quality checks + GitHub Pages publish + Gmail QA report |
| `ci-quality.yml` | Pull Request & manual | Fast PR static analysis, unit tests, frontend build, headless P0 safety & contract checks |
| `automation-smoke.yml` | Manual dispatch | Fast smoke, sanity, auth, evidence integrity, privacy, approval & reporting dry-run |
| `ai-model-validation.yml` | AI/vision PR paths & manual | Synthetic CV oracles, geometry property tests, ONNX governance & mock NIM resilience |
| `nightly-testing.yml` | Nightly cron (`20:30 UTC`) & manual | Reliability chaos, visual regression, responsive viewports, WCAG Axe-core, Autocannon load, E2E |
| `security-testing.yml` | PR, weekly cron & manual | Gitleaks secret scan, Bandit, `pip-audit`, `npm audit`, OWASP/RBAC/Privacy test specs |
| `docker-build.yml` | Docker/deps changes & manual | `docker compose` validation, CPU-only API & Web image builds, Git tracking guard, Trivy scan |
| `deploy-staging.yml` | Manual (`vars.STAGING_ENABLED == 'true'`) | Isolated staging verification & QA report mail trigger |
| `deploy-production.yml` | Manual (`production` env approval + `confirm_g4_signoff == 'YES_AUTHORIZED'`) | Read-only non-destructive post-deploy verification only after G1–G4 gates pass |
| `deployment-report.yml` | Nightly / Staging `workflow_run` & manual | Aggregates artifacts, generates HTML/CSV/RTM/PNG charts, sends Gmail SMTP report |

## Required Repository Secrets

- `QA_GMAIL_ADDRESS` — Gmail sender account
- `QA_GMAIL_APP_PASSWORD` — 16-character Google App Password
- `QA_REPORT_RECIPIENTS` — Primary recipient list (comma-separated)
- `QA_REPORT_CC` *(optional)* — CC list
- `QA_REPORT_BCC` *(optional)* — BCC list
