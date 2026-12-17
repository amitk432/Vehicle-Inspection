import { expect, type Page } from "@playwright/test";
import { BasePage } from "../core/basePage";
import { NavigationComponent } from "../components/navigationComponent";
import {
  ConnectorSettingsComponent,
  DatasetSettingsComponent,
  ModelSettingsComponent,
  NimSettingsComponent,
  ProfileSettingsComponent,
  UserManagementComponent,
} from "../components/settingsComponents";

export class SettingsPage extends BasePage {
  readonly routePattern = /\/settings(\?.*)?$/;
  readonly nav: NavigationComponent;
  readonly profile: ProfileSettingsComponent;
  readonly nim: NimSettingsComponent;
  readonly connectors: ConnectorSettingsComponent;
  readonly models: ModelSettingsComponent;
  readonly users: UserManagementComponent;
  readonly dataset: DatasetSettingsComponent;

  constructor(page: Page) {
    super(page, "SettingsPage");
    this.nav = new NavigationComponent(page);
    this.profile = new ProfileSettingsComponent(page);
    this.nim = new NimSettingsComponent(page);
    this.connectors = new ConnectorSettingsComponent(page);
    this.models = new ModelSettingsComponent(page);
    this.users = new UserManagementComponent(page);
    this.dataset = new DatasetSettingsComponent(page);
  }

  async openTab(tab: "profile" | "nim" | "connectors" | "models" | "users" | "data"): Promise<void> {
    await this.goto(`/settings?tab=${tab}`);
    await expect(this.byTestId(`settings-tab-${tab}`)).toHaveAttribute("aria-current", "page");
  }
}
