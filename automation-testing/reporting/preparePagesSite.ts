import fs from "node:fs";
import path from "node:path";
import { AUTOMATION_ROOT } from "../src/core/environmentGuard";
import { aggregateTestResults, type ConsolidatedReportData } from "./aggregateResults";
import { escapeHtml, sanitizeText } from "./sanitizeArtifacts";

const SAFE_ROOT_FILES = [
  "Test_Execution_Summary.html",
  "AI_Model_Validation_Report.html",
  "Image_Processing_Report.html",
  "Privacy_Validation_Report.html",
  "Evidence_Integrity_Report.html",
  "Security_Report.html",
  "Performance_Report.html",
  "Deployment_Validation_Report.html",
  "Test_Execution_Consolidated.json",
  "Test_Execution_Results.csv",
  "Requirements_Traceability_Matrix.csv",
  "Master_Test_Case_Catalog.csv",
  "api-coverage.json",
  "performance-metrics.json",
  "email_delivery_status.json",
];

function copyDirSanitized(srcDir: string, destDir: string): void {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirSanitized(srcPath, destPath);
    } else if (/\.(html|json|csv|txt|md|svg|css|js|xml|properties)$/i.test(entry.name)) {
      const content = fs.readFileSync(srcPath, "utf8");
      fs.writeFileSync(destPath, sanitizeText(content), "utf8");
    } else if (/\.(png|ico|woff|woff2|ttf|eot)$/i.test(entry.name)) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function writeRedirectStub(destDir: string, targetHref: string, title: string): void {
  fs.mkdirSync(destDir, { recursive: true });
  fs.writeFileSync(
    path.join(destDir, "index.html"),
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${targetHref}"><title>${escapeHtml(title)}</title></head><body style="background:#110d0b;color:#f7f3ee;font-family:sans-serif;padding:32px;"><p>Redirecting to <a href="${targetHref}" style="color:#f2c26b;">${escapeHtml(title)}</a>...</p></body></html>`,
    "utf8",
  );
}

function adaptCustomHtmlForSubfolder(fileName: string, html: string): string {
  let out = html
    .replaceAll('href="./allure-html/index.html"', 'href="../allure/"')
    .replaceAll('href="./allure/"', 'href="../allure/"')
    .replaceAll('href="./Test_Execution_Summary.html"', 'href="./"');

  if (fileName !== "Test_Execution_Summary.html") {
    out = out.replace(
      '<div class="nav">',
      '<div class="nav"><a href="../">&larr; Reports Hub</a>',
    );
  } else {
    out = out.replace(
      '<a href="../allure/"',
      '<a href="../" style="display:inline-block;margin:4px 6px 4px 0;padding:7px 14px;border-radius:999px;text-decoration:none;font-size:12px;font-weight:700;background-color:#261f1b;color:#f2c26b;border:1px solid #4a3e37;">&larr; Reports Hub</a>\n            <a href="../allure/"',
    );
  }
  return out;
}

