import { expect, type Page } from "@playwright/test";
import { AdminSetupPage } from "../pages/adminSetupPage";
import { CarInspectionPage } from "../pages/carInspectionPage";
import { DashboardPage } from "../pages/dashboardPage";
import { InspectionReportPage } from "../pages/inspectionReportPage";
import { IntakePage } from "../pages/intakePage";
import { LoginPage } from "../pages/loginPage";
import { SettingsPage } from "../pages/settingsPage";

/**
 * Reusable business-action workflows decoupled from raw page locators.
 */
export class InspectionWorkflows {
  constructor(private readonly page: Page) {}

  async createInitialAdmin(displayName: string, username: string, password: string): Promise<void> {
    const setup = new AdminSetupPage(this.page);
    await setup.open();
    await setup.createInitialAdmin(displayName, username, password);
    await expect(this.page).toHaveURL(/\/$/);
  }

  async login(username: string, password: string): Promise<void> {
    const login = new LoginPage(this.page);
    await login.open();
    await login.login(username, password);
    await expect(this.page).toHaveURL(/\/$/);
  }

  async logout(): Promise<void> {
    const dash = new DashboardPage(this.page);
    await dash.nav.signOut();
  }

  async uploadVehicleImages(filePaths: string[], batchLabel: string): Promise<void> {
    const intake = new IntakePage(this.page);
    await intake.open();
    await intake.uploadVehicleImages(filePaths, batchLabel);
  }

  async updateVehicleIdentity(
    carId: string,
    identity: { make: string; model: string; plate?: string; colour?: string; reason: string },
  ): Promise<void> {
    const inspect = new CarInspectionPage(this.page);
    await inspect.openCar(carId);
    await inspect.openIdentityModal();
    await inspect.identityEditor.saveIdentity(identity);
    await inspect.expectToast(/Identity saved/i);
  }

  async drawAndSaveManualFinding(
    carId: string,
    finding: { kind: string; severity: "minor" | "moderate" | "severe"; panel: string; note: string },
  ): Promise<void> {
    const inspect = new CarInspectionPage(this.page);
    await inspect.openCar(carId);
    await inspect.gallery.openFirstPhoto();
    await inspect.carousel.openAnnotator();
    await inspect.annotator.drawBoxByDrag(0.25, 0.42, 0.55, 0.68);
    await inspect.annotator.addManualFinding(finding);
    await inspect.expectToast(/Finding added|Saved/i);
  }

  async approveInspection(carId: string, coverageComplete: boolean, reason: string): Promise<void> {
    const inspect = new CarInspectionPage(this.page);
    await inspect.openCar(carId);
    await inspect.openApproveModal();
    await inspect.approvalModal.setCoverageComplete(coverageComplete);
    await inspect.approvalModal.approve(reason);
    await inspect.expectToast(/Report v\d+ approved/i);
  }

  async openReportVersion(carId: string, version: number): Promise<InspectionReportPage> {
    const report = new InspectionReportPage(this.page);
    await report.openReport(carId, version);
    return report;
  }

  async exportCocoDataset(): Promise<Record<string, unknown>> {
    const settings = new SettingsPage(this.page);
    await settings.openTab("data");
    return settings.dataset.exportCoco();
  }

  async configureWatchFolder(name: string, folderPath: string): Promise<void> {
    const settings = new SettingsPage(this.page);
    await settings.openTab("connectors");
    await settings.connectors.addWatchFolder(name, folderPath);
    await settings.expectToast(/Source added/i);
  }
}
