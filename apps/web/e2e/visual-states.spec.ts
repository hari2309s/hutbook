import { expect, test, type Browser, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

// Screenshot checks for states the other visual specs don't reach: the
// climb's profile, check in's "Check that it went", and paid back on Money,
// which needs someone else on the trip. The safety net for moving their
// styles to Tailwind (docs/plans/tailwind.md). Two bookings has no picture:
// nothing in the app marks a stay booked yet, so only the demo shows it.

const NOW = new Date("2027-06-01T09:00:00+02:00")

type Theme = "light" | "dark"
type TripFile = { name: string; buffer: Buffer }

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await expect.soft(page).toHaveScreenshot(`${name}.png`, { fullPage: true, stylePath: join(import.meta.dirname, "visual.css") })
}

/** Set up as `name`: ids that count up, the clock stopped, files that download instead of a share sheet. */
async function setUp(page: Page, theme: Theme, name: string) {
  await page.clock.setFixedTime(NOW)
  await page.addInitScript(() => {
    let n = Number(sessionStorage.getItem("visual-uuid") ?? 0)
    crypto.randomUUID = (() => {
      n += 1
      sessionStorage.setItem("visual-uuid", String(n))
      return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
    }) as typeof crypto.randomUUID
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true })
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true })
  })
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" })
  await page.route("**/api/**", (r) => r.fulfill({ status: 404, body: "" }))
  await page.route("**/heights/**", (r) => r.abort())
  await page.goto("/name")
  await page.getByRole("textbox", { name: "Your name" }).fill(name)
  await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await page.getByRole("radio", { name: /^Not now/ }).check()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "No trips yet" })).toBeVisible()
}

/** A second phone, as like the first as the project's settings make it. */
async function otherPhone(browser: Browser, page: Page, theme: Theme, name: string): Promise<Page> {
  const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-GB", timezoneId: "Europe/Zurich", serviceWorkers: "block" })
  const other = await context.newPage()
  await setUp(other, theme, name)
  return other
}

/** Moves within the app, as a tap would. */
async function go(page: Page, path: string, ready?: string | RegExp) {
  await page.evaluate((p) => {
    history.pushState(null, "", p)
    dispatchEvent(new PopStateEvent("popstate"))
  }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
  if (ready) await expect(page.getByRole("main").getByText(ready).first()).toBeVisible()
}

async function newTrip(page: Page, name: string): Promise<string> {
  await go(page, "/new")
  await page.getByRole("textbox", { name: "Trip name" }).fill(name)
  await page.getByLabel("First day").fill("2027-07-01")
  await page.getByLabel("Last day").fill("2027-07-04")
  await page.getByRole("checkbox", { name: /Far from roads/ }).click()
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible()
  return new URL(page.url()).pathname.split("/")[2]!
}

async function sendTrip(page: Page, id: string): Promise<TripFile> {
  await go(page, `/invite/${id}`)
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Send the trip file" }).click()
  const file = await download
  return { name: file.suggestedFilename(), buffer: await readFile((await file.path())!) }
}

async function openTrip(page: Page, file: TripFile, label: string) {
  await go(page, "/")
  await page.getByRole("button", { name: label, exact: true }).setInputFiles({ ...file, mimeType: "application/octet-stream" })
}

for (const theme of ["light", "dark"] as const) {
  test(`the climb's profile, ${theme}`, async ({ page }) => {
    test.setTimeout(60_000)
    await setUp(page, theme, "Asha")
    const id = await newTrip(page, "Valley walk")
    // A track 6.2 km east, 400 m up and 100 m down, with its heights, as if a GPX file had been loaded.
    await page.evaluate(async (key) => {
      const points = Array.from({ length: 81 }, (_, i) => ({ lat: 46.05, lon: 10.01 + i * 0.001 }))
      const heights = points.map((_, i) => (i <= 60 ? 1000 + Math.round((i / 60) * 400) : 1400 - Math.round(((i - 60) / 20) * 100)))
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("hutbook-tracks", 1)
        req.onupgradeneeded = () => req.result.createObjectStore("tracks", { keyPath: "key" })
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("tracks", "readwrite")
        tx.objectStore("tracks").put({ key, file: "valley.gpx", loadedAt: "2027-05-31T18:00:00Z", points, heights, heightsAt: "2027-05-31T18:00:00Z", heightsSource: "Terrain Tiles" })
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      db.close()
    }, `${id}/2027-07-02`)
    await go(page, `/climb/${id}/2027-07-02`, "6.2 km, 400 m up")
    await expect(page.getByText("Not known: no saved map covers this track")).toBeVisible()
    await shot(page, `${theme}-climb-profile`)
  })

  test(`check in, handed over, ${theme}`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => undefined }, configurable: true })
    })
    await setUp(page, theme, "Asha")
    const id = await newTrip(page, "Haute Route")
    await go(page, `/checkin/${id}`, "Who should hear from you?")
    await page.getByRole("textbox", { name: "Their name" }).fill("Mum")
    await page.getByRole("button", { name: "Keep it" }).click()
    await page.getByRole("button", { name: "I’m OK, send it" }).click()
    await expect(page.getByText("The message was passed on. This app can’t see whether it was sent or arrived.")).toBeVisible()
    await shot(page, `${theme}-checkin-went`)
  })

  test(`money, paid back, ${theme}`, async ({ page, browser }) => {
    test.setTimeout(90_000)
    await setUp(page, theme, "Asha")
    const id = await newTrip(page, "Haute Route")
    // Ben joins by file, and his copy comes back, so he is on Asha's trip too.
    const ben = await otherPhone(browser, page, theme, "Ben")
    await openTrip(ben, await sendTrip(page, id), "I have an invite")
    await expect(ben.getByRole("heading", { level: 1, name: "Haute Route" })).toBeVisible()
    await openTrip(page, await sendTrip(ben, id), "Open a trip file")
    await expect(page.getByText(/Updated Haute Route/)).toBeVisible()
    await ben.context().close()

    await go(page, `/cost/${id}`, "Type how much it was.")
    await page.getByRole("textbox", { name: "What for" }).fill("Hut in Arolla")
    await page.getByRole("textbox", { name: "How much, in euros" }).fill("84.50")
    await page.getByRole("button", { name: "Add the cost" }).click()
    await expect(page.getByRole("heading", { level: 1, name: /Ben owes/ })).toBeVisible()
    await shot(page, `${theme}-money-owes`)
    await page.getByRole("button", { name: "Mark Ben as paid up" }).click()
    await page.getByRole("button", { name: "Yes, mark as paid" }).click()
    await expect(page.getByRole("heading", { name: "Paid back" })).toBeVisible()
    await shot(page, `${theme}-money-paid-back`)
  })
}
