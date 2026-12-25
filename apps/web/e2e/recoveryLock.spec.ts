import { expect, test, type Browser, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { addItem } from "./helpers.js"

// D40: a recovery file locked with a passphrase, saved on one phone and
// brought back on another. Two browser contexts stand in for the phones.

// The share sheet can't be driven from a test: use the download fallback.
async function phone(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true })
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true })
  })
  await page.goto("/#list")
  await expect(page.getByRole("textbox", { name: "New item" })).toBeVisible()
  return page
}

async function saveRecoveryFile(page: Page, passphrase?: string): Promise<{ name: string; buffer: Buffer }> {
  await page.goto("/recovery")
  const lock = page.getByRole("switch", { name: /Lock it with a passphrase/ })
  await expect(lock).toBeChecked()
  if (passphrase) {
    await page.getByLabel("Passphrase", { exact: true }).fill(passphrase)
    await page.getByLabel("Type it again").fill(passphrase)
  } else {
    await lock.uncheck()
    await expect(page.getByText(/store it like a spare house key/)).toBeVisible()
  }
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Save the file" }).click()
  const file = await download
  return { name: file.suggestedFilename(), buffer: await readFile((await file.path())!) }
}

async function openOnRestore(page: Page, file: { name: string; buffer: Buffer }, { reopens = false } = {}) {
  await page.goto("/restore")
  // An unlocked file reopens the app as the phone that saved it. Wait for
  // that reload only now: going to /restore is itself a load.
  const reloaded = reopens ? page.waitForEvent("load") : undefined
  await page.getByLabel("My recovery file").setInputFiles({ ...file, mimeType: "application/octet-stream" })
  await reloaded
}

test("a locked recovery file opens on another phone only with its passphrase", async ({ browser }) => {
  const a = await phone(browser)
  await addItem(a, "Tent")
  const file = await saveRecoveryFile(a, "blue lake at noon")
  // No key or document left readable in the file.
  expect(file.buffer.toString("latin1")).not.toContain('"docs"')

  const b = await phone(browser)
  await openOnRestore(b, file)
  await expect(b.getByText("This file is locked.")).toBeVisible()

  await b.getByLabel("Passphrase", { exact: true }).fill("blue lake at night")
  await b.getByRole("button", { name: "Open my trips" }).click()
  await expect(b.getByRole("alert")).toContainText("That passphrase doesn’t open this file")

  await b.getByLabel("Passphrase", { exact: true }).fill("blue lake at noon")
  // The app reopens as the phone that saved the file: wait for that reload.
  const reloaded = b.waitForEvent("load")
  await b.getByRole("button", { name: "Open my trips" }).click()
  await reloaded
  await b.goto("/#list")
  await expect(b.getByRole("list", { name: "Items" })).toContainText("Tent")
})

test("a recovery file saved without a passphrase opens as before", async ({ browser }) => {
  const a = await phone(browser)
  await addItem(a, "Stove")
  const file = await saveRecoveryFile(a)

  const b = await phone(browser)
  await openOnRestore(b, file, { reopens: true })
  await b.goto("/#list")
  await expect(b.getByRole("list", { name: "Items" })).toContainText("Stove")
})

test("a passphrase typed differently twice is caught before any file is made", async ({ browser }) => {
  const a = await phone(browser)
  await a.goto("/recovery")
  await a.getByLabel("Passphrase", { exact: true }).fill("blue lake at noon")
  await a.getByLabel("Type it again").fill("blue lake at nooon")
  await a.getByRole("button", { name: "Save the file" }).click()
  await expect(a.getByRole("alert")).toContainText("The two don’t match")
})
