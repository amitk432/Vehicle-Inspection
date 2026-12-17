import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";
import { NavigationComponent } from "../components/navigationComponent";

export class ReviewPage extends BasePage {
  readonly routePattern = /\/review/;
  readonly nav: NavigationComponent;

  constructor(page: Page) {
    super(page, "ReviewPage");
    this.nav = new NavigationComponent(page);
  }

  async open(): Promise<void> {
    await this.goto("/review");
    await expect(this.byTestId("review-unassigned-panel")).toBeVisible();
  }

  async selectUnassignedByName(fileName: string): Promise<void> {
    const thumb = this.page.locator(".thumb").filter({ hasText: new RegExp(fileName, "i") }).first();
    await thumb.click();
  }

  async acceptFirstGroupSuggestion(): Promise<void> {
    const btn = this.page.getByRole("button", { name: "Accept group" }).first();
    await expect(btn).toBeEnabled();
    await btn.click();
    await this.expectToast(/Added \d+ photos/i);
  }

  async assignSelectedToNewCar(reason: string): Promise<void> {
    await this.byTestId("review-assign-selected").click();
    const dlg = this.page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    await dlg.getByLabel("Car").selectOption("new");
    await dlg.locator("input[type='text']").last().fill(reason);
    await dlg.getByRole("button", { name: "Assign", exact: true }).click();
  }
}
