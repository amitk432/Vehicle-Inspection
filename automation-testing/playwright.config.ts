import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { resolveBrowserProfile } from "./config/browser_config";
import { ALLURE_CATEGORIES, createStudioAllureListener } from "./reporting/allureIntegration";

const profile = resolveBrowserProfile();

function buildProject() {
  if (profile.browser === "chrome") {
    return {
      name: "chrome",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chrome",
        headless: profile.headless,
        viewport: profile.viewport,
        launchOptions: {
          args: ["--use-gl=angle", "--use-angle=swiftshader-webgl", "--enable-webgl", "--ignore-gpu-blocklist"],
        },
      },
    };
  }
  if (profile.browser === "firefox") {
    return { name: "firefox", use: { ...devices["Desktop Firefox"], headless: profile.headless, viewport: profile.viewport } };
  }
  if (profile.browser === "webkit") {
    return { name: "webkit", use: { ...devices["Desktop Safari"], headless: profile.headless, viewport: profile.viewport } };
  }
  return {
    name: "chromium",
    use: {
      ...devices["Desktop Chrome"],
      headless: profile.headless,
      viewport: profile.viewport,
      launchOptions: {
        args: ["--use-gl=angle", "--use-angle=swiftshader-webgl", "--enable-webgl", "--ignore-gpu-blocklist"],
      },
    },
  };
}

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: process.env.CI ? 120_000 : 60_000,
  expect: { timeout: process.env.CI ? 15_000 : 12_000 },
  outputDir: path.join(__dirname, "test-results"),
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "reports/playwright-html" }],
    ["json", { outputFile: "reports/playwright-results.json" }],
    ["junit", { outputFile: "reports/playwright-junit.xml" }],
    [
      "allure-playwright",
      {
        resultsDir: "reports/allure-results",
        categories: ALLURE_CATEGORIES,
        listeners: [createStudioAllureListener()],
      },
    ],
  ],
  use: {
    baseURL: process.env.BASE_URL ?? "http://127.0.0.1:3188",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [buildProject()],
});
