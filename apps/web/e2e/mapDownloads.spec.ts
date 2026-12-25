import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test"
import { pmtilesFixture, tilesIn } from "../scripts/pmtiles-fixture.ts"
import { openSettings } from "./helpers.js"

// Map downloads that carry on across screens and say how they ended (D37,
// plan section 7, tests 1 to 8). Every map request is answered here with
// `route`: these tests never reach the internet. They test the app's own
// logic; real backgrounding, freezing, screen lock and mobile data need a
// real phone (docs/PHONE-TEST.md).

// A phone, so the line floats above the bottom menu. No service worker, so
// every request reaches the routes below.
test.use({ viewport: { width: 412, height: 860 }, serviceWorkers: "block" })

const CHUNK = 4 * 1024 * 1024
const BYTES = 3 * CHUNK
const BUILD = "20261201.pmtiles"
/** Around Innsbruck, the trip's place below. */
const AROUND: [number, number, number, number] = [11.34, 47.22, 11.45, 47.3]
/** The area file is somewhere else, so saving it doesn't change the trip's own map mid-test. */
const VALLEY: [number, number, number, number] = [10.0, 46.0, 10.1, 46.1]

/** An area file: a real archive at the start, so it reads as a map, padded to three whole pieces. */
function areaFile(): Uint8Array {
  const file = new Uint8Array(BYTES)
  file.set(pmtilesFixture({ bounds: VALLEY, name: "Test Valley" }))
  return file
}
const AREA = areaFile()
const TILES = pmtilesFixture({ tiles: tilesIn(AROUND, 0, 14), bounds: AROUND, name: "Basemap" })
/** An area file that does cover the trip's place, for test 9 only. */
const AROUND_FILE = pmtilesFixture({ bounds: AROUND, name: "Innsbruck Area" })

const CATALOGUE = {
  areas: [
    { id: "test-valley", name: "Test Valley", about: "A small test area", bounds: VALLEY, bytes: BYTES, builtAt: "2026-12-01", source: "OpenStreetMap", file: "test-valley.pmtiles" },
    { id: "innsbruck-area", name: "Innsbruck Area", about: "Around the trip's place", bounds: AROUND, bytes: AROUND_FILE.length, builtAt: "2026-12-01", source: "OpenStreetMap", file: "innsbruck-area.pmtiles" },
  ],
}

/** Answers a request for part of a file, as our storage does. */
function serve(route: Route, bytes: Uint8Array) {
  const range = route.request().headers()["range"]
  const m = range ? /bytes=(\d+)-(\d*)/.exec(range) : null
  if (!m) return route.fulfill({ status: 200, body: Buffer.from(bytes), headers: { "content-type": "application/octet-stream", "accept-ranges": "bytes" } })
  const start = Number(m[1])
  const end = m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1
  return route.fulfill({
    status: 206,
    body: Buffer.from(bytes.subarray(start, end + 1)),
    headers: { "content-type": "application/octet-stream", "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${bytes.length}` },
  })
}

/** Something the test opens by hand. */
function gate() {
  let open!: () => void
  const opened = new Promise<void>((r) => (open = r))
  return { opened, open }
}

type Maps = {
  /** Requests for the area file, with their Range header. */
  file: (string | undefined)[]
  /** Requests for the trip map's tiles. */
  tiles: number
  /** Area file requests wait for this. */
  fileGate: ReturnType<typeof gate>
  /** Tile requests wait for this. */
  tileGate: ReturnType<typeof gate>
  /** How each area file request is answered; default: in full. */
  answer?: (route: Route, n: number) => Promise<void> | void
  /** No internet: routes answer nothing, as the network wouldn't. */
  offline: boolean
}

/** Answers every map, tile and place request in the browser, and nothing goes past. */
async function routeMaps(context: BrowserContext, opts: { fileGated?: boolean; tilesGated?: boolean } = {}): Promise<Maps> {
  const maps: Maps = { file: [], tiles: 0, fileGate: gate(), tileGate: gate(), offline: false }
  if (!opts.fileGated) maps.fileGate.open()
  if (!opts.tilesGated) maps.tileGate.open()
  const quietly = async (f: () => Promise<void> | void) => {
    try {
      await f()
    } catch {
      // The page stopped the request, or closed: nothing to answer.
    }
  }
  // Nothing outside this app's own address.
  await context.route(/^(?!http:\/\/localhost:\d+\/)/, (r) => quietly(() => r.abort()))
  await context.route("**/api/**", (r) => quietly(() => r.fulfill({ status: 404, body: "" })))
  await context.route("**/heights/**", (r) => quietly(() => r.abort()))
  await context.route("**/maps/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/maps/areas.json") return quietly(() => route.fulfill({ json: CATALOGUE }))
    if (path === "/maps/innsbruck-area.pmtiles") {
      await maps.fileGate.opened
      return quietly(() => serve(route, AROUND_FILE))
    }
    if (path !== "/maps/test-valley.pmtiles") return quietly(() => route.fulfill({ status: 404, body: "" }))
    if (maps.offline) return quietly(() => route.abort("internetdisconnected"))
    const n = maps.file.push(route.request().headers()["range"])
    await maps.fileGate.opened
    await quietly(() => (maps.answer ? maps.answer(route, n) : serve(route, AREA)))
  })
  await context.route("**/tiles/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/tiles/builds.json") return quietly(() => route.fulfill({ json: [{ key: BUILD }] }))
    if (path !== `/tiles/basemap/${BUILD}`) return quietly(() => route.fulfill({ status: 404, body: "" }))
    maps.tiles++
    await maps.tileGate.opened
    await quietly(() => serve(route, TILES))
  })
  return maps
}