export function preparePagesSite(
  reportsDir = path.join(AUTOMATION_ROOT, "reports"),
  providedData?: ConsolidatedReportData,
): string {
  const siteDir = path.join(reportsDir, "pages-site");
  const customDir = path.join(siteDir, "custom");
  const allureDest = path.join(siteDir, "allure");

  fs.rmSync(siteDir, { recursive: true, force: true });
  fs.mkdirSync(customDir, { recursive: true });

  // Prevent GitHub Pages Jekyll from ignoring Allure folders/files starting with '_'
  fs.writeFileSync(path.join(siteDir, ".nojekyll"), "", "utf8");

  // 1. Custom Report bundle under /custom/
  for (const fileName of SAFE_ROOT_FILES) {
    const src = path.join(reportsDir, fileName);
    if (!fs.existsSync(src)) continue;
    let content = sanitizeText(fs.readFileSync(src, "utf8"));
    if (fileName.endsWith(".html")) {
      content = adaptCustomHtmlForSubfolder(fileName, content);
    }
    fs.writeFileSync(path.join(customDir, fileName), content, "utf8");
    if (["Test_Execution_Consolidated.json", "api-coverage.json", "performance-metrics.json"].includes(fileName)) {
      fs.writeFileSync(path.join(siteDir, fileName), content, "utf8");
    }
  }

  const customSummaryPath = path.join(customDir, "Test_Execution_Summary.html");
  if (fs.existsSync(customSummaryPath)) {
    fs.copyFileSync(customSummaryPath, path.join(customDir, "index.html"));
  }

  copyDirSanitized(path.join(reportsDir, "charts"), path.join(customDir, "charts"));

  // 2. Allure Interactive Report bundle under /allure/
  const allureSrc = path.join(reportsDir, "allure-html");
  let allureReady = false;
  if (fs.existsSync(allureSrc) && fs.existsSync(path.join(allureSrc, "index.html"))) {
    copyDirSanitized(allureSrc, allureDest);
    allureReady = true;
  } else {
    fs.mkdirSync(allureDest, { recursive: true });
    fs.writeFileSync(
      path.join(allureDest, "index.html"),
      `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Allure Report</title></head><body style="background:#110d0b;color:#f7f3ee;font-family:sans-serif;padding:40px;"><h1>Allure Report Unavailable</h1><p>Allure CLI was not executed in this environment. Return to <a href="../" style="color:#f2c26b;">Live Reports Hub</a> or <a href="../custom/" style="color:#f2c26b;">Custom QA Report</a>.</p></body></html>`,
      "utf8",
    );
  }

  // Convenience alias paths (/custom-report/ and /allure-report/)
  writeRedirectStub(path.join(siteDir, "custom-report"), "../custom/", "Custom QA Engineering Report");
  writeRedirectStub(path.join(siteDir, "allure-report"), "../allure/", "Allure Interactive Test Report");

  // 3. Render Root Dual-Report Hub (/index.html)
  const data = providedData ?? aggregateTestResults(reportsDir);
  const portalTplPath = path.join(AUTOMATION_ROOT, "reporting", "templates", "pages_portal.html");
  let portalHtml = fs.readFileSync(portalTplPath, "utf8");

  const gateColor = data.qualityGate.softwareGatesPassed
    ? "#3fcf7f"
    : data.qualityGate.decision === "INCOMPLETE"
      ? "#f2a600"
      : "#ec4647";

  const hasOverviewChart = fs.existsSync(path.join(customDir, "charts", "overview_infographic.png"));
  const previewBlock = hasOverviewChart
    ? `<section class="glass"><div class="eyebrow" style="margin-bottom:12px;">LIVE QUALITY TELEMETRY SNAPSHOT</div><img class="preview-img" src="./custom/charts/overview_infographic.png" alt="Release Quality Pulse &amp; Risk Gate Telemetry" /></section>`
    : "";

  const runUrl = (process.env.QA_RUN_URL ?? "").trim();
  const runLinkInline = runUrl
    ? `· <a href="${escapeHtml(runUrl)}" target="_blank" rel="noopener noreferrer" style="color:#f2c26b;text-decoration:none;font-weight:700;">View GitHub Actions Run &nearr;</a>`
    : "";

  const allureHistorySynced = fs.existsSync(path.join(allureDest, "history", "history-trend.json"));
  const allureStatusLabel = allureReady
    ? allureHistorySynced
      ? "Allure CLI + History Trends Active"
      : "Allure CLI Generated"
    : "Allure Pending CLI";

  const replacements: Record<string, string> = {
    "{{PROJECT_NAME}}": escapeHtml(data.projectName),
    "{{WORKFLOW_NAME}}": escapeHtml(process.env.GITHUB_WORKFLOW ?? "Local / Manual QA Run"),
    "{{ENVIRONMENT}}": escapeHtml(data.environment),
    "{{BUILD_VERSION}}": escapeHtml(data.buildVersion),
    "{{BRANCH}}": escapeHtml(data.branch),
    "{{COMMIT_SHA}}": escapeHtml(data.commitSha),
    "{{GATE_DECISION}}": escapeHtml(data.qualityGate.decision),
    "{{GATE_COLOR}}": gateColor,
    "{{TIMESTAMP_IST}}": escapeHtml(data.executedAtIst),
    "{{TOTAL_EXECUTED}}": String(data.totals.executed),
    "{{TOTAL_DISCOVERED}}": String(data.totals.discovered),
    "{{PASSED}}": String(data.totals.passed),
    "{{FAILED}}": String(data.totals.failed),
    "{{SKIPPED}}": String(data.totals.skipped),
    "{{PASS_RATE}}": String(data.totals.passRatePct),
    "{{DURATION_SEC}}": String(data.durationSec),
    "{{FAILED_CARD_BG}}": data.totals.failed > 0 ? "#2e1416" : "#1b1613",
    "{{FAILED_CARD_BORDER}}": data.totals.failed > 0 ? "#ec4647" : "#433730",
    "{{ALLURE_STATUS_LABEL}}": escapeHtml(allureStatusLabel),
    "{{PREVIEW_INFOGRAPHIC_BLOCK}}": previewBlock,
    "{{RUN_ID}}": escapeHtml(data.githubRunId),
    "{{RUN_LINK_INLINE}}": runLinkInline,
  };

  for (const [k, v] of Object.entries(replacements)) {
    portalHtml = portalHtml.replaceAll(k, v);
  }
  fs.writeFileSync(path.join(siteDir, "index.html"), sanitizeText(portalHtml), "utf8");

  console.log(`Prepared dual Custom + Allure GitHub Pages bundle in ${siteDir}`);
  return siteDir;
}

if (require.main === module) {
  preparePagesSite();
}
