import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { AUTOMATION_ROOT } from "../src/core/environmentGuard";
import { sanitizeText } from "./sanitizeArtifacts";

export interface ExecutedCaseRecord {
  key: string;
  tcId: string;
  reqId: string;
  module: string;
  priority: "P0" | "P1" | "P2" | "P3";
  title: string;
  status: "passed" | "failed" | "skipped" | "timedOut" | "interrupted";
  durationMs: number;
  tags: string[];
  errorMessage: string | null;
  measured: string[];
  categoryOfFailure: string | null;
}

export interface QualityGateEvaluation {
  decision: "GO" | "NO-GO" | "INCOMPLETE" | "PILOT BLOCKED" | "PRODUCTION BLOCKED";
  softwareGatesPassed: boolean;
  reasons: string[];
  failedP0Count: number;
  privacyFailed: boolean;
  passRatePct: number;
  completionRatePct: number;
}

export interface ConsolidatedReportData {
  projectName: string;
  environment: string;
  buildVersion: string;
  commitSha: string;
  githubRunId: string;
  deploymentId: string;
  branch: string;
  executedAtIst: string;
  durationSec: number;
  totals: {
    discovered: number;
    executed: number;
    passed: number;
    failed: number;
    skipped: number;
    passRatePct: number;
    completionRatePct: number;
  };
  byPriority: Record<string, { total: number; passed: number; failed: number; skipped: number; durationMs?: number }>;
  byModule: Record<string, { total: number; passed: number; failed: number; skipped: number; durationMs?: number }>;
  bySuite: Record<string, { total: number; passed: number; failed: number; skipped: number; durationMs?: number }>;
  cases: ExecutedCaseRecord[];
  qualityGate: QualityGateEvaluation;
  apiCoverage: { discoveredCount?: number; discoveredEndpoints?: string[] } | null;
  performance: {
    results?: {
      endpoint: string;
      requestsPerSecMean: number;
      latencyP50Ms?: number;
      latencyP95Ms: number;
      latencyP99Ms?: number;
      totalRequests?: number;
      errors: number;
    }[];
  } | null;
}

interface PwSpec {
  title: string;
  tags?: string[];
  tests?: {
    projectName?: string;
    annotations?: { type: string; description?: string }[];
    results?: { status: string; duration: number; error?: { message?: string } }[];
  }[];
}

interface PwSuite {
  title: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}

function formatIstTimestamp(d = new Date()): string {
  return (
    d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }) + " IST"
  );
}

function classifyFailure(moduleName: string, tags: string[], err: string | null): string | null {
  if (!err) return null;
  if (tags.includes("@privacy") || moduleName === "Privacy") return "Privacy Failure";
  if (tags.includes("@ai") || moduleName.startsWith("AI_")) return "AI Model / Pipeline Failure";
  if (tags.includes("@reliability") || /timeout|ECONNREFUSED|SIGKILL/i.test(err)) return "Infrastructure / Reliability";
  return "Application Defect";
}

