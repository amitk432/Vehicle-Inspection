import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";

test.describe("SQLite WAL, Alembic Migrations (0001-0003) & Referential Integrity", () => {
  test(
    "TC-DB-001 | Isolated SQLite initializes WAL journal mode, Alembic 0003_finding_screen, and all 13 studio tables",
    tagCase({
      tcId: "TC-DB-001",
      reqId: "DB-01",
      module: "Database",
      priority: "P0",
      suites: ["database", "integration", "positive"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "db-001");
      const api = await stack.newApiClient();
      await api.auth.state();
      await api.raw.dispose();
      const db = stack.sqlite();
      const pragmas = db.getPragmas();
      expect(pragmas.journalMode.toLowerCase()).toBe("wal");

      const rev = db.getAlembicRevision();
      expect(rev).toBe("0003");

      const tables = db.getTableNames();
      for (const expectedTable of [
        "users",
        "sessions",
        "user_settings",
        "batches",
        "blobs",
        "cars",
        "images",
        "findings",
        "reports",
        "jobs",
        "connectors",
        "source_files",
        "audit",
      ]) {
        expect(tables, `Missing table ${expectedTable}`).toContain(expectedTable);
      }
    },
  );

  test(
    "TC-DB-002 | Vehicle merge leaves zero orphaned images or findings and preserves complete audit trail",
    tagCase({
      tcId: "TC-DB-002",
      reqId: "FR-19,FR-26",
      module: "Database",
      priority: "P0",
      suites: ["database", "integration", "evidence_integrity"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "db-002");
      const actors = await bootstrapActorsViaApi(stack, "db2");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const i1 = await makeSyntheticVehicleImage({ name: "FrontLeft_M1.jpg" });
      const i2 = await makeSyntheticVehicleImage({ name: "RearRight_M2.jpg", bodyColor: "#14532d" });
      const up = await insp.intake.uploadBatch([i1, i2], "Merge Integrity");
      const id1 = up.results[0].image_id!;
      const id2 = up.results[1].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([id1, id2]);

      const c1 = (await (await insp.intake.assignBulk([id1], null, "Car 1")).json()).car_id;
      const c2 = (await (await insp.intake.assignBulk([id2], null, "Car 2")).json()).car_id;
      await insp.cars.addFinding(c2, { image_id: id2, kind: "scratch", severity: "minor", panel: "trunk", note: "From c2" });

      const targetDetail = await insp.cars.detail(c1);
      await insp.cars.merge(c1, c2, targetDetail.version, "Duplicate vehicle split by OCR");

      const merged = await insp.cars.detail(c1);
      expect(merged.images).toHaveLength(2);
      expect(merged.findings).toHaveLength(1);
      expect(stack.sqlite().getCar(c2)).toBeUndefined();
      expect(stack.sqlite().getAuditRows().some((a) => a.action === "cars_merged")).toBe(true);

      await insp.raw.dispose();
    },
  );
});
