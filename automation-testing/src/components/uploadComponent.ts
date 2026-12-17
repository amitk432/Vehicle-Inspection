import { expect, type Page } from "@playwright/test";
import { BaseComponent } from "../core/baseComponent";

export class UploadComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.getByTestId("intake-dropzone"), "UploadComponent");
  }

  async setFiles(filePaths: string[], batchLabel = ""): Promise<void> {
    await this.page.getByTestId("intake-file-input").setInputFiles(filePaths);
    if (batchLabel) {
      await this.page.getByTestId("intake-batch-label").fill(batchLabel);
    }
  }

  async startUpload(): Promise<void> {
    const btn = this.page.getByTestId("intake-submit");
    await expect(btn).toBeEnabled();
    await btn.click();
  }
}

export class BatchProgressComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("section").filter({ hasText: /Recent batches|Uploading/i }).first(), "BatchProgressComponent");
  }

  async waitForUploadFinished(timeoutMs = 30_000): Promise<void> {
    await expect(this.page.locator(".toast")).toBeVisible({ timeout: timeoutMs });
  }
}
