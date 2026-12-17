import fs from "node:fs";
import path from "node:path";
import { AUTOMATION_ROOT } from "../src/core/environmentGuard";
import { sanitizeText } from "./sanitizeArtifacts";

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
    } else if (/\.(html|json|csv|txt|svg|css|js|xml)$/i.test(entry.name)) {
      const content = fs.readFileSync(srcPath, "utf8");
      fs.writeFileSync(destPath, sanitizeText(content), "utf8");
    } else if (/\.png$/i.test(entry.name)) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function preparePagesSite(reportsDir = path.join(AUTOMATION_ROOT, "reports")): string {
  const siteDir = path.join(reportsDir, "pages-site");
  fs.rmSync(siteDir, { recursive: true, force: true });
  fs.mkdirSync(siteDir, { recursive: true });

  // Prevent GitHub Pages Jekyll from ignoring Allure folders/files starting with '_'
  fs.writeFileSync(path.join(siteDir, ".nojekyll"), "", "utf8");

  for (const fileName of SAFE_ROOT_FILES) {
    const src = path.join(reportsDir, fileName);
    if (!fs.existsSync(src)) continue;
    const content = sanitizeText(fs.readFileSync(src, "utf8"));
    fs.writeFileSync(path.join(siteDir, fileName), content, "utf8");
  }

  const summaryPath = path.join(siteDir, "Test_Execution_Summary.html");
  if (fs.existsSync(summaryPath)) {
    fs.copyFileSync(summaryPath, path.join(siteDir, "index.html"));
  }

  copyDirSanitized(path.join(reportsDir, "charts"), path.join(siteDir, "charts"));

  const allureSrc = path.join(reportsDir, "allure-html");
  const allureDest = path.join(siteDir, "allure");
  if (fs.existsSync(allureSrc)) {
    copyDirSanitized(allureSrc, allureDest);
  } else {
    fs.mkdirSync(allureDest, { recursive: true });
    fs.writeFileSync(
      path.join(allureDest, "index.html"),
      `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Allure Report</title></head><body style="background:#110d0b;color:#f7f3ee;font-family:sans-serif;padding:40px;"><h1>Allure Report Unavailable</h1><p>Allure HTML was not generated for this execution window. Return to <a href="../" style="color:#f2c26b;">Live Summary Dashboard</a>.</p></body></html>`,
      "utf8",
    );
  }

  console.log(`Prepared sanitized GitHub Pages site bundle in ${siteDir}`);
  return siteDir;
}

if (require.main === module) {
  preparePagesSite();
}
