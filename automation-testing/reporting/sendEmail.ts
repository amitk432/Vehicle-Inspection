import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import { AUTOMATION_ROOT } from "../src/core/environmentGuard";
import type { ConsolidatedReportData } from "./aggregateResults";
import { assertAttachmentsSafe } from "./sanitizeArtifacts";

import type { GeneratedCharts } from "./generateCharts";

export interface EmailSendOptions {
  data: ConsolidatedReportData;
  summaryHtmlPath: string;
  candidateAttachments: string[];
  charts?: Partial<GeneratedCharts>;
  dryRun?: boolean;
  reportsDir?: string;
}

export function buildEmailSubject(data: ConsolidatedReportData): string {
  let prefix = "[PASS]";
  if (data.qualityGate.privacyFailed) {
    prefix = "[PRIVACY ALERT]";
  } else if (data.totals.discovered === 0 || data.totals.executed === 0) {
    prefix = "[PARTIAL]";
  } else if (data.qualityGate.failedP0Count > 0 || !data.qualityGate.softwareGatesPassed) {
    prefix = data.qualityGate.failedP0Count > 0 ? "[BLOCKED]" : "[FAIL]";
  }
  const kindLabel = data.qualityGate.privacyFailed
    ? "Redaction Quality Gate Failed"
    : data.totals.failed > 0
      ? `Regression / Gate Issues | Build ${data.buildVersion}`
      : `Deployment QA Report | Build ${data.buildVersion}`;
  return `${prefix} Vehicle Inspection AI | ${kindLabel}`;
}

export function selectBudgetedAttachments(paths: string[], maxMb = 15): { included: string[]; omitted: string[] } {
  const maxBytes = maxMb * 1024 * 1024 * 0.72; // leave headroom for ~30% Base64 MIME overhead
  const check = assertAttachmentsSafe(paths);
  if (!check.safe) {
    throw new Error(`PRIVACY BLOCK: Refusing unsafe attachments: ${check.rejected.join(", ")}`);
  }

  let running = 0;
  const included: string[] = [];
  const omitted: string[] = [];

  for (const p of paths) {
    if (!fs.existsSync(p)) continue;
    const size = fs.statSync(p).size;
    if (running + size <= maxBytes) {
      included.push(p);
      running += size;
    } else {
      omitted.push(p);
    }
  }
  return { included, omitted };
}

