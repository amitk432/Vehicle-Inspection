import fs from "node:fs";
import path from "node:path";

const SENSITIVE_PATTERNS: [RegExp, string][] = [
  [/nvapi-[A-Za-z0-9_-]{8,}/g, "nvapi-[REDACTED]"],
  [/Bearer\s+[A-Za-z0-9._-]{8,}/gi, "Bearer [REDACTED]"],
  [/vi_session=[^;\s"']+/gi, "vi_session=[REDACTED]"],
  [/x-csrf-token:\s*[^\s"']+/gi, "x-csrf-token: [REDACTED]"],
  [/\/Users\/[^/\s"']+\/Documents\/VehicleInspectionAI\/QCD Images[^\s"']*/g, "[REDACTED_QCD_PATH]"],
  [/\/Users\/[^/\s"']+\/Documents\/VehicleInspectionAI\/data\/studio[^\s"']*/g, "[REDACTED_STUDIO_PATH]"],
  [/("password"\s*:\s*)"[^"]+"/gi, '$1"[REDACTED]"'],
];

export function sanitizeText(input: string): string {
  let out = input;
  for (const [pat, repl] of SENSITIVE_PATTERNS) {
    out = out.replace(pat, repl);
  }
  return out;
}

export function sanitizeFileInPlace(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, "utf8");
  const cleaned = sanitizeText(raw);
  if (cleaned !== raw) {
    fs.writeFileSync(filePath, cleaned, "utf8");
  }
}

export function assertAttachmentsSafe(filePaths: string[]): { safe: boolean; rejected: string[] } {
  const rejected: string[] = [];
  for (const fp of filePaths) {
    const norm = path.resolve(fp);
    if (norm.includes(`${path.sep}QCD Images${path.sep}`) || norm.includes(`${path.sep}data${path.sep}studio${path.sep}`)) {
      rejected.push(fp);
    }
    if (/\.(jpg|jpeg|webp)$/i.test(norm) && !norm.includes("visual-diffs") && !norm.includes("charts")) {
      rejected.push(fp);
    }
  }
  return { safe: rejected.length === 0, rejected };
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeCsv(val: unknown): string {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
