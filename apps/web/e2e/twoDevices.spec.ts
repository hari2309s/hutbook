import { expect, test, type Browser, type Page } from "@playwright/test"
import { addItem, go } from "./helpers.js"

// Two separate browser contexts stand in for two phones. They share nothing:
// no storage, no server. The connection codes pass between them as text, as
// a person would copy and paste them (and later scan them as QR codes).
// This cannot prove real phones work; docs/PHONE-TEST.md covers that.

async function device(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  page.on("pageerror", (e) => console.log(`[page error] ${e.message}`))
  await page.goto("/#list")
  await expect(page.getByRole("textbox", { name: "New item" })).toBeVisible()
  return page
}


async function pair(a: Page, b: Page) {
  await go(a, "Sync")
  await go(b, "Sync")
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
    await go(page, "List")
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
  await go(b, "Sync")
  await b.getByRole("button", { name: "Join" }).click()
  await b.getByText("Can't scan? Paste the code").click()
  await b.getByRole("textbox", { name: "Code from the other device", exact: true }).fill("this is not a code")
  await b.getByRole("button", { name: "Make reply code" }).click()
  await expect(b.getByRole("alert").filter({ hasText: "damaged" })).toBeVisible()
})

test("starting shows a QR code that holds the connection code", async ({ browser }) => {
  const a = await device(browser)
  await go(a, "Sync")
  await a.getByRole("button", { name: "Start" }).click()
  const qr = a.getByRole("img", { name: "Your code as a QR code" })
  await expect(qr).toBeVisible({ timeout: 15_000 })
  const version = Number(await qr.getAttribute("data-qr-version"))
  expect(version).toBeGreaterThan(0)
  expect(version).toBeLessThanOrEqual(10)
})

test("a trip new to this phone can be watched as it arrives (design 06)", async ({ browser, browserName }) => {
  test.fixme(process.platform === "darwin", "WebRTC between headless browsers is blocked on macOS")
  test.fixme(browserName === "webkit" && process.platform === "linux", "Linux WebKit never links; iPhones need the phone test")
  const a = await device(browser)
  const b = await device(browser)

  // Only the first phone has the trip.
  await a.goto("/#new")
  await a.getByLabel("Trip name").fill("Berlin to Trieste")
  await a.getByLabel("First day").fill("2027-05-02")
  await a.getByLabel("Last day").fill("2027-05-09")
  await a.getByRole("button", { name: "Start planning" }).click()
  await expect(a).toHaveURL(/\/trip\//)

  await pair(a, b)

  // Linking shares no trips by itself (D36): the first phone gives this one.
  const arriving = b.getByRole("link", { name: /new to this (phone|tablet|computer)/ })
  await expect(arriving).toHaveCount(0)
  await a.getByRole("button", { name: "Give Berlin to Trieste" }).click()
  await expect(a.getByText("Given. It comes over while both stay open.")).toBeVisible()
  await expect(arriving).toBeVisible({ timeout: 30_000 })
  await arriving.click()
  await expect(b.getByRole("heading", { name: /Getting\s*your trip/ })).toBeVisible()
  await expect(b.getByText(/Ready to read, Sun 2 to Sun 9 May/)).toBeVisible({ timeout: 30_000 })
  await expect(b.getByRole("link", { name: "Open the trip now" })).toBeVisible()
})
