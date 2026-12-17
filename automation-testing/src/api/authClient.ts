import { AuthSessionSchema, AuthStateSchema, UserSchema } from "../schemas/apiSchemas";
import type { ApiClient } from "./apiClient";

export class AuthClient {
  constructor(private readonly client: ApiClient) {}

  async state() {
    return this.client.parse(await this.client.get("/api/auth/state"), AuthStateSchema);
  }

  async setupAdmin(username: string, display_name: string, password: string) {
    const data = await this.client.parse(await this.client.post("/api/auth/setup", { username, display_name, password }), AuthSessionSchema);
    this.client.csrf = data.csrf;
    return data;
  }

  async login(username: string, password: string) {
    const data = await this.client.parse(await this.client.post("/api/auth/login", { username, password }), AuthSessionSchema);
    this.client.csrf = data.csrf;
    return data;
  }

  async me() {
    const data = await this.client.parse(await this.client.get("/api/auth/me"), AuthSessionSchema);
    this.client.csrf = data.csrf;
    return data;
  }

  async logout() {
    return this.client.post("/api/auth/logout");
  }

  async changePassword(current: string, nextPassword: string) {
    return this.client.post("/api/auth/password", { current, new: nextPassword });
  }

  async createUser(payload: { username: string; display_name: string; role: string; password: string }) {
    return this.client.parse(await this.client.post("/api/users", payload), UserSchema);
  }
}
