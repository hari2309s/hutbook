import { expect, test, type Browser, type Page } from "@playwright/test"

// Two separate browser contexts stand in for two phones. They share nothing:
// no storage, no server. The connection codes pass between them as text, as
// a person would copy and paste them (and later scan them as QR codes).
// This cannot prove real phones work; docs/PHONE-TEST.md covers that.

async function device(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  page.on("pageerror", (e) => console.log(`[page error] ${e.message}`))
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Shared list" })).toBeVisible()
  return page
}

async function addItem(page: Page, text: string) {
  await page.getByLabel("New item").fill(text)
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByRole("list", { name: "Items" })).toContainText(text)
}

async function pair(a: Page, b: Page) {
  await a.getByRole("button", { name: "Start" }).click()
  await expect(a.getByRole("img", { name: "Your code as a QR code" })).toBeVisible({ timeout: 15_000 })
  await a.getByText("Can't scan? Copy the code").click()
  const offer = await a.getByRole("textbox", { name: "Your code", exact: true }).inputValue()
  expect(offer.length).toBeGreaterThan(40)

  await b.getByRole("button", { name: "Join" }).click()
  await b.getByText("Can't scan? Paste the code").click()
  await b.getByRole("textbox", { name: "Code from the other device", exact: true }).fill(offer)
  await b.getByRole("button", { name: "Make reply code" }).click()
  await expect(b.getByRole("img", { name: "Your reply code as a QR code" })).toBeVisible({ timeout: 15_000 })
  await b.getByText("Can't scan? Copy the code").click()
  const answer = await b.getByRole("textbox", { name: "Reply code to show", exact: true }).inputValue()

  await a.getByText("Can't scan? Paste the code").click()
  await a.getByRole("textbox", { name: "Reply code", exact: true }).fill(answer)
  await a.getByRole("button", { name: "Connect" }).click()

  for (const page of [a, b]) {
    await expect(page.getByRole("status", { name: "Sync status" })).toHaveText("Connected", { timeout: 30_000 })
  }
}

const version = (page: Page) => page.getByLabel("List version").textContent()

test("two devices sync a list by copying connection codes", async ({ browser, browserName }) => {
  // On the development Mac no WebRTC connection opens between two Playwright
  // browser contexts, not even with untouched browser descriptions, in
  // Chromium, Chrome or WebKit. UDP to the Mac's own address works from Node,
  // so the suspect is macOS Local Network privacy blocking the headless
  // browsers. It runs on Linux, in CI, where Chromium passes.
  test.fixme(process.platform === "darwin", "WebRTC between headless browsers is blocked on macOS")
  // Playwright's Linux WebKit (the GTK build, not Safari) never gets past
  // "Waiting for the other phone". It says nothing about iPhones either way;
  // docs/PHONE-TEST.md covers them.
  test.fixme(browserName === "webkit" && process.platform === "linux", "Linux WebKit never links; iPhones need the phone test")
  const a = await device(browser)
  const b = await device(browser)

  // Offline edits on both sides before they ever meet.
  await addItem(a, "Tent")
  await addItem(b, "Stove")
  expect(await version(a)).not.toBe(await version(b))

  await pair(a, b)

  for (const page of [a, b]) {
    const items = page.getByRole("list", { name: "Items" })
    await expect(items).toContainText("Tent")
    await expect(items).toContainText("Stove")
  }
  await expect.poll(() => version(b)).toBe(await version(a))

  // Live edits after connecting travel both ways.
  await addItem(b, "Map")
  await expect(a.getByRole("list", { name: "Items" })).toContainText("Map")
  await a.getByRole("checkbox", { name: "Map" }).check()
  await expect(b.getByRole("checkbox", { name: "Map" })).toBeChecked()
  await expect.poll(() => version(b)).toBe(await version(a))
})

test("a damaged code gives a clear error", async ({ browser }) => {
  const b = await device(browser)
  await b.getByRole("button", { name: "Join" }).click()
  await b.getByText("Can't scan? Paste the code").click()
  await b.getByRole("textbox", { name: "Code from the other device", exact: true }).fill("this is not a code")
  await b.getByRole("button", { name: "Make reply code" }).click()
  await expect(b.getByRole("alert").filter({ hasText: "damaged" })).toBeVisible()
})

test("starting shows a QR code that holds the connection code", async ({ browser }) => {
  const a = await device(browser)
  await a.getByRole("button", { name: "Start" }).click()
  const qr = a.getByRole("img", { name: "Your code as a QR code" })
  await expect(qr).toBeVisible({ timeout: 15_000 })
  const version = Number(await qr.getAttribute("data-qr-version"))
  expect(version).toBeGreaterThan(0)
  expect(version).toBeLessThanOrEqual(10)
})
