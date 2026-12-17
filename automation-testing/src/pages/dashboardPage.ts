import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";
import {
  GlobalSearchComponent,
  NavigationComponent,
  NotificationBellComponent,
} from "../components/navigationComponent";

export class DashboardPage extends BasePage {
  readonly routePattern = /\/$/;
  readonly nav: NavigationComponent;
  readonly search: GlobalSearchComponent;
  readonly queueBell: NotificationBellComponent;

  constructor(page: Page) {
    super(page, "DashboardPage");
    this.nav = new NavigationComponent(page);
    this.search = new GlobalSearchComponent(page);
    this.queueBell = new NotificationBellComponent(page);
  }

  async open(): Promise<void> {
    await this.goto("/");
    await expect(this.page.getByRole("heading", { name: "Inspection overview" })).toBeVisible();
  }

  async getDetailedTotalValue(label: string): Promise<number> {
    const row = this.page.locator("a.list-row").filter({ hasText: label }).first();
    await expect(row).toBeVisible();
    const raw = await row.locator(".value").textContent();
    return Number((raw ?? "").replace(/[^0-9-]/g, ""));
  }
}
