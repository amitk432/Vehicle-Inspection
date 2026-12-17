import { request as pwRequest, type APIRequestContext, type APIResponse } from "@playwright/test";
import type { z } from "zod";

export class ApiClient {
  public csrf = "";

  constructor(public readonly ctx: APIRequestContext, public readonly origin: string) {}

  static async create(baseURL: string, origin: string): Promise<ApiClient> {
    const ctx = await pwRequest.newContext({ baseURL });
    return new ApiClient(ctx, origin);
  }

  async dispose(): Promise<void> {
    await this.ctx.dispose();
  }

  private headers(extra: Record<string, string> = {}, includeCsrf = false): Record<string, string> {
    const h: Record<string, string> = { origin: this.origin, ...extra };
    if (includeCsrf && this.csrf) h["x-csrf-token"] = this.csrf;
    return h;
  }

  async get(path: string, params?: Record<string, string | number | boolean>): Promise<APIResponse> {
    return this.ctx.get(path, { params, headers: this.headers() });
  }

  async post(path: string, data?: unknown, extraHeaders: Record<string, string> = {}): Promise<APIResponse> {
    return this.ctx.post(path, { data, headers: this.headers(extraHeaders, true) });
  }

  async put(path: string, data?: unknown, extraHeaders: Record<string, string> = {}): Promise<APIResponse> {
    return this.ctx.put(path, { data, headers: this.headers(extraHeaders, true) });
  }

  async patch(path: string, data?: unknown, params?: Record<string, string | number | boolean>): Promise<APIResponse> {
    return this.ctx.patch(path, { data, params, headers: this.headers({}, true) });
  }

  async del(path: string): Promise<APIResponse> {
    return this.ctx.delete(path, { headers: this.headers({}, true) });
  }

  async parse<T>(res: APIResponse, schema: z.ZodType<T>, expectedStatus = 200): Promise<T> {
    const status = res.status();
    if (status !== expectedStatus) {
      const txt = await res.text();
      throw new Error(`Expected HTTP ${expectedStatus}, got ${status}: ${txt}`);
    }
    return schema.parse(await res.json());
  }
}
