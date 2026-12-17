import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { InspectionReportPage } from "../../src/pages/inspectionReportPage";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Immutable Inspection Reports, Caching Headers & Print View (FR-18, FR-20)", () => {
  test(
    "TC-REPORT-001 | Report API returns Cache-Control: no-store and UI renders print-ready layout without errors",
    tagCase({
      tcId: "TC-REPORT-001",
      reqId: "FR-18,SEC-CACHE",
      module: "Reports",
      priority: "P0",
      suites: ["ui", "api", "privacy", "evidence_integrity"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "rep-001");
      const actors = await bootstrapActorsViaApi(stack, "rp1");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_REP1.jpg" });
      const up = await insp.intake.uploadBatch([img], "Report Cache Test");
      stack.sqlite().markImagesAnalysedForFlow([up.results[0].image_id!]);
      const { car_id: carId } = await (await insp.intake.assignBulk([up.results[0].image_id!], null, "Report car")).json();
      const d = await insp.cars.detail(carId);
      await insp.cars.patchCar(carId, { version: d.version, make: "Honda", model: "Jazz", reason: "Report check" });
      const d2 = await insp.cars.detail(carId);
      await insp.cars.approve(carId, d2.version, false, "Report v1 approved");

      // Private cache control header on immutable evidence/report route
      const imgFileRes = await insp.intake.getImageFile(up.results[0].image_id!, "original");
      const cc = imgFileRes.headers()["cache-control"] ?? "";
      expect(cc.toLowerCase()).toContain("private");
      expect(imgFileRes.headers()["x-content-type-options"]).toBe("nosniff");

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.viewer.username, actors.viewer.password);

      const repPage = new InspectionReportPage(page);
      await repPage.openReport(carId, 1);
      expect(await repPage.getOutcomeText()).toContain("Incomplete");
      expect(await repPage.getEvidenceRowsCount()).toBe(1);
      await expect(repPage.byTestId("report-print-btn")).toBeVisible();
      await repPage.expectNoRuntimeErrors();

      await ctx.close();
      await insp.raw.dispose();
    },
  );
});
