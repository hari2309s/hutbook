import { expect, type Page } from "@playwright/test"

export async function startAndOpenTestPage(page: Page, cameraFirst: boolean) {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Shared list" })).toBeVisible()
  if (cameraFirst) await page.getByLabel(/Camera on while finding addresses/).check()
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page.getByRole("img", { name: "Your code as a QR code" })).toBeVisible({ timeout: 15_000 })
  await page.getByRole("link", { name: "Test page" }).click()
  await expect(page.getByRole("heading", { name: "Sync test" })).toBeVisible()
}
