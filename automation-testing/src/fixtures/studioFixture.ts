import { test as base, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { ApiClient } from "../api/apiClient";
import { AuthClient } from "../api/authClient";
import { CarClient } from "../api/carClient";
import { IntakeClient } from "../api/intakeClient";
import { SettingsClient } from "../api/settingsClient";
import { SystemClient } from "../api/systemClient";
import { assertSafeDataDir, REPO_ROOT } from "../core/environmentGuard";
import { MockNimServer } from "../mocks/mockNimServer";
import { SqliteInspector } from "../db/sqliteInspector";

export interface StackOptions {
  withWeb?: boolean;
  withWorker?: boolean;
  modelsDir?: string;
  secureCookies?: boolean;
  allowedOriginsExtra?: string;
  scanSeconds?: number;
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (addr && typeof addr !== "string") {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error("Could not allocate free port")));
      }
    });
  });
}

async function waitForHttp(url: string, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry until timeout
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for HTTP readiness at ${url}`);
}

async function stopProcess(proc: ChildProcess | null, timeoutMs = 6_000): Promise<void> {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        // ignore
      }
      resolve();
    }, timeoutMs);

    proc.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });

    try {
      proc.kill("SIGTERM");
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

export class IsolatedStudioStack {
  public readonly root = REPO_ROOT;
  public readonly baseDir: string;
  public readonly dataDir: string;
  public readonly watchRoot: string;
  public readonly dbPath: string;
  public readonly mockNim = new MockNimServer();
  public apiPort = 0;
  public webPort = 0;
  public apiBaseUrl = "";
  public webBaseUrl = "";
  public logs: { api: string[]; worker: string[]; web: string[] } = { api: [], worker: [], web: [] };

  private apiProc: ChildProcess | null = null;
  private workerProc: ChildProcess | null = null;
  private webProc: ChildProcess | null = null;

  constructor(private readonly runLabel: string, private readonly opts: StackOptions = {}) {
    const tmpBase = path.join(this.root, "automation-testing", ".tmp-runs");
    fs.mkdirSync(tmpBase, { recursive: true });
    this.baseDir = fs.mkdtempSync(path.join(tmpBase, `${runLabel.replace(/[^a-zA-Z0-9_-]/g, "_")}-`));
    this.dataDir = path.join(this.baseDir, "data");
    this.watchRoot = path.join(this.baseDir, "watch");
    this.dbPath = path.join(this.dataDir, "studio.db");
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.watchRoot, { recursive: true });
    assertSafeDataDir(this.dataDir);
  }

  private env(): NodeJS.ProcessEnv {
    const origins = [`http://127.0.0.1:${this.webPort}`, `http://localhost:${this.webPort}`];
    if (this.opts.allowedOriginsExtra) origins.push(this.opts.allowedOriginsExtra);
    return {
      ...process.env,
      VI_DATA_DIR: this.dataDir,
      VI_MODELS_DIR: this.opts.modelsDir ?? path.join(this.root, "models", "weights"),
      VI_WATCH_ROOTS: this.watchRoot,
      VI_DB_URL: `sqlite:///${this.dbPath}`,
      VI_ALLOWED_ORIGINS: origins.join(","),
      VI_SECURE_COOKIES: this.opts.secureCookies ? "1" : "0",
      VI_NIM_BASE: this.mockNim.baseUrl,
      VI_SCAN_SECONDS: String(this.opts.scanSeconds ?? 1),
      VI_API_URL: this.apiBaseUrl,
      PYTHONUNBUFFERED: "1",
    };
  }

  async start(): Promise<this> {
    await this.mockNim.start();
    this.apiPort = await getFreePort();
    this.webPort = this.opts.withWeb ? await getFreePort() : 3088;
    this.apiBaseUrl = `http://127.0.0.1:${this.apiPort}`;
    this.webBaseUrl = `http://127.0.0.1:${this.webPort}`;

    await this.startApi();
    if (this.opts.withWorker) {
      await this.startWorker();
    }
    if (this.opts.withWeb) {
      await this.startWeb();
    }
    return this;
  }

  async startApi(): Promise<void> {
    const uvicorn = path.join(this.root, "backend", ".venv", "bin", "uvicorn");
    this.apiProc = spawn(uvicorn, ["app.main:app", "--host", "127.0.0.1", "--port", String(this.apiPort)], {
      cwd: path.join(this.root, "backend"),
      env: this.env(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.apiProc.stdout?.on("data", (d) => this.logs.api.push(d.toString("utf8")));
    this.apiProc.stderr?.on("data", (d) => this.logs.api.push(d.toString("utf8")));
    await waitForHttp(`${this.apiBaseUrl}/api/health`, 30_000);
  }

  async restartApi(): Promise<void> {
    await stopProcess(this.apiProc);
    this.apiProc = null;
    await this.startApi();
  }

  async startWorker(): Promise<void> {
    if (this.workerProc && this.workerProc.exitCode === null) return;
    const py = path.join(this.root, "backend", ".venv", "bin", "python");
    this.workerProc = spawn(py, ["-m", "app.workers"], {
      cwd: path.join(this.root, "backend"),
      env: this.env(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.workerProc.stdout?.on("data", (d) => this.logs.worker.push(d.toString("utf8")));
    this.workerProc.stderr?.on("data", (d) => this.logs.worker.push(d.toString("utf8")));
  }

  async stopWorker(killImmediately = false): Promise<void> {
    if (!this.workerProc) return;
    if (killImmediately) {
      try {
        this.workerProc.kill("SIGKILL");
      } catch {
        // ignore
      }
      this.workerProc = null;
      return;
    }
    await stopProcess(this.workerProc);
    this.workerProc = null;
  }

  /**
   * Executes one single worker job cycle synchronously against the isolated DB via the app's own worker function.
   */
  async runWorkerOnce(): Promise<boolean> {
    const py = path.join(this.root, "backend", ".venv", "bin", "python");
    return new Promise((resolve, reject) => {
      const child = spawn(
        py,
        ["-c", "from app.workers.worker import run_once; import sys; sys.exit(0 if run_once() else 10)"],
        {
          cwd: path.join(this.root, "backend"),
          env: this.env(),
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      let err = "";
      child.stderr?.on("data", (d) => (err += d.toString("utf8")));
      child.on("exit", (code) => {
        if (code === 0) resolve(true);
        else if (code === 10) resolve(false);
        else reject(new Error(`run_once exited ${code}: ${err}`));
      });
    });
  }

  async triggerConnectorScanSync(): Promise<void> {
    const py = path.join(this.root, "backend", ".venv", "bin", "python");
    await new Promise<void>((resolve, reject) => {
      const child = spawn(py, ["-c", "from app.workers.worker import scan_connectors; scan_connectors()"], {
        cwd: path.join(this.root, "backend"),
        env: this.env(),
        stdio: ["ignore", "pipe", "pipe"],
      });
      let err = "";
      child.stderr?.on("data", (d) => (err += d.toString("utf8")));
      child.on("exit", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`scan_connectors failed (${code}): ${err}`));
      });
    });
  }

  async startWeb(): Promise<void> {
    if (this.webProc && this.webProc.exitCode === null) return;
    const lockFile = path.join(this.root, "frontend", ".next", "dev", "lock");
    if (fs.existsSync(lockFile)) {
      fs.rmSync(lockFile, { force: true });
    }
    const nextBin = path.join(this.root, "frontend", "node_modules", ".bin", "next");
    this.webProc = spawn(nextBin, ["dev", "-H", "127.0.0.1", "-p", String(this.webPort)], {
      cwd: path.join(this.root, "frontend"),
      env: this.env(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.webProc.stdout?.on("data", (d) => this.logs.web.push(d.toString("utf8")));
    this.webProc.stderr?.on("data", (d) => this.logs.web.push(d.toString("utf8")));
    await waitForHttp(`${this.webBaseUrl}/login`, 90_000);
  }

  async stopWeb(): Promise<void> {
    await stopProcess(this.webProc);
    this.webProc = null;
  }

  async openUiContext(browser: Browser, viewport = { width: 1440, height: 900 }): Promise<BrowserContext> {
    if (!this.opts.withWeb) {
      throw new Error("Stack was started without withWeb: true");
    }
    return browser.newContext({
      baseURL: this.webBaseUrl,
      viewport,
      acceptDownloads: true,
    });
  }

  sqlite(): SqliteInspector {
    return new SqliteInspector(this.dbPath);
  }

  async newApiClient(originOverride?: string): Promise<{
    raw: ApiClient;
    auth: AuthClient;
    intake: IntakeClient;
    cars: CarClient;
    settings: SettingsClient;
    system: SystemClient;
  }> {
    const raw = await ApiClient.create(this.apiBaseUrl, originOverride ?? this.webBaseUrl);
    return {
      raw,
      auth: new AuthClient(raw),
      intake: new IntakeClient(raw, this.apiBaseUrl),
      cars: new CarClient(raw),
      settings: new SettingsClient(raw),
      system: new SystemClient(raw),
    };
  }

  async waitForAllJobsDone(timeoutMs = 60_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const counts = this.sqlite().getCounts();
      if (counts.jobsPendingOrRunning === 0) return;
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`Jobs did not finish within ${timeoutMs}ms`);
  }

  async stop(keepLogsOnFailure = false): Promise<void> {
    await stopProcess(this.workerProc);
    await stopProcess(this.webProc);
    await stopProcess(this.apiProc);
    await this.mockNim.stop();
    if (!keepLogsOnFailure) {
      fs.rmSync(this.baseDir, { recursive: true, force: true });
    }
  }
}

export interface StudioFixtures {
  createIsolatedStack: (opts?: StackOptions, label?: string) => Promise<IsolatedStudioStack>;
}

export const test = base.extend<StudioFixtures>({
  createIsolatedStack: async ({}, use, testInfo) => {
    const created: IsolatedStudioStack[] = [];
    await use(async (opts: StackOptions = {}, label?: string) => {
      const stack = new IsolatedStudioStack(label ?? testInfo.title, opts);
      await stack.start();
      created.push(stack);
      return stack;
    });
    const failed = testInfo.status !== testInfo.expectedStatus;
    for (const s of created) {
      await s.stop(failed);
    }
  },
});

export { expect } from "@playwright/test";
export type { Browser, BrowserContext, Page };
