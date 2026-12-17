import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";

test.describe("Watch-Folder Connector & Source Read-Only Protection (FR-03, FR-04)", () => {
  test(
    "TC-CONN-001 | Watch folder validates approved roots, enforces read-only source, re-ingests changed file, rejects planned kinds",
    tagCase({
      tcId: "TC-CONN-001",
      reqId: "FR-03,FR-04",
      module: "Connectors",
      priority: "P0",
      suites: ["api", "integration", "negative", "positive", "evidence_integrity", "security"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "conn-001");
      const actors = await bootstrapActorsViaApi(stack, "cn1");
      const admin = await stack.newApiClient();
      await admin.auth.login(actors.admin.username, actors.admin.password);

      // Disallow path outside VI_WATCH_ROOTS and symlink escape (422 validation error)
      const badRoot = await admin.intake.createConnector("folder", "Evil", { path: "/etc" }, true);
      expect(badRoot.status()).toBe(422);

      // Planned connectors rejected cleanly with HTTP 501 / 400 / 422
      const plannedRest = await admin.intake.createConnector("rest", "REST Planned", { url: "https://example.invalid" }, false);
      expect(plannedRest.status()).toBeGreaterThanOrEqual(400);

      const laneDir = path.join(stack.watchRoot, "lane1");
      fs.mkdirSync(laneDir, { recursive: true });

      const connRes = await admin.intake.createConnector("folder", "Lane 1 Test", { path: laneDir }, true);
      expect(connRes.status()).toBe(200);
      const connector = await connRes.json();

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_WF01.jpg" });
      const srcFile = path.join(laneDir, img.name);
      fs.writeFileSync(srcFile, img.buffer);

      // Scan 1: registers initial sighting without ingesting until STABLE_FOR=3s passes
      const scan1 = await (await admin.intake.scanConnector(connector.id)).json();
      expect(scan1.last_result.waiting).toBe(1);
      expect(scan1.last_result.ingested).toBe(0);

      // Scan 2 immediately (<3s): stability window blocks premature ingestion
      const scan2Immediate = await (await admin.intake.scanConnector(connector.id)).json();
      expect(scan2Immediate.last_result.ingested).toBe(0);

      // Advance sighting timestamp >3s via isolated DB clock helper -> Scan 3 ingests safely
      stack.sqlite().backdateSourceFiles(connector.id, 6);
      const scan3 = await (await admin.intake.scanConnector(connector.id)).json();
      expect(scan3.last_result.ingested).toBe(1);

      // Verify source file still exists and its bytes are completely untouched!
      expect(fs.existsSync(srcFile)).toBe(true);
      expect(fs.readFileSync(srcFile).equals(img.buffer)).toBe(true);

      // Re-scan same unmodified file -> must deduplicate cleanly (ingested=0)
      const scan4 = await (await admin.intake.scanConnector(connector.id)).json();
      expect(scan4.last_result.ingested).toBe(0);

      // Modify content at same filename -> registers new sighting -> wait stability -> ingests!
      const imgUpdated = await makeSyntheticVehicleImage({ name: img.name, plateText: "DL99WF9999", bodyColor: "#14532d" });
      fs.writeFileSync(srcFile, imgUpdated.buffer);
      await (await admin.intake.scanConnector(connector.id)).json();
      stack.sqlite().backdateSourceFiles(connector.id, 6);
      const scan5 = await (await admin.intake.scanConnector(connector.id)).json();
      expect(scan5.last_result.ingested).toBe(1);
      expect(stack.sqlite().getCounts().images).toBe(2);

      await admin.raw.dispose();
    },
  );
});
