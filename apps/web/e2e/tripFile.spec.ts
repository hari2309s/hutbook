import { expect, test, type Browser, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { addItem as add, go } from "./helpers.js"

// Two separate browser contexts stand in for two phones that can't connect.
// The trip file passes between them as a file, as AirDrop or a message would.

// The share sheet can't be driven from a test, and desktop WebKit offers it,
// so these tests switch sharing off and use the download fallback instead.
async function device(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true })
  })
  await page.goto("/#list")
  await expect(page.getByRole("textbox", { name: "New item" })).toBeVisible()
  return page
}

async function saveTripFile(page: Page): Promise<{ name: string; buffer: Buffer }> {
  await go(page, "Trip file")
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Save or share trip file" }).click()
  const file = await download
  return { name: file.suggestedFilename(), buffer: await readFile((await file.path())!) }
}

async function openTripFile(page: Page, file: { name: string; buffer: Buffer }) {
  await go(page, "Trip file")
  await page.getByLabel("Open a trip file").setInputFiles({ ...file, mimeType: "application/octet-stream" })
}

test("a trip file merges, and opening it twice changes nothing", async ({ browser }) => {
  const a = await device(browser)
  const b = await device(browser)
  await go(a, "Settings")
  await a.goto("/#name")
  await a.getByRole("textbox", { name: "Your name" }).fill("Asha")
  // A new test phone hasn't finished setup, so the button says Continue.
  await a.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await expect(a.getByRole("form", { name: "Your name" })).toBeHidden()
  await add(a, "Tent")
  await add(a, "Stove")
  await add(b, "Map")

  const file = await saveTripFile(a)
  expect(file.name).toMatch(/^hutbook-list-\d{8}-\d{4}\.hutbook$/)

  await openTripFile(b, file)
  await expect(b.getByRole("status", { name: "Trip file status" })).toContainText("from Asha: 2 new items")
  await go(b, "List")
  const items = b.getByRole("list", { name: "Items" })
  for (const t of ["Tent", "Stove", "Map"]) await expect(items).toContainText(t)
  const version = await b.getByLabel("List version").textContent()

  await openTripFile(b, file)
  await expect(b.getByRole("status", { name: "Trip file status" })).toContainText("Nothing new")
  await go(b, "List")
  await expect(b.getByLabel("List version")).toHaveText(version!)
})

test("a damaged trip file gives a clear error and changes nothing", async ({ browser }) => {
  const a = await device(browser)
  const b = await device(browser)
  await add(a, "Tent")
  await add(b, "Map")
  const file = await saveTripFile(a)
  const damaged = Buffer.from(file.buffer)
  damaged[damaged.length - 30]! ^= 0xff
  const version = await b.getByLabel("List version").textContent()

  await openTripFile(b, { name: file.name, buffer: damaged })
  await expect(b.getByRole("alert")).toContainText("damaged")
  await expect(b.getByRole("alert")).toContainText("Nothing was changed")
  await go(b, "List")
  await expect(b.getByLabel("List version")).toHaveText(version!)
  await expect(b.getByRole("list", { name: "Items" })).not.toContainText("Tent")
})
