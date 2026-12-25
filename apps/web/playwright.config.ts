import { defineConfig, devices } from "@playwright/test"

// Not the usual preview port, so a preview started by hand is never mistaken
// for this build.
const port = 4317

export default defineConfig({
  testDir: "./e2e",
  // The screenshot checks have their own config: playwright.visual.config.ts.
  testIgnore: ["visual.spec.ts", "visual-*.spec.ts"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  webServer: {
    command: `pnpm build && pnpm preview --port ${port} --strictPort --bypass-lock`,
    port,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
})
