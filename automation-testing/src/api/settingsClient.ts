import { z } from "zod";
import { NimSettingsSchema, UserSchema } from "../schemas/apiSchemas";
import type { ApiClient } from "./apiClient";

export class SettingsClient {
  constructor(private readonly client: ApiClient) {}

  async updateProfile(display_name: string, theme: "system" | "light" | "dark") {
    return this.client.patch("/api/settings/profile", { display_name, theme });
  }

  async getNim() {
    return this.client.parse(await this.client.get("/api/settings/nim"), NimSettingsSchema);
  }

  async updateNim(body: { enabled?: boolean; model?: string; api_key?: string; clear_key?: boolean }) {
    return this.client.parse(await this.client.put("/api/settings/nim", body), NimSettingsSchema);
  }

  async testNim(api_key?: string) {
    return this.client.post("/api/settings/nim/test", api_key !== undefined ? { api_key } : {});
  }

  async listUsers() {
    return this.client.parse(await this.client.get("/api/users"), z.array(UserSchema));
  }

  async createUser(body: { username: string; display_name: string; role: string; password: string }) {
    return this.client.post("/api/users", body);
  }

  async patchUser(id: string, body: { role?: string; active?: boolean; display_name?: string; password?: string }) {
    return this.client.patch(`/api/users/${id}`, body);
  }
}
