const SECRET_PATTERNS: [RegExp, string][] = [
  [/nvapi-[A-Za-z0-9_-]{8,}/g, "nvapi-***REDACTED***"],
  [/("password"\s*:\s*")[^"]+(")/gi, "$1***REDACTED***$2"],
  [/("api_key"\s*:\s*")[^"]+(")/gi, "$1***REDACTED***$2"],
  [/("csrf"\s*:\s*")[^"]+(")/gi, "$1***REDACTED***$2"],
  [/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1***REDACTED***"],
  [/(vi_session=)[^;\s]+/gi, "$1***REDACTED***"],
];

export function redactSecrets(input: string): string {
  let out = input;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export class TestLogger {
  constructor(private readonly scope: string) {}

  private write(level: "INFO" | "WARN" | "ERROR" | "STEP", message: string, meta?: Record<string, unknown>): void {
    const ts = new Date().toISOString();
    const safeMsg = redactSecrets(message);
    const safeMeta = meta ? ` ${redactSecrets(JSON.stringify(meta))}` : "";
    const line = `[${ts}] [${level}] [${this.scope}] ${safeMsg}${safeMeta}`;
    if (level === "ERROR") {
      console.error(line);
    } else if (process.env.QA_VERBOSE === "1" || level !== "INFO") {
      console.log(line);
    }
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.write("INFO", message, meta);
  }
  step(message: string, meta?: Record<string, unknown>): void {
    this.write("STEP", message, meta);
  }
  warn(message: string, meta?: Record<string, unknown>): void {
    this.write("WARN", message, meta);
  }
  error(message: string, meta?: Record<string, unknown>): void {
    this.write("ERROR", message, meta);
  }
}
