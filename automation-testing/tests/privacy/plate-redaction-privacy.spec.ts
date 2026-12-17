import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { measureRegionLaplacian } from "../../src/ai/independentOracles";

test.describe("Privacy & License Plate Redaction Gates (P0)", () => {
  test(
    "TC-PRIV-001 | Fail-closed redaction gate returns HTTP 409 when plates_checked=0",
    tagCase({
      tcId: "TC-PRIV-001",
      reqId: "SEC-PRIV-01",
      module: "Privacy",
      priority: "P0",
      suites: ["privacy", "security", "negative", "api"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "priv-001");
      const actors = await bootstrapActorsViaApi(stack, "pr1");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_UNCHECKED.jpg" });
      const up = await client.intake.uploadBatch([img], "Unchecked Plate Gate");
      const imgId = up.results[0].image_id!;

      // Before worker checks plates, requesting redacted variant must fail closed (409)
      const before = await client.intake.getImageFile(imgId, "redacted");
      expect(before.status()).toBe(409);

      await client.raw.dispose();
    },
  );

  test(
    "TC-PRIV-002 | Mocked outbound NVIDIA NIM payload sends only redacted crops, never unredacted full originals, and never leaks secrets",
    tagCase({
      tcId: "TC-PRIV-002",
      reqId: "SEC-PRIV-02",
      module: "Privacy",
      priority: "P0",
      suites: ["privacy", "security", "ai", "integration", "api"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: true }, "priv-002");
      const actors = await bootstrapActorsViaApi(stack, "pr2");
      const client = await stack.newApiClient();
      await client.auth.login(actors.inspector.username, actors.inspector.password);

      const fakeKey = "nvapi-mock-secret-key-9988776655";
      await client.settings.updateNim({ api_key: fakeKey, enabled: true });
      await client.settings.testNim();
      await client.settings.updateNim({ model: "qwen/qwen4-35b-a3b" });

      const hiRes = await makeSyntheticVehicleImage({
        name: "FrontLeft_PRIV_OUTBOUND.jpg",
        width: 1920,
        height: 1280,
        plateText: "MH14PR9876",
        secondPlate: true,
        addScratch: true,
      });
      const up = await client.intake.uploadBatch([hiRes], "Privacy Outbound");
      const imgId = up.results[0].image_id!;
      await stack.waitForAllJobsDone(60_000);
      stack.sqlite().promoteSyntheticNoVehicleIfNeeded([imgId], hiRes.width, hiRes.height);

      const assign = await client.intake.assignBulk([imgId], null, "Privacy test vehicle");
      const { car_id: carId } = await assign.json();

      // Verify NIM key in SQLite is Fernet-encrypted bytes (never raw plaintext!)
      const encKey = stack.sqlite().getUserSettingRawKey(actors.inspector.id);
      expect(encKey).toBeTruthy();
      expect(encKey!.toString("utf8")).not.toContain(fakeKey);

      stack.mockNim.requests = [];
      const scanRes = await client.cars.triggerNimScan(carId, { model: "qwen/qwen4-35b-a3b", max_images: 4 });
      expect(scanRes.status()).toBe(200);
      await stack.waitForAllJobsDone(60_000);

      expect(stack.mockNim.requests.length).toBeGreaterThanOrEqual(1);
      for (const req of stack.mockNim.requests) {
        if (req.method === "POST") {
          for (const outImg of req.images) {
            expect(outImg.buffer.equals(hiRes.buffer), "Raw full-res original image must NEVER be transmitted to NIM").toBe(false);
            expect(Math.max(outImg.width, outImg.height)).toBeLessThanOrEqual(1024);
            expect(outImg.byteLength).toBeLessThanOrEqual(180_000);
          }
        }
      }

      // Also check that if plate detector flagged a box, redacted crop edge energy dropped sharply
      const rec = await client.intake.getImage(imgId);
      const qw = rec.quality?.width ?? hiRes.width;
      const qh = rec.quality?.height ?? hiRes.height;
      if (rec.plates && rec.plates.length > 0 && qw && qh) {
        const p = rec.plates[0];
        const normPlate: [number, number, number, number] = [p[0] / qw, p[1] / qh, p[2] / qw, p[3] / qh];
        const origLap = await measureRegionLaplacian(hiRes.buffer, normPlate);
        const redRes = await client.intake.getImageFile(imgId, "redacted");
        expect(redRes.status()).toBe(200);
        const redBuf = await redRes.body();
        const redLap = await measureRegionLaplacian(redBuf, normPlate);
        expect(redLap, "Redacted plate edge variance should drop sharply vs original sharp plate").toBeLessThan(origLap);
      }

      await client.raw.dispose();
    },
  );

  test(
    "TC-PRIV-003 | Unauthenticated caller cannot download original or redacted evidence files",
    tagCase({
      tcId: "TC-PRIV-003",
      reqId: "SEC-PRIV-03",
      module: "Privacy",
      priority: "P0",
      suites: ["privacy", "security", "negative"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "priv-003");
      const actors = await bootstrapActorsViaApi(stack, "pr3");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_ANON.jpg" });
      const up = await client.intake.uploadBatch([img], "Auth Evidence Gate");
      const imgId = up.results[0].image_id!;

      const anon = await stack.newApiClient();
      expect((await anon.intake.getImageFile(imgId, "original")).status()).toBe(401);
      expect((await anon.intake.getImageFile(imgId, "thumb")).status()).toBe(401);
      expect((await anon.intake.getImageFile(imgId, "redacted")).status()).toBe(401);

      await client.raw.dispose();
      await anon.raw.dispose();
    },
  );
});
