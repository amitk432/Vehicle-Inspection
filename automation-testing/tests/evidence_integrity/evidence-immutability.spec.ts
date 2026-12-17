import fs from "node:fs";
import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { assertOriginalBlobImmutable, blobDiskPath } from "../../src/assertions/evidenceAssertions";

test.describe("Evidence Integrity — Content-Addressed SHA-256 Storage (P0, FR-07)", () => {
  test(
    "TC-EVID-001 | Uploaded original bytes are stored immutable read-only (0o444) and preserved end-to-end",
    tagCase({
      tcId: "TC-EVID-001",
      reqId: "FR-07",
      module: "EvidenceIntegrity",
      priority: "P0",
      suites: ["evidence_integrity", "api", "database", "positive"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: true }, "evid-001");
      const actors = await bootstrapActorsViaApi(stack, "ev1");
      const client = await stack.newApiClient();
      await client.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_EVID001.jpg", plateText: "MH12EV0001", addScratch: true });
      const upload = await client.intake.uploadBatch([img], "Evidence Trace");
      const imageId = upload.results[0].image_id!;
      expect(upload.results[0].sha256).toBe(img.sha256);

      assertOriginalBlobImmutable(stack.dataDir, img.sha256, img.buffer);

      await stack.waitForAllJobsDone(60_000);
      // After AI vehicle detection, plate redaction, OCR, and derived thumbnail generation:
      assertOriginalBlobImmutable(stack.dataDir, img.sha256, img.buffer);

      const originalDl = await client.intake.getImageFile(imageId, "original");
      expect(originalDl.status()).toBe(200);
      expect(Buffer.from(await originalDl.body()).equals(img.buffer)).toBe(true);

      await client.raw.dispose();
    },
  );

  test(
    "TC-EVID-002 | Identical image bytes share one blob while retaining distinct capture events",
    tagCase({
      tcId: "TC-EVID-002",
      reqId: "FR-07",
      module: "EvidenceIntegrity",
      priority: "P0",
      suites: ["evidence_integrity", "api", "database", "boundary"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "evid-002");
      const actors = await bootstrapActorsViaApi(stack, "ev2");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const first = await makeSyntheticVehicleImage({ name: "FrontLeft_CAM_A.jpg", plateText: "KA01EV0002" });
      const secondCopy = { ...first, name: "RearLeft_CAM_B.jpg" }; // exact same bytes, different filename & camera!

      const b1 = await client.intake.uploadBatch([first], "Event 1");
      const b2 = await client.intake.uploadBatch([secondCopy], "Event 2");
      expect(b1.results[0].image_id).not.toBe(b2.results[0].image_id);
      expect(b1.results[0].sha256).toBe(b2.results[0].sha256);

      const counts = stack.sqlite().getCounts();
      expect(counts.blobs).toBe(1);
      expect(counts.images).toBe(2);
      assertOriginalBlobImmutable(stack.dataDir, first.sha256, first.buffer);
      await client.raw.dispose();
    },
  );

  test(
    "TC-EVID-003 | Derived thumbnails and redacted files are stored separately from blobs",
    tagCase({
      tcId: "TC-EVID-003",
      reqId: "FR-07",
      module: "EvidenceIntegrity",
      priority: "P0",
      suites: ["evidence_integrity", "privacy", "database"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: true }, "evid-003");
      const actors = await bootstrapActorsViaApi(stack, "ev3");
      const client = await stack.newApiClient();
      await client.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_DERIVED.jpg" });
      const up = await client.intake.uploadBatch([img], "Derived Separation");
      const imgId = up.results[0].image_id!;
      await stack.waitForAllJobsDone(60_000);

      const thumbRes = await client.intake.getImageFile(imgId, "thumb");
      expect(thumbRes.status()).toBe(200);
      const thumbBuf = await thumbRes.body();
      expect(thumbBuf.equals(img.buffer)).toBe(false);

      expect(fs.existsSync(blobDiskPath(stack.dataDir, img.sha256))).toBe(true);
      await client.raw.dispose();
    },
  );
});