export async function dispatchQaReportEmail(opts: EmailSendOptions): Promise<{
  status: "sent" | "dry_run_saved" | "skipped_duplicate" | "skipped_missing_credentials" | "skipped_disabled";
  subject: string;
  emlPath?: string;
  omittedAttachments: string[];
}> {
  const reportsDir = opts.reportsDir ?? path.join(AUTOMATION_ROOT, "reports");
  const subject = buildEmailSubject(opts.data);
  const maxMb = Number(process.env.QA_REPORT_MAX_ATTACHMENT_MB ?? "15");
  const dryRun = opts.dryRun ?? (process.env.QA_DRY_RUN === "1" || process.argv.includes("--dry-run"));

  const ledgerPath = path.join(reportsDir, ".email_ledger.json");
  const dedupeKey = `${opts.data.deploymentId}::${opts.data.githubRunId}::${process.env.GITHUB_RUN_ATTEMPT ?? "1"}`;
  const ledger: Record<string, string> = fs.existsSync(ledgerPath) ? JSON.parse(fs.readFileSync(ledgerPath, "utf8")) : {};

  if (!dryRun && ledger[dedupeKey]) {
    return { status: "skipped_duplicate", subject, omittedAttachments: [] };
  }

  const { included, omitted } = selectBudgetedAttachments(opts.candidateAttachments, maxMb);
  const attachments: { filename: string; path: string; cid?: string }[] = included.map((p) => ({
    filename: path.basename(p),
    path: p,
  }));

  const chartCids: [string | undefined, string][] = [
    [opts.charts?.overviewInfographicPng, "overview_infographic"],
    [opts.charts?.telemetryInfographicPng, "telemetry_infographic"],
    [opts.charts?.suiteChartPng, "suite_breakdown"],
  ];
  for (const [chartPath, cid] of chartCids) {
    if (chartPath && fs.existsSync(chartPath)) {
      attachments.push({ filename: `${cid}.png`, path: chartPath, cid });
    }
  }

  const rawHtml = fs.readFileSync(opts.summaryHtmlPath, "utf8");
  // Convert relative browser chart image tags to inline CID references for Gmail & email clients
  const html = rawHtml.replace(/src="charts\/([a-zA-Z0-9_-]+)\.png"/g, 'src="cid:$1"');
  const rawLive = (process.env.QA_LIVE_REPORT_URL ?? "").trim();
  const liveUrl = rawLive ? (rawLive.endsWith("/") ? rawLive : `${rawLive}/`) : "";
  const runUrl = (process.env.QA_RUN_URL ?? "").trim();
  const textFallback = [
    subject,
    `Environment: ${opts.data.environment} | Build: ${opts.data.buildVersion} | Commit: ${opts.data.commitSha}`,
    `Executed: ${opts.data.totals.executed}/${opts.data.totals.discovered} | Passed: ${opts.data.totals.passed} | Failed: ${opts.data.totals.failed} | Pass Rate: ${opts.data.totals.passRatePct}%`,
    `Gate Decision: ${opts.data.qualityGate.decision}`,
    `Timestamp: ${opts.data.executedAtIst}`,
    liveUrl ? `Live Reports Hub: ${liveUrl}` : "",
    liveUrl ? `Custom QA Report: ${liveUrl}custom/` : "",
    liveUrl ? `Allure Interactive Report: ${liveUrl}allure/` : "",
    runUrl ? `GitHub Actions Run: ${runUrl}` : "",
    omitted.length ? `Omitted over-budget attachments: ${omitted.map((x) => path.basename(x)).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const senderAddr = process.env.QA_GMAIL_ADDRESS || "qa-bot@vehicleinspection.local";
  const senderName = process.env.QA_REPORT_SENDER_NAME || "Vehicle Inspection AI | Quality Engineering";
  const recipients = process.env.QA_REPORT_RECIPIENTS || "qa-leads@vehicleinspection.local";

  if (dryRun) {
    const transport = nodemailer.createTransport({ streamTransport: true, newline: "unix", buffer: true });
    const info = await transport.sendMail({
      from: `"${senderName}" <${senderAddr}>`,
      to: recipients,
      cc: process.env.QA_REPORT_CC || undefined,
      bcc: process.env.QA_REPORT_BCC || undefined,
      subject,
      text: textFallback,
      html,
      attachments,
    });
    const emlPath = path.join(reportsDir, "deployment_email_preview.eml");
    const rawMsg = Buffer.isBuffer(info.message) ? info.message : Buffer.from(String(info.message ?? ""));
    fs.writeFileSync(emlPath, rawMsg);
    fs.writeFileSync(
      path.join(reportsDir, "email_delivery_status.json"),
      JSON.stringify({ status: "dry_run_saved", subject, emlPath, included: included.map((x) => path.basename(x)), omitted }, null, 2),
      "utf8",
    );
    return { status: "dry_run_saved", subject, emlPath, omittedAttachments: omitted };
  }

  const appPassword = process.env.QA_GMAIL_APP_PASSWORD;
  if (!dryRun && process.env.QA_REPORT_ENABLED === "false") {
    return { status: "skipped_disabled", subject, omittedAttachments: omitted };
  }
  if (!process.env.QA_GMAIL_ADDRESS || !appPassword || !process.env.QA_REPORT_RECIPIENTS) {
    fs.writeFileSync(
      path.join(reportsDir, "email_delivery_status.json"),
      JSON.stringify({ status: "skipped_missing_credentials", subject, timestamp: new Date().toISOString() }, null, 2),
      "utf8",
    );
    return { status: "skipped_missing_credentials", subject, omittedAttachments: omitted };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.QA_SMTP_HOST ?? "smtp.gmail.com",
    port: Number(process.env.QA_SMTP_PORT ?? "587"),
    secure: false,
    requireTLS: (process.env.QA_SMTP_USE_TLS ?? "true") === "true",
    auth: { user: process.env.QA_GMAIL_ADDRESS, pass: appPassword },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  });

  let lastErr: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await transporter.sendMail({
        from: `"${senderName}" <${process.env.QA_GMAIL_ADDRESS}>`,
        to: process.env.QA_REPORT_RECIPIENTS,
        cc: process.env.QA_REPORT_CC || undefined,
        bcc: process.env.QA_REPORT_BCC || undefined,
        subject,
        text: textFallback,
        html,
        attachments,
      });
      lastErr = undefined;
      break;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  if (lastErr) {
    const safeMsg = String(lastErr instanceof Error ? lastErr.message : lastErr)
      .replace(new RegExp(appPassword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), "[REDACTED]");
    fs.writeFileSync(
      path.join(reportsDir, "email_delivery_status.json"),
      JSON.stringify({ status: "failed", subject, error: safeMsg, timestamp: new Date().toISOString() }, null, 2),
      "utf8",
    );
    throw new Error(`SMTP dispatch failed: ${safeMsg}`);
  }

  ledger[dedupeKey] = new Date().toISOString();
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2), "utf8");
  fs.writeFileSync(
    path.join(reportsDir, "email_delivery_status.json"),
    JSON.stringify({ status: "sent", subject, dedupeKey, sentAt: ledger[dedupeKey], omitted }, null, 2),
    "utf8",
  );
  return { status: "sent", subject, omittedAttachments: omitted };
}

if (require.main === module) {
  const envFile = path.join(AUTOMATION_ROOT, ".env");
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envFile);
  }
  import("./aggregateResults")
    .then(async ({ aggregateTestResults }) => {
      const reportsDir = path.join(AUTOMATION_ROOT, "reports");
      const data = aggregateTestResults(reportsDir);
      const charts = await (await import("./generateCharts")).generateStaticCharts(data, path.join(reportsDir, "charts"));
      const { summaryHtmlPath, generatedFiles } = (await import("./generateSummary")).generateAllReports(data, reportsDir, charts);
      const res = await dispatchQaReportEmail({
        data,
        summaryHtmlPath,
        candidateAttachments: [
          ...generatedFiles,
          path.join(reportsDir, "Requirements_Traceability_Matrix.csv"),
          path.join(reportsDir, "Master_Test_Case_Catalog.csv"),
        ],
        charts,
      });
      console.log(`Email dispatch result: ${res.status} (${res.subject}) [included=${generatedFiles.length + 2}, omitted=${res.omittedAttachments.length}]`);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
