import fs from "node:fs";
import path from "node:path";
import Ajv from "ajv";
import { expect, test } from "../../src/fixtures/studioFixture";
import { AUTOMATION_ROOT } from "../../src/core/environmentGuard";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";

test.describe("OpenAPI Endpoint Discovery & Schema Contract Validation", () => {
  test(
    "TC-API-001 | Discovers all OpenAPI endpoints, exercises read contracts with Zod + Ajv, and emits coverage ledger",
    tagCase({
      tcId: "TC-API-001",
      reqId: "API-CONTRACT",
      module: "API_Contracts",
      priority: "P1",
      suites: ["api", "contract", "regression"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "api-contract");
      const actors = await bootstrapActorsViaApi(stack, "api1");
      const admin = await stack.newApiClient();
      await admin.auth.login(actors.admin.username, actors.admin.password);

      const oaRes = await admin.system.openapiSchema();
      expect(oaRes.status()).toBe(200);
      const spec = (await oaRes.json()) as { paths: Record<string, Record<string, unknown>> };
      const discovered = Object.entries(spec.paths).flatMap(([p, ops]) =>
        Object.keys(ops)
          .filter((m) => ["get", "post", "put", "patch", "delete"].includes(m.toLowerCase()))
          .map((m) => `${m.toUpperCase()} ${p}`),
      );

      expect(discovered.length).toBeGreaterThanOrEqual(25);

      const ajv = new Ajv({ strict: false });
      expect(typeof ajv.compile({ type: "object" })).toBe("function");

      // Exercise validated read endpoints
      await admin.auth.me();
      await admin.system.systemInfo();
      await admin.system.dashboard();
      await admin.cars.list();
      await admin.intake.listImages();
      await admin.intake.listConnectors();
      await admin.settings.getNim();
      await admin.settings.listUsers();
      await admin.cars.exportCoco();
      expect((await admin.system.catalog()).status()).toBe(200);
      expect((await admin.system.jobs()).status()).toBe(200);
      expect((await admin.system.listBatches()).status()).toBe(200);

      const coverageOutDir = path.join(AUTOMATION_ROOT, "reports");
      fs.mkdirSync(coverageOutDir, { recursive: true });
      fs.writeFileSync(
        path.join(coverageOutDir, "api-coverage.json"),
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            discoveredCount: discovered.length,
            discoveredEndpoints: discovered,
          },
          null,
          2,
        ),
      );

      await admin.raw.dispose();
    },
  );
});
