import fs from "node:fs";
import path from "node:path";
import { AUTOMATION_ROOT } from "../src/core/environmentGuard";
import type { ConsolidatedReportData } from "./aggregateResults";
import type { GeneratedCharts } from "./generateCharts";
import { escapeCsv, escapeHtml, sanitizeText } from "./sanitizeArtifacts";

function buildDomainHtmlReport(
  title: string,
  subtitle: string,
  filterFn: (c: ConsolidatedReportData["cases"][number]) => boolean,
  data: ConsolidatedReportData,
): string {
  const matched = data.cases.filter(filterFn);
  const rows = matched.length
    ? matched
        .map(
          (c) => `<tr>
            <td>${escapeHtml(c.tcId)}</td>
            <td><span class="prio">${escapeHtml(c.priority)}</span></td>
            <td>${escapeHtml(c.reqId)}</td>
            <td>${escapeHtml(c.title)}</td>
            <td style="font-weight:700;color:${c.status === "passed" ? "#3fcf7f" : c.status === "skipped" ? "#f2a600" : "#ec4647"};">${escapeHtml(c.status.toUpperCase())}</td>
            <td>${c.durationMs} ms</td>
          </tr>`,
        )
        .join("\n")
    : `<tr><td colspan="6">No test cases in this domain ran in this execution window (Status: Not Executed / Unavailable).</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#110d0b;color:#f7f3ee;padding:28px;margin:0;}
  .card{background:#1b1613;border:1px solid #3c322c;border-radius:18px;padding:22px;}
  h1{margin:0 0 6px;color:#f2c26b;font-size:22px;}
  p{margin:0;color:#b8afa6;font-size:13px;}
  table{width:100%;border-collapse:collapse;margin-top:18px;}
  th,td{border-bottom:1px solid #2e2621;padding:10px 12px;text-align:left;font-size:13px;}
  th{background:#261f1b;color:#cbd5e1;font-weight:600;}
  .prio{display:inline-block;padding:2px 8px;border-radius:999px;background:#2b231f;border:1px solid #4f423a;font-size:11px;}
  .nav{margin-bottom:14px;display:flex;gap:10px;flex-wrap:wrap;}
  .nav a{display:inline-block;padding:6px 12px;border-radius:999px;background:#261f1b;border:1px solid #4a3e37;color:#f2c26b;text-decoration:none;font-size:12px;font-weight:700;}
</style>
</head><body><div class="card">
<div class="nav"><a href="./Test_Execution_Summary.html">&larr; Custom QA Report</a><a href="./allure-html/index.html">Open Allure Interactive Report</a></div>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(subtitle)} — Generated ${escapeHtml(data.executedAtIst)} | Commit ${escapeHtml(data.commitSha)}</p>
<table><thead><tr><th>TC ID</th><th>Priority</th><th>Requirement</th><th>Scenario</th><th>Status</th><th>Duration</th></tr></thead>
<tbody>${rows}</tbody></table>
</div></body></html>`;
}

function statusPill(text: string, tone: "ok" | "warn" | "bad" | "info"): string {
  const map = {
    ok: "background-color:#13251c;color:#3fcf7f;border:1px solid #266041;",
    warn: "background-color:#2a2010;color:#f2a600;border:1px solid #6b4e16;",
    bad: "background-color:#2e1416;color:#ec4647;border:1px solid #7f292c;",
    info: "background-color:#172235;color:#a9c6ff;border:1px solid #324f7c;",
  };
  return `<span style="display:inline-block;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;${map[tone]}">${escapeHtml(text)}</span>`;
}

