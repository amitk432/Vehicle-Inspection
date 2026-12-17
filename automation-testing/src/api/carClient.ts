import { z } from "zod";
import {
  CarDetailSchema,
  CarListItemSchema,
  CarSchema,
  CocoDatasetSchema,
  DashboardSchema,
  FindingSchema,
  NimSettingsSchema,
  ReportOutSchema,
} from "../schemas/apiSchemas";
import type { ApiClient } from "./apiClient";

export class CarClient {
  constructor(private readonly client: ApiClient) {}

  async list(q?: string, status?: string) {
    const params: Record<string, string> = {};
    if (q) params.q = q;
    if (status) params.status = status;
    return this.client.parse(await this.client.get("/api/cars", params), z.array(CarListItemSchema));
  }

  async detail(id: string) {
    return this.client.parse(await this.client.get(`/api/cars/${id}`), CarDetailSchema);
  }

  async patchCar(id: string, body: Record<string, unknown>) {
    return this.client.parse(await this.client.patch(`/api/cars/${id}`, body), CarSchema);
  }

  async addFinding(id: string, body: Record<string, unknown>) {
    return this.client.parse(await this.client.post(`/api/cars/${id}/findings`, body), FindingSchema);
  }

  async patchFinding(findingId: string, body: Record<string, unknown>) {
    return this.client.parse(await this.client.patch(`/api/findings/${findingId}`, body), FindingSchema);
  }

  async merge(id: string, other_id: string, version: number, reason: string) {
    return this.client.parse(await this.client.post(`/api/cars/${id}/merge`, { other_id, version, reason }), CarSchema);
  }

  async approve(id: string, version: number, coverage_complete: boolean, reason: string) {
    return this.client.parse(
      await this.client.post(`/api/cars/${id}/approve`, { version, coverage_complete, reason }),
      z.object({ version: z.number().int(), outcome: z.string() }),
    );
  }

  async getReport(id: string, version: number) {
    return this.client.parse(await this.client.get(`/api/cars/${id}/reports/${version}`), ReportOutSchema);
  }

  async triggerDamageScan(id: string) {
    return this.client.post(`/api/cars/${id}/damage-scan`);
  }

  async triggerNimScan(id: string, body: { model?: string; max_images?: number } = {}) {
    return this.client.post(`/api/cars/${id}/nim-scan`, body);
  }

  async triggerScreen(id: string) {
    return this.client.post(`/api/cars/${id}/screen`);
  }

  async dashboard() {
    return this.client.parse(await this.client.get("/api/dashboard"), DashboardSchema);
  }

  async exportCoco() {
    return this.client.parse(await this.client.get("/api/datasets/findings"), CocoDatasetSchema);
  }

  async getNimSettings() {
    return this.client.parse(await this.client.get("/api/settings/nim"), NimSettingsSchema);
  }

  async putNimSettings(body: Record<string, unknown>) {
    return this.client.parse(await this.client.put("/api/settings/nim", body), NimSettingsSchema);
  }
}
