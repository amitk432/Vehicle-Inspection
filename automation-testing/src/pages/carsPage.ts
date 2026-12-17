import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";
import { NavigationComponent } from "../components/navigationComponent";
import { VehicleCardComponent } from "../components/vehicleGalleryComponent";

export class CarsPage extends BasePage {
  readonly routePattern = /\/cars(\?.*)?$/;
  readonly nav: NavigationComponent;

  constructor(page: Page) {
    super(page, "CarsPage");
    this.nav = new NavigationComponent(page);
  }

  async open(): Promise<void> {
    await this.goto("/cars");
    await expect(this.byTestId("cars-search-input")).toBeVisible();
  }

  async searchVehicle(query: string): Promise<void> {
    await this.byTestId("cars-search-input").fill(query);
  }

  async filterByStatus(status: "" | "pending_review" | "amended" | "approved"): Promise<void> {
    await this.byTestId(`cars-filter-${status || "all"}`).click();
  }

  vehicleCard(titleOrPlate: string): VehicleCardComponent {
    return new VehicleCardComponent(this.page, titleOrPlate);
  }
}
