import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";

export class AdminSetupPage extends BasePage {
  readonly routePattern = /\/login/;

  constructor(page: Page) {
    super(page, "AdminSetupPage");
  }

  async open(): Promise<void> {
    await this.goto("/login");
    await expect(this.page.getByRole("heading", { name: /Create the first administrator/i })).toBeVisible({ timeout: 25_000 });
    await expect(this.byTestId("login-submit")).toBeEnabled({ timeout: 25_000 });
  }

  async createInitialAdmin(displayName: string, username: string, password: string): Promise<void> {
    await this.byTestId("login-display-name").fill(displayName);
    await this.byTestId("login-username").fill(username);
    await this.byTestId("login-password").fill(password);
    await this.byTestId("login-submit").click();
  }
}
