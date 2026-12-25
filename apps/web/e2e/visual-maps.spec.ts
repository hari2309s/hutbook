import { expect, test, type BrowserContext, type Locator, type Page, type Route } from "@playwright/test"
import { join } from "node:path"
import { pmtilesFixture, tilesIn } from "../scripts/pmtiles-fixture.ts"

// Screenshot checks for the maps and sync screens, beyond the ones in
// visual.spec.ts: offline maps with areas to pick and one saved, saving a
// trip's map, a trip with its saved map, Here in each state, the sync steps,
// the trip file, the sync test list and the sync test page. Light and dark,
// on a phone and a tablet lying down, with the same stabilising as
// visual.spec.ts. Run with a copy of playwright.visual.config.ts whose
// testMatch includes this file.
//
// Map canvases are covered: MapLibre can draw a pixel differently from run
// to run. Everything around them is checked.

/** A fixed "now", so dates, "in 30 days" and "today" never change. */
const NOW = new Date("2027-06-01T09:00:00+02:00")

type Theme = "light" | "dark"

/** The same page each time: no animations, no caret, fonts loaded. */
async function shot(page: Page, name: string, mask: Locator[] = []) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await expect.soft(page).toHaveScreenshot(`${name}.png`, {
    fullPage: true,
    stylePath: join(import.meta.dirname, "visual.css"),
    mask: [...mask, page.locator("canvas")],
  })
}

/**
 * The GPS and the camera, answered the same way every time. The position is
 * read from `window.__pos` when "Find me" is tapped, or refused when it is
 * "denied". The camera never opens, so the scanner shows its empty frame.
 */
async function fakeDevices(page: Page) {
  await page.addInitScript(() => {
    type Pos = { lat: number; lon: number; accuracy: number; at: number } | "denied" | undefined
    const w = window as unknown as { __pos: Pos }
    Geolocation.prototype.getCurrentPosition = function (ok, fail) {
      const p = w.__pos
      if (!p || p === "denied") {
        fail?.({ code: 1, message: "denied", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError)
        return
      }
      ok({ coords: { latitude: p.lat, longitude: p.lon, accuracy: p.accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: p.at } as GeolocationPosition)
    }
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => new Promise<MediaStream>(() => {})
  })
}

async function setPosition(page: Page, p: { lat: number; lon: number } | "denied") {
  // Found a quarter of an hour before "now", within 12 m.
  const at = NOW.getTime() - 15 * 60_000
  await page.evaluate((v) => ((window as unknown as { __pos: unknown }).__pos = v), p === "denied" ? p : { ...p, accuracy: 12, at })
}

async function start(page: Page, theme: Theme) {
  await page.clock.setFixedTime(NOW)
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" })
  await fakeDevices(page)
  await page.goto("/name")
  await page.getByRole("textbox", { name: "Your name" }).fill("Asha")
  await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await page.getByRole("radio", { name: /^Not now/ }).check()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "No trips yet" })).toBeVisible()
}

async function to(page: Page, path: string, heading: string | RegExp) {
  await page.evaluate((p) => {
    history.pushState(null, "", p)
    dispatchEvent(new PopStateEvent("popstate"))
  }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: heading })).toBeVisible()
}

/** A trip at Innsbruck, picked from the town list on this device. */
async function innsbruckTrip(page: Page): Promise<string> {
  await page.goto("/new")
  await page.getByRole("combobox", { name: "Where" }).fill("Innsbruck")
  await page.getByRole("option", { name: /^Innsbruck/ }).first().click()
  await page.getByLabel("First day").fill("2027-07-01")
  await page.getByLabel("Last day").fill("2027-07-03")
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Innsbruck" })).toBeVisible()
  return new URL(page.url()).pathname.split("/")[2]!
}

// ---------------------------------------------------------------- maps, answered here (as in mapDownloads.spec.ts)

const CHUNK = 4 * 1024 * 1024
const BYTES = 3 * CHUNK
const BUILD = "20261201.pmtiles"
const AROUND: [number, number, number, number] = [11.34, 47.22, 11.45, 47.3]
const VALLEY: [number, number, number, number] = [10.0, 46.0, 10.1, 46.1]
const INNSBRUCK = { lat: 47.2654, lon: 11.3928 }
const ZURICH = { lat: 47.3769, lon: 8.5417 }

function areaFile(): Uint8Array {
  const file = new Uint8Array(BYTES)
  file.set(pmtilesFixture({ bounds: VALLEY, name: "Test Valley" }))
  return file
}
const AREA = areaFile()
const TILES = pmtilesFixture({ tiles: tilesIn(AROUND, 0, 14), bounds: AROUND, name: "Basemap" })