/** Moves with the bottom menu, as a person would: the page stays, and so do its downloads. */
async function menu(page: Page, place: "Trips" | "Here" | "Sync" | "Settings") {
  if (place === "Settings") return openSettings(page)
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: place, exact: true }).click()
}

/** Offline maps, the list fetched, an area picked (Test Valley unless named): its Download button showing. */
async function pickArea(page: Page, name = "Test Valley") {
  await menu(page, "Settings")
  await page.getByRole("link", { name: /Offline maps/ }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Offline maps" })).toBeVisible()
  await page.getByRole("button", { name: "Save another area" }).click()
  await page.getByRole("button", { name: new RegExp(name) }).click()
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible()
}

/**
 * A trip at Innsbruck, picked from the town list on this device. Also
 * leaves first run, where the notices never show.
 */
async function innsbruckTrip(page: Page, query = ""): Promise<string> {
  await page.goto(`/new${query}`)
  await page.getByRole("combobox", { name: "Where" }).fill("Innsbruck")
  await page.getByRole("option", { name: /^Innsbruck/ }).first().click()
  await page.getByLabel("First day").fill("2027-07-01")
  await page.getByLabel("Last day").fill("2027-07-03")
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Innsbruck" })).toBeVisible()
  return new URL(page.url()).pathname
}

const line = (page: Page, words: string | RegExp) => page.locator(".download-notices .download-line").filter({ hasText: words })
const ending = (page: Page) => page.locator(".download-endings[role=status]")

async function setVisibility(page: Page, state: "hidden" | "visible") {
  await page.evaluate((s) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s })
    Object.defineProperty(document, "hidden", { configurable: true, get: () => s === "hidden" })
    document.dispatchEvent(new Event("visibilitychange"))
  }, state)
}

test("1. an area file keeps saving across screens, and says so when it's saved, without moving focus", async ({ page, context }) => {
  const maps = await routeMaps(context, { fileGated: true })
  await innsbruckTrip(page)
  await pickArea(page)
  await page.getByRole("button", { name: "Download", exact: true }).click()
  // Its own screen already shows it all: no line here.
  await expect(line(page, /Saving Test Valley/)).toHaveCount(0)

  await menu(page, "Trips")
  await expect(line(page, "Saving Test Valley: 0 of 13 MB.")).toBeVisible()
  await page.getByRole("link", { name: /Innsbruck/ }).first().click()
  await expect(page.getByRole("heading", { level: 1, name: "Innsbruck" })).toBeVisible()
  await expect(line(page, /Saving Test Valley/)).toBeVisible()
  await expect(line(page, /Saving Test Valley/).getByRole("link", { name: "See it: the download for Test Valley" })).toBeVisible()

  // Focus stays where the person left it when the notice arrives.
  await menu(page, "Sync")
  await expect(line(page, /Saving Test Valley/)).toBeVisible()
  const focused = await page.evaluate(() => document.activeElement?.outerHTML)
  maps.fileGate.open()
  await expect(ending(page)).toContainText(/Test Valley is saved on this computer\. It opens without internet\./)
  await expect(line(page, /Saving Test Valley/)).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement?.outerHTML)).toBe(focused)
  expect(maps.file).toHaveLength(1)

  await ending(page).getByRole("button", { name: "OK" }).click()
  await expect(ending(page)).toHaveText("")
})

