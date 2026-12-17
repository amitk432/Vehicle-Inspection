import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const AUTOMATION_ROOT = path.resolve(__dirname, "../..");
export const REPO_ROOT = path.resolve(AUTOMATION_ROOT, "..");
export const BACKEND_ROOT = path.join(REPO_ROOT, "backend");
export const FRONTEND_ROOT = path.join(REPO_ROOT, "frontend");
export const MODELS_DIR = path.join(REPO_ROOT, "models", "weights");
export const PROD_DEV_DATA_DIR = path.join(REPO_ROOT, "data", "studio");
export const QCD_SAMPLES_DIR = path.join(REPO_ROOT, "QCD Images");

export interface EnvConfig {
  name: "local" | "test" | "ci" | "staging";
  apiUrl: string;
  webUrl: string;
  managedServer: boolean;
  readOnly: boolean;
  allowDestructiveTestData: boolean;
  timeouts: {
    actionMs: number;
    navigationMs: number;
    workerJobMs: number;
  };
}

export function loadEnvConfig(): EnvConfig {
  const envName = (process.env.TEST_ENV ?? "local").toLowerCase();
  const cfgPath = path.join(AUTOMATION_ROOT, "config", "environments", `${envName}.json`);
  if (!fs.existsSync(cfgPath)) {
    throw new Error(`Unsupported TEST_ENV '${envName}'. Expected config at ${cfgPath}`);
  }
  const raw = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as EnvConfig;
  return {
    ...raw,
    apiUrl: process.env.API_URL ?? raw.apiUrl,
    webUrl: process.env.BASE_URL ?? raw.webUrl,
  };
}

export function assertSafeDataDir(dirPath: string): void {
  const resolved = path.resolve(dirPath);
  if (resolved === path.resolve(PROD_DEV_DATA_DIR) || resolved.startsWith(path.resolve(PROD_DEV_DATA_DIR) + path.sep)) {
    throw new Error(`SAFETY GUARD: Refusing to point test data at protected runtime directory: ${resolved}`);
  }
  if (resolved === path.resolve(QCD_SAMPLES_DIR) || resolved.startsWith(path.resolve(QCD_SAMPLES_DIR) + path.sep)) {
    throw new Error(`SAFETY GUARD: Refusing to write test output into read-only QCD Images directory: ${resolved}`);
  }
}

export function createIsolatedRunDir(prefix = "vi-auto-"): string {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  assertSafeDataDir(tmp);
  fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
  fs.mkdirSync(path.join(tmp, "watch"), { recursive: true });
  return tmp;
}
