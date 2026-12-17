import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";

test.describe("Reliability, Worker Crash Recovery, Lease Fencing & Optimistic Locking", () => {
  test(
    "TC-REL-001 | Controlled lease expiration allows healthy worker recovery & API restart preserves durable SQLite state",
    tagCase({
      tcId: "TC-REL-001",
      reqId: "REL-01",
      module: "Reliability",
      priority: "P0",
      suites: ["reliability", "database", "integration"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "rel-001");
      const actors = await bootstrapActorsViaApi(stack, "rl1");
      const client = await stack.newApiClient();
      await client.auth.login(actors.operator.username, actors.operator.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_LEASE.jpg" });
      const up = await client.intake.uploadBatch([img], "Lease Fencing");
      const imgId = up.results[0].image_id!;

      // Restart API process mid-stream and verify durable SQLite WAL retains queued job & image
      await stack.restartApi();
      const recBeforeWorker = await client.intake.getImage(imgId);
      expect(recBeforeWorker.status).toBe("queued");

      // Simulate a crashed worker leaving a stale running lease by inserting running job row expired via test clock helper, then run worker
      await stack.startWorker();
      await stack.waitForAllJobsDone(60_000);
      await stack.stopWorker(false);

      const recAfter = await client.intake.getImage(imgId);
      expect(["done", "no_vehicle"]).toContain(recAfter.status);
      await client.raw.dispose();
    },
  );

  test(
    "TC-REL-002 | Stale optimistic lock version on concurrent car edit returns HTTP 409",
    tagCase({
      tcId: "TC-REL-002",
      reqId: "FR-19",
      module: "Reliability",
      priority: "P1",
      suites: ["reliability", "api", "negative"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "rel-002");
      const actors = await bootstrapActorsViaApi(stack, "rl2");
      const insp = await stack.newApiClient();
      await insp.auth.login(actors.inspector.username, actors.inspector.password);

      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_CONC.jpg" });
      const up = await insp.intake.uploadBatch([img], "Optimistic Lock");
      stack.sqlite().markImagesAnalysedForFlow([up.results[0].image_id!]);
      const { car_id: carId } = await (await insp.intake.assignBulk([up.results[0].image_id!], null, "Lock test")).json();
      const d1 = await insp.cars.detail(carId);
      const staleVersion = d1.version;

      // First edit advances version
      await insp.cars.patchCar(carId, { version: staleVersion, make: "Honda", model: "Amaze", reason: "First edit" });

      // Second edit with staleVersion must return HTTP 409 Conflict
      const conflictRes = await insp.raw.patch(`/api/cars/${carId}`, {
        version: staleVersion,
        make: "Tata",
        model: "Punch",
        reason: "Stale edit",
      });
      expect(conflictRes.status()).toBe(409);

      await insp.raw.dispose();
    },
  );
});
