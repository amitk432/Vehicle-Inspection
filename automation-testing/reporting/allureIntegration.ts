import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { ConsolidatedReportData } from "./aggregateResults";

export interface AllureCategory {
  name: string;
  matchedStatuses?: ("failed" | "broken" | "passed" | "skipped" | "unknown")[];
  messageRegex?: string;
  traceRegex?: string;
}

interface AllureLabel {
  name: string;
  value: string;
}

interface AllureTestResult {
  name?: string;
  labels: AllureLabel[];
}

export interface AllureLifecycleListener {
  beforeTestResultWrite?: (result: AllureTestResult) => void;
}

export const ALLURE_CATEGORIES: AllureCategory[] = [
  {
    name: "Privacy & Plate Redaction Failures",
    matchedStatuses: ["failed", "broken"],
    messageRegex: ".*(Privacy|PRIVACY|redaction|plates_checked|NIM crop|plate).*",
  },
  {
    name: "Evidence Integrity & Immutability Failures",
    matchedStatuses: ["failed", "broken"],
    messageRegex: ".*(SHA-256|sha256|immutab|0o444|amendment|snapshot).*",
  },
  {
    name: "Human Approval & RBAC Security Failures",
    matchedStatuses: ["failed", "broken"],
    messageRegex: ".*(Approval|RBAC|CSRF|403|409|unauthorized|role).*",
  },
  {
    name: "AI / ONNX Governance & Model Failures",
    matchedStatuses: ["failed", "broken"],
    messageRegex: ".*(ONNX|RF-DETR|YOLO|SigLIP|ModelUnavailable|model_governance|NIM).*",
  },
  {
    name: "Timeout & Infrastructure Issues",
    matchedStatuses: ["broken"],
    messageRegex: ".*(Timeout|ECONNREFUSED|SIGKILL|waiting for|net::ERR).*",
  },
  {
    name: "Application & UI Functional Defects",
    matchedStatuses: ["failed"],
  },
];

const FEATURE_MAP: Record<string, string> = {
  "TC-AUTH": "Authentication & First-Admin Setup",
  "TC-RBAC": "Role-Based Access Control (RBAC)",
  "TC-DASH": "Studio Dashboard & Real KPIs",
  "TC-INGEST": "Manual Image Upload & Validation",
  "TC-CONN": "Watch-Folder Connector & Source Preservation",
  "TC-GROUP": "Vehicle Directory, Grouping & Merge",
  "TC-INSP": "Inspection Workspace & 28-Panel Coverage",
  "TC-3D": "Interactive 3D Vehicle Viewer (Car3D)",
  "TC-ANN": "Full-Resolution SVG Annotation & Coordinates",
  "TC-APPR": "Mandatory Human Approval & Outcomes",
  "TC-REPORT": "Immutable Reports & Amendments",
  "TC-SET": "Settings, Themes & User Administration",
  "TC-AI": "Local ONNX Model Inventory & Governance",
  "TC-EVAL": "Synthetic AI Model Evaluation",
  "TC-NIM": "NVIDIA NIM Integration & Screening",
  "TC-SCRN": "AI Second-Look Reflection Screening",
  "TC-CV": "Image Quality Oracles & Filename Parsing",
  "TC-GEO": "Property-Based Coordinate & Geometry Oracles",
  "TC-PRIV": "Plate Redaction & Outbound Privacy Gate",
  "TC-EVID": "Content-Addressed SHA-256 Evidence Storage",
  "TC-DB": "SQLite WAL, Migrations & Relational Integrity",
  "TC-REL": "Worker Lease Fencing, Recovery & Chaos",
  "TC-API": "OpenAPI Discovery & Contract Schema Gates",
  "TC-SEC": "OWASP Security Probes & Secret Hygiene",
  "TC-A11Y": "Accessibility (WCAG 2.2 AA / Axe-core)",
  "TC-RESP": "Responsive Viewports (390px-1920px)",
  "TC-VIS": "Visual Regression & Theme Baselines",
  "TC-PERF": "Read-API Throughput & Latency Benchmarks",
  "TC-DEP": "Quality Reporting, RTM & Email Dispatch",
  "TC-SMOKE": "Core Smoke Readiness",
  "TC-SANITY": "Release Sanity Checks",
  "E2E": "End-to-End Business Journeys",
};

function resolveFeature(title: string): string {
  for (const [prefix, label] of Object.entries(FEATURE_MAP)) {
    if (title.startsWith(prefix)) return label;
  }
  return "Vehicle Inspection Verification";
}

function setOrAddLabel(result: AllureTestResult, name: string, value: string): void {
  const existing = result.labels.find((l) => l.name === name);
  if (existing) existing.value = value;
  else result.labels.push({ name, value });
}

export function createStudioAllureListener(): AllureLifecycleListener {
  return {
    beforeTestResultWrite(result: AllureTestResult) {
      const idMatch = /^(TC-[A-Z0-9-]+|E2E-[0-9]+)/.exec(result.name ?? "");
      const tcId = idMatch ? idMatch[1] : null;

      setOrAddLabel(result, "epic", "Vehicle Inspection AI — Studio v2.0");
      setOrAddLabel(result, "feature", resolveFeature(result.name ?? ""));
      if (tcId) {
        setOrAddLabel(result, "story", tcId);
      }
      setOrAddLabel(result, "owner", "Vehicle Inspection QE");
      setOrAddLabel(result, "layer", "automation");

      const tagSet = new Set(result.labels.filter((l) => l.name === "tag").map((l) => l.value ?? ""));
      const severity = tagSet.has("@P0")
        ? "blocker"
        : tagSet.has("@P1")
          ? "critical"
          : tagSet.has("@P2")
            ? "normal"
            : tagSet.has("@P3")
              ? "minor"
              : "normal";
      setOrAddLabel(result, "severity", severity);
    },
  };
}

