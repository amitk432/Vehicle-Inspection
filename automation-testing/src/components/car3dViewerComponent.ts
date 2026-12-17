import { expect, type Page } from "@playwright/test";
import { BaseComponent } from "../core/baseComponent";

export class Car3DViewerComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByTestId("car3d-viewer"), "Car3DViewerComponent");
  }

  async selectView(view: "iso" | "front" | "left" | "rear" | "right" | "top"): Promise<void> {
    await this.page.getByTestId(`car3d-view-${view}`).click();
  }

  async toggleSpin(): Promise<void> {
    await this.page.getByTestId("car3d-spin-btn").click();
  }

  async rotateWithKeyboard(): Promise<void> {
    const canvas = this.root.locator("canvas");
    await expect(canvas).toBeVisible();
    await canvas.focus();
    await this.page.keyboard.press("ArrowRight");
    await this.page.keyboard.press("ArrowRight");
    await this.page.keyboard.press("+");
  }

  async expectCanvasRendered(): Promise<{ width: number; height: number }> {
    const canvas = this.root.locator("canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(100);
    expect(box?.height ?? 0).toBeGreaterThan(100);
    return { width: box!.width, height: box!.height };
  }
}
