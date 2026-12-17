import { z } from "zod";
import { BatchUploadResultSchema, ConnectorSchema, ImageRecSchema } from "../schemas/apiSchemas";
import type { ApiClient } from "./apiClient";

export class IntakeClient {
  constructor(private readonly client: ApiClient, private readonly apiBaseUrl: string) {}

  async uploadFiles(files: { name: string; buffer: Buffer; mimeType: string }[], label = "", batchId = "") {
    const state = await this.client.ctx.storageState();
    const cookieHeader = state.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
    const form = new FormData();
    for (const f of files) {
      form.append("files", new Blob([new Uint8Array(f.buffer)], { type: f.mimeType }), f.name);
    }
    form.append("label", label);
    if (batchId) form.append("batch_id", batchId);
    const res = await fetch(`${this.apiBaseUrl}/api/batches`, {
      method: "POST",
      headers: {
        origin: this.client.origin,
        "x-csrf-token": this.client.csrf,
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
      },
      body: form,
    });
    const text = await res.text();
    return { status: res.status, json: () => JSON.parse(text), text };
  }

  async uploadBatch(files: { name: string; buffer: Buffer; mimeType: string }[], label = "") {
    const r = await this.uploadFiles(files, label);
    if (r.status !== 200) throw new Error(`Upload failed (${r.status}): ${r.text}`);
    return BatchUploadResultSchema.parse(r.json());
  }

  async listImages(params?: Record<string, string | boolean>) {
    return this.client.parse(await this.client.get("/api/images", params), z.array(ImageRecSchema));
  }

  async getImage(id: string) {
    return this.client.parse(await this.client.get(`/api/images/${id}`), ImageRecSchema);
  }

  async getImageFile(id: string, variant: "original" | "thumb" | "redacted" = "thumb") {
    return this.client.get(`/api/images/${id}/file`, { variant });
  }

  async assignBulk(image_ids: string[], car_id: string | null, reason: string) {
    return this.client.post("/api/images/assign-bulk", { image_ids, car_id, reason });
  }

  async listConnectors() {
    return this.client.parse(
      await this.client.get("/api/connectors"),
      z.object({ kinds: z.record(z.string(), z.string()), items: z.array(ConnectorSchema) }),
    );
  }

  async createConnector(kind: string, name: string, config: Record<string, unknown>, enabled = false) {
    return this.client.post("/api/connectors", { kind, name, config, enabled });
  }

  async scanConnector(id: string) {
    return this.client.post(`/api/connectors/${id}/scan`);
  }
}
