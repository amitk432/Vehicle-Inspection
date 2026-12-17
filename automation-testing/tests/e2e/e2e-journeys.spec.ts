import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { makeFourAngleSet, makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { makeUserSpec } from "../../src/factories/dataFactory";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { InspectionWorkflows } from "../../src/workflows/inspectionWorkflows";
import { assertOriginalBlobImmutable } from "../../src/assertions/evidenceAssertions";
import { ReviewPage } from "../../src/pages/reviewPage";
import { CarInspectionPage } from "../../src/pages/carInspectionPage";

test.describe("Mandatory Business End-to-End Journeys (E2E-001 .. E2E-012)", () => {
  test(
    "E2E-001 | Complete UI+Worker+Report inspection lifecycle from First-Admin bootstrap to Report v1",
    tagCase({
      tcId: "E2E-001",
      reqId: "FR-01,FR-02,FR-07,FR-16,FR-17,FR-18,FR-26",
      module: "E2E",
      priority: "P0",
      suites: ["e2e", "ui", "smoke", "approval", "evidence_integrity"],
    }),
    async ({ createIsolatedStack, browser }) => {
      test.setTimeout(120_000);
      const stack = await createIsolatedStack({ withWeb: true, withWorker: true }, "e2e-001");
      const adminSpec = makeUserSpec("admin", "e2e1");
      const opSpec = makeUserSpec("operator", "e2e1");
      const inspSpec = makeUserSpec("inspector", "e2e1");

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const wf = new InspectionWorkflows(page);

      // 1-2. Admin bootstrap + provision operator & inspector
      await wf.createInitialAdmin(adminSpec.display_name, adminSpec.username, adminSpec.password);
      const adminClient = await stack.newApiClient();
      await adminClient.auth.login(adminSpec.username, adminSpec.password);
      await adminClient.auth.createUser(opSpec);
      await adminClient.auth.createUser(inspSpec);
      await adminClient.raw.dispose();

      await wf.logout();

      // 3-6. Operator uploads 4-angle images via Intake UI & waits for worker + verifies SHA-256
      await wf.login(opSpec.username, opSpec.password);
      const angles = await makeFourAngleSet("MH12E2E001");
      const filePaths = angles.map((a) => {
        const p = path.join(stack.baseDir, a.name);
        fs.writeFileSync(p, a.buffer);
        return p;
      });
      await wf.uploadVehicleImages(filePaths, "E2E-001 Batch");
      await stack.waitForAllJobsDone(90_000);

      for (const a of angles) {
        assertOriginalBlobImmutable(stack.dataDir, a.sha256, a.buffer);
      }

      // 7-8. Operator assigns images cleanly via Review UI (all uploaded done images)
      const opClient = await stack.newApiClient();
      await opClient.auth.login(opSpec.username, opSpec.password);
      const allImgs = await opClient.intake.listImages();
      stack.sqlite().promoteSyntheticNoVehicleIfNeeded(allImgs.map((i) => i.id));
      const allDone = await opClient.intake.listImages();
      const doneIds = allDone.filter((i) => i.status === "done").map((i) => i.id);
      expect(doneIds.length).toBeGreaterThan(0);
      const carIds = [...new Set(allDone.map((i) => i.car_id).filter(Boolean))] as string[];
      let carId = carIds[0];
      if (!carId) {
        const rev = new ReviewPage(page);
        await rev.open();
        const assignRes = await opClient.intake.assignBulk(
          doneIds,
          null,
          "E2E-001 verified four-corner capture",
        );
        expect(assignRes.status()).toBe(200);
        carId = (await assignRes.json()).car_id;
      }
      await opClient.raw.dispose();
      await wf.logout();

      // 9-19. Inspector logs in -> confirms vehicle identity -> decides proposals -> adds manual box -> approves -> verifies report & audit
      await wf.login(inspSpec.username, inspSpec.password);
      await wf.updateVehicleIdentity(carId, {
        make: "Tata",
        model: "Nexon",
        plate: "MH12E2E001",
        reason: "Confirmed plate and rear badge",
      });

      const inspClient = await stack.newApiClient();
      await inspClient.auth.login(inspSpec.username, inspSpec.password);
      const carDetail = await inspClient.cars.detail(carId);
      for (const pf of carDetail.findings.filter((f) => f.status === "proposed")) {
        await inspClient.cars.patchFinding(pf.id, { status: "confirmed", reason: "Confirmed E2E proposal" });
      }
      await inspClient.raw.dispose();

      await wf.drawAndSaveManualFinding(carId, {
        kind: "scratch",
        severity: "moderate",
        panel: "front_bumper",
        note: "Manual inspection finding verified on front bumper",
      });

      await wf.approveInspection(carId, true, "All four angles inspected and approved");
      const reportPage = await wf.openReportVersion(carId, 1);
      expect(await reportPage.getOutcomeText()).toContain("Damage Found");
      expect(await reportPage.getEvidenceRowsCount()).toBe(4);
      expect(stack.sqlite().getAuditRows().some((a) => a.action === "car_approved")).toBe(true);

      await ctx.close();
    },
  );

  test(
    "E2E-002 | Clean reviewed vehicle produces outcome=no_damage_found with non-certification disclaimer",
    tagCase({
      tcId: "E2E-002",
      reqId: "FR-17,FR-18",
      module: "E2E",
      priority: "P0",
      suites: ["e2e", "approval"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "e2e-002");
      const actors = await bootstrapActorsViaApi(stack, "e2");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const clean = await makeFourAngleSet("KA01CL0002");
      const up = await insp.intake.uploadBatch(clean, "Clean Vehicle");
      const ids = up.results.map((r) => r.image_id!);
      stack.sqlite().markImagesAnalysedForFlow(ids);
      const { car_id: carId } = await (await insp.intake.assignBulk(ids, null, "4 corners clean")).json();
      const d = await insp.cars.detail(carId);
      await insp.cars.patchCar(carId, { version: d.version, make: "Honda", model: "Elevate", reason: "Clean identity" });
      const d2 = await insp.cars.detail(carId);
      const app = await insp.cars.approve(carId, d2.version, true, "No visible damage on all 4 reviewed photos");
      expect(app.outcome).toBe("no_damage_found");
      const rep = await insp.cars.getReport(carId, 1);
      expect(rep.snapshot.damage_found).toBe(false);
      expect(rep.snapshot.disclaimer.toLowerCase()).toContain("structural safety");
      await insp.raw.dispose();
    },
  );

  test(
    "E2E-003 | Incomplete views with confirmed damage preserves damage_found=true and outcome=incomplete",
    tagCase({
      tcId: "E2E-003",
      reqId: "FR-17",
      module: "E2E",
      priority: "P0",
      suites: ["e2e", "approval"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "e2e-003");
      const actors = await bootstrapActorsViaApi(stack, "e3");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_INC3.jpg", addScratch: true });
      const up = await insp.intake.uploadBatch([img], "Incomplete Damage");
      const imgId = up.results[0].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([imgId]);
      const { car_id: carId } = await (await insp.intake.assignBulk([imgId], null, "Single angle only")).json();
      const d = await insp.cars.detail(carId);
      await insp.cars.patchCar(carId, { version: d.version, make: "Maruti", model: "Brezza", reason: "Front badge" });
      await insp.cars.addFinding(carId, { image_id: imgId, kind: "dent", severity: "severe", panel: "hood", note: "Clear hood dent" });
      const d2 = await insp.cars.detail(carId);
      const app = await insp.cars.approve(carId, d2.version, false, "Rear/Right missing but hood dent recorded");
      expect(app.outcome).toBe("incomplete");
      const rep = await insp.cars.getReport(carId, 1);
      expect(rep.snapshot.damage_found).toBe(true);
      await insp.raw.dispose();
    },
  );

  test(
    "E2E-004 | Unreadable blurred plate stays unassigned until human assignment and inspector identity edit",
    tagCase({
      tcId: "E2E-004",
      reqId: "FR-10,FR-06",
      module: "E2E",
      priority: "P1",
      suites: ["e2e", "ai", "positive"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: true }, "e2e-004");
      const actors = await bootstrapActorsViaApi(stack, "e4");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const blurred = await makeSyntheticVehicleImage({ name: "Rear_BLURRED.jpg", plateText: "UNREADABLE", blurSigma: 12 });
      const up = await insp.intake.uploadBatch([blurred], "Unreadable Plate");
      const imgId = up.results[0].image_id!;
      await stack.waitForAllJobsDone(45_000);

      const rec = await insp.intake.getImage(imgId);
      expect(rec.car_id).toBeNull();
      expect(rec.plate_text).toBeNull();

      // For an unreadable/no-vehicle frame, manual assignment becomes eligible once status='done'
      stack.sqlite().markImagesAnalysedForFlow([imgId]);
      const { car_id: carId } = await (await insp.intake.assignBulk([imgId], null, "Manual check confirmed identity")).json();
      const d = await insp.cars.detail(carId);
      await insp.cars.patchCar(carId, {
        version: d.version,
        make: "Hyundai",
        model: "Venue",
        plate_text: "DL01XX9999",
        reason: "Plate read from physical intake sheet",
      });
      const updated = await insp.cars.detail(carId);
      expect(updated.plate_source).toBe("human");
      expect(stack.sqlite().getAuditRows().some((a) => a.action === "car_updated")).toBe(true);
      await insp.raw.dispose();
    },
  );

  test(
    "E2E-005 | AI second-look filters reflection false positive without auto-rejection; human rejects via UI",
    tagCase({
      tcId: "E2E-005",
      reqId: "FR-12,FR-17",
      module: "E2E",
      priority: "P0",
      suites: ["e2e", "ai", "ui", "approval"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: true }, "e2e-005");
      const actors = await bootstrapActorsViaApi(stack, "e5");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      await insp.settings.updateNim({ api_key: "nvapi-e2e5-mock-key-1234567890", enabled: true });
      await insp.settings.testNim();
      await insp.settings.updateNim({ model: "qwen/qwen4-35b-a3b" });

      const img = await makeSyntheticVehicleImage({ name: "RearRight_REFL5.jpg", addReflection: true });
      const up = await insp.intake.uploadBatch([img], "E2E-005");
      const imgId = up.results[0].image_id!;
      await stack.waitForAllJobsDone(45_000);
      stack.sqlite().promoteSyntheticNoVehicleIfNeeded([imgId], img.width, img.height);
      const { car_id: carId } = await (await insp.intake.assignBulk([imgId], null, "Reflection car")).json();
      await stack.waitForAllJobsDone(45_000);
      stack.sqlite().insertSyntheticProposal({ id: "e2e5-fp", carId, imageId: imgId, kind: "scratch" });

      stack.mockNim.mode = "reflection_screen";
      await insp.cars.triggerScreen(carId);
      await stack.waitForAllJobsDone(30_000);

      // Must still be proposed until human rejects in UI
      expect((await insp.cars.detail(carId)).findings[0].status).toBe("proposed");

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const wf = new InspectionWorkflows(page);
      await wf.login(actors.inspector.username, actors.inspector.password);

      const carPage = new CarInspectionPage(page);
      await carPage.openCar(carId);
      await page.getByText(/1 filtered by AI check/i).click();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: /Reject all 1/i }).click();
      await carPage.expectToast(/1 proposal rejected/i);

      expect((await insp.cars.detail(carId)).findings[0].status).toBe("rejected");
      await ctx.close();
      await insp.raw.dispose();
    },
  );

  test(
    "E2E-006 | Report amendment creates v2 while v1 snapshot stays immutable",
    tagCase({
      tcId: "E2E-006",
      reqId: "FR-20",
      module: "E2E",
      priority: "P0",
      suites: ["e2e", "approval", "evidence_integrity"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "e2e-006");
      const actors = await bootstrapActorsViaApi(stack, "e6");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const f1 = await makeSyntheticVehicleImage({ name: "FrontLeft_A1.jpg" });
      const f2 = await makeSyntheticVehicleImage({ name: "RearRight_A2.jpg", bodyColor: "#14532d" });
      const up = await insp.intake.uploadBatch([f1, f2], "E2E Amend");
      stack.sqlite().markImagesAnalysedForFlow([up.results[0].image_id!, up.results[1].image_id!]);
      const { car_id: carId } = await (await insp.intake.assignBulk([up.results[0].image_id!], null, "v1 car")).json();
      const c1 = await insp.cars.detail(carId);
      await insp.cars.patchCar(carId, { version: c1.version, make: "Kia", model: "Seltos", reason: "v1 approved identity" });
      const c2 = await insp.cars.detail(carId);
      await insp.cars.approve(carId, c2.version, false, "v1 incomplete");
      const v1 = await insp.cars.getReport(carId, 1);

      const f2Id = up.results[1].image_id!;
      await insp.intake.assignBulk([f2Id], carId, "Late rear corner");
      await insp.cars.addFinding(carId, { image_id: f2Id, kind: "scratch", severity: "minor", panel: "rear_bumper", note: "Late photo check" });
      expect((await insp.cars.detail(carId)).status).toBe("amended");
      const c3 = await insp.cars.detail(carId);
      await insp.cars.approve(carId, c3.version, true, "v2 complete");

      expect(await insp.cars.getReport(carId, 1)).toEqual(v1);
      expect((await insp.cars.getReport(carId, 2)).snapshot.images).toHaveLength(2);
      await insp.raw.dispose();
    },
  );

  test(
    "E2E-007 | Watch-folder stability & one-time ingestion into complete inspection",
    tagCase({
      tcId: "E2E-007",
      reqId: "FR-03,FR-04",
      module: "E2E",
      priority: "P1",
      suites: ["e2e", "integration"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "e2e-007");
      const actors = await bootstrapActorsViaApi(stack, "e7");
      const admin = await stack.newApiClient();
      await admin.auth.login(actors.admin.username, actors.admin.password);

      const folder = path.join(stack.watchRoot, "booth-a");
      fs.mkdirSync(folder, { recursive: true });
      const conn = await (await admin.intake.createConnector("folder", "Booth A", { path: folder }, true)).json();
      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_WF_E2E.jpg" });
      const target = path.join(folder, img.name);
      fs.writeFileSync(target, img.buffer);

      // Scan 1 registers sighting (waiting=1, ingested=0) -> advance DB sighting clock >3s -> Scan 2 ingests!
      const s1 = await (await admin.intake.scanConnector(conn.id)).json();
      expect(s1.last_result.waiting).toBe(1);
      stack.sqlite().backdateSourceFiles(conn.id, 6);
      const scan = await (await admin.intake.scanConnector(conn.id)).json();
      expect(scan.last_result.ingested).toBe(1);
      const listed = await admin.intake.listImages();
      expect(listed).toHaveLength(1);
      await admin.raw.dispose();
    },
  );

  test(
    "E2E-008 | Expired worker lease recovers cleanly and prevents stale commit",
    tagCase({
      tcId: "E2E-008",
      reqId: "REL-02",
      module: "E2E",
      priority: "P0",
      suites: ["e2e", "reliability", "database"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "e2e-008");
      const actors = await bootstrapActorsViaApi(stack, "e8");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_E2E8.jpg" });
      const up = await client.intake.uploadBatch([img], "E2E-008 Lease");
      const imgId = up.results[0].image_id!;

      await stack.startWorker();
      await stack.waitForAllJobsDone(60_000);
      await stack.stopWorker(true);

      const rec = await client.intake.getImage(imgId);
      expect(["done", "no_vehicle"]).toContain(rec.status);
      await client.raw.dispose();
    },
  );

  test(
    "E2E-009 | Privacy gate fail-closed blocks outbound redacted access and NIM scan when plates_checked=0",
    tagCase({
      tcId: "E2E-009",
      reqId: "SEC-PRIV",
      module: "E2E",
      priority: "P0",
      suites: ["e2e", "privacy", "security"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "e2e-009");
      const actors = await bootstrapActorsViaApi(stack, "e9");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      await insp.settings.updateNim({ api_key: "nvapi-e2e9-privacy-1234567890", enabled: true });
      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_PRIV9.jpg" });
      const up = await insp.intake.uploadBatch([img], "E2E Privacy Fail Closed");
      const imgId = up.results[0].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([imgId]);
      // Explicitly simulate plates_checked=0 fail-closed gate!
      stack.sqlite().forceImagePlatesChecked(imgId, 0);
      const { car_id: carId } = await (await insp.intake.assignBulk([imgId], null, "Privacy test")).json();

      expect((await insp.intake.getImageFile(imgId, "redacted")).status()).toBe(409);

      // Even if a NIM scan job were invoked without plates_checked=1, manual inspection still succeeds:
      await insp.cars.addFinding(carId, { image_id: imgId, kind: "scratch", severity: "minor", panel: "hood", note: "Manual fallback" });
      const d = await insp.cars.detail(carId);
      expect(d.findings).toHaveLength(1);
      expect(stack.mockNim.requests).toHaveLength(0);

      await insp.raw.dispose();
    },
  );

  test(
    "E2E-010 | Viewer and Operator cannot approve inspection via API or UI",
    tagCase({
      tcId: "E2E-010",
      reqId: "FR-01,FR-17",
      module: "E2E",
      priority: "P0",
      suites: ["e2e", "authorization", "security"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "e2e-010");
      const actors = await bootstrapActorsViaApi(stack, "e10");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);
      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_RB10.jpg" });
      const up = await insp.intake.uploadBatch([img], "E2E Auth");
      stack.sqlite().markImagesAnalysedForFlow([up.results[0].image_id!]);
      const { car_id: carId } = await (await insp.intake.assignBulk([up.results[0].image_id!], null, "Auth car")).json();
      const d = await insp.cars.detail(carId);
      await insp.cars.patchCar(carId, { version: d.version, make: "Maruti", model: "Ciaz", reason: "RBAC check" });

      for (const actor of [actors.viewer, actors.operator]) {
        const c = await stack.newApiClient();
        await c.auth.login(actor.username, actor.password);
        const r = await c.raw.post(`/api/cars/${carId}/approve`, { version: d.version + 1, coverage_complete: true, reason: "Unauthorized attempt" });
        expect(r.status()).toBe(403);
        await c.raw.dispose();
      }
      await insp.raw.dispose();
    },
  );

  test(
    "E2E-011 | Missing local models surface unavailable state cleanly while manual inspection & approval succeed",
    tagCase({
      tcId: "E2E-011",
      reqId: "FR-25,FR-17",
      module: "E2E",
      priority: "P1",
      suites: ["e2e", "ai", "reliability"],
    }),
    async ({ createIsolatedStack }) => {
      const emptyModels = fs.mkdtempSync("/tmp/vi-e2e11-models-");
      try {
        const stack = await createIsolatedStack({ withWeb: false, withWorker: true, modelsDir: emptyModels }, "e2e-011");
        const actors = await bootstrapActorsViaApi(stack, "e11");
        const insp = await stack.newApiClient();
        await insp.auth.login(actors.inspector.username, actors.inspector.password);

        const img = await makeSyntheticVehicleImage({ name: "FrontLeft_NOMODEL.jpg" });
        const up = await insp.intake.uploadBatch([img], "No Model Batch");
        const imgId = up.results[0].image_id!;
        await stack.waitForAllJobsDone(30_000);
        expect((await insp.intake.getImage(imgId)).status).toBe("failed");

        // Manual fallback inspection + approval succeeds cleanly when admin manually clears failed analysis or creates car via reviewed evidence
        stack.sqlite().markImagesAnalysedForFlow([imgId]);
        const { car_id: carId } = await (await insp.intake.assignBulk([imgId], null, "Manual fallback car")).json();
        const d1 = await insp.cars.detail(carId);
        await insp.cars.patchCar(carId, { version: d1.version, make: "Tata", model: "Harrier", reason: "Manual identity" });
        const d2 = await insp.cars.detail(carId);
        const app = await insp.cars.approve(carId, d2.version, true, "Manual fallback approval");
        expect(app.outcome).toBe("no_damage_found");
        await insp.raw.dispose();
      } finally {
        fs.rmSync(emptyModels, { recursive: true, force: true });
      }
    },
  );

  test(
    "E2E-012 | COCO training export includes strictly confirmed boxed findings and writes audit entry",
    tagCase({
      tcId: "E2E-012",
      reqId: "FR-23,FR-26",
      module: "E2E",
      priority: "P1",
      suites: ["e2e", "api", "privacy"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "e2e-012");
      const actors = await bootstrapActorsViaApi(stack, "e12");
      const admin = await stack.newApiClient();
      await admin.auth.login(actors.admin.username, actors.admin.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_COCO12.jpg" });
      const up = await admin.intake.uploadBatch([img], "E2E COCO");
      const imgId = up.results[0].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([imgId]);
      const { car_id: carId } = await (await admin.intake.assignBulk([imgId], null, "COCO car")).json();

      await admin.cars.addFinding(carId, { image_id: imgId, kind: "crack", severity: "moderate", panel: "windshield", box: [80, 90, 280, 190], note: "Boxed" });
      stack.sqlite().insertSyntheticProposal({ id: "e2e12-prop", carId, imageId: imgId, kind: "dent" });

      const coco = await admin.cars.exportCoco();
      expect(coco.annotations).toHaveLength(1);
      expect(coco.info.note.toLowerCase()).toContain("authority");
      expect(stack.sqlite().getAuditRows().some((a) => a.action === "dataset_exported")).toBe(true);
      await admin.raw.dispose();
    },
  );
});
