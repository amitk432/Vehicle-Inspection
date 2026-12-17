import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";

export class LoginPage extends BasePage {
  readonly routePattern = /\/login/;

  constructor(page: Page) {
    super(page, "LoginPage");
  }

  async open(): Promise<void> {
    await this.goto("/login");
    await expect(this.byTestId("login-submit")).toBeEnabled({ timeout: 25_000 });
  }

  async login(username: string, password: string, waitForDashboard = true): Promise<void> {
    await this.byTestId("login-username").fill(username);
    await this.byTestId("login-password").fill(password);
    await this.byTestId("login-submit").click();
    if (waitForDashboard) {
      await expect(this.page).toHaveURL(/\/$/);
      await expect(this.page.locator("#main")).toBeVisible();
    }
  }

  async expectError(text: string | RegExp): Promise<void> {
    const err = this.byTestId("login-error");
    await expect(err).toBeVisible();
    await expect(err).toContainText(text);
  }
}
