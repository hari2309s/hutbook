import { expect, test, type Page } from "@playwright/test"

const items = (page: Page) => page.getByRole("list", { name: "Items" }).getByRole("listitem")

async function add(page: Page, text: string) {
  await page.getByLabel("New item").fill(text)
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByRole("list", { name: "Items" })).toContainText(text)
}

test("add, tick, rename, reorder, archive and restore", async ({ page }) => {
  await page.goto("/#list")
  for (const t of ["Tent", "Stove", "Map"]) await add(page, t)
  await expect(items(page)).toHaveText([/Tent/, /Stove/, /Map/])

  await page.getByRole("checkbox", { name: "Stove" }).check()
  await expect(page.getByRole("checkbox", { name: "Stove" })).toBeChecked()

  // Rename, move and archive sit behind each row's "More" button.
  await page.getByRole("button", { name: "More for Tent" }).click()
  await page.getByRole("button", { name: "Rename Tent" }).click()
  await page.getByLabel("New name for Tent").fill("Two-person tent")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(items(page).first()).toContainText("Two-person tent")

  await page.getByRole("button", { name: "More for Map" }).click()
  await expect(page.getByRole("button", { name: "More for Map" })).toHaveAttribute("aria-expanded", "true")
  await page.getByRole("button", { name: "Move Map up" }).click()
  await expect(items(page)).toHaveText([/Two-person tent/, /Map/, /Stove/])

  await page.getByRole("button", { name: "Archive Map" }).click()
  await expect(items(page)).toHaveText([/Two-person tent/, /Stove/])

  await page.getByText("Archived (1)").click()
  await page.getByRole("button", { name: "Restore Map" }).click()
  await expect(items(page)).toHaveCount(3)
  await expect(page.getByRole("list", { name: "Items" })).toContainText("Map")
})
