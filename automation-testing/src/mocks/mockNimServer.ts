import http from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";

export type MockNimMode =
  | "ok"
  | "reflection_screen"
  | "malformed_json"
  | "invalid_coords"
  | "hallucinated_kind"
  | "http_401"
  | "http_429"
  | "http_500"
  | "fail_twice_then_ok";

export interface RecordedNimImage {
  mimeType: string;
  byteLength: number;
  width: number;
  height: number;
  buffer: Buffer;
}

export interface RecordedNimRequest {
  method: string;
  path: string;
  authorization: string;
  model?: string;
  promptText?: string;
  images: RecordedNimImage[];
  timestamp: string;
}

/**
 * Deterministic standalone NVIDIA NIM HTTP server in pure TypeScript (`node:http`).
 * Records every outbound request and decodes attached base64 JPEGs so P0 privacy tests
 * can inspect actual pixels, dimensions, and verify plate redaction before NIM ingestion.
 */
export class MockNimServer {
  private server: http.Server | null = null;
  public port = 0;
  public mode: MockNimMode = "ok";
  public callCount = 0;
  public requests: RecordedNimRequest[] = [];

  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}/v1`;
  }

  reset(): void {
    this.mode = "ok";
    this.callCount = 0;
    this.requests = [];
  }

  async start(): Promise<void> {
    if (this.server) return;
    this.server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const rawBody = Buffer.concat(chunks).toString("utf8");
      const reqPath = req.url ?? "/";

      if (this.mode === "http_401") {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Unauthorized mock key" } }));
        return;
      }

      if (reqPath === "/v1/models" && req.method === "GET") {
        this.requests.push({
          method: "GET",
          path: reqPath,
          authorization: String(req.headers.authorization ?? ""),
          images: [],
          timestamp: new Date().toISOString(),
        });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            data: [
              { id: "qwen/qwen4-35b-a3b" },
              { id: "nvidia/nemotron-3.5-super-vl-120b-a12b" },
            ],
          }),
        );
        return;
      }

      if (reqPath === "/v1/chat/completions" && req.method === "POST") {
        this.callCount += 1;
        let parsed: {
          model?: string;
          messages?: { content?: ({ type?: string; text?: string; image_url?: { url?: string } })[] | string }[];
        } = {};
        try {
          parsed = JSON.parse(rawBody);
        } catch {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Bad JSON" }));
          return;
        }

        const contentArr = Array.isArray(parsed.messages?.[0]?.content) ? parsed.messages[0].content : [];
        const promptText = contentArr
          .filter((c) => c.type === "text" && typeof c.text === "string")
          .map((c) => c.text)
          .join("\n");

        const images: RecordedNimImage[] = [];
        for (const c of contentArr) {
          if (c.type === "image_url" && typeof c.image_url?.url === "string") {
            const match = /^data:(image\/[a-z0-9+.-]+);base64,(.+)$/i.exec(c.image_url.url);
            if (match) {
              const buffer = Buffer.from(match[2], "base64");
              const meta = await sharp(buffer).metadata().catch(() => ({ width: 0, height: 0 }));
              images.push({
                mimeType: match[1],
                byteLength: buffer.length,
                width: meta.width ?? 0,
                height: meta.height ?? 0,
                buffer,
              });
            }
          }
        }

        this.requests.push({
          method: "POST",
          path: reqPath,
          authorization: String(req.headers.authorization ?? ""),
          model: parsed.model,
          promptText,
          images,
          timestamp: new Date().toISOString(),
        });

        if (this.mode === "http_429") {
          res.writeHead(429, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Rate limited" }));
          return;
        }
        if (this.mode === "http_500") {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Internal server error" }));
          return;
        }
        if (this.mode === "fail_twice_then_ok" && this.callCount <= 2) {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Transient mock failure" }));
          return;
        }

        let replyText = "";
        if (promptText.includes("What colour fills this image")) {
          replyText = "red";
        } else if (promptText.includes("Reply with the single word OK")) {
          replyText = "OK";
        } else if (promptText.includes("Identify it. Respond with JSON only")) {
          replyText = JSON.stringify({
            make: "Hyundai",
            model: "Creta",
            generation_or_years: "2020-2024",
            body_type: "suv",
            colour: "Imperial Blue",
            certainty: "high",
            evidence: "Synthetic booth test vehicle match",
          });
        } else if (promptText.includes("red rectangle") || promptText.includes("SCREEN") || promptText.includes('"verdict"')) {
          if (this.mode === "malformed_json") {
            replyText = "{not valid json";
          } else {
            const verdict = this.mode === "reflection_screen" ? "reflection" : "damage";
            replyText = JSON.stringify({
              verdict,
              reason: verdict === "reflection" ? "Overhead booth specular reflection" : "Linear paint abrasion",
            });
          }
        } else if (this.mode === "malformed_json") {
          replyText = "<<< not json at all >>>";
        } else if (this.mode === "invalid_coords") {
          replyText = JSON.stringify({
            findings: [
              { kind: "scratch", severity: "minor", panel: "front_bumper", box: [-99999, 99999, 10000, -5], note: "oob" },
            ],
          });
        } else if (this.mode === "hallucinated_kind") {
          replyText = JSON.stringify({
            findings: [
              { kind: "unicorn_dent", severity: "mega_extreme", panel: "front_bumper", box: [0.2, 0.4, 0.5, 0.6], note: "invalid taxonomy" },
            ],
          });
        } else {
          replyText = JSON.stringify({
            findings: [
              {
                kind: "scratch",
                severity: "moderate",
                panel: "front_bumper",
                box: [0.22, 0.48, 0.58, 0.66],
                note: "Synthetic front bumper surface scratch",
              },
            ],
          });
        }

        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            id: `mock-nim-${this.callCount}`,
            choices: [{ index: 0, message: { role: "assistant", content: replyText }, finish_reason: "stop" }],
          }),
        );
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      this.server!.listen(0, "127.0.0.1", () => {
        const addr = this.server!.address() as AddressInfo;
        this.port = addr.port;
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    this.server = null;
    this.port = 0;
  }
}
