import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../../src/core/environmentGuard";
import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { aggregateTestResults, type ConsolidatedReportData } from "../../reporting/aggregateResults";
import { prepareAllureResultsMetadata } from "../../reporting/allureIntegration";
import { generateStaticCharts } from "../../reporting/generateCharts";
import { generateRtmAndMatrices } from "../../reporting/generateRtm";
import { generateAllReports } from "../../reporting/generateSummary";
import { preparePagesSite } from "../../reporting/preparePagesSite";
import { buildEmailSubject, dispatchQaReportEmail, selectBudgetedAttachments } from "../../reporting/sendEmail";
import { assertAttachmentsSafe, sanitizeText } from "../../reporting/sanitizeArtifacts";

test.describe("Quality Reporting, Sanitization & Gmail Dispatch Pipeline", () => {
  test(
    "TC-DEP-001 | Generates sanitized HTML/CSV/RTM/PNG reports and dry-run EML without leaking secrets or raw images",
    tagCase({
      tcId: "TC-DEP-001",
      reqId: "CI-REPORT-01",
      module: "Deployment",
      priority: "P0",
      suites: ["deployment", "privacy", "security"],
    }),
    async () => {
      const tmpDir = fs.mkdtempSync("/tmp/vi-rep-unit-");
      try {
        const sample: ConsolidatedReportData = {
          projectName: "Vehicle Inspection AI — Studio v2.0",
          environment: "staging",
          buildVersion: "v2.0.125",
          commitSha: "abc12345",
          githubRunId: "998877",
          deploymentId: "dep-125",
          branch: "main",
          executedAtIst: "17 Dec 2026 02:00:00 IST",
          durationSec: 42.5,
          totals: { discovered: 2, executed: 2, passed: 2, failed: 0, skipped: 0, passRatePct: 100, completionRatePct: 100 },
          byPriority: { P0: { total: 1, passed: 1, failed: 0, skipped: 0 }, P1: { total: 1, passed: 1, failed: 0, skipped: 0 } },
          byModule: { Privacy: { total: 1, passed: 1, failed: 0, skipped: 0 }, Approval: { total: 1, passed: 1, failed: 0, skipped: 0 } },
          bySuite: { privacy: { total: 1, passed: 1, failed: 0, skipped: 0 }, approval: { total: 1, passed: 1, failed: 0, skipped: 0 } },
          cases: [
            {
              key: "chrome::TC-PRIV-001",
              tcId: "TC-PRIV-001",
              reqId: "FR-PRIV",
              module: "Privacy",
              priority: "P0",
              title: "Verify fail-closed plate redaction",
              status: "passed",
              durationMs: 412,
              tags: ["@privacy"],
              errorMessage: null,
              measured: [],
              categoryOfFailure: null,
            },
            {
              key: "chrome::TC-APPR-001",
              tcId: "TC-APPR-001",
              reqId: "FR-17",
              module: "Approval",
              priority: "P1",
              title: "Verify outcome rules with nvapi-leaktestsecret999",
              status: "passed",
              durationMs: 318,
              tags: ["@approval"],
              errorMessage: null,
              measured: [],
              categoryOfFailure: null,
            },
          ],
          qualityGate: { decision: "GO", softwareGatesPassed: true, reasons: [], failedP0Count: 0, privacyFailed: false, passRatePct: 100, completionRatePct: 100 },
          apiCoverage: { discoveredCount: 28, discoveredEndpoints: ["GET /api/health"] },
          performance: null,
        };

        generateRtmAndMatrices(sample, tmpDir);
        const charts = await generateStaticCharts(sample, path.join(tmpDir, "charts"));
        const { summaryHtmlPath, generatedFiles } = generateAllReports(sample, tmpDir, charts);
        prepareAllureResultsMetadata(sample, path.join(tmpDir, "allure-results"));
        const siteDir = preparePagesSite(tmpDir, sample);

        expect(fs.existsSync(summaryHtmlPath)).toBe(true);
        expect(fs.existsSync(path.join(tmpDir, "Requirements_Traceability_Matrix.csv"))).toBe(true);
        expect(fs.existsSync(charts.suiteChartPng)).toBe(true);
        expect(fs.existsSync(path.join(tmpDir, "allure-results", "environment.properties"))).toBe(true);
        expect(fs.existsSync(path.join(tmpDir, "allure-results", "categories.json"))).toBe(true);
        expect(fs.existsSync(path.join(tmpDir, "allure-results", "executor.json"))).toBe(true);
        expect(fs.existsSync(path.join(siteDir, "index.html"))).toBe(true);
        expect(fs.existsSync(path.join(siteDir, "custom", "index.html"))).toBe(true);
        expect(fs.existsSync(path.join(siteDir, "allure", "index.html"))).toBe(true);
        expect(fs.existsSync(path.join(siteDir, "custom-report", "index.html"))).toBe(true);
        expect(fs.existsSync(path.join(siteDir, "allure-report", "index.html"))).toBe(true);

        const html = fs.readFileSync(summaryHtmlPath, "utf8");
        expect(html).not.toContain("nvapi-leaktestsecret999");

        expect(buildEmailSubject(sample)).toBe("[PASS] Vehicle Inspection AI | Deployment QA Report | Build v2.0.125");

        const privFailData: ConsolidatedReportData = {
          ...sample,
          qualityGate: { ...sample.qualityGate, privacyFailed: true, softwareGatesPassed: false, failedP0Count: 1 },
        };
        expect(buildEmailSubject(privFailData)).toContain("[PRIVACY ALERT]");

        const res = await dispatchQaReportEmail({
          data: sample,
          summaryHtmlPath,
          candidateAttachments: generatedFiles.filter((f) => f !== summaryHtmlPath),
          charts,
          dryRun: true,
          reportsDir: tmpDir,
        });
        expect(res.status).toBe("dry_run_saved");
        expect(fs.existsSync(res.emlPath!)).toBe(true);

        // Missing credentials in live non-dry mode returns skipped_missing_credentials without throwing
        const prevAddr = process.env.QA_GMAIL_ADDRESS;
        delete process.env.QA_GMAIL_ADDRESS;
        const noCredRes = await dispatchQaReportEmail({
          data: sample,
          summaryHtmlPath,
          candidateAttachments: [],
          dryRun: false,
          reportsDir: tmpDir,
        });
        expect(noCredRes.status).toBe("skipped_missing_credentials");
        if (prevAddr) process.env.QA_GMAIL_ADDRESS = prevAddr;

        // Unsafe raw vehicle JPEG path must be rejected fail-closed!
        expect(() => selectBudgetedAttachments([path.join(REPO_ROOT, "QCD Images", "car.jpg")])).toThrow(/PRIVACY BLOCK/);
        expect(assertAttachmentsSafe([summaryHtmlPath]).safe).toBe(true);
        expect(sanitizeText("vi_session=secret123; Bearer tok987654321")).not.toContain("secret123");

        void aggregateTestResults;
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  );
});
