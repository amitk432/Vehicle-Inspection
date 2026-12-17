import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";
import {
  FindingReviewerComponent,
  ImageAnnotatorComponent,
  VehicleIdentityEditorComponent,
} from "../components/annotationComponent";
import { Car3DViewerComponent } from "../components/car3dViewerComponent";
import {
  ApprovalModalComponent,
  MergeCarModalComponent,
  NimScanModalComponent,
} from "../components/inspectionModalsComponent";
import { NavigationComponent } from "../components/navigationComponent";
import { PhotoCarouselComponent, PhotoGalleryComponent } from "../components/vehicleGalleryComponent";

export class CarInspectionPage extends BasePage {
  readonly routePattern = /\/cars\/[^/]+$/;
  readonly nav: NavigationComponent;
  readonly car3d: Car3DViewerComponent;
  readonly gallery: PhotoGalleryComponent;
  readonly carousel: PhotoCarouselComponent;
  readonly annotator: ImageAnnotatorComponent;
  readonly reviewer: FindingReviewerComponent;
  readonly identityEditor: VehicleIdentityEditorComponent;
  readonly approvalModal: ApprovalModalComponent;
  readonly mergeModal: MergeCarModalComponent;
  readonly nimModal: NimScanModalComponent;

  constructor(page: Page) {
    super(page, "CarInspectionPage");
    this.nav = new NavigationComponent(page);
    this.car3d = new Car3DViewerComponent(page);
    this.gallery = new PhotoGalleryComponent(page);
    this.carousel = new PhotoCarouselComponent(page);
    this.annotator = new ImageAnnotatorComponent(page);
    this.reviewer = new FindingReviewerComponent(page);
    this.identityEditor = new VehicleIdentityEditorComponent(page);
    this.approvalModal = new ApprovalModalComponent(page);
    this.mergeModal = new MergeCarModalComponent(page);
    this.nimModal = new NimScanModalComponent(page);
  }

  async openCar(carId: string): Promise<void> {
    await this.goto(`/cars/${carId}`);
    await expect(this.byTestId("car-approve-btn")).toBeVisible();
  }

  async openIdentityModal(): Promise<void> {
    await this.byTestId("car-edit-identity-btn").click();
    await this.identityEditor.expectVisible();
  }

  async selectBodyType(bodyType: "suv" | "sedan" | "hatchback" | "mpv" | "pickup" | "coupe"): Promise<void> {
    await this.byTestId(`car-body-type-${bodyType}`).click();
    await this.expectToast(/Body type updated/i);
  }

  async triggerLocalDamageScan(): Promise<void> {
    await this.byTestId("car-local-scan-btn").click();
    await this.expectToast(/Local damage scan started/i);
  }

  async openNimModal(): Promise<void> {
    await this.byTestId("car-nim-scan-btn").click();
    await this.nimModal.expectVisible();
  }

  async triggerAiCheck(): Promise<void> {
    await this.byTestId("car-ai-check-btn").click();
    await this.expectToast(/AI check started/i);
  }

  async openProposalsReview(): Promise<void> {
    await this.byTestId("car-review-proposals-btn").click();
    await this.reviewer.expectVisible();
  }

  async openApproveModal(): Promise<void> {
    await this.byTestId("car-approve-btn").click();
    await this.approvalModal.expectVisible();
  }

  async openReportVersion(version: number): Promise<void> {
    await this.byTestId("car-reports-list").getByRole("link", { name: new RegExp(`v${version}`) }).click();
    await expect(this.page).toHaveURL(new RegExp(`/report/${version}$`));
  }
}