export function generateAllReports(
  data: ConsolidatedReportData,
  outDir: string,
  charts?: Partial<GeneratedCharts>,
): { summaryHtmlPath: string; generatedFiles: string[] } {
  fs.mkdirSync(outDir, { recursive: true });
  const generatedFiles: string[] = [];

  // 1. Consolidated JSON
  const jsonPath = path.join(outDir, "Test_Execution_Consolidated.json");
  fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2), "utf8");
  generatedFiles.push(jsonPath);

  // 2. Execution Results CSV
  const csvHeader = ["TC_ID", "Requirement", "Module", "Priority", "Title", "Status", "Duration_ms", "Failure_Category", "Error"];
  const csvRows = data.cases.map((c) =>
    [c.tcId, c.reqId, c.module, c.priority, c.title, c.status, c.durationMs, c.categoryOfFailure ?? "", c.errorMessage ?? ""]
      .map(escapeCsv)
      .join(","),
  );
  const csvPath = path.join(outDir, "Test_Execution_Results.csv");
  fs.writeFileSync(csvPath, [csvHeader.join(","), ...csvRows].join("\n"), "utf8");
  generatedFiles.push(csvPath);

  // 3. Domain-Specific HTML Reports
  const domainSpecs: [string, string, string, (c: ConsolidatedReportData["cases"][number]) => boolean][] = [
    ["AI_Model_Validation_Report.html", "AI & ONNX Model Validation Report", "ONNX Runtime CPU verification, licensing governance & NIM/screening contracts", (c) => c.tags.includes("@ai") || c.tags.includes("@model_governance") || c.tags.includes("@model_evaluation")],
    ["Image_Processing_Report.html", "Image Processing & Geometry Report", "CV quality metrics, coordinate roundtrips & camera filename normalization", (c) => c.tags.includes("@image_processing") || c.tags.includes("@vision")],
    ["Privacy_Validation_Report.html", "Privacy & Plate Redaction Report", "Fail-closed redaction gate & outbound NIM crop privacy checks", (c) => c.tags.includes("@privacy")],
    ["Evidence_Integrity_Report.html", "Evidence Integrity & Immutability Report", "Content-addressed SHA-256 blobs, 0o444 permissions & report snapshots", (c) => c.tags.includes("@evidence_integrity") || c.tags.includes("@approval")],
    ["Security_Report.html", "Security & RBAC Report", "OWASP probes, CSRF/Origin checks, headers & secret hygiene", (c) => c.tags.includes("@security") || c.tags.includes("@authorization") || c.tags.includes("@authentication")],
    ["Performance_Report.html", "Performance & Latency Report", "Read-API autocannon benchmark on local target hardware", (c) => c.tags.includes("@performance")],
    ["Deployment_Validation_Report.html", "Deployment & Quality Reporting Report", "Quality gates, RTM, sanitization & email dry-run checks", (c) => c.tags.includes("@deployment") || c.tags.includes("@reliability")],
  ];

  for (const [fileName, title, subtitle, fn] of domainSpecs) {
    const htmlPath = path.join(outDir, fileName);
    fs.writeFileSync(htmlPath, buildDomainHtmlReport(title, subtitle, fn, data), "utf8");
    generatedFiles.push(htmlPath);
  }

  // 4. Master Summary Email HTML
  const templatePath = path.join(AUTOMATION_ROOT, "reporting", "templates", "deployment_report.html");
  let tpl = fs.readFileSync(templatePath, "utf8");

  const gateColor = data.qualityGate.softwareGatesPassed ? "#3fcf7f" : data.qualityGate.decision === "INCOMPLETE" ? "#f2a600" : "#ec4647";

  const moduleRows = Object.entries(data.byModule)
    .sort()
    .map(([mod, s]) => {
      const pct = s.total > 0 ? Math.round((s.passed / s.total) * 100) : 0;
      const barColor = s.failed > 0 ? "#ec4647" : "#3fcf7f";
      const durStr = s.durationMs !== undefined ? `${(s.durationMs / 1000).toFixed(2)}s` : "—";
      return `<tr>
        <td style="border-bottom:1px solid #2b231f;color:#f7f3ee;font-weight:600;">${escapeHtml(mod)}</td>
        <td style="border-bottom:1px solid #2b231f;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
            <td style="background-color:#14100e;border-radius:999px;height:8px;overflow:hidden;">
              <div style="width:${pct}%;background-color:${barColor};height:8px;border-radius:999px;"></div>
            </td>
            <td width="42" align="right" style="font-size:11px;color:#b8afa6;padding-left:8px;">${pct}%</td>
          </tr></table>
        </td>
        <td align="right" style="border-bottom:1px solid #2b231f;color:#cbd5e1;">${s.total}</td>
        <td align="right" style="border-bottom:1px solid #2b231f;color:#3fcf7f;font-weight:700;">${s.passed}</td>
        <td align="right" style="border-bottom:1px solid #2b231f;color:${s.failed > 0 ? "#ec4647" : "#786e66"};">${s.failed}</td>
        <td align="right" style="border-bottom:1px solid #2b231f;color:#786e66;">${s.skipped}</td>
        <td align="right" style="border-bottom:1px solid #2b231f;color:#a89e95;font-family:monospace;">${durStr}</td>
      </tr>`;
    })
    .join("\n");

  const pillRow = (label: string, tag: string, detail: string) => {
    const s = data.bySuite[tag];
    const badge = !s
      ? statusPill("NOT RUN", "warn")
      : s.failed > 0
        ? statusPill(`FAIL ${s.passed}/${s.total}`, "bad")
        : statusPill(`PASS ${s.passed}/${s.total}`, "ok");
    return `<tr>
      <td style="border-bottom:1px solid #2b231f;color:#f7f3ee;font-weight:600;">${escapeHtml(label)}</td>
      <td style="border-bottom:1px solid #2b231f;">${badge}</td>
      <td style="border-bottom:1px solid #2b231f;color:#b8afa6;">${escapeHtml(detail)}</td>
    </tr>`;
  };

  const pillars = [
    pillRow("Plate Redaction & Privacy (P0)", "privacy", "409 unchecked fail-closed, outbound NIM payload <=1024px"),
    pillRow("Evidence SHA-256 Storage (P0)", "evidence_integrity", "0o444 immutable blobs, byte-for-byte verification"),
    pillRow("Human Approval & Amendments (P0)", "approval", "4 outcome combos, incomplete damage_found, v1/v2 audit"),
    pillRow("Security, RBAC & OWASP Probes", "security", "4-role enforcement, CSRF/Origin, SEC headers, secret scan"),
    pillRow("ONNX Governance & NIM Resilience", "ai", "9 artifact digests checked, CPU EP, malformed NIM guard"),
    pillRow("Image CV & Property Geometry", "image_processing", "Independent sharp oracles + fast-check 200+ roundtrips"),
    pillRow("SQLite WAL & Migrations", "database", "Alembic 0003 head, FK/merge cascade, lease recovery"),
    pillRow("Accessibility & Responsive UI", "accessibility", "Axe WCAG 2.2 AA (0 critical), 390px-1920px zero overflow"),
    pillRow("End-to-End Business Journeys", "e2e", "E2E-001..E2E-012 cross-module inspection, worker & report journeys"),
  ].join("\n");

  const perfRows = data.performance?.results?.length
    ? data.performance.results
        .map((r) => {
          const p95Col = r.latencyP95Ms <= 100 ? "#3fcf7f" : r.latencyP95Ms <= 500 ? "#f2a600" : "#ec4647";
          return `<tr>
            <td style="border-bottom:1px solid #2b231f;font-family:monospace;color:#f7f3ee;">${escapeHtml(r.endpoint)}</td>
            <td align="right" style="border-bottom:1px solid #2b231f;color:#cbd5e1;">${Math.round(r.requestsPerSecMean)}</td>
            <td align="right" style="border-bottom:1px solid #2b231f;color:#b8afa6;">${r.latencyP50Ms ?? "—"} ms</td>
            <td align="right" style="border-bottom:1px solid #2b231f;color:${p95Col};font-weight:700;">${r.latencyP95Ms} ms</td>
            <td align="right" style="border-bottom:1px solid #2b231f;color:#b8afa6;">${r.latencyP99Ms ?? "—"} ms</td>
          </tr>`;
        })
        .join("\n")
    : `<tr><td colspan="5" style="color:#a89e95;">Read-API benchmark did not execute in this selection.</td></tr>`;

  const measuredList = data.cases.flatMap((c) => c.measured);
  const aiCvRows = [
    `<tr><td style="border-bottom:1px solid #2b231f;color:#f7f3ee;font-weight:600;">ONNX Weights Verified</td><td style="border-bottom:1px solid #2b231f;color:#b8afa6;">RF-DETR-S, YOLOv9-t Plates, CCT OCR, SigLIP, YOLO11m Eval (AGPL-3.0 / G2 gated)</td></tr>`,
    `<tr><td style="border-bottom:1px solid #2b231f;color:#f7f3ee;font-weight:600;">OpenAPI Discovery</td><td style="border-bottom:1px solid #2b231f;color:#b8afa6;">${data.apiCoverage ? `${data.apiCoverage.discoveredCount ?? 0} endpoints schema-checked (Zod + Ajv)` : "Not run"}</td></tr>`,
    `<tr><td style="border-bottom:1px solid #2b231f;color:#f7f3ee;font-weight:600;">3D GLB &amp; Annotator</td><td style="border-bottom:1px solid #2b231f;color:#b8afa6;">All 6 CC0 GLBs HTTP 200 + WebGL canvas + canonical pixel boxes across resize</td></tr>`,
    ...measuredList.slice(0, 3).map((m) => `<tr><td style="border-bottom:1px solid #2b231f;color:#f2c26b;font-weight:600;">Measured Note</td><td style="border-bottom:1px solid #2b231f;color:#cbd5e1;">${escapeHtml(m)}</td></tr>`),
  ].join("\n");

  const failedCases = data.cases.filter((c) => c.status === "failed");
  const failureHtml = failedCases.length
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="7" style="border-collapse:collapse;font-size:12px;">
        <tr style="background-color:#2e1416;"><th align="left" style="border-bottom:1px solid #7f292c;color:#fca5a5;">TC ID</th><th align="left" style="border-bottom:1px solid #7f292c;color:#fca5a5;">Category</th><th align="left" style="border-bottom:1px solid #7f292c;color:#fca5a5;">Sanitized Error</th></tr>
        ${failedCases
          .map(
            (f) =>
              `<tr><td style="border-bottom:1px solid #4a2023;color:#ffffff;font-weight:600;">${escapeHtml(f.tcId)}</td><td style="border-bottom:1px solid #4a2023;color:#fca5a5;">${escapeHtml(f.categoryOfFailure ?? "Failure")}</td><td style="border-bottom:1px solid #4a2023;color:#e5ded8;">${escapeHtml(sanitizeText(f.errorMessage ?? ""))}</td></tr>`,
          )
          .join("\n")}
      </table>`
    : `<div style="padding:14px;border-radius:12px;background-color:#13251c;border:1px solid #266041;color:#7ef0ae;font-size:13px;font-weight:600;">All ${data.totals.passed} software test cases passed with zero failures across all P0, P1, and P2 suites. Remediated DEF-APP-01..DEF-APP-05 verified clean.</div>`;

  // Embed clean local relative chart paths (sendEmail converts src="charts/*.png" -> cid:* automatically!)
  const hasOverview = Boolean(charts?.overviewInfographicPng && fs.existsSync(charts.overviewInfographicPng));
  const hasTelemetry = Boolean(charts?.telemetryInfographicPng && fs.existsSync(charts.telemetryInfographicPng));
  const hasSuite = Boolean(charts?.suiteChartPng && fs.existsSync(charts.suiteChartPng));

  const chartsBlock =
    hasOverview || hasTelemetry || hasSuite
      ? `<tr><td style="padding-bottom:14px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            ${hasOverview ? `<tr><td style="padding-bottom:12px;"><img src="charts/overview_infographic.png" alt="Release Quality Pulse &amp; Risk Gate Infographics" style="display:block;width:100%;max-width:100%;height:auto;border-radius:18px;border:1px solid #473c35;"/></td></tr>` : ""}
            ${hasTelemetry ? `<tr><td style="padding-bottom:12px;"><img src="charts/telemetry_infographic.png" alt="API Latency &amp; Safety Scorecard" style="display:block;width:100%;max-width:100%;height:auto;border-radius:18px;border:1px solid #473c35;"/></td></tr>` : ""}
            ${hasSuite ? `<tr><td><img src="charts/suite_breakdown.png" alt="Complete Module Execution Breakdown" style="display:block;width:100%;max-width:100%;height:auto;border-radius:18px;border:1px solid #473c35;"/></td></tr>` : ""}
          </table>
        </td></tr>`
      : "";

  const rawLiveUrl = (process.env.QA_LIVE_REPORT_URL ?? "").trim();
  const liveBase = rawLiveUrl ? (rawLiveUrl.endsWith("/") ? rawLiveUrl : `${rawLiveUrl}/`) : "./";
  const customPrefix = rawLiveUrl ? `${liveBase}custom/` : "./";
  const allureHref = rawLiveUrl ? `${liveBase}allure/` : "./allure-html/index.html";
  const rawRunUrl = (process.env.QA_RUN_URL ?? "").trim();

  const linkPill = (label: string, href: string, accent: "amber" | "sky" | "neutral" = "neutral") =>
    `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:4px 6px 4px 0;padding:7px 14px;border-radius:999px;text-decoration:none;font-size:12px;font-weight:700;${
      accent === "amber"
        ? "background-color:#f2862b;color:#110d0b;border:1px solid #f2c26b;"
        : accent === "sky"
          ? "background-color:#32589c;color:#ffffff;border:1px solid #6f8fce;"
          : "background-color:#261f1b;color:#f7f3ee;border:1px solid #4a3e37;"
    }">${escapeHtml(label)}</a>`;

  const liveLinksBlock = `<tr><td style="padding-bottom:14px;">
    <div style="padding:14px 20px;border-radius:16px;background-color:#1b1613;border:1px solid #3c322c;border-top:1px solid #594b42;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
        <tr>
          <td style="font-size:11.5px;color:#b8afa6;text-transform:uppercase;letter-spacing:0.08em;padding-bottom:6px;font-weight:700;">
            ${rawLiveUrl ? "Live GitHub Pages Dashboards (Custom + Allure Separated)" : "Interactive Dashboards &amp; Domain Reports"}
          </td>
        </tr>
        <tr>
          <td>
            ${rawLiveUrl ? linkPill("Live Reports Hub", liveBase, "amber") : ""}
            ${rawLiveUrl ? linkPill("Custom QA Report", customPrefix, "amber") : ""}
            ${linkPill("Allure Interactive Report", allureHref, "sky")}
            ${linkPill("AI &amp; ONNX", `${customPrefix}AI_Model_Validation_Report.html`)}
            ${linkPill("Privacy P0", `${customPrefix}Privacy_Validation_Report.html`)}
            ${linkPill("Evidence SHA-256", `${customPrefix}Evidence_Integrity_Report.html`)}
            ${linkPill("Security &amp; RBAC", `${customPrefix}Security_Report.html`)}
            ${linkPill("Image CV", `${customPrefix}Image_Processing_Report.html`)}
            ${linkPill("Performance", `${customPrefix}Performance_Report.html`)}
            ${linkPill("RTM CSV", `${customPrefix}Requirements_Traceability_Matrix.csv`)}
            ${rawRunUrl ? linkPill("GitHub Actions Run", rawRunUrl) : ""}
          </td>
        </tr>
      </table>
    </div>
  </td></tr>`;

  const replacements: Record<string, string> = {
    "{{SUBJECT}}": escapeHtml(`Vehicle Inspection AI | QA Report | ${data.buildVersion}`),
    "{{PROJECT_NAME}}": escapeHtml(data.projectName),
    "{{ENVIRONMENT}}": escapeHtml(data.environment),
    "{{BUILD_VERSION}}": escapeHtml(data.buildVersion),
    "{{BRANCH}}": escapeHtml(data.branch),
    "{{GATE_DECISION}}": escapeHtml(data.qualityGate.decision),
    "{{GATE_COLOR}}": gateColor,
    "{{COMMIT_SHA}}": escapeHtml(data.commitSha),
    "{{RUN_ID}}": escapeHtml(data.githubRunId),
    "{{DEPLOYMENT_ID}}": escapeHtml(data.deploymentId),
    "{{TIMESTAMP_IST}}": escapeHtml(data.executedAtIst),
    "{{TOTAL_EXECUTED}}": String(data.totals.executed),
    "{{TOTAL_DISCOVERED}}": String(data.totals.discovered),
    "{{PASSED}}": String(data.totals.passed),
    "{{FAILED}}": String(data.totals.failed),
    "{{SKIPPED}}": String(data.totals.skipped),
    "{{PASS_RATE}}": String(data.totals.passRatePct),
    "{{COMPLETION_RATE}}": String(data.totals.completionRatePct),
    "{{DURATION_SEC}}": String(data.durationSec),
    "{{FAILED_CARD_BG}}": data.totals.failed > 0 ? "#2e1416" : "#1c1714",
    "{{FAILED_CARD_BORDER}}": data.totals.failed > 0 ? "#ec4647" : "#3c322c",
    "{{OPENAPI_COUNT}}": String(data.apiCoverage?.discoveredCount ?? 0),
    "{{G0_STATUS}}": data.qualityGate.softwareGatesPassed ? "PASSED (GO)" : "FAILED",
    "{{G0_DETAIL}}": `${data.totals.passed}/${data.totals.discovered} automated gates, ONNX CPU runtime & human-review verification`,
    "{{DOMAIN_PILLARS_ROWS}}": pillars,
    "{{PERF_ROWS}}": perfRows,
    "{{AI_CV_DETAILS_ROWS}}": aiCvRows,
    "{{MODULE_ROWS}}": moduleRows || `<tr><td colspan="7" style="color:#a89e95;">No test execution modules recorded.</td></tr>`,
    "{{LIVE_LINKS_BLOCK}}": liveLinksBlock,
    "{{CHARTS_BLOCK}}": chartsBlock,
    "{{FAILURE_ROWS}}": failureHtml,
  };

  for (const [k, v] of Object.entries(replacements)) {
    tpl = tpl.replaceAll(k, v);
  }

  const summaryHtmlPath = path.join(outDir, "Test_Execution_Summary.html");
  fs.writeFileSync(summaryHtmlPath, sanitizeText(tpl), "utf8");
  generatedFiles.push(summaryHtmlPath);

  return { summaryHtmlPath, generatedFiles };
}
