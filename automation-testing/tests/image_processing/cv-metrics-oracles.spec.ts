import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { computeIndependentQualityMetrics } from "../../src/ai/independentOracles";
import { CAMERA_FILENAME_CASES } from "../../src/factories/dataFactory";

test.describe("Image Processing Oracles & Camera Filename Parsing (FR-05, FR-08)", () => {
  test(
    "TC-CV-001 | Backend quality metrics agree with independent sharp reference oracle on black, white, blurred & sharp frames",
    tagCase({
      tcId: "TC-CV-001",
      reqId: "FR-08",
      module: "ImageProcessing",
      priority: "P1",
      suites: ["image_processing", "vision", "api", "boundary"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: true }, "cv-001");
      const actors = await bootstrapActorsViaApi(stack, "cv1");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const black = await makeSyntheticVehicleImage({ name: "Front_BLACK.jpg", solidColor: { r: 2, g: 2, b: 2 } });
      const white = await makeSyntheticVehicleImage({ name: "Rear_WHITE.jpg", solidColor: { r: 253, g: 253, b: 253 } });
      const blurry = await makeSyntheticVehicleImage({ name: "Left_BLUR.jpg", blurSigma: 12 });
      const crisp = await makeSyntheticVehicleImage({ name: "Right_SHARP.jpg", addScratch: true });

      const up = await client.intake.uploadBatch([black, white, blurry, crisp], "CV Quality Oracles");
      const ids = up.results.map((r) => r.image_id!);
      await stack.waitForAllJobsDone(60_000);

      const [rBlack, rWhite, rBlurry, rCrisp] = await Promise.all(ids.map((id) => client.intake.getImage(id)));
      const [oBlack, oWhite, oBlurry, oCrisp] = await Promise.all(
        [black, white, blurry, crisp].map((i) => computeIndependentQualityMetrics(i.buffer)),
      );

      // Black & White frames
      expect(rBlack.quality?.dark_pct ?? 0).toBeGreaterThan(95);
      expect(oBlack.darkPct).toBeGreaterThan(95);
      expect(rWhite.quality?.clipped_pct ?? 0).toBeGreaterThan(95);
      expect(oWhite.clippedPct).toBeGreaterThan(95);

      // Crisp > Blurred sharpness in both backend OpenCV and independent JS reference
      expect(rCrisp.quality?.sharpness ?? 0).toBeGreaterThan((rBlurry.quality?.sharpness ?? 0) * 3);
      expect(oCrisp.sharpnessLaplacianVar).toBeGreaterThan(oBlurry.sharpnessLaplacianVar * 3);

      // Resolution matches uploaded bytes exactly
      expect(rCrisp.quality?.width).toBe(crisp.width);
      expect(rCrisp.quality?.height).toBe(crisp.height);

      await client.raw.dispose();
    },
  );

  test(
    "TC-CV-002 | Camera filename parsing normalizes canonical angles and preserves unknown names safely (FR-05)",
    tagCase({
      tcId: "TC-CV-002",
      reqId: "FR-05",
      module: "Ingestion",
      priority: "P1",
      suites: ["image_processing", "ingestion", "api", "positive", "boundary"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "cv-002");
      const actors = await bootstrapActorsViaApi(stack, "cv2");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const baseImg = await makeSyntheticVehicleImage({ name: "template.jpg", width: 320, height: 240 });
      const files = CAMERA_FILENAME_CASES.map((c) => ({ ...baseImg, name: c.filename }));
      const up = await client.intake.uploadBatch(files, "Camera Parsing Table");

      for (let i = 0; i < CAMERA_FILENAME_CASES.length; i++) {
        const imgRec = await client.intake.getImage(up.results[i].image_id!);
        const expected = CAMERA_FILENAME_CASES[i].expectedCamera;
        if (expected === "Unknown") {
          expect(imgRec.camera, `File ${CAMERA_FILENAME_CASES[i].filename} should be null camera`).toBeNull();
        } else {
          expect(imgRec.camera, `Mismatch for ${CAMERA_FILENAME_CASES[i].filename}`).toBe(expected);
        }
      }
      await client.raw.dispose();
    },
  );
});
