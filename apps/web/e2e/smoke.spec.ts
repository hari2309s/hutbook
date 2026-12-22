import { expect, test } from "@playwright/test"

test("the app opens", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Plan trips that still work with no signal" })).toBeVisible()
  // The empty trips screen it passes through on the way must be gone, not
  // stuck half faded over a blank page.
  await expect(page.getByRole("heading", { name: "No trips yet" })).toHaveCount(0)
})
