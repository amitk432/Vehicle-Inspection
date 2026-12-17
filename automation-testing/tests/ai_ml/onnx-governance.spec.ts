import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../src/fixtures/studioFixture";
import { MODELS_DIR } from "../../src/core/environmentGuard";
import { tagCase } from "../../src/core/testMeta";
import { auditModelsDirectory } from "../../src/ai/modelGovernance";
import { inspectOnnxArtifact } from "../../src/ai/onnxInspector";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";

test.describe("ONNX Model Artifact Validation & Licensing Governance (FR-25)", () => {
  test(
    "TC-AI-001 | Approved ONNX artifacts pass SHA-256 verification and load cleanly on CPU ExecutionProvider",
    tagCase({
      tcId: "TC-AI-001",
      reqId: "FR-25",
      module: "AI_Governance",
      priority: "P0",
      suites: ["ai", "model_governance", "smoke"],
    }),
    async () => {
      const audit = auditModelsDirectory(MODELS_DIR);
      expect(audit.missingFiles, `Missing approved weights: ${audit.missingFiles.join(", ")}`).toEqual([]);
      expect(audit.hashMismatches, `Checksum mismatches: ${audit.hashMismatches.join(", ")}`).toEqual([]);
      // Explicitly verify AGPL-3.0/CarDD evaluation weights are flagged as commercial blockers
      expect(audit.commercialBlockers).toContain("damage-yolo11m-neg-int8.onnx");

      // Run actual ONNX Runtime CPU smoke inference on lighter detector & OCR graphs, and graph validation on all weights
      const plateDet = await inspectOnnxArtifact(path.join(MODELS_DIR, "yolo-v9-t-640-license-plates-end2end.onnx"), true);
      expect(plateDet.smokeInferenceOk).toBe(true);
      expect(plateDet.inputNames.length).toBeGreaterThanOrEqual(1);

      const ocrModel = await inspectOnnxArtifact(path.join(MODELS_DIR, "cct_s_v2_global.onnx"), false);
      expect(ocrModel.inputNames.length).toBeGreaterThanOrEqual(1);

      const rfDetr = await inspectOnnxArtifact(path.join(MODELS_DIR, "rf-detr-small-512-coco.onnx"), false);
      expect(rfDetr.inputNames.length).toBeGreaterThanOrEqual(1);
    },
  );

  test(
    "TC-AI-002 | Missing models report explicit unavailable/missing state and fail worker jobs rather than claiming zero defects",
    tagCase({
      tcId: "TC-AI-002",
      reqId: "FR-25,FR-12",
      module: "AI_Governance",
      priority: "P0",
      suites: ["ai", "negative", "reliability", "model_governance"],
    }),
    async ({ createIsolatedStack }) => {
      const emptyModelsDir = fs.mkdtempSync("/tmp/vi-empty-models-");
      try {
        const stack = await createIsolatedStack(
          { withWeb: false, withWorker: true, modelsDir: emptyModelsDir },
          "ai-missing-models",
        );
        const actors = await bootstrapActorsViaApi(stack, "aim");
        const client = await stack.newApiClient();
        await client.auth.login(actors.inspector.username, actors.inspector.password);

        const sys = await client.system.systemInfo();
        const vehicleCap = sys.capabilities.find((c) => c.key === "vehicle");
        const platesCap = sys.capabilities.find((c) => c.key === "plates");
        expect(vehicleCap?.state).toBe("missing");
        expect(platesCap?.state).toBe("missing");

        const synth = await makeSyntheticVehicleImage({ name: "FrontLeft_MISSING_MODEL.jpg" });
        const up = await client.intake.uploadBatch([synth], "Missing Models Test");
        const imgId = up.results[0].image_id!;
        await stack.waitForAllJobsDone(30_000);

        const rec = await client.intake.getImage(imgId);
        // Must explicitly fail rather than silently turning missing detector into "no_vehicle" or "done"
        expect(rec.status).toBe("failed");
        expect(rec.error).toBeTruthy();

        await client.raw.dispose();
      } finally {
        fs.rmSync(emptyModelsDir, { recursive: true, force: true });
      }
    },
  );
});
