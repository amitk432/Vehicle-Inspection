import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi, createAssignedCarViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { calcExpectedOutcome } from "../../src/assertions/evidenceAssertions";

test.describe("Mandatory Human Approval, Decision Table & Immutable Reports (P0, FR-17, FR-18, FR-20)", () => {
  test(
    "TC-APPR-001 | Approval decision table: all 4 coverage x confirmed-damage combinations + non-certification disclaimer",
    tagCase({
      tcId: "TC-APPR-001",
      reqId: "FR-17,FR-18",
      module: "Approval",
      priority: "P0",
      suites: ["approval", "api", "positive", "boundary"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "appr-001");
      const actors = await bootstrapActorsViaApi(stack, "ap1");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const cases: [boolean, boolean][] = [
        [true, true],
        [true, false],
        [false, true],
        [false, false],
      ];

      for (let i = 0; i < cases.length; i++) {
        const [cov, dmg] = cases[i];
        const expected = calcExpectedOutcome(cov, dmg);
        const img = await makeSyntheticVehicleImage({ name: `FrontLeft_DEC_${i}.jpg`, plateText: `MH12AP000${i}` });
        const { carId, imageIds } = await createAssignedCarViaApi({
          stack,
          actor: actors.inspector,
          images: [img],
          batchLabel: `Decision ${i}`,
          assignReason: "Decision table test",
          identity: { make: "Honda", model: "City", body_type: "sedan", reason: "Confirmed identity" },
        });
        const imgId = imageIds[0];

        if (dmg) {
          await insp.cars.addFinding(carId, {
            image_id: imgId,
            kind: "dent",
            severity: "moderate",
            panel: "front_bumper",
            box: [100, 150, 260, 280],
            note: "Confirmed dent",
          });
        }

        const latest = await insp.cars.detail(carId);
        const res = await insp.cars.approve(carId, latest.version, cov, `Reason ${i}`);
        expect(res.outcome).toBe(expected.outcome);

        const rep = await insp.cars.getReport(carId, res.version);
        expect(rep.snapshot.damage_found).toBe(expected.damage_found);
        expect(rep.snapshot.coverage_complete).toBe(cov);
        expect(rep.snapshot.disclaimer.toLowerCase()).toContain("structural safety");
      }

      await insp.raw.dispose();
    },
  );

  test(
    "TC-APPR-002 | Approval blocked when unresolved proposals exist, missing identity, or short reason",
    tagCase({
      tcId: "TC-APPR-002",
      reqId: "FR-17",
      module: "Approval",
      priority: "P0",
      suites: ["approval", "negative", "security"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "appr-002");
      const actors = await bootstrapActorsViaApi(stack, "ap2");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_BLOCK.jpg" });
      const { carId, imageIds } = await createAssignedCarViaApi({
        stack,
        actor: actors.inspector,
        images: [img],
        batchLabel: "Blocked Approval",
        assignReason: "Blocked approval setup",
      });
      const imgId = imageIds[0];

      // 1. Missing make/model -> 409
      const d1 = await insp.cars.detail(carId);
      const noIdRes = await insp.raw.post(`/api/cars/${carId}/approve`, {
        version: d1.version,
        coverage_complete: true,
        reason: "Missing identity",
      });
      expect(noIdRes.status()).toBe(409);

      // Set identity + insert proposed finding
      await insp.cars.patchCar(carId, { version: d1.version, make: "Hyundai", model: "i20", reason: "Set identity" });
      stack.sqlite().insertSyntheticProposal({
        id: "prop-block-001",
        carId,
        imageId: imgId,
        kind: "scratch",
      });

      // 2. Unresolved proposal -> 409
      const d2 = await insp.cars.detail(carId);
      const propRes = await insp.raw.post(`/api/cars/${carId}/approve`, {
        version: d2.version,
        coverage_complete: true,
        reason: "Has unresolved proposal",
      });
      expect(propRes.status()).toBe(409);

      // 3. Reject proposal, then short reason (<3 chars) -> 422
      await insp.cars.patchFinding("prop-block-001", { status: "rejected", reason: "Overhead glare" });
      const d3 = await insp.cars.detail(carId);
      const shortRes = await insp.raw.post(`/api/cars/${carId}/approve`, {
        version: d3.version,
        coverage_complete: true,
        reason: "ok",
      });
      expect(shortRes.status()).toBe(422);

      await insp.raw.dispose();
    },
  );

  test(
    "TC-APPR-003 | Report v1 remains immutable after post-approval edit -> amended -> v2 re-approval",
    tagCase({
      tcId: "TC-APPR-003",
      reqId: "FR-20",
      module: "Reports",
      priority: "P0",
      suites: ["approval", "evidence_integrity", "regression", "api"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "appr-003");
      const actors = await bootstrapActorsViaApi(stack, "ap3");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const img1 = await makeSyntheticVehicleImage({ name: "FrontLeft_V1.jpg" });
      const img2 = await makeSyntheticVehicleImage({ name: "RearLeft_V2.jpg", bodyColor: "#0f766e" });
      const up = await insp.intake.uploadBatch([img1, img2], "Amendment Batch");
      const id1 = up.results[0].image_id!;
      const id2 = up.results[1].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([id1, id2]);

      const assign = await insp.intake.assignBulk([id1], null, "Initial car v1");
      const { car_id: carId } = await assign.json();
      const d1 = await insp.cars.detail(carId);
      await insp.cars.patchCar(carId, { version: d1.version, make: "Maruti", model: "Baleno", reason: "Set car" });
      const d2 = await insp.cars.detail(carId);
      const v1 = await insp.cars.approve(carId, d2.version, false, "Initial v1 incomplete approval");
      expect(v1.version).toBe(1);
      expect(v1.outcome).toBe("incomplete");

      const snapV1Before = await insp.cars.getReport(carId, 1);

      // Post-approval amendment: assign new photo + add finding + edit identity
      await insp.intake.assignBulk([id2], carId, "Late rear image arrived");
      const afterLate = await insp.cars.detail(carId);
      expect(afterLate.status).toBe("amended");

      await insp.cars.addFinding(carId, {
        image_id: id2,
        kind: "scuff",
        severity: "severe",
        panel: "rear_bumper",
        box: [200, 300, 420, 450],
        note: "Rear scuff found in amended photo",
      });

      const dAmend = await insp.cars.detail(carId);
      const v2 = await insp.cars.approve(carId, dAmend.version, true, "Re-approved with complete evidence");
      expect(v2.version).toBe(2);
      expect(v2.outcome).toBe("damage_found");

      const snapV1After = await insp.cars.getReport(carId, 1);
      expect(snapV1After).toEqual(snapV1Before);
      expect(snapV1After.snapshot.images).toHaveLength(1);

      const snapV2 = await insp.cars.getReport(carId, 2);
      expect(snapV2.snapshot.images).toHaveLength(2);
      expect(snapV2.snapshot.findings).toHaveLength(1);

      await insp.raw.dispose();
    },
  );
});
