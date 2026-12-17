import type { Page } from "@playwright/test";
import { BaseComponent } from "../core/baseComponent";

export class VehicleCardComponent extends BaseComponent {
  constructor(page: Page, carTitleOrPlate: string) {
    super(page, page.locator("a.tile").filter({ hasText: carTitleOrPlate }).first(), "VehicleCardComponent");
  }

  async open(): Promise<void> {
    await this.root.click();
  }
}

export class PhotoGalleryComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("#photos"), "PhotoGalleryComponent");
  }

  async filterByCamera(cameraLabelText: string): Promise<void> {
    await this.root.getByRole("button", { name: cameraLabelText, exact: true }).click();
  }

  async openFirstPhoto(): Promise<void> {
    await this.root.locator("button.thumb").first().click();
  }
}

export class PhotoCarouselComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog"), "PhotoCarouselComponent");
  }

  async nextPhoto(): Promise<void> {
    await this.root.getByRole("button", { name: "Next photo" }).click();
  }

  async prevPhoto(): Promise<void> {
    await this.root.getByRole("button", { name: "Previous photo" }).click();
  }

  async openAnnotator(): Promise<void> {
    await this.root.getByRole("button", { name: /Open to mark imperfections/i }).click();
  }

  async close(): Promise<void> {
    await this.page.keyboard.press("Escape");
  }
}
