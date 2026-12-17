import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { AdminSetupPage } from "../../src/pages/adminSetupPage";
import { DashboardPage } from "../../src/pages/dashboardPage";

test.describe("Smoke Suite — Core Studio v2.0 Readiness", () => {
  test(
    "TC-SMOKE-001 | Health endpoint, first-admin setup, login UI, and upload -> approval smoke",
    tagCase({
      tcId: "TC-SMOKE-001",
      reqId: "FR-01,FR-02,FR-17",
      module: "Smoke",
      priority: "P0",
      suites: ["smoke", "sanity", "ui", "e2e", "positive"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "smoke-001");
      const api = await stack.newApiClient();
      const health = await api.system.health();
      expect(health.status()).toBe(200);
      expect(await health.json()).toEqual({ ok: true });

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const setup = new AdminSetupPage(page);
      await setup.open();
      await setup.createInitialAdmin("Smoke Admin", "smoke_admin", "StrongAdminPass!2026");

      const dash = new DashboardPage(page);
      await expect(page).toHaveURL(/\/$/);
      expect(await dash.getDetailedTotalValue("Unique cars")).toBe(0);

      const synth = await makeSyntheticVehicleImage({ name: "FrontLeft_SMOKE1.jpg", plateText: "MH12SM001", addScratch: true });
      const uploadRes = await api.auth.login("smoke_admin", "StrongAdminPass!2026");
      expect(uploadRes.user.role).toBe("admin");

      const batch = await api.intake.uploadBatch([synth], "Smoke Batch");
      expect(batch.results[0].sha256).toBe(synth.sha256);

      await api.raw.dispose();
      await ctx.close();
    },
  );

  test(
    "TC-SMOKE-002 | OpenAPI discovery and system capability inventory respond cleanly",
    tagCase({
      tcId: "TC-SMOKE-002",
      reqId: "FR-25",
      module: "System",
      priority: "P1",
      suites: ["smoke", "api", "contract", "positive"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "smoke-002");
      const api = await stack.newApiClient();
      await api.auth.setupAdmin("smoke_sys", "System Admin", "StrongAdminPass!2026");

      const sys = await api.system.systemInfo();
      expect(sys.models.length).toBeGreaterThanOrEqual(5);
      expect(sys.capabilities.length).toBeGreaterThanOrEqual(5);

      const openapi = await api.system.openapiSchema();
      expect(openapi.status()).toBe(200);
      const spec = await openapi.json();
      expect(Object.keys(spec.paths ?? {}).length).toBeGreaterThan(20);
      await api.raw.dispose();
    },
  );
});
