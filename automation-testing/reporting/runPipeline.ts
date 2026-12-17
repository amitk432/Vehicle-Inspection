import fs from "node:fs";
import path from "node:path";
import { AUTOMATION_ROOT } from "../src/core/environmentGuard";
import { aggregateTestResults } from "./aggregateResults";
import { generateAllureHtmlReport, prepareAllureResultsMetadata, syncPreviousAllureHistory } from "./allureIntegration";
import { generateStaticCharts } from "./generateCharts";
import { generateRtmAndMatrices } from "./generateRtm";
import { generateAllReports } from "./generateSummary";
import { preparePagesSite } from "./preparePagesSite";
import { dispatchQaReportEmail } from "./sendEmail";

async function main(): Promise<void> {
  const envFile = path.join(AUTOMATION_ROOT, ".env");
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envFile);
  }

  const reportsDir = path.join(AUTOMATION_ROOT, "reports");
  const allureResultsDir = path.join(reportsDir, "allure-results");
  const allureHtmlDir = path.join(reportsDir, "allure-html");
  const skipAllure = process.argv.includes("--skip-allure");
  const requireAllure = process.argv.includes("--require-allure");

  const data = aggregateTestResults(reportsDir);
  generateRtmAndMatrices(data, reportsDir);
  const charts = await generateStaticCharts(data, path.join(reportsDir, "charts"));
  const { summaryHtmlPath, generatedFiles } = generateAllReports(data, reportsDir, charts);

  if (!skipAllure) {
    prepareAllureResultsMetadata(data, allureResultsDir);
    await syncPreviousAllureHistory(allureResultsDir);
    generateAllureHtmlReport(allureResultsDir, allureHtmlDir, requireAllure);
  }

  preparePagesSite(reportsDir, data);

  if (process.argv.includes("--email-dry-run") || process.env.QA_DRY_RUN === "1") {
    const res = await dispatchQaReportEmail({
      data,
      summaryHtmlPath,
      candidateAttachments: [
        ...generatedFiles.filter((f) => f !== summaryHtmlPath),
        path.join(reportsDir, "Requirements_Traceability_Matrix.csv"),
        path.join(reportsDir, "Master_Test_Case_Catalog.csv"),
      ],
      charts,
      dryRun: true,
      reportsDir,
    });
    console.log(`Reporting pipeline finished: ${res.status} -> ${res.emlPath}`);
  } else {
    console.log(`Generated ${generatedFiles.length} custom reports + dual Pages bundle in ${reportsDir}`);
  }
}

void main();
