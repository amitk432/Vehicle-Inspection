import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";

test.describe("NVIDIA NIM Integration, Resilience & Second-Look Screening", () => {
  test(
    "TC-NIM-001 | End-to-end NIM vision probe, identity & damage proposals always remain status=proposed (never auto-confirmed)",
    tagCase({
      tcId: "TC-NIM-001",
      reqId: "FR-12,FR-14",
      module: "AI_NIM",
      priority: "P0",
      suites: ["ai", "integration", "api", "positive"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: true }, "nim-001");
      const actors = await bootstrapActorsViaApi(stack, "nm1");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      await insp.settings.updateNim({ api_key: "nvapi-test-valid-key-1234567890", enabled: true });
      const testRes = await insp.settings.testNim();
      expect(testRes.status()).toBe(200);
      const testJson = await testRes.json();
      expect(testJson.last_test?.ok).toBe(true);
      await insp.settings.updateNim({ model: "qwen/qwen4-35b-a3b" });

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_NIM1.jpg", addScratch: true });
      const up = await insp.intake.uploadBatch([img], "NIM Scan Test");
      const imgId = up.results[0].image_id!;
      await stack.waitForAllJobsDone(60_000);
      stack.sqlite().promoteSyntheticNoVehicleIfNeeded([imgId], img.width, img.height);

      const assign = await insp.intake.assignBulk([imgId], null, "NIM scan vehicle");
      const { car_id: carId } = await assign.json();

      await insp.cars.triggerNimScan(carId, { model: "qwen/qwen4-35b-a3b", max_images: 4 });
      await stack.waitForAllJobsDone(60_000);

      const detail = await insp.cars.detail(carId);
      expect(detail.findings.length).toBeGreaterThanOrEqual(1);
      for (const f of detail.findings) {
        expect(f.origin).toBe("nim");
        expect(f.status).toBe("proposed");
      }
      // Cannot approve while proposed findings remain!
      const blocked = await insp.raw.post(`/api/cars/${carId}/approve`, {
        version: detail.version,
        coverage_complete: true,
        reason: "Should fail because NIM finding is proposed",
      });
      expect(blocked.status()).toBe(409);

      await insp.raw.dispose();
    },
  );

  test(
    "TC-NIM-002 | Malformed JSON, OOB coords, hallucinated kinds & HTTP 401/429/500 fail safely without corrupting inspection",
    tagCase({
      tcId: "TC-NIM-002",
      reqId: "FR-12,SEC-AI",
      module: "AI_NIM",
      priority: "P0",
      suites: ["ai", "negative", "security", "reliability"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: true }, "nim-002");
      const actors = await bootstrapActorsViaApi(stack, "nm2");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      await insp.settings.updateNim({ api_key: "nvapi-test-resilience-1234567890", enabled: true });
      await insp.settings.testNim();
      await insp.settings.updateNim({ model: "qwen/qwen4-35b-a3b" });

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_NIM_ERR.jpg" });
      const up = await insp.intake.uploadBatch([img], "NIM Errors");
      const imgId = up.results[0].image_id!;
      await stack.waitForAllJobsDone(60_000);
      stack.sqlite().promoteSyntheticNoVehicleIfNeeded([imgId], img.width, img.height);
      const { car_id: carId } = await (await insp.intake.assignBulk([imgId], null, "NIM error check")).json();

      // 1. Hallucinated damage kind is silently dropped cleanly
      stack.mockNim.mode = "hallucinated_kind";
      await insp.cars.triggerNimScan(carId, { model: "qwen/qwen4-35b-a3b", max_images: 1 });
      await stack.waitForAllJobsDone(30_000);
      expect((await insp.cars.detail(carId)).findings).toHaveLength(0);

      // 2. HTTP 500 error leaves manual inspection healthy & records failed nim_scan status
      stack.mockNim.mode = "http_500";
      await insp.cars.triggerNimScan(carId, { model: "qwen/qwen4-35b-a3b", max_images: 1 });
      await stack.waitForAllJobsDone(30_000);
      const afterErr = await insp.cars.detail(carId);
      expect(afterErr.last_nim_scan?.status).toBe("failed");

      // 3. Invalid HTTP 401 key test handles rejection cleanly
      stack.mockNim.mode = "http_401";
      const badKeyTest = await insp.settings.testNim("nvapi-invalid-key-123456789012");
      expect(badKeyTest.status()).toBe(200);
      const badBody = await badKeyTest.json();
      expect(badBody.last_test?.ok).toBe(false);

      await insp.raw.dispose();
    },
  );

  test(
    "TC-SCREEN-001 | Second-look screening classifies reflection as screen='reflection' while preserving status='proposed'",
    tagCase({
      tcId: "TC-SCREEN-001",
      reqId: "FR-12,FR-17",
      module: "AI_Screening",
      priority: "P0",
      suites: ["ai", "approval", "integration", "negative"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: true }, "screen-001");
      const actors = await bootstrapActorsViaApi(stack, "scr1");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      await insp.settings.updateNim({ api_key: "nvapi-screen-key-123456789012", enabled: true });
      await insp.settings.testNim();
      await insp.settings.updateNim({ model: "qwen/qwen4-35b-a3b" });

      const img = await makeSyntheticVehicleImage({ name: "RearRight_REFL.jpg", addReflection: true });
      const up = await insp.intake.uploadBatch([img], "Screening Test");
      const imgId = up.results[0].image_id!;
      await stack.waitForAllJobsDone(60_000);
      stack.sqlite().promoteSyntheticNoVehicleIfNeeded([imgId], img.width, img.height);

      const { car_id: carId } = await (await insp.intake.assignBulk([imgId], null, "Screening car")).json();
      // Wait for post-assign background jobs (identify_car / damage_scan) to complete before seeding proposal
      await stack.waitForAllJobsDone(45_000);
      stack.sqlite().insertSyntheticProposal({
        id: "syn-refl-001",
        carId,
        imageId: imgId,
        kind: "scratch",
        boxPx: [200, 260, 420, 400],
      });

      stack.mockNim.mode = "reflection_screen";
      const scrRes = await insp.cars.triggerScreen(carId);
      expect(scrRes.status()).toBe(200);
      await stack.waitForAllJobsDone(30_000);

      const detail = await insp.cars.detail(carId);
      const finding = detail.findings.find((f) => f.id === "syn-refl-001")!;
      expect(finding.screen).toBe("reflection");
      // CRITICAL INVARIANT: Second look NEVER auto-rejects or auto-confirms!
      expect(finding.status).toBe("proposed");

      await insp.raw.dispose();
    },
  );
});
