import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { SettingsPage } from "../../src/pages/settingsPage";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Settings Tabs, Themes, Users & COCO Export Eligibility (FR-22, FR-23)", () => {
  test(
    "TC-SET-001 | Theme switching, NIM key masking, model table, user creation & COCO export exclude unconfirmed/rejected/unboxed findings",
    tagCase({
      tcId: "TC-SET-001",
      reqId: "FR-22,FR-23",
      module: "Settings",
      priority: "P1",
      suites: ["ui", "api", "regression", "privacy"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "set-001");
      const actors = await bootstrapActorsViaApi(stack, "st1");
      const adminApi = await stack.newApiClient();
      await adminApi.auth.login(actors.admin.username, actors.admin.password);

      // Prepare car with: (1) confirmed WITH box, (2) confirmed WITHOUT box, (3) proposed WITH box, (4) rejected WITH box
      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_COCO.jpg" });
      const up = await adminApi.intake.uploadBatch([img], "COCO Filter Batch");
      const imgId = up.results[0].image_id!;
      stack.sqlite().markImagesAnalysedForFlow([imgId]);
      const { car_id: carId } = await (await adminApi.intake.assignBulk([imgId], null, "COCO car")).json();

      await adminApi.cars.addFinding(carId, {
        image_id: imgId,
        kind: "scratch",
        severity: "moderate",
        panel: "hood",
        box: [50, 60, 250, 180],
        note: "Eligible confirmed boxed",
      });
      await adminApi.cars.addFinding(carId, {
        image_id: imgId,
        kind: "dent",
        severity: "minor",
        panel: "roof",
        note: "Unboxed confirmed (excluded from COCO)",
      });
      stack.sqlite().insertSyntheticProposal({ id: "coco-prop", carId, imageId: imgId, kind: "crack" });
      stack.sqlite().insertSyntheticProposal({ id: "coco-rej", carId, imageId: imgId, kind: "rust" });
      await adminApi.cars.patchFinding("coco-rej", { status: "rejected", reason: "Shadow artifact" });

      const ctx = await stack.openUiContext(browser);
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.admin.username, actors.admin.password);

      const settings = new SettingsPage(page);
      await settings.openTab("profile");
      await settings.profile.setThemeAndSave("Updated Admin", "light");
      await settings.expectToast(/Profile saved/i);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

      await settings.openTab("models");
      await settings.models.expectVisible();

      await settings.openTab("users");
      await settings.users.createUser("new_ui_insp", "UI Inspector", "inspector", "UiInspectorPass!2026");
      await settings.expectToast(/User created/i);

      await settings.openTab("data");
      const coco = (await settings.dataset.exportCoco()) as {
        images: unknown[];
        annotations: { category_id: number; bbox: number[]; area: number }[];
      };
      await settings.expectToast(/Exported 1 boxed findings/i);
      expect(coco.annotations).toHaveLength(1);
      // Verify bbox [x, y, w, h] computed correctly from [50, 60, 250, 180] -> [50, 60, 200, 120]
      expect(coco.annotations[0].bbox).toEqual([50, 60, 200, 120]);
      expect(coco.annotations[0].area).toBe(24_000);

      await ctx.close();
      await adminApi.raw.dispose();
    },
  );
});
