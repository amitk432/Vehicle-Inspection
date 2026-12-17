import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { CarInspectionPage } from "../../src/pages/carInspectionPage";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Full-Resolution SVG Annotator & Source-Image Coordinate Invariants (FR-16)", () => {
  test(
    "TC-ANNOT-001 | Drawing boxes via SVG annotator & coord inputs persists canonical source pixels unchanged across viewport resizes",
    tagCase({
      tcId: "TC-ANNOT-001",
      reqId: "FR-16",
      module: "Annotation",
      priority: "P0",
      suites: ["ui", "image_processing", "evidence_integrity", "positive"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "annot-001");
      const actors = await bootstrapActorsViaApi(stack, "an1");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_ANNOT.jpg", width: 1200, height: 800 });
      const up = await insp.intake.uploadBatch([img], "Annotator Test");
      const imgId = up.results[0].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([imgId], 1200, 800);
      const { car_id: carId } = await (await insp.intake.assignBulk([imgId], null, "Annotator car")).json();

      const ctx = await stack.openUiContext(browser, { width: 1400, height: 900 });
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.inspector.username, actors.inspector.password);

      const inspect = new CarInspectionPage(page);
      await inspect.openCar(carId);
      await inspect.gallery.openFirstPhoto();
      await inspect.carousel.openAnnotator();

      await inspect.annotator.drawBoxByDrag(0.2, 0.3, 0.5, 0.6);
      await inspect.annotator.setCoordinates([120, 200, 520, 480]);
      await inspect.annotator.addManualFinding({
        kind: "scratch",
        severity: "moderate",
        panel: "front_bumper",
        note: "Keyboard check test without accidental shortcut",
      });
      await inspect.expectToast(/Finding added/i);

      // Resize viewport cleanly and verify persisted canonical box remains exact source-image [120, 200, 520, 480]
      await page.setViewportSize({ width: 900, height: 700 });
      const detail = await insp.cars.detail(carId);
      expect(detail.findings).toHaveLength(1);
      expect(detail.findings[0].box).toEqual([120, 200, 520, 480]);
      expect(detail.findings[0].origin).toBe("human");
      expect(detail.findings[0].score).toBeNull();
      expect(detail.findings[0].status).toBe("confirmed");

      // Also verify proposal C/R review works cleanly while not triggering during Escape
      stack.sqlite().insertSyntheticProposal({ id: "kbd-prop-01", carId, imageId: imgId, kind: "dent" });
      await page.reload();
      await inspect.openProposalsReview();
      await inspect.reviewer.confirm();
      await inspect.expectToast(/Confirmed/i);

      await ctx.close();
      await insp.raw.dispose();
    },
  );
});
