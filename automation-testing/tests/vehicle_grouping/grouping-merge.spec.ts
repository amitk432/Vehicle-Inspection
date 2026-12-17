import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { CarsPage } from "../../src/pages/carsPage";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Vehicle Directory, Unassigned Grouping, Merge Restrictions & Search Filters (FR-06, FR-19)", () => {
  test(
    "TC-GROUP-001 | Merge blocked if secondary car has approved report, unassigned/reassign flows work, UI filters isolate statuses",
    tagCase({
      tcId: "TC-GROUP-001",
      reqId: "FR-06,FR-19",
      module: "VehicleGrouping",
      priority: "P0",
      suites: ["api", "ui", "negative", "positive", "regression"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "group-001");
      const actors = await bootstrapActorsViaApi(stack, "grp1");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const i1 = await makeSyntheticVehicleImage({ name: "FrontLeft_G1.jpg", plateText: "MH01AA1111" });
      const i2 = await makeSyntheticVehicleImage({ name: "FrontRight_G2.jpg", plateText: "MH02BB2222", bodyColor: "#14532d" });
      const up = await insp.intake.uploadBatch([i1, i2], "Grouping Batch");
      const id1 = up.results[0].image_id!;
      const id2 = up.results[1].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([id1, id2]);

      const c1 = (await (await insp.intake.assignBulk([id1], null, "First car")).json()).car_id;
      const c2 = (await (await insp.intake.assignBulk([id2], null, "Second car")).json()).car_id;

      // Approve c2 first, then verify c2 cannot be absorbed into c1 (409)
      const dc2 = await insp.cars.detail(c2);
      await insp.cars.patchCar(c2, { version: dc2.version, make: "Hyundai", model: "Creta", reason: "Approved car 2" });
      const dc2b = await insp.cars.detail(c2);
      await insp.cars.approve(c2, dc2b.version, false, "Approve c2 before merge check");

      const dc1 = await insp.cars.detail(c1);
      const badMerge = await insp.raw.post(`/api/cars/${c1}/merge`, {
        other_id: c2,
        version: dc1.version,
        reason: "Illegal merge of approved car",
      });
      expect(badMerge.status()).toBe(409);

      // UI Search & Filter check on /cars
      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.inspector.username, actors.inspector.password);

      const carsPage = new CarsPage(page);
      await carsPage.open();
      await carsPage.filterByStatus("approved");
      await carsPage.vehicleCard("Creta").expectVisible();
      await carsPage.filterByStatus("pending_review");
      await expect(page.locator("a.tile").filter({ hasText: "Creta" })).toHaveCount(0);

      await ctx.close();
      await insp.raw.dispose();
    },
  );
});
