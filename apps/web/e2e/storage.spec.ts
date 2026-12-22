import { expect, test, type Page } from "@playwright/test"

const deviceId = async (page: Page) => (await page.getByText(/^This device: /).textContent())?.replace("This device: ", "")

async function add(page: Page, text: string) {
  await page.getByLabel("New item").fill(text)
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByRole("list", { name: "Items" })).toContainText(text)
  await expect(page.getByRole("status", { name: "Save status" })).toHaveText("")
}

test("the list, the device key and the name survive a reload", async ({ page }) => {
  await page.goto("/")
  await add(page, "Tent")
  await page.getByLabel("Your name", { exact: true }).fill("Asha")
  await page.getByRole("button", { name: "Save name" }).click()
  await expect(page.getByRole("status", { name: "Name status" })).toHaveText("Saved on this phone")
  await expect(page.getByLabel("People on this list")).toContainText("Asha (you)")
  const before = await deviceId(page)
  expect(before).toMatch(/^[0-9a-f]{8}$/)

  await page.reload()
  await expect(page.getByRole("list", { name: "Items" })).toContainText("Tent")
  await expect(page.getByLabel("Your name", { exact: true })).toHaveValue("Asha")
  expect(await deviceId(page)).toBe(before)
})

test("a device slot is a separate device in the same browser", async ({ page }) => {
  await page.goto("/")
  await add(page, "Only on the main device")
  const main = await deviceId(page)

  await page.goto("/?device=b")
  await expect(page.getByRole("heading", { name: "Shared list" })).toBeVisible()
  await expect(page.getByRole("list", { name: "Items" })).not.toContainText("Only on the main device")
  expect(await deviceId(page)).not.toBe(main)
})