export function aggregateTestResults(reportsDir = path.join(AUTOMATION_ROOT, "reports")): ConsolidatedReportData {
  const pwJsonPath = path.join(reportsDir, "playwright-results.json");
  const cases: ExecutedCaseRecord[] = [];
  const seenKeys = new Set<string>();
  let totalDurationMs = 0;

  if (fs.existsSync(pwJsonPath)) {
    const raw = JSON.parse(fs.readFileSync(pwJsonPath, "utf8")) as { suites?: PwSuite[]; stats?: { duration?: number } };
    totalDurationMs = raw.stats?.duration ?? 0;

    const visitSuite = (suite: PwSuite) => {
      for (const spec of suite.specs ?? []) {
        for (const t of spec.tests ?? []) {
          const anns = t.annotations ?? [];
          const annMap = (k: string) => anns.find((a) => a.type === k)?.description ?? "";
          const tcId = annMap("testCaseId") || spec.title.split("|")[0].trim();
          const key = `${t.projectName ?? "chrome"}::${tcId}::${spec.title}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);

          const results = t.results ?? [];
          const lastResult = results[results.length - 1];
          const status = (lastResult?.status as ExecutedCaseRecord["status"]) ?? "skipped";
          const rawErr = lastResult?.error?.message ? sanitizeText(lastResult.error.message.slice(0, 500)) : null;
          const tags = spec.tags ?? [];
          const moduleName = annMap("module") || suite.title || "General";
          const priority = (annMap("priority") as ExecutedCaseRecord["priority"]) || "P1";

          cases.push({
            key,
            tcId,
            reqId: annMap("requirement") || "UNMAPPED",
            module: moduleName,
            priority,
            title: spec.title,
            status: status === "passed" ? "passed" : status === "skipped" ? "skipped" : "failed",
            durationMs: lastResult?.duration ?? 0,
            tags,
            errorMessage: rawErr,
            measured: anns.filter((a) => a.type === "measured").map((a) => sanitizeText(a.description ?? "")),
            categoryOfFailure: status === "passed" || status === "skipped" ? null : classifyFailure(moduleName, tags, rawErr),
          });
        }
      }
      for (const child of suite.suites ?? []) visitSuite(child);
    };

    for (const s of raw.suites ?? []) visitSuite(s);
  }

  const passed = cases.filter((c) => c.status === "passed").length;
  const failed = cases.filter((c) => c.status === "failed").length;
  const skipped = cases.filter((c) => c.status === "skipped").length;
  const executed = passed + failed;
  const discovered = cases.length;
  const passRatePct = executed > 0 ? Number(((passed / executed) * 100).toFixed(2)) : 0;
  const completionRatePct = discovered > 0 ? Number(((executed / discovered) * 100).toFixed(2)) : 0;

  const byPriority: Record<string, { total: number; passed: number; failed: number; skipped: number; durationMs: number }> = {};
  const byModule: Record<string, { total: number; passed: number; failed: number; skipped: number; durationMs: number }> = {};
  const bySuite: Record<string, { total: number; passed: number; failed: number; skipped: number; durationMs: number }> = {};

  const bump = (
    bucket: Record<string, { total: number; passed: number; failed: number; skipped: number; durationMs: number }>,
    key: string,
    status: ExecutedCaseRecord["status"],
    durationMs: number,
  ) => {
    const entry = (bucket[key] ??= { total: 0, passed: 0, failed: 0, skipped: 0, durationMs: 0 });
    entry.total++;
    entry.durationMs += durationMs;
    if (status === "passed") entry.passed++;
    else if (status === "skipped") entry.skipped++;
    else entry.failed++;
  };

  for (const c of cases) {
    bump(byPriority, c.priority, c.status, c.durationMs);
    bump(byModule, c.module, c.status, c.durationMs);
    for (const tg of c.tags.filter((x) => !/^@P[0-3]$/.test(x))) {
      bump(bySuite, tg.replace(/^@/, ""), c.status, c.durationMs);
    }
  }

  // Load quality gates YAML & evaluate software release gate (preserving G1-G4 commercial/pilot blocks honestly)
  const gatesPath = path.join(AUTOMATION_ROOT, "config", "quality-gates.yml");
  const gatesYaml = fs.existsSync(gatesPath) ? (yaml.load(fs.readFileSync(gatesPath, "utf8")) as Record<string, unknown>) : {};
  void gatesYaml;

  const failedP0Count = cases.filter((c) => c.priority === "P0" && c.status === "failed").length;
  const privacyFailed = cases.some((c) => c.tags.includes("@privacy") && c.status === "failed");
  const reasons: string[] = [];

  if (discovered === 0 || executed === 0) reasons.push("No test execution data discovered");
  if (failedP0Count > 0) reasons.push(`${failedP0Count} P0 critical test(s) failed`);
  if (privacyFailed) reasons.push("Privacy / Plate redaction gate failed");
  if (passRatePct < 98) reasons.push(`Overall pass rate ${passRatePct}% below 98% gate`);

  const softwareGatesPassed = discovered > 0 && executed > 0 && failedP0Count === 0 && !privacyFailed && failed === 0;
  let decision: QualityGateEvaluation["decision"] = "GO";
  if (discovered === 0 || executed === 0) decision = "INCOMPLETE";
  else if (!softwareGatesPassed) decision = "NO-GO";
  // Note: Production & Operational Pilot require G1-G4 hardware/client approvals; software CI GO means G0 Engineering Feasibility passed.

  const apiCovPath = path.join(reportsDir, "api-coverage.json");
  const perfPath = path.join(reportsDir, "performance-metrics.json");

  return {
    projectName: "Vehicle Inspection AI — Studio v2.0",
    environment: process.env.TEST_ENV ?? "local",
    buildVersion: process.env.BUILD_VERSION ?? "local-dev",
    commitSha: process.env.GITHUB_SHA?.slice(0, 8) ?? "uncommitted-local",
    githubRunId: process.env.GITHUB_RUN_ID ?? "local-run",
    deploymentId: process.env.DEPLOYMENT_ID ?? `dep-${Date.now()}`,
    branch: process.env.GITHUB_REF_NAME ?? "local",
    executedAtIst: formatIstTimestamp(),
    durationSec: Number((totalDurationMs / 1000).toFixed(2)),
    totals: { discovered, executed, passed, failed, skipped, passRatePct, completionRatePct },
    byPriority,
    byModule,
    bySuite,
    cases,
    qualityGate: { decision, softwareGatesPassed, reasons, failedP0Count, privacyFailed, passRatePct, completionRatePct },
    apiCoverage: fs.existsSync(apiCovPath) ? JSON.parse(fs.readFileSync(apiCovPath, "utf8")) : null,
    performance: fs.existsSync(perfPath) ? JSON.parse(fs.readFileSync(perfPath, "utf8")) : null,
  };
}
