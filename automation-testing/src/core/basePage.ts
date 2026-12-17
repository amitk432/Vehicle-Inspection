import { expect, type Locator, type Page } from "@playwright/test";
import { TestLogger } from "./testLogger";

export abstract class BasePage {
  protected readonly log: TestLogger;
  public readonly consoleErrors: string[] = [];
  public readonly pageErrors: string[] = [];

  constructor(public readonly page: Page, name: string) {
    this.log = new TestLogger(name);
    page.on("console", (msg) => {
      if (msg.type() === "error") this.consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      this.pageErrors.push(err.message);
    });
  }

  abstract readonly routePattern: RegExp;

  async goto(path = "/"): Promise<void> {
    this.log.step(`Navigating to ${path}`);
    await this.page.goto(path, { waitUntil: "domcontentloaded" });
    await this.waitUntilReady();
  }

  async waitUntilReady(): Promise<void> {
    await expect(this.page).toHaveURL(this.routePattern);
    await expect(this.page.locator("#main")).toBeVisible();
  }

  byTestId(id: string): Locator {
    return this.page.getByTestId(id);
  }

  async clickAndWait(locator: Locator): Promise<void> {
    await expect(locator).toBeVisible();
    await expect(locator).toBeEnabled();
    await locator.click();
  }

  async expectToast(text: string | RegExp): Promise<void> {
    const toast = this.page.locator(".toast").filter({ hasText: text }).first();
    await expect(toast).toBeVisible();
  }

  async expectNoRuntimeErrors(): Promise<void> {
    expect(this.pageErrors, `Uncaught page errors: ${this.pageErrors.join("; ")}`).toEqual([]);
  }
}
