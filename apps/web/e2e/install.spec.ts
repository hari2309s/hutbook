import { expect, test } from "@playwright/test"
import { go } from "./helpers.js"

test("Settings leads to install steps for either phone", async ({ page }) => {
  await page.goto("/#list")
  await go(page, "Settings")
  await page.getByRole("link", { name: /On the home screen/ }).click()
  await expect(page.getByRole("heading", { name: "Put it on your home screen" })).toBeVisible()

  await page.getByRole("button", { name: "Android" }).click()
  await expect(page.getByRole("button", { name: "Android" })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("list", { name: "Steps" })).toContainText("Open the browser menu")
  await page.getByRole("button", { name: "iPhone" }).click()
  await expect(page.getByRole("list", { name: "Steps" })).toContainText("Open the Share menu")

  // Nothing claims it worked; Settings still says what is true.
  await page.getByRole("button", { name: "I’ve done this" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()
  await expect(page.getByRole("link", { name: /On the home screen/ })).toContainText("Not yet")
})
