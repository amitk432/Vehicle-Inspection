import fs from "node:fs";
import path from "node:path";
import type { ConsolidatedReportData } from "./aggregateResults";
import { escapeCsv } from "./sanitizeArtifacts";

const DEFERRED_DECISIONS = [
  { id: "D01", area: "Commercial damage weights", status: "DEFERRED / G2 BLOCKER (AGPL/CarDD eval-only in dev)" },
  { id: "D02", area: "Client-approved accuracy thresholds", status: "DEFERRED / G2" },
  { id: "D03", area: "Minimum visible defect size", status: "DEFERRED / G1-G2" },
  { id: "D04", area: "Calibrated camera ROI coordinates", status: "DEFERRED / G3 Pilot" },
  { id: "D05", area: "Live service-centre camera share (SMB/NFS/REST/S3)", status: "PLANNED / G3 Pilot" },
  { id: "D06", area: "PostgreSQL production cutover", status: "PLANNED / G4 Production" },
  { id: "D07", area: "Enterprise TLS & reverse proxy", status: "DEFERRED / G4 Production" },
  { id: "D08", area: "Automated backup / restore & retention holds", status: "DEFERRED / G4 Production" },
  { id: "D09", area: "Authorized training dataset freeze & customer consent", status: "DEFERRED / G1 Data" },
  { id: "D10-D17", area: "Enterprise Manager role, server PDF/XLSX, lane sessions, PWA", status: "PLANNED / DEFERRED per PRD reconciliation" },
];

export function generateRtmAndMatrices(data: ConsolidatedReportData, outDir: string): void {
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Master Test Case Catalog CSV
  const catalogHeader = ["TC_ID", "Requirement_ID", "Module", "Priority", "Title", "Status", "Duration_ms", "Tags"];
  const catalogRows = data.cases.map((c) =>
    [c.tcId, c.reqId, c.module, c.priority, c.title, c.status, c.durationMs, c.tags.join(" ")].map(escapeCsv).join(","),
  );
  fs.writeFileSync(path.join(outDir, "Master_Test_Case_Catalog.csv"), [catalogHeader.join(","), ...catalogRows].join("\n"), "utf8");

  // 2. Requirements Traceability Matrix CSV
  const byReq = new Map<string, { tcs: string[]; passed: number; failed: number; total: number }>();
  for (const c of data.cases) {
    for (const r of c.reqId.split(",").map((x) => x.trim()).filter(Boolean)) {
      const entry = byReq.get(r) ?? { tcs: [], passed: 0, failed: 0, total: 0 };
      entry.tcs.push(c.tcId);
      entry.total++;
      if (c.status === "passed") entry.passed++;
      if (c.status === "failed") entry.failed++;
      byReq.set(r, entry);
    }
  }
  const rtmHeader = ["Requirement_ID", "Linked_Test_Cases", "Total", "Passed", "Failed", "Coverage_State"];
  const rtmRows = [...byReq.entries()].sort().map(([req, stats]) => {
    const state = stats.failed > 0 ? "FAILED" : stats.passed > 0 ? "VERIFIED" : "UNEXECUTED";
    return [req, stats.tcs.join("; "), stats.total, stats.passed, stats.failed, state].map(escapeCsv).join(",");
  });
  fs.writeFileSync(path.join(outDir, "Requirements_Traceability_Matrix.csv"), [rtmHeader.join(","), ...rtmRows].join("\n"), "utf8");

  // 3. Automation Coverage Markdown Summary
  const covMd = [
    "# Automation Coverage Report",
    "",
    `- Generated: ${data.executedAtIst}`,
    `- Environment: \`${data.environment}\` | Build: \`${data.buildVersion}\` | Commit: \`${data.commitSha}\``,
    `- Total Test Cases Executed: **${data.totals.executed} / ${data.totals.discovered}** (Passed: ${data.totals.passed}, Failed: ${data.totals.failed}, Skipped: ${data.totals.skipped})`,
    `- Pass Rate: **${data.totals.passRatePct}%**`,
    data.apiCoverage ? `- OpenAPI Endpoints Discovered: **${data.apiCoverage.discoveredCount}**` : "- OpenAPI Discovery: not run in this selection",
    "",
    "## Suite Coverage Breakdown",
    "| Suite / Tag | Total | Passed | Failed | Skipped |",
    "|---|---:|---:|---:|---:|",
    ...Object.entries(data.bySuite)
      .sort()
      .map(([k, v]) => `| ${k} | ${v.total} | ${v.passed} | ${v.failed} | ${v.skipped} |`),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "AUTOMATION_COVERAGE_REPORT.md"), covMd, "utf8");

  // 4. Release Gate Status G0-G4
  const gateMd = [
    "# Official Release Gate Status (G0–G4)",
    "",
    `**Software Engineering Quality Gate Decision:** \`${data.qualityGate.decision}\``,
    "",
    "| Gate | Scope | Current Status | Blocking / Evidence Notes |",
    "|---|---|---|---|",
    `| **G0** | Engineering Feasibility | ${data.qualityGate.softwareGatesPassed ? "PASSED (Local / Dev CI)" : "FAILED / PENDING"} | ARM64 execution, ONNX verification, core inspection & immutable reports |`,
    "| **G1** | Data Readiness | BLOCKED | Awaits authorized customer dataset & human-adjudicated ground truth |",
    "| **G2** | Model Candidate | BLOCKED | Local damage YOLO11m is AGPL-3.0 / CarDD eval-only; replacement pending |",
    "| **G3** | Operational Pilot | BLOCKED | Awaits live booth ROI calibration, camera share, and target hardware benchmark |",
    "| **G4** | Production Sign-Off | BLOCKED | Awaits PostgreSQL cutover, TLS, backup/restore drill & client accuracy sign-off |",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "RELEASE_GATE_STATUS.md"), gateMd, "utf8");

  // 5. Deferred Decision Status D01-D17
  const decMd = [
    "# Deferred Decision Register Status (D01–D17)",
    "",
    "| ID | Domain | Status |",
    "|---|---|---|",
    ...DEFERRED_DECISIONS.map((d) => `| ${d.id} | ${d.area} | ${d.status} |`),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "DEFERRED_DECISION_STATUS.md"), decMd, "utf8");
}
