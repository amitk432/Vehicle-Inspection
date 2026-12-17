import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";
import { NavigationComponent } from "../components/navigationComponent";

export class InspectionReportPage extends BasePage {
  readonly routePattern = /\/cars\/[^/]+\/report\/\d+$/;
  readonly nav: NavigationComponent;

  constructor(page: Page) {
    super(page, "InspectionReportPage");
    this.nav = new NavigationComponent(page);
  }

  async openReport(carId: string, version: number): Promise<void> {
    await this.goto(`/cars/${carId}/report/${version}`);
    await expect(this.byTestId("report-outcome-chip")).toBeVisible();
  }

  async getOutcomeText(): Promise<string> {
    return (await this.byTestId("report-outcome-chip").innerText()).trim();
  }

  async getEvidenceRowsCount(): Promise<number> {
    return this.byTestId("report-evidence-table").locator("tbody tr").count();
  }
}
