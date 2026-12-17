import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { LoginPage } from "../../src/pages/loginPage";

test.describe("Responsive Layout & Viewport Matrix (390px, 768px, 1280px, 1920px)", () => {
  const viewports = [
    { name: "mobile-390", width: 390, height: 844 },
    { name: "tablet-768", width: 768, height: 1024 },
    { name: "laptop-1280", width: 1280, height: 800 },
    { name: "desktop-1920", width: 1920, height: 1080 },
  ];

  test(
    "TC-RESP-001 | Main routes render without unintended horizontal overflow across all target viewports",
    tagCase({
      tcId: "TC-RESP-001",
      reqId: "UI-RESP",
      module: "Responsive",
      priority: "P2",
      suites: ["responsive", "ui"],
    }),
    async ({ createIsolatedStack, browser }) => {
      const stack = await createIsolatedStack({ withWeb: true, withWorker: false }, "resp-001");
      const actors = await bootstrapActorsViaApi(stack, "rsp");

      const ctx = await stack.openUiContext(browser, { width: 1440, height: 900 });
      const page = await ctx.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(actors.admin.username, actors.admin.password);
      await expect(page).toHaveURL(/\/$/);

      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        for (const route of ["/", "/intake", "/cars", "/settings"]) {
          await page.goto(route, { waitUntil: "domcontentloaded" });
          await expect(page.locator("#main")).toBeVisible();
          const overflow = await page.evaluate(() => ({
            scrollW: document.documentElement.scrollWidth,
            clientW: document.documentElement.clientWidth,
          }));
          expect(
            overflow.scrollW,
            `Horizontal overflow on ${route} @ ${vp.name}: scrollW=${overflow.scrollW} > clientW=${overflow.clientW}`,
          ).toBeLessThanOrEqual(overflow.clientW + 4);
        }
      }
      await ctx.close();
    },
  );
});
