import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi, createAssignedCarViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { DashboardPage } from "../../src/pages/dashboardPage";
import { CarsPage } from "../../src/pages/carsPage";
import { SettingsPage } from "../../src/pages/settingsPage";

test.describe("Sanity Suite — Key Page Flows & Core Integrations", () => {
  test(
    "TC-SANITY-001 | Navigate main studio sections and verify zero uncaught browser errors",
    tagCase({
      tcId: "TC-SANITY-001",
      reqId: "UI-NAV",
      module: "Navigation",
      priority: "P1",
      suites: ["sanity", "ui", "positive"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "sanity-001");
      const actors = await bootstrapActorsViaApi(stack, "san");

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      await page.goto("/login");
      await page.getByTestId("login-username").fill(actors.admin.username);
      await page.getByTestId("login-password").fill(actors.admin.password);
      await page.getByTestId("login-submit").click();

      const dash = new DashboardPage(page);
      await dash.waitUntilReady();

      await dash.nav.navigateTo("intake");
      await expect(page).toHaveURL(/\/intake/);

      await dash.nav.navigateTo("review");
      await expect(page).toHaveURL(/\/review/);

      const cars = new CarsPage(page);
      await dash.nav.navigateTo("cars");
      await cars.waitUntilReady();

      const settings = new SettingsPage(page);
      await dash.nav.navigateTo("settings");
      await settings.waitUntilReady();

      await dash.expectNoRuntimeErrors();
      await ctx.close();
    },
  );

  test(
    "TC-SANITY-002 | End-to-end API upload, manual assign, identity, finding, approval, and report sanity",
    tagCase({
      tcId: "TC-SANITY-002",
      reqId: "FR-02,FR-16,FR-17,FR-18",
      module: "Inspection",
      priority: "P0",
      suites: ["sanity", "api", "integration", "approval"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "sanity-002");
      const actors = await bootstrapActorsViaApi(stack, "san2");
      const client = await stack.newApiClient();
      await client.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_SANITY.jpg" });
      const { carId: car_id, imageIds } = await createAssignedCarViaApi({
        stack,
        actor: actors.inspector,
        images: [img],
        batchLabel: "Sanity Check",
        assignReason: "Sanity vehicle creation",
      });
      const imageId = imageIds[0];

      const car = await client.cars.detail(car_id);
      await client.cars.patchCar(car_id, {
        version: car.version,
        make: "Tata",
        model: "Nexon",
        body_type: "suv",
        reason: "Confirmed visual badge",
      });

      await client.cars.addFinding(car_id, {
        image_id: imageId,
        kind: "scratch",
        severity: "minor",
        panel: "front_bumper",
        box: [100, 200, 260, 260],
        note: "Sanity scratch check",
      });

      const updated = await client.cars.detail(car_id);
      const approved = await client.cars.approve(car_id, updated.version, true, "All angles checked");
      expect(approved.version).toBe(1);
      expect(approved.outcome).toBe("damage_found");

      const report = await client.cars.getReport(car_id, 1);
      expect(report.snapshot.damage_found).toBe(true);
      expect(report.snapshot.images[0].sha256).toBe(img.sha256);
      await client.raw.dispose();
    },
  );
});