test("2. with no internet it waits, and carries on by itself when it's back", async ({ page, context }) => {
  const maps = await routeMaps(context)
  await innsbruckTrip(page)
  await pickArea(page)
  await context.setOffline(true)
  maps.offline = true
  await page.getByRole("button", { name: "Download", exact: true }).click()
  await expect(page.getByText("Test Valley waits for internet. It carries on by itself when you’re back online.").first()).toBeVisible()
  maps.offline = false
  await context.setOffline(false)
  await expect(page.locator(".area-row").filter({ hasText: "Test Valley" }).first()).toContainText(/13 MB, from/)
  expect(maps.file.length).toBeGreaterThanOrEqual(1)
})

test("3. a download stopped part-way carries on when the app opens again, from where it was", async ({ page, context }) => {
  const maps = await routeMaps(context, { fileGated: true })
  // The first answer ends after one piece, as a dropped connection would.
  maps.answer = (route, n) => (n === 1 ? route.fulfill({ status: 200, body: Buffer.from(AREA.subarray(0, CHUNK)) }) : serve(route, AREA))
  await innsbruckTrip(page)
  await pickArea(page)
  await page.getByRole("button", { name: "Download", exact: true }).click()
  // Away from Offline maps, so the ending isn't counted as seen there.
  await menu(page, "Trips")
  maps.fileGate.open()
  await expect(ending(page)).toContainText(/Test Valley stopped\./)

  await page.reload()
  await expect(ending(page)).toContainText(/Test Valley is saved on this computer/)
  expect(maps.file).toHaveLength(2)
  expect(maps.file[1]).toBe(`bytes=${CHUNK}-`)
})

test("4. two windows: only one downloads, the other says so, and takes over when the first closes", async ({ page, context }) => {
  const maps = await routeMaps(context)
  // The first window's download hangs; the second window's is answered.
  const hang = gate()
  maps.answer = async (route, n) => {
    if (n === 1) await hang.opened
    await serve(route, AREA)
  }
  await innsbruckTrip(page)
  await pickArea(page)
  await page.getByRole("button", { name: "Download", exact: true }).click()
  await expect.poll(() => maps.file.length).toBe(1)

  const second = await context.newPage()
  await second.goto("/")
  await expect(line(second, "Test Valley is saving in another window of Hutbook.")).toBeVisible()
  expect(maps.file).toHaveLength(1)

  await page.close()
  await expect(ending(second)).toContainText(/Test Valley is saved on this computer/)
  expect(maps.file).toHaveLength(2)
  hang.open()
})

test("5. hidden, it holds and says so; back in front, it carries on", async ({ page, context }) => {
  const maps = await routeMaps(context, { fileGated: true })
  await innsbruckTrip(page)
  await pickArea(page)
  await page.getByRole("button", { name: "Download", exact: true }).click()
  await menu(page, "Trips")
  await expect(line(page, /Saving Test Valley/)).toBeVisible()

  await setVisibility(page, "hidden")
  await expect(line(page, "Paused while Hutbook was in the background. Carrying on now.")).toBeVisible()
  maps.fileGate.open()
  await setVisibility(page, "visible")
  await expect(ending(page)).toContainText(/Test Valley is saved on this computer/)
  expect(maps.file).toHaveLength(2)
})

