import { DashboardSchema, SystemInfoSchema } from "../schemas/apiSchemas";
import type { ApiClient } from "./apiClient";

export class SystemClient {
  constructor(private readonly client: ApiClient) {}

  async health() {
    return this.client.get("/api/health");
  }

  async systemInfo() {
    return this.client.parse(await this.client.get("/api/system"), SystemInfoSchema);
  }

  async dashboard() {
    return this.client.parse(await this.client.get("/api/dashboard"), DashboardSchema);
  }

  async catalog() {
    return this.client.get("/api/catalog");
  }

  async jobs(params?: Record<string, string>) {
    return this.client.get("/api/jobs", params);
  }

  async listBatches() {
    return this.client.get("/api/batches");
  }

  async openapiSchema() {
    return this.client.get("/openapi.json");
  }
}
