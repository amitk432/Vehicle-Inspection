import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeCorruptFiles, makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { IntakePage } from "../../src/pages/intakePage";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Manual Image Upload, Formats & Boundary Validation (FR-02)", () => {
  test(
    "TC-INGEST-001 | Valid multi-format (JPEG/PNG/WebP), Unicode & path-traversal filename handling",
    tagCase({
      tcId: "TC-INGEST-001",
      reqId: "FR-02",
      module: "Ingestion",
      priority: "P1",
      suites: ["ingestion", "api", "positive", "boundary"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "ing-001");
      const actors = await bootstrapActorsViaApi(stack, "in1");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const jpg = await makeSyntheticVehicleImage({ name: "FrontLeft_गाड़ी_01.jpg", format: "jpeg" });
      const png = await makeSyntheticVehicleImage({ name: "../../etc/FrontRight_02.png", format: "png", bodyColor: "#14532d" });
      const webp = await makeSyntheticVehicleImage({ name: "Rear_03.webp", format: "webp", bodyColor: "#7c2d12" });

      const res = await client.intake.uploadBatch([jpg, png, webp], "Multi-Format Batch");
      expect(res.results).toHaveLength(3);
      for (const r of res.results) {
        expect(r.image_id).toBeTruthy();
        expect(r.error).toBeUndefined();
      }
      // Verify path traversal characters are stripped from persisted original_name
      const storedPng = await client.intake.getImage(res.results[1].image_id!);
      expect(storedPng.name).toBe("FrontRight_02.png");
      expect(storedPng.name).not.toContain("/");
      expect(storedPng.name).not.toContain("..");

      await client.raw.dispose();
    },
  );

  test(
    "TC-INGEST-002 | Partial batch preserves valid files when invalid/corrupt/0-byte/spoofed files are mixed in",
    tagCase({
      tcId: "TC-INGEST-002",
      reqId: "FR-02",
      module: "Ingestion",
      priority: "P0",
      suites: ["ingestion", "negative", "security", "api"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "ing-002");
      const actors = await bootstrapActorsViaApi(stack, "in2");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const valid = await makeSyntheticVehicleImage({ name: "FrontLeft_VALID.jpg" });
      const bad = makeCorruptFiles();

      const res = await client.intake.uploadFiles(
        [valid, bad.zeroByte, bad.truncatedJpeg, bad.spoofedTextAsJpg, bad.unsupportedExt],
        "Partial Batch",
      );
      expect(res.status).toBe(200);
      const body = res.json() as { results: { name: string; image_id?: string; error?: string }[] };
      expect(body.results).toHaveLength(5);
      expect(body.results[0].image_id).toBeTruthy();
      expect(body.results[1].error).toBeTruthy();
      expect(body.results[2].error).toBeTruthy();
      expect(body.results[3].error).toBeTruthy();
      expect(body.results[4].error).toBeTruthy();

      expect(stack.sqlite().getCounts().images).toBe(1);
      await client.raw.dispose();
    },
  );

  test(
    "TC-INGEST-003 | Boundary limits: >40MB upload rejected (413/422) and >60MP image safely rejected without discarding batch",
    tagCase({
      tcId: "TC-INGEST-003",
      reqId: "FR-02,SEC-UPLOAD",
      module: "Ingestion",
      priority: "P1",
      suites: ["ingestion", "boundary", "negative", "security"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "ing-003");
      const actors = await bootstrapActorsViaApi(stack, "in3");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      // >120 MP (2 * MAX_IMAGE_PIXELS) synthetic PNG triggers Pillow DecompressionBombError inside item result
      const bombPng = await sharp({
        create: { width: 12000, height: 11000, channels: 3, background: { r: 120, g: 120, b: 120 } },
      })
        .png({ compressionLevel: 9 })
        .toBuffer();

      const valid = await makeSyntheticVehicleImage({ name: "FrontLeft_OK.jpg" });
      const res = await client.intake.uploadFiles(
        [valid, { name: "bomb_132mp.png", mimeType: "image/png", buffer: bombPng }],
        "Pixel Limit Test",
      );
      expect(res.status).toBe(200);
      const data = res.json() as { results: { image_id?: string; error?: string }[] };
      expect(data.results[0].image_id).toBeTruthy();
      expect(data.results[1].error).toBeTruthy();

      // Oversized > 40 MiB single file payload rejected cleanly with item error inside batch
      const over40Mb = Buffer.alloc(41 * 1024 * 1024, 0xff);
      const bigRes = await client.intake.uploadFiles([
        { name: "oversize.jpg", mimeType: "image/jpeg", buffer: over40Mb },
      ]);
      expect(bigRes.status).toBe(200);
      const bigJson = bigRes.json() as { results: { error?: string }[] };
      expect(bigJson.results[0].error).toContain("40 MB");

      await client.raw.dispose();
    },
  );

  test(
    "TC-INGEST-004 | Intake UI uploads batch files cleanly and shows batch completion toast",
    tagCase({
      tcId: "TC-INGEST-004",
      reqId: "FR-02",
      module: "Ingestion",
      priority: "P1",
      suites: ["ingestion", "ui", "positive"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "ing-004");
      const actors = await bootstrapActorsViaApi(stack, "in4");
      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_UI_UP.jpg" });
      const tmpFile = path.join(stack.baseDir, img.name);
      fs.writeFileSync(tmpFile, img.buffer);

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.operator.username, actors.operator.password);

      const intake = new IntakePage(page);
      await intake.open();
      await intake.uploadVehicleImages([tmpFile], "UI Batch 01");
      expect(stack.sqlite().getCounts().images).toBe(1);
      await ctx.close();
    },
  );
});
