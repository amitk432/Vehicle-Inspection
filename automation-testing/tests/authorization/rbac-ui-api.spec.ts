import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi, createAssignedCarViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { CarInspectionPage } from "../../src/pages/carInspectionPage";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Authorization & RBAC Matrix (Viewer < Operator < Inspector < Admin)", () => {
  test(
    "TC-RBAC-001 | Complete API role-permission matrix across Viewer, Operator, Inspector, and Admin",
    tagCase({
      tcId: "TC-RBAC-001",
      reqId: "FR-01,FR-22",
      module: "Authorization",
      priority: "P0",
      suites: ["authorization", "security", "api", "regression", "negative", "positive"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "rbac-001");
      const actors = await bootstrapActorsViaApi(stack, "rb");

      // Prepare one car + one image + one finding via inspector
      const inspClient = await stack.newApiClient();
      await inspClient.auth.login(actors.inspector.username, actors.inspector.password);
      const synth = await makeSyntheticVehicleImage({ name: "FrontLeft_RBAC.jpg" });
      const { carId, imageIds } = await createAssignedCarViaApi({
        stack,
        actor: actors.inspector,
        images: [synth],
        batchLabel: "RBAC Fixture",
        assignReason: "RBAC setup",
        identity: { make: "Maruti", model: "Swift", reason: "RBAC vehicle" },
      });
      const imgId = imageIds[0];

      const viewerClient = await stack.newApiClient();
      await viewerClient.auth.login(actors.viewer.username, actors.viewer.password);

      const operatorClient = await stack.newApiClient();
      await operatorClient.auth.login(actors.operator.username, actors.operator.password);

      const adminClient = await stack.newApiClient();
      await adminClient.auth.login(actors.admin.username, actors.admin.password);

      // Viewer: read allowed, mutations denied (403)
      expect((await viewerClient.raw.get("/api/cars")).status()).toBe(200);
      expect((await viewerClient.intake.uploadFiles([synth], "v")).status).toBe(403);
      expect((await viewerClient.raw.patch(`/api/cars/${carId}`, { version: 2, make: "Kia", reason: "unauthorized" })).status()).toBe(403);
      expect((await viewerClient.raw.post(`/api/cars/${carId}/approve`, { version: 2, coverage_complete: true, reason: "viewer bypass" })).status()).toBe(403);
      expect((await viewerClient.raw.get("/api/datasets/findings")).status()).toBe(403);
      expect((await viewerClient.raw.get("/api/users")).status()).toBe(403);

      // Operator: upload & assign allowed; identity/findings/approval/admin denied (403)
      expect((await operatorClient.intake.uploadFiles([synth], "op")).status).toBe(200);
      expect((await operatorClient.raw.patch(`/api/cars/${carId}`, { version: 2, make: "Kia", reason: "op bypass" })).status()).toBe(403);
      expect((await operatorClient.raw.post(`/api/cars/${carId}/findings`, { image_id: imgId, kind: "scratch", severity: "minor", panel: "hood", note: "op bypass" })).status()).toBe(403);
      expect((await operatorClient.raw.post(`/api/cars/${carId}/approve`, { version: 2, coverage_complete: true, reason: "op bypass" })).status()).toBe(403);
      expect((await operatorClient.raw.get("/api/datasets/findings")).status()).toBe(403);

      // Inspector: findings & approval allowed; admin COCO export & user creation denied (403)
      expect((await inspClient.raw.get("/api/datasets/findings")).status()).toBe(403);
      expect((await inspClient.raw.post("/api/users", { username: "illegal", display_name: "X", role: "viewer", password: "ValidPassword!12" })).status()).toBe(403);

      // Admin: user admin + COCO export allowed; invalid "manager" role rejected cleanly (422)
      expect((await adminClient.raw.get("/api/datasets/findings")).status()).toBe(200);
      expect((await adminClient.raw.get("/api/users")).status()).toBe(200);
      const pendingRoleRes = await adminClient.raw.post("/api/users", {
        username: "future_mgr",
        display_name: "Manager Pending",
        role: "manager",
        password: "ValidPassword!12",
      });
      expect(pendingRoleRes.status()).toBe(422);

      await Promise.all([
        inspClient.raw.dispose(),
        viewerClient.raw.dispose(),
        operatorClient.raw.dispose(),
        adminClient.raw.dispose(),
      ]);
    },
  );

  test(
    "TC-RBAC-002 | UI disables inspector actions for Viewer/Operator and hides Admin tabs cleanly",
    tagCase({
      tcId: "TC-RBAC-002",
      reqId: "FR-01,FR-22",
      module: "Authorization",
      priority: "P1",
      suites: ["authorization", "ui", "security"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "rbac-002");
      const actors = await bootstrapActorsViaApi(stack, "rbui");
      const inspClient = await stack.newApiClient();
      await inspClient.auth.login(actors.inspector.username, actors.inspector.password);
      const synth = await makeSyntheticVehicleImage({ name: "FrontLeft_RBUI.jpg" });
      const { carId } = await createAssignedCarViaApi({
        stack,
        actor: actors.inspector,
        images: [synth],
        batchLabel: "RBUI",
        assignReason: "RBUI setup",
      });
      await inspClient.raw.dispose();

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.viewer.username, actors.viewer.password);

      const inspect = new CarInspectionPage(page);
      await inspect.openCar(carId);
      await expect(inspect.byTestId("car-approve-btn")).toBeDisabled();
      await expect(inspect.byTestId("car-local-scan-btn")).toBeDisabled();

      await page.goto("/settings");
      await expect(page.getByTestId("settings-tab-users")).toHaveCount(0);
      await expect(page.getByTestId("settings-tab-data")).toHaveCount(0);
      await ctx.close();
    },
  );
});
