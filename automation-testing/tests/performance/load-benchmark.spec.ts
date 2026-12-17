import path from "node:path";
import { expect, test } from "../../src/fixtures/studioFixture";
import { AUTOMATION_ROOT } from "../../src/core/environmentGuard";
import { recordOutcome, tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { runAutocannonSuite } from "../../performance/loadBenchmark";

test.describe("Performance & Latency Benchmarks (Read API <= 500ms P95 target)", () => {
  test(
    "TC-PERF-001 | Autocannon read-API benchmark measures P50/P95/P99 latency & throughput against isolated backend",
    tagCase({
      tcId: "TC-PERF-001",
      reqId: "PERF-01",
      module: "Performance",
      priority: "P1",
      suites: ["performance", "api"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "perf-001");
      const actors = await bootstrapActorsViaApi(stack, "pf1");
      const client = await stack.newApiClient();
      await client.auth.login(actors.admin.username, actors.admin.password);
      const state = await client.raw.ctx.storageState();
      const cookieHeader = state.cookies.map((c) => `${c.name}=${c.value}`).join("; ");

      const outPath = path.join(AUTOMATION_ROOT, "reports", "performance-metrics.json");
      const results = await runAutocannonSuite({
        apiBaseUrl: stack.apiBaseUrl,
        cookieHeader,
        outJsonPath: outPath,
        durationSec: 3,
        connections: 6,
      });

      for (const r of results) {
        expect(r.errors, `HTTP errors on ${r.endpoint}`).toBe(0);
        expect(r.non2xx, `Non-2xx responses on ${r.endpoint}`).toBe(0);
        expect(r.latencyP95Ms, `P95 exceeded 500ms on ${r.endpoint}`).toBeLessThanOrEqual(500);
      }

      const dashStats = results.find((r) => r.endpoint === "/api/dashboard")!;
      recordOutcome(
        "TC-PERF-001",
        `Measured on M2 8GB dev: /api/dashboard RPS=${dashStats.requestsPerSecMean}, P95=${dashStats.latencyP95Ms}ms (targets <=500ms)`,
      );

      await client.raw.dispose();
    },
  );
});
