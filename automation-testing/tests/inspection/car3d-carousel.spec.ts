import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { BODY_TYPES } from "../../src/factories/dataFactory";
import { CarInspectionPage } from "../../src/pages/carInspectionPage";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("3D Vehicle Viewer (Three.js + 6 GLB Body Models) & Photo Carousel", () => {
  test(
    "TC-3D-001 | All 6 GLB body models serve cleanly, Car3D canvas renders & responds to body switch and keyboard rotation",
    tagCase({
      tcId: "TC-3D-001",
      reqId: "UI-3D-01",
      module: "Car3D",
      priority: "P1",
      suites: ["ui", "vision", "positive"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "3d-001");
      const actors = await bootstrapActorsViaApi(stack, "3d1");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      // Verify all 6 GLB assets exist and serve cleanly
      for (const bt of BODY_TYPES) {
        const res = await fetch(`${stack.webBaseUrl}/models/cars/${bt}.glb`);
        expect(res.status, `GLB ${bt}.glb missing or failed`).toBe(200);
        const buf = await res.arrayBuffer();
        expect(buf.byteLength).toBeGreaterThan(1024);
      }

      const i1 = await makeSyntheticVehicleImage({ name: "FrontLeft_3D.jpg" });
      const i2 = await makeSyntheticVehicleImage({ name: "RearRight_3D.jpg", bodyColor: "#14532d" });
      const up = await insp.intake.uploadBatch([i1, i2], "3D Viewer Check");
      const id1 = up.results[0].image_id!;
      const id2 = up.results[1].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([id1, id2]);
      const { car_id: carId } = await (await insp.intake.assignBulk([id1, id2], null, "3D test car")).json();
      await insp.cars.addFinding(carId, {
        image_id: id1,
        kind: "dent",
        severity: "severe",
        panel: "front_left_door",
        box: [100, 200, 260, 320],
        note: "Pin anchor test",
      });

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.inspector.username, actors.inspector.password);

      const inspect = new CarInspectionPage(page);
      await inspect.openCar(carId);
      const box = await inspect.car3d.expectCanvasRendered();
      expect(box.width).toBeGreaterThan(200);

      await inspect.car3d.selectView("left");
      await inspect.car3d.rotateWithKeyboard();
      await inspect.selectBodyType("coupe");

      // Photo Carousel navigation + Escape close
      await inspect.gallery.openFirstPhoto();
      await inspect.carousel.expectVisible();
      await inspect.carousel.nextPhoto();
      await inspect.carousel.prevPhoto();
      await inspect.carousel.close();

      await inspect.expectNoRuntimeErrors();
      await ctx.close();
      await insp.raw.dispose();
    },
  );
});
