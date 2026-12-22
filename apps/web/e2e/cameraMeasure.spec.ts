import { expect, test } from "@playwright/test"
import { startAndOpenTestPage } from "./helpers.js"

// Measures whether camera permission changes the kinds of address Chromium
// offers (hidden .local names or real addresses). Logged, not asserted:
// the answer depends on the browser and the machine. Phones get measured
// in the phone test.

test.skip(({ browserName }) => browserName !== "chromium", "Fake camera is Chromium only")
test.use({
  permissions: ["camera"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
})

for (const cameraFirst of [false, true]) {
  test(`address kinds with the camera ${cameraFirst ? "on" : "off"}`, async ({ page }) => {
    await startAndOpenTestPage(page, cameraFirst)
    const kinds = await page.getByRole("article", { name: "Attempt 1" }).getByLabel("Addresses found here").textContent()
    console.log(`Chromium, camera ${cameraFirst ? "on" : "off"}: ${kinds}`)
    expect(kinds).not.toBe("none")
  })
}

test.describe("without camera permission", () => {
  test.use({ permissions: [] })
  test("address kinds with no camera permission", async ({ page }) => {
    await startAndOpenTestPage(page, false)
    const kinds = await page.getByRole("article", { name: "Attempt 1" }).getByLabel("Addresses found here").textContent()
    console.log(`Chromium, no camera permission: ${kinds}`)
    expect(kinds).not.toBe("none")
  })
})