const CATALOGUE = {
  areas: [
    { id: "test-valley", name: "Test Valley", about: "A small test area", bounds: VALLEY, bytes: BYTES, builtAt: "2026-12-01", source: "OpenStreetMap", file: "test-valley.pmtiles" },
    // Over 100 MB, so picking it asks about Wi-Fi first. Never downloaded.
    { id: "big-valley", name: "Big Valley", about: "A big test area", bounds: VALLEY, bytes: 150e6, builtAt: "2026-12-01", source: "OpenStreetMap", file: "big-valley.pmtiles" },
  ],
}

function serve(route: Route, bytes: Uint8Array) {
  const range = route.request().headers()["range"]
  const m = range ? /bytes=(\d+)-(\d*)/.exec(range) : null
  if (!m) return route.fulfill({ status: 200, body: Buffer.from(bytes), headers: { "content-type": "application/octet-stream", "accept-ranges": "bytes" } })
  const from = Number(m[1])
  const end = m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1
  return route.fulfill({
    status: 206,
    body: Buffer.from(bytes.subarray(from, end + 1)),
    headers: { "content-type": "application/octet-stream", "accept-ranges": "bytes", "content-range": `bytes ${from}-${end}/${bytes.length}` },
  })
}

async function routeMaps(context: BrowserContext) {
  const quietly = async (f: () => Promise<void> | void) => {
    try {
      await f()
    } catch {
      // The page stopped the request, or closed.
    }
  }
  await context.route(/^(?!http:\/\/localhost:\d+\/)/, (r) => quietly(() => r.abort()))
  await context.route("**/api/**", (r) => quietly(() => r.fulfill({ status: 404, body: "" })))
  await context.route("**/heights/**", (r) => quietly(() => r.abort()))
  await context.route("**/maps/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/maps/areas.json") return quietly(() => route.fulfill({ json: CATALOGUE }))
    if (path !== "/maps/test-valley.pmtiles") return quietly(() => route.fulfill({ status: 404, body: "" }))
    await quietly(() => serve(route, AREA))
  })
  await context.route("**/tiles/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/tiles/builds.json") return quietly(() => route.fulfill({ json: [{ key: BUILD }] }))
    if (path !== `/tiles/basemap/${BUILD}`) return quietly(() => route.fulfill({ status: 404, body: "" }))
    await quietly(() => serve(route, TILES))
  })
}

/** "Space left" is read from this computer, so it changes from run to run. */
const spaceLeft = (page: Page) => page.locator("dd").filter({ hasText: /GB|Unknown|…/ })

/** Waits until the map has drawn, so its squares have gone. */
async function mapDrawn(page: Page) {
  await expect(page.locator(".map-veil.drawn")).toHaveCount(1, { timeout: 20_000 })
}

