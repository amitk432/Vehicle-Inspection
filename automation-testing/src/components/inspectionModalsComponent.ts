import { expect, type Page } from "@playwright/test";
import { BaseComponent } from "../core/baseComponent";

export class ApprovalModalComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog", { name: /Approve inspection/i }), "ApprovalModalComponent");
  }

  async setCoverageComplete(complete: boolean): Promise<void> {
    const sw = this.page.getByTestId("approve-coverage-switch");
    const checked = (await sw.getAttribute("aria-checked")) === "true";
    if (checked !== complete) {
      await sw.click();
    }
    await expect(sw).toHaveAttribute("aria-checked", complete ? "true" : "false");
  }

  async approve(reason: string): Promise<void> {
    const reasonInput = this.root.locator("input[placeholder*='four corners'], input[type='text']").last();
    await reasonInput.fill(reason);
    const submit = this.page.getByTestId("approve-submit-btn");
    await expect(submit).toBeEnabled();
    await submit.click();
  }
}

export class MergeCarModalComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog", { name: /Merge another car/i }), "MergeCarModalComponent");
  }

  async mergeWith(otherCarId: string, reason: string): Promise<void> {
    await this.root.getByLabel("Car to merge in").selectOption(otherCarId);
    await this.root.locator("input[type='text']").last().fill(reason);
    await this.root.getByRole("button", { name: "Merge" }).click();
  }
}

export class NimScanModalComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog", { name: /NVIDIA NIM scan/i }), "NimScanModalComponent");
  }

  async startScan(): Promise<void> {
    await this.root.getByRole("button", { name: "Start scan" }).click();
  }
}

export class ConfirmationDialogComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByRole("dialog"), "ConfirmationDialogComponent");
  }

  async close(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await this.expectHidden();
  }
}
