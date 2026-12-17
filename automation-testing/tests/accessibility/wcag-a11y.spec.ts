import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../../src/fixtures/studioFixture";
import { recordOutcome, tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Accessibility Audits (WCAG 2.2 AA Automated Axe-core Checks)", () => {
  test(
    "TC-A11Y-001 | Zero critical Axe-core WCAG violations across core Studio routes",
    tagCase({
      tcId: "TC-A11Y-001",
      reqId: "UI-A11Y",
      module: "Accessibility",
      priority: "P1",
      suites: ["accessibility", "ui"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "a11y-001");
      const actors = await bootstrapActorsViaApi(stack, "a11y");
      const api = await stack.newApiClient();
      await api.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_A11Y.jpg" });
      const up = await api.intake.uploadBatch([img], "A11y batch");
      stack.sqlite().markImagesAnalysedForFlow([up.results[0].image_id!]);
      const { car_id: carId } = await (await api.intake.assignBulk([up.results[0].image_id!], null, "A11y car")).json();
      const car = await api.cars.detail(carId);
      await api.cars.patchCar(carId, { version: car.version, make: "Maruti", model: "Fronx", reason: "A11y vehicle" });
      const car2 = await api.cars.detail(carId);
      await api.cars.approve(carId, car2.version, false, "A11y report");

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();

      // Check Login page before authentication
      const login = new LoginPage(page);
      await login.open();
      const loginScan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const loginCrit = loginScan.violations.filter((v) => v.impact === "critical");
      expect(loginCrit, JSON.stringify(loginCrit)).toEqual([]);

      await login.login(actors.admin.username, actors.admin.password);
      await expect(page).toHaveURL(/\/$/);

      const routes = ["/", "/intake", "/review", "/cars", `/cars/${carId}`, `/cars/${carId}/report/1`, "/settings"];
      let totalSeriousOrMinor = 0;

      for (const route of routes) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.locator("#main")).toBeVisible();
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
        const critical = result.violations.filter((v) => v.impact === "critical");
        totalSeriousOrMinor += result.violations.length - critical.length;
        expect(critical, `Critical WCAG violation on ${route}: ${JSON.stringify(critical)}`).toEqual([]);
      }

      recordOutcome("TC-A11Y-001", `Scanned ${routes.length + 1} routes: 0 critical violations (${totalSeriousOrMinor} non-critical items logged)`);
      await ctx.close();
      await api.raw.dispose();
    },
  );
});
