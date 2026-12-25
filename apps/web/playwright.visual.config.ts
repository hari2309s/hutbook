import { defineConfig, devices } from "@playwright/test"

// Screenshot checks (e2e/visual.spec.ts), kept out of the normal e2e run.
// `pnpm --filter @hutbook/web test:visual` compares; `test:visual:update`
// makes new pictures after a change that is meant to look different.
//
// The pictures are made on macOS (their names end in -darwin). Fonts draw a
// little differently on Linux, so CI, which runs on Linux, doesn't run these.

// Not the e2e port, so both can run at once.
const port = 4327

/** The same browser, language, time zone and pixel density for every picture. */
const base = { ...devices["Desktop Chrome"], locale: "en-GB", timezoneId: "Europe/Zurich", deviceScaleFactor: 1 }

export default defineConfig({
  testDir: "./e2e",
  // The main screens, and one file per area (visual-trips.spec.ts...).
  testMatch: ["visual.spec.ts", "visual-*.spec.ts"],
  forbidOnly: !!process.env.CI,
  reporter: "list",
  expect: {
    toHaveScreenshot: { animations: "disabled", caret: "hide", scale: "css" },
  },
  // No service worker: its "Ready to open without internet" note comes and
  // goes at its own time.
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure", serviceWorkers: "block" },
  webServer: {
    command: `pnpm build && pnpm preview --port ${port} --strictPort --bypass-lock`,
    port,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    // The designs' phone (D31), and a tablet lying down.
    { name: "phone", use: { ...base, viewport: { width: 390, height: 844 } } },
    { name: "tablet", use: { ...base, viewport: { width: 1180, height: 820 } } },
  ],
})
