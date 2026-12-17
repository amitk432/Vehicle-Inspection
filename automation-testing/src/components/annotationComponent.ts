import { expect, type Page } from "@playwright/test";
import { BaseComponent } from "../core/baseComponent";

export class VehicleIdentityEditorComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog", { name: /Edit vehicle identity/i }), "VehicleIdentityEditorComponent");
  }

  async saveIdentity(opts: {
    make?: string;
    model?: string;
    plate?: string;
    colour?: string;
    reason: string;
  }): Promise<void> {
    if (opts.make !== undefined) await this.root.getByLabel("Make").fill(opts.make);
    if (opts.model !== undefined) await this.root.getByLabel("Model").fill(opts.model);
    if (opts.plate !== undefined) await this.root.getByLabel(/Plate/i).fill(opts.plate);
    if (opts.colour !== undefined) await this.root.getByLabel("Paint").selectOption(opts.colour);
    await this.root.locator("input[placeholder*='Badge visible'], textarea, input").last().fill(opts.reason);
    const btn = this.root.getByRole("button", { name: "Save identity" });
    await expect(btn).toBeEnabled();
    await btn.click();
  }
}

export class ImageAnnotatorComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog"), "ImageAnnotatorComponent");
  }

  async drawBoxByDrag(relX1 = 0.2, relY1 = 0.4, relX2 = 0.45, relY2 = 0.65): Promise<void> {
    const svg = this.page.getByTestId("annotator-svg");
    await expect(svg).toBeVisible();
    const box = await svg.boundingBox();
    if (!box) throw new Error("Annotator SVG has no bounding box");
    await this.page.mouse.move(box.x + box.width * relX1, box.y + box.height * relY1);
    await this.page.mouse.down();
    await this.page.mouse.move(box.x + box.width * relX2, box.y + box.height * relY2, { steps: 6 });
    await this.page.mouse.up();
  }

  async setCoordinates(coords: [number, number, number, number]): Promise<void> {
    const labels = ["x1", "y1", "x2", "y2"];
    for (let i = 0; i < 4; i++) {
      await this.root.getByLabel(labels[i], { exact: true }).fill(String(coords[i]));
    }
  }

  async addManualFinding(opts: {
    kind: string;
    severity: "minor" | "moderate" | "severe";
    panel: string;
    note: string;
  }): Promise<void> {
    await this.root.getByLabel("Type").selectOption(opts.kind);
    await this.root.getByRole("radio", { name: new RegExp(opts.severity, "i") }).click();
    await this.root.getByLabel("Panel").selectOption(opts.panel);
    await this.root.getByLabel("Note").fill(opts.note);
    await this.page.getByTestId("annotator-add-finding-btn").click();
  }
}

export class FindingReviewerComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog"), "FindingReviewerComponent");
  }

  async confirm(): Promise<void> {
    await this.page.getByTestId("finding-confirm-btn").click();
  }

  async reject(): Promise<void> {
    await this.page.getByTestId("finding-reject-btn").click();
  }

  async next(): Promise<void> {
    await this.page.getByTestId("finding-next-btn").click();
  }

  async prev(): Promise<void> {
    await this.page.getByTestId("finding-prev-btn").click();
  }

  async close(): Promise<void> {
    await this.page.keyboard.press("Escape");
  }
}