for (const theme of ["light", "dark"] as const) {
  test(`offline maps, ${theme}`, async ({ page, context }) => {
    test.setTimeout(90_000)
    await routeMaps(context)
    await start(page, theme)
    await to(page, "/offline-maps", "Offline maps")
    await page.getByRole("button", { name: "Save another area" }).click()
    await expect(page.getByRole("button", { name: /Big Valley/ })).toBeVisible()
    await shot(page, `${theme}-maps-pick`)

    // Over 100 MB: Wi-Fi first (design 48).
    await page.getByRole("button", { name: /Big Valley/ }).click()
    await expect(page.getByRole("heading", { name: "Are you on Wi-Fi?" })).toBeVisible()
    await shot(page, `${theme}-maps-wifi`)

    await page.reload()
    await expect(page.getByRole("heading", { level: 1, name: "Offline maps" })).toBeVisible()
    await page.getByRole("button", { name: "Save another area" }).click()
    await page.getByRole("button", { name: /Test Valley/ }).click()
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible()
    await expect(spaceLeft(page)).toHaveCount(1)
    await shot(page, `${theme}-maps-download`, [spaceLeft(page)])

    await page.getByRole("button", { name: "Download", exact: true }).click()
    await expect(page.locator(".area-row").filter({ hasText: "Test Valley" }).first()).toContainText(/13 MB/, { timeout: 30_000 })
    await page.reload()
    await expect(page.getByRole("heading", { level: 1, name: "Offline maps" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Remove" })).toBeVisible()
    await shot(page, `${theme}-maps-saved`)
  })

  test(`a trip's map, ${theme}`, async ({ page, context }) => {
    test.setTimeout(120_000)
    await routeMaps(context)
    await start(page, theme)
    const trip = await innsbruckTrip(page)
    await expect(page.getByRole("link", { name: "Save the map for this trip" })).toBeVisible()
    await shot(page, `${theme}-trip-map-offer`)

    await page.getByRole("link", { name: "Save the map for this trip" }).click()
    await expect(page.getByRole("button", { name: /^Download about/ })).toBeVisible()
    await expect(spaceLeft(page)).toHaveCount(1)
    await shot(page, `${theme}-savemap-choose`, [spaceLeft(page)])

    await page.getByRole("button", { name: /^Download about/ }).click()
    await expect(page.getByRole("heading", { name: "Map is ready" })).toBeVisible({ timeout: 60_000 })
    await shot(page, `${theme}-savemap-ready`)

    await to(page, `/trip/${trip}`, "Innsbruck")
    await mapDrawn(page)
    await shot(page, `${theme}-trip-saved-map`)

    // Here, inside the saved map: drawn on it.
    await to(page, "/here", "Where you are")
    await setPosition(page, INNSBRUCK)
    await page.getByRole("button", { name: "Find me" }).click()
    await expect(page.getByText(/within 12 m/).first()).toBeVisible()
    await mapDrawn(page)
    await shot(page, `${theme}-here-saved-map`)
  })

  test(`here, ${theme}`, async ({ page, context }) => {
    await start(page, theme)
    await to(page, "/here", "Where you are")

    // Design 40: the phone won't share its position.
    await setPosition(page, "denied")
    await page.getByRole("button", { name: "Find me" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Location is off" })).toBeVisible()
    await shot(page, `${theme}-here-off`)

    // Found, with no saved map there and no internet: just the numbers.
    await context.setOffline(true)
    await setPosition(page, ZURICH)
    await page.getByRole("button", { name: "I’ve turned it on" }).click()
    await expect(page.getByText("47.3769° North")).toBeVisible()
    await shot(page, `${theme}-here-found`)
    await context.setOffline(false)
  })

  test(`sync steps, ${theme}`, async ({ page }) => {
    test.setTimeout(60_000)
    await start(page, theme)
    await to(page, "/sync", "No internet needed")

    // Design 30: what to check.
    await page.getByRole("button", { name: "It doesn’t work" }).click()
    await expect(page.getByRole("heading", { name: "Check these, then try again" })).toBeVisible()
    await shot(page, `${theme}-sync-help`)

    // Joining: the scanner, and the code to paste instead, opened.
    await page.getByRole("button", { name: "Try again" }).click()
    await page.getByRole("button", { name: "Join" }).click()
    await expect(page.getByLabel("Scanner")).toBeVisible()
    await page.getByText("Can't scan? Paste the code").click()
    await expect(page.getByRole("button", { name: "Make reply code" })).toBeVisible()
    await shot(page, `${theme}-sync-join`)

    // Started: the code as a QR code, and the code to copy, opened. The code
    // changes every time, so it is covered.
    await page.getByRole("button", { name: "Start over" }).click()
    await page.getByRole("button", { name: "Start" }).click()
    const qr = page.getByRole("img", { name: "Your code as a QR code" })
    await expect(qr).toBeVisible({ timeout: 15_000 })
    await page.getByText("Can't scan? Copy the code").click()
    await expect(page.getByRole("button", { name: "Copy", exact: true })).toBeVisible()
    await shot(page, `${theme}-sync-started`, [qr, page.getByRole("textbox", { name: "Your code" })])

    // The sync test page with that attempt. Its times, addresses, build and
    // report change from run to run, so they are covered.
    await to(page, "/test", "Sync test")
    const attempt = page.getByRole("article", { name: "Attempt 1" })
    await expect(attempt).toContainText("Code ready to show")
    await shot(page, `${theme}-test-page-attempt`, [attempt.locator(".step-time"), attempt.locator("dd"), page.getByLabel("Report"), page.locator(".meta")])

    await to(page, "/file", "Send a trip file")
    await shot(page, `${theme}-trip-file`)
  })

  test(`sync test pages, ${theme}`, async ({ page }) => {
    await start(page, theme)
    await to(page, "/list", "Sync test list")
    for (const text of ["Tent", "Stove", "Map"]) {
      await page.getByLabel("New item").fill(text)
      await page.getByRole("button", { name: "Add", exact: true }).click()
      await expect(page.getByRole("list", { name: "Items" })).toContainText(text)
    }
    await page.getByRole("checkbox", { name: "Stove" }).check()
    await page.getByRole("button", { name: "More for Map" }).click()
    await page.getByRole("button", { name: "Archive Map" }).click()
    await page.getByText("Archived (1)").click()
    await page.getByRole("button", { name: "More for Tent" }).click()
    await expect(page.getByRole("button", { name: "Rename Tent" })).toBeVisible()
    await expect(page.getByRole("status", { name: "Save status" })).toHaveText("")
    await shot(page, `${theme}-list`, [page.getByLabel("List version")])

    await page.getByRole("button", { name: "Rename Tent" }).click()
    await expect(page.getByLabel("New name for Tent")).toBeVisible()
    await shot(page, `${theme}-list-rename`, [page.getByLabel("List version")])

    await to(page, "/test", "Sync test")
    await expect(page.getByLabel("Same version")).toBeVisible()
    await shot(page, `${theme}-test-page`, [page.getByLabel("Report"), page.locator(".meta")])
  })
}
