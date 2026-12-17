import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";
import { NavigationComponent } from "../components/navigationComponent";
import { BatchProgressComponent, UploadComponent } from "../components/uploadComponent";

export class IntakePage extends BasePage {
  readonly routePattern = /\/intake/;
  readonly nav: NavigationComponent;
  readonly upload: UploadComponent;
  readonly progress: BatchProgressComponent;

  constructor(page: Page) {
    super(page, "IntakePage");
    this.nav = new NavigationComponent(page);
    this.upload = new UploadComponent(page);
    this.progress = new BatchProgressComponent(page);
  }

  async open(): Promise<void> {
    await this.goto("/intake");
    await expect(this.byTestId("intake-dropzone")).toBeVisible();
  }

  async uploadVehicleImages(filePaths: string[], batchLabel = ""): Promise<void> {
    await this.upload.setFiles(filePaths, batchLabel);
    await this.upload.startUpload();
    await this.progress.waitForUploadFinished();
  }
}
