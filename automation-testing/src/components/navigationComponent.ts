import { expect, type Page } from "@playwright/test";
import { BaseComponent } from "../core/baseComponent";

export class NavigationComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("header.topbar"), "NavigationComponent");
  }

  async navigateTo(section: "overview" | "intake" | "review" | "cars" | "settings"): Promise<void> {
    await this.page.getByTestId(`nav-link-${section}`).click();
  }

  async cycleTheme(): Promise<void> {
    await this.page.getByRole("button", { name: /^Theme:/i }).click();
  }

  async signOut(): Promise<void> {
    await this.page.getByTestId("account-menu-trigger").click();
    await expect(this.page.getByTestId("account-menu")).toBeVisible();
    await this.page.getByTestId("sign-out-button").click();
    await expect(this.page).toHaveURL(/\/login/);
  }
}

export class GlobalSearchComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog", { name: /Find a car/i }), "GlobalSearchComponent");
  }

  async open(): Promise<void> {
    await this.page.getByRole("button", { name: /Search cars \(Ctrl\+K\)/i }).click();
    await this.expectVisible();
  }

  async searchAndOpenFirst(query: string): Promise<void> {
    await this.root.getByRole("textbox", { name: "Search" }).fill(query);
    const first = this.root.locator("a.list-row").first();
    await expect(first).toBeVisible();
    await first.click();
  }
}

export class NotificationBellComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("button", { name: /^Processing queue:/i }), "NotificationBellComponent");
  }

  async openQueueDialog(): Promise<void> {
    await this.root.click();
    await expect(this.page.getByRole("dialog", { name: /Processing queue/i })).toBeVisible();
  }

  async closeQueueDialog(): Promise<void> {
    await this.page.keyboard.press("Escape");
  }
}
