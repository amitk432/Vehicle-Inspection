export interface BrowserProfile {
  browser: "chromium" | "chrome" | "firefox" | "webkit";
  headless: boolean;
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  reducedMotion: "reduce" | "no-preference";
}

export const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  tablet: { width: 768, height: 1024 },
  laptop: { width: 1024, height: 768 },
  desktop1280: { width: 1280, height: 800 },
  desktop1440: { width: 1440, height: 900 },
  desktop1920: { width: 1920, height: 1080 },
} as const;

export function resolveBrowserProfile(): BrowserProfile {
  const defaultBrowser = process.env.CI || process.env.TEST_ENV === "ci" ? "chromium" : "chrome";
  const raw = (process.env.BROWSER ?? defaultBrowser).toLowerCase();
  const browser: BrowserProfile["browser"] =
    raw === "firefox" || raw === "webkit" || raw === "chromium" || raw === "chrome" ? raw : "chromium";
  const headless = (process.env.HEADLESS ?? "true").toLowerCase() !== "false";
  return {
    browser,
    headless,
    viewport: VIEWPORTS.desktop1440,
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  };
}
