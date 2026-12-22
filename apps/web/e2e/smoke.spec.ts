import { expect, test } from "@playwright/test"

test("the app opens", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Plan trips that still work with no signal" })).toBeVisible()
})