export function prepareAllureResultsMetadata(
  data: ConsolidatedReportData,
  allureResultsDir: string,
  options?: { workflowName?: string; liveBaseUrl?: string; runUrl?: string },
): void {
  fs.mkdirSync(allureResultsDir, { recursive: true });

  const liveRaw = (options?.liveBaseUrl ?? process.env.QA_LIVE_REPORT_URL ?? "").trim();
  const liveBase = liveRaw ? (liveRaw.endsWith("/") ? liveRaw : `${liveRaw}/`) : "";
  const runUrl = (options?.runUrl ?? process.env.QA_RUN_URL ?? "").trim();
  const workflowName = (options?.workflowName ?? process.env.GITHUB_WORKFLOW ?? "Local Automation Run").trim();

  const envLines = [
    `Project=${data.projectName}`,
    `Environment=${data.environment}`,
    `Build=${data.buildVersion}`,
    `Branch=${data.branch}`,
    `Commit=${data.commitSha}`,
    `Workflow=${workflowName}`,
    `Executed_IST=${data.executedAtIst}`,
    `Platform=${process.platform} (${process.arch})`,
    `NodeJS=${process.version}`,
    `OpenAPI_Endpoints=${data.apiCoverage?.discoveredCount ?? 0}`,
    liveBase ? `Reports_Hub_URL=${liveBase}` : "",
    liveBase ? `Custom_Report_URL=${liveBase}custom/` : "",
    liveBase ? `Allure_Report_URL=${liveBase}allure/` : "",
    runUrl ? `Actions_Run_URL=${runUrl}` : "",
  ].filter(Boolean);

  fs.writeFileSync(path.join(allureResultsDir, "environment.properties"), envLines.join("\n") + "\n", "utf8");
  fs.writeFileSync(path.join(allureResultsDir, "categories.json"), JSON.stringify(ALLURE_CATEGORIES, null, 2), "utf8");

  const numericOrder = Number(String(data.buildVersion).replace(/[^0-9]/g, "")) || Date.now();
  const executorPayload = {
    name: process.env.GITHUB_ACTIONS === "true" ? "GitHub Actions" : "Local Automation Runner",
    type: process.env.GITHUB_ACTIONS === "true" ? "github" : "local",
    url: process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}` : "",
    buildOrder: numericOrder,
    buildName: `${workflowName} (${data.buildVersion})`,
    buildUrl: runUrl || undefined,
    reportName: "Allure + Custom Studio QA Reports",
    reportUrl: liveBase ? `${liveBase}custom/` : undefined,
  };
  fs.writeFileSync(path.join(allureResultsDir, "executor.json"), JSON.stringify(executorPayload, null, 2), "utf8");
}

const HISTORY_FILES = [
  "categories-trend.json",
  "duration-trend.json",
  "history-trend.json",
  "history.json",
  "retry-trend.json",
];

export async function syncPreviousAllureHistory(
  allureResultsDir: string,
  historyBaseUrl?: string,
): Promise<{ syncedCount: number }> {
  const base = (historyBaseUrl ?? process.env.QA_ALLURE_HISTORY_URL ?? (process.env.QA_LIVE_REPORT_URL ? `${process.env.QA_LIVE_REPORT_URL.replace(/\/+$/, "")}/allure/history` : "")).trim();
  if (!base) return { syncedCount: 0 };

  const targetDir = path.join(allureResultsDir, "history");
  fs.mkdirSync(targetDir, { recursive: true });
  let syncedCount = 0;

  for (const file of HISTORY_FILES) {
    const url = `${base.replace(/\/+$/, "")}/${file}`;
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(t);
      if (!res.ok) continue;
      const body = await res.text();
      JSON.parse(body);
      fs.writeFileSync(path.join(targetDir, file), body, "utf8");
      syncedCount++;
    } catch {
      // History may not exist on first run or in offline local runs; degrade cleanly
    }
  }
  return { syncedCount };
}

export function isAllureCliAvailable(): boolean {
  try {
    execFileSync("allure", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export function generateAllureHtmlReport(
  allureResultsDir: string,
  allureHtmlDir: string,
  requireAllure = false,
): { generated: boolean; allureHtmlDir: string } {
  if (!fs.existsSync(allureResultsDir)) {
    if (requireAllure) throw new Error(`Allure results directory not found at ${allureResultsDir}`);
    return { generated: false, allureHtmlDir };
  }
  if (!isAllureCliAvailable()) {
    if (requireAllure) throw new Error("Allure CLI binary ('allure') is not installed on PATH");
    console.warn("Allure CLI not found on PATH; skipping Allure HTML generation.");
    return { generated: false, allureHtmlDir };
  }

  execFileSync("allure", ["generate", allureResultsDir, "--clean", "-o", allureHtmlDir], { stdio: "inherit" });
  return { generated: true, allureHtmlDir };
}
