import { expect, test, type Page } from "@playwright/test"
import { addItem as add, go } from "./helpers.js"

async function deviceId(page: Page) {
  await go(page, "Settings")
  return page.getByLabel("Device ID").textContent()
}

test("the list, the device key and the name survive a reload", async ({ page }) => {
  await page.goto("/#list")
  await add(page, "Tent")
  await go(page, "Settings")
  await page.goto("/#name")
  await page.getByRole("textbox", { name: "Your name" }).fill("Asha")
  // A new test phone hasn't finished setup, so the button says Continue.
  await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await expect(page.getByRole("form", { name: "Your name" })).toBeHidden()
  await go(page, "List")
  await expect(page.getByLabel("People on this list")).toContainText("Asha (you)")
  const before = await deviceId(page)
  expect(before).toMatch(/^[0-9a-f]{8}$/)

  await page.reload()
  await go(page, "List")
  await expect(page.getByRole("list", { name: "Items" })).toContainText("Tent")
  await go(page, "Settings")
  await expect(page.getByRole("link", { name: /^Asha/ })).toBeVisible()
  expect(await deviceId(page)).toBe(before)
})

test("a device slot is a separate device in the same browser", async ({ page }) => {
  await page.goto("/#list")
  await add(page, "Only on the main device")
  const main = await deviceId(page)

  await page.goto("/?device=b#list")
  await expect(page.getByRole("textbox", { name: "New item" })).toBeVisible()
  await go(page, "List")
  await expect(page.getByRole("list", { name: "Items" })).not.toContainText("Only on the main device")
  expect(await deviceId(page)).not.toBe(main)
})
