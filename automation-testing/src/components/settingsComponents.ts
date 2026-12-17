import { expect, type Page } from "@playwright/test";
import { BaseComponent } from "../core/baseComponent";

export class ProfileSettingsComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("section").filter({ hasText: "Profile" }).first(), "ProfileSettingsComponent");
  }

  async setThemeAndSave(displayName: string, theme: "system" | "dark" | "light"): Promise<void> {
    await this.root.getByLabel("Display name").fill(displayName);
    await this.root.getByRole("radio", { name: new RegExp(`^${theme}$`, "i") }).click();
    await this.root.getByRole("button", { name: "Save profile" }).click();
  }
}

export class NimSettingsComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("section").filter({ hasText: "NVIDIA NIM API key" }).first(), "NimSettingsComponent");
  }

  async saveKey(apiKey: string): Promise<void> {
    await this.page.getByTestId("nim-api-key-input").fill(apiKey);
    const btn = this.page.getByTestId("nim-save-key-btn");
    await expect(btn).toBeEnabled();
    await btn.click();
  }

  async testConnection(): Promise<void> {
    await this.page.getByTestId("nim-test-btn").click();
  }

  async removeKey(): Promise<void> {
    await this.page.getByTestId("nim-remove-btn").click();
  }
}

export class ConnectorSettingsComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("section").filter({ hasText: "Live sources" }).first(), "ConnectorSettingsComponent");
  }

  async addWatchFolder(name: string, folderPath: string): Promise<void> {
    await this.page.getByTestId("connector-name-input").fill(name);
    await this.page.getByTestId("connector-path-input").fill(folderPath);
    await this.page.getByTestId("connector-add-btn").click();
  }

  async scanNow(): Promise<void> {
    await this.root.getByRole("button", { name: "Scan now" }).first().click();
  }
}

export class ModelSettingsComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("section").filter({ hasText: "Installed models" }).first(), "ModelSettingsComponent");
  }
}

export class UserManagementComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("section").filter({ hasText: "Users & roles" }).first(), "UserManagementComponent");
  }

  async createUser(username: string, displayName: string, role: string, password: string): Promise<void> {
    await this.page.getByTestId("user-username-input").fill(username);
    await this.page.getByTestId("user-display-input").fill(displayName);
    await this.page.getByTestId("user-role-select").selectOption(role);
    await this.page.getByTestId("user-password-input").fill(password);
    await this.page.getByTestId("user-add-btn").click();
  }
}

export class DatasetSettingsComponent extends BaseComponent {
  constructor(page: Page) {
    super(page, page.locator("section").filter({ hasText: "Training data" }).first(), "DatasetSettingsComponent");
  }

  async exportCoco(): Promise<Record<string, unknown>> {
    const respPromise = this.page.waitForResponse(
      (r) => r.url().includes("/api/datasets/findings") && r.request().method() === "GET",
    );
    await this.page.getByTestId("export-coco-btn").click();
    const resp = await respPromise;
    const bodyText = await resp.text();
    expect(resp.status(), `COCO export failed: ${bodyText}`).toBe(200);
    return JSON.parse(bodyText) as Record<string, unknown>;
  }
}