test("7. a trip map is checked on its own after you leave the screen, then says it's ready", async ({ page, context }) => {
  const maps = await routeMaps(context, { tilesGated: true })
  const trip = await innsbruckTrip(page)
  await page.getByRole("link", { name: "Save the map for this trip" }).click()
  await page.getByRole("button", { name: /^Download about/ }).click()
  await expect.poll(() => maps.tiles).toBeGreaterThan(0)

  // Leave while it saves: the line follows, and the check still runs.
  await menu(page, "Trips")
  await expect(line(page, /the map for Innsbruck/)).toBeVisible()
  maps.tileGate.open()
  await expect(ending(page)).toContainText("The map for Innsbruck is ready. Every part was checked on this computer.", { timeout: 30_000 })
  await ending(page).getByRole("link", { name: "Open it" }).click()
  await expect(page).toHaveURL(new RegExp(`${trip}$`))
  await expect(ending(page)).toHaveText("")
})

test("6. removing a trip map while it saves stops it, and it stays gone after a reload", async ({ page, context }) => {
  const maps = await routeMaps(context, { tilesGated: true })
  await innsbruckTrip(page)
  await page.getByRole("link", { name: "Save the map for this trip" }).click()
  await page.getByRole("button", { name: /^Download about/ }).click()
  await expect.poll(() => maps.tiles).toBeGreaterThan(0)
  await menu(page, "Settings")
  await page.getByRole("link", { name: /Offline maps/ }).click()
  const row = page.locator(".area-row").filter({ hasText: "Innsbruck" })
  await expect(row).toContainText(/Saving the map for Innsbruck|Getting ready/)
  await row.getByRole("button", { name: "Remove" }).click()
  await expect(row).toHaveCount(0)
  // Parts that arrive late write nothing back.
  maps.tileGate.open()
  await page.reload()
  await expect(page.getByRole("heading", { level: 1, name: "Offline maps" })).toBeVisible()
  await expect(page.getByText("No map areas saved.")).toBeVisible()
  await menu(page, "Trips")
  await expect(page.locator(".download-notices .frame-notice")).toHaveCount(0)
})

test("9. a saved map arriving on the open trip leaves focus on the same control", async ({ page, context }) => {
  const maps = await routeMaps(context, { fileGated: true })
  const trip = await innsbruckTrip(page)
  await pickArea(page, "Innsbruck Area")
  await page.getByRole("button", { name: "Download", exact: true }).click()
  await menu(page, "Trips")
  // The trip in the list, not the download's line, whose name says Innsbruck too.
  await page.locator(`main a[href="${trip}"]`).first().click()
  await expect(page.getByRole("heading", { level: 1, name: "Innsbruck" })).toBeVisible()
  // No map covers the trip yet: the world map and the offer to save one.
  await expect(page.locator(".map-offer")).toBeVisible()

  // A day square, marked, so a new copy of it drawn in its place wouldn't pass.
  const day = page.getByRole("group", { name: "Days of the trip" }).getByRole("button").nth(1)
  await day.focus()
  await page.evaluate(() => ((document.activeElement as HTMLElement).dataset.probe = "kept"))

  maps.fileGate.open()
  await expect(page.getByRole("group", { name: "Map of Innsbruck Area" })).toBeVisible()
  await expect(page.locator(".map-offer")).toHaveCount(0)
  await expect(day).toBeFocused()
  expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.probe)).toBe("kept")
})

test("8. another device slot doesn't see this one's download", async ({ page, context }) => {
  await routeMaps(context, { fileGated: true })
  await innsbruckTrip(page)
  await pickArea(page)
  await page.getByRole("button", { name: "Download", exact: true }).click()
  await menu(page, "Trips")
  await expect(line(page, /Saving Test Valley/)).toBeVisible()

  const b = await context.newPage()
  await innsbruckTrip(b, "?device=b")
  await menu(b, "Trips")
  await expect(b.getByRole("heading", { level: 1, name: "Your trips" })).toBeVisible()
  await expect(b.locator(".download-notices .frame-notice")).toHaveCount(0)
  await menu(b, "Settings")
  await b.getByRole("link", { name: /Offline maps/ }).click()
  await expect(b.getByText("No map areas saved.")).toBeVisible()
  await expect(b.getByText(/Test Valley/)).toHaveCount(0)
  // Device a is still saving.
  await expect(line(page, /Saving Test Valley/)).toBeVisible()
})
