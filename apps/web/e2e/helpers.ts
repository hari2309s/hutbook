import { expect, type Page } from "@playwright/test"

export type Place = "List" | "Sync" | "Trip file" | "Settings"

/** Each screen's headline (D31). */
const HEADLINES: Record<Place, string> = { List: "Sync test list", Sync: "No internet needed", "Trip file": "Send a trip file", Settings: "Your settings" }

/** Moves to a screen with the menu at the bottom, as a person would. */
export async function go(page: Page, place: Place) {
  if (place === "List") {
    // The sync test list is a test page, no longer in the menu (design: Here).
    await page.evaluate(() => (location.hash = "#list"))
  } else if (place === "Trip file") {
    // Not in the menu: it opens from the Sync screen.
    await go(page, "Sync")
    await page.getByRole("link", { name: "Send a trip file instead" }).click()
  } else if (place === "Settings") {
    await openSettings(page)
  } else {
    await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: place, exact: true }).click()
  }
  await expect(page.getByRole("heading", { level: 1, name: HEADLINES[place] })).toBeVisible()
}

/**
 * Opens Settings as a person would (D45): the button at the top right on a
 * phone, the side menu on a tablet lying down. A phone shows the button only
 * on the places in the bottom menu, so from any other screen it goes by Sync.
 */
export async function openSettings(page: Page) {
  const settings = page.getByRole("link", { name: "Settings", exact: true })
  if (!(await settings.isVisible())) {
    await page.getByRole("navigation", { name: "Main menu" }).filter({ visible: true }).getByRole("link", { name: "Sync", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1, name: "No internet needed" })).toBeVisible()
  }
  await settings.click()
}

/** Adds an item on the list screen and waits until it is written to storage. */
export async function addItem(page: Page, text: string) {
  await go(page, "List")
  await page.getByLabel("New item").fill(text)
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByRole("list", { name: "Items" })).toContainText(text)
  await expect(page.getByRole("status", { name: "Save status" })).toHaveText("")
}

export async function startAndOpenTestPage(page: Page, cameraFirst: boolean) {
  await page.goto("/#list")
  await expect(page.getByRole("textbox", { name: "New item" })).toBeVisible()
  await go(page, "Sync")
  if (cameraFirst) await page.getByRole("switch", { name: /Camera on while finding addresses/ }).check()
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page.getByRole("img", { name: "Your code as a QR code" })).toBeVisible({ timeout: 15_000 })
  await go(page, "Settings")
  await page.getByRole("link", { name: /Steps and a report/ }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Sync test" })).toBeVisible()
}
