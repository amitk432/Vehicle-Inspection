import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../src/fixtures/studioFixture";
import { AUTOMATION_ROOT } from "../../src/core/environmentGuard";
import { tagCase } from "../../src/core/testMeta";
import { comparePngScreenshots } from "../../src/ai/independentOracles";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Visual Regression & Theme Screenshot Comparison", () => {
  test(
    "TC-VIS-001 | Captures reproducible light/dark theme PNGs & validates diff detection via pixelmatch",
    tagCase({
      tcId: "TC-VIS-001",
      reqId: "UI-VISUAL",
      module: "Visual",
      priority: "P2",
      suites: ["visual", "ui"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "vis-001");
      const actors = await bootstrapActorsViaApi(stack, "vis");

      const ctx = await stack.openUiContext(browser, { width: 1280, height: 800, colorScheme: "dark" } as never);
      const page = await ctx.newPage();
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });

      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.admin.username, actors.admin.password);
      await page.goto("/settings?tab=profile", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("radio", { name: /Dark/i })).toBeVisible();

      await page.getByRole("radio", { name: /Dark/i }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.evaluate(() => new Promise((r) => setTimeout(r, 150)));
      const darkShot = await page.screenshot({ animations: "disabled" });

      await page.getByRole("radio", { name: /Light/i }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await page.evaluate(() => new Promise((r) => setTimeout(r, 150)));
      const lightShot = await page.screenshot({ animations: "disabled" });

      const selfDiff = comparePngScreenshots(darkShot, darkShot, 0.1);
      expect(selfDiff.mismatchRatio).toBe(0);

      const themeDiff = comparePngScreenshots(darkShot, lightShot, 0.1);
      expect(themeDiff.mismatchRatio).toBeGreaterThan(0.15);

      const outDir = path.join(AUTOMATION_ROOT, "reports", "visual-diffs");
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, "settings-theme-diff.png"), themeDiff.diffPng);

      await ctx.close();
    },
  );
});
