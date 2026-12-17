import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { DashboardPage } from "../../src/pages/dashboardPage";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Dashboard DB-Driven Metrics Reconciliation", () => {
  test(
    "TC-DASH-001 | Dashboard KPIs reconcile exactly with SQLite database counts in empty and populated states",
    tagCase({
      tcId: "TC-DASH-001",
      reqId: "DASH-01",
      module: "Dashboard",
      priority: "P1",
      suites: ["api", "ui", "database", "positive"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "dash-001");
      const actors = await bootstrapActorsViaApi(stack, "dsh");
      const client = await stack.newApiClient();
      await client.auth.login(actors.inspector.username, actors.inspector.password);

      // Empty state reconciliation
      const dashEmpty = await client.system.dashboard();
      const dbEmpty = stack.sqlite().getCounts();
      expect(dashEmpty.totals.cars).toBe(dbEmpty.cars);
      expect(dashEmpty.totals.images).toBe(dbEmpty.images);
      expect(dashEmpty.totals.reports).toBe(dbEmpty.reports);

      // Populate 1 car, 2 images, 1 confirmed finding, 1 report
      const i1 = await makeSyntheticVehicleImage({ name: "FrontLeft_DSH1.jpg" });
      const i2 = await makeSyntheticVehicleImage({ name: "FrontRight_DSH2.jpg", bodyColor: "#14532d" });
      const up = await client.intake.uploadBatch([i1, i2], "Dashboard Test");
      const imgIds = [up.results[0].image_id!, up.results[1].image_id!];
      stack.sqlite().markImagesAnalysedForFlow(imgIds);
      const assign = await client.intake.assignBulk(imgIds, null, "Dash vehicle");
      const { car_id: carId } = await assign.json();
      const d = await client.cars.detail(carId);
      await client.cars.patchCar(carId, { version: d.version, make: "Tata", model: "Safari", reason: "Dash car" });
      await client.cars.addFinding(carId, {
        image_id: up.results[0].image_id!,
        kind: "chip",
        severity: "minor",
        panel: "hood",
        note: "Hood stone chip",
      });
      const d2 = await client.cars.detail(carId);
      await client.cars.approve(carId, d2.version, false, "Dash approval");

      const dashPop = await client.system.dashboard();
      const dbPop = stack.sqlite().getCounts();
      expect(dashPop.totals.cars).toBe(dbPop.cars);
      expect(dashPop.totals.images).toBe(dbPop.images);
      expect(dashPop.totals.unique_blobs).toBe(dbPop.blobs);
      expect(dashPop.totals.approved).toBe(dbPop.carsApproved);
      expect(dashPop.totals.reports).toBe(dbPop.reports);

      // Verify exact UI numbers match
      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.admin.username, actors.admin.password);

      const uiDash = new DashboardPage(page);
      await uiDash.waitUntilReady();
      expect(await uiDash.getDetailedTotalValue("Unique cars")).toBe(dbPop.cars);
      expect(await uiDash.getDetailedTotalValue("Approved reports")).toBe(dbPop.reports);

      await ctx.close();
      await client.raw.dispose();
    },
  );
});
