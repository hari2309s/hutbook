import { expect, test, type Page, type Route } from "@playwright/test"
import { PbfWriter } from "pbf"
import { pmtilesFixture, tilesIn } from "../scripts/pmtiles-fixture.ts"
import { openSettings } from "./helpers.js"

// The climb's extras (design 35, D58): where the track crosses a stream on
// the map saved on this phone, a note at the crossing, and a walking time
// that says what it is. Every request is answered here: nothing reaches the
// internet. The track and its heights are put on the phone directly, as if
// a GPX file had been loaded and its heights read.

test.use({ serviceWorkers: "block" })

const VALLEY: [number, number, number, number] = [10.0, 46.0, 10.1, 46.1]
const Z = 14

const tileX = (lon: number) => ((lon + 180) / 360) * 2 ** Z
const tileY = (lat: number) => {
  const r = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z
}

const zz = (n: number) => (n << 1) ^ (n >> 31)

/** A vector tile with one `water` line from (x, 0) straight down to (x, 4096): a stream, as the map has them. */
function streamTile(x: number, name: string): Uint8Array {
  const pbf = new PbfWriter()
  pbf.writeMessage(
    3,
    (_: unknown, p: PbfWriter) => {
      p.writeVarintField(15, 2)
      p.writeStringField(1, "water")
      p.writeMessage(
        2,
        (_f: unknown, q: PbfWriter) => {
          q.writePackedVarint(2, [0, 0, 1, 1])
          q.writeVarintField(3, 2) // a line
          q.writePackedVarint(4, [9, zz(x), zz(0), 10, zz(0), zz(4096)])
        },
        null,
      )
      p.writeStringField(3, "kind")
      p.writeStringField(3, "name")
      p.writeMessage(4, (_v: unknown, q: PbfWriter) => q.writeStringField(1, "stream"), null)
      p.writeMessage(4, (_v: unknown, q: PbfWriter) => q.writeStringField(1, name), null)
      p.writeVarintField(5, 4096)
    },
    null,
  )
  return pbf.finish()
}

// The track runs east along 46.05° N; the stream runs north to south at 10.05° E.
const STREAM_LON = 10.05
const sx = tileX(STREAM_LON)
const sy = tileY(46.05)
/** The area file, padded past the 16 KiB a map reader asks for first, as a real one always is. */
function areaFile(): Uint8Array {
  const archive = pmtilesFixture({
    tiles: tilesIn(VALLEY, 0, Z).map((t) => (t.z === Z && t.x === Math.floor(sx) && t.y === Math.floor(sy) ? { ...t, data: streamTile(Math.round((sx - Math.floor(sx)) * 4096), "Test Brook") } : t)),
    bounds: VALLEY,
    name: "Test Valley",
  })
  const file = new Uint8Array(Math.max(archive.length, 64 * 1024))
  file.set(archive)
  return file
}
const AREA_FILE = areaFile()
const CATALOGUE = {
  areas: [{ id: "test-valley", name: "Test Valley", about: "A small test area", bounds: VALLEY, bytes: AREA_FILE.length, builtAt: "2026-12-01", source: "OpenStreetMap", file: "test-valley.pmtiles" }],
}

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

async function go(page: Page, path: string) {
  await page.evaluate((p) => {
    history.pushState(null, "", p)
    dispatchEvent(new PopStateEvent("popstate"))
  }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
}

test("the climb shows where the track crosses a stream on the saved map, and keeps a note there", async ({ page, context }) => {
  test.setTimeout(60_000)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await context.route(/^(?!http:\/\/localhost:\d+\/)/, (r) => r.abort())
  await context.route("**/api/**", (r) => r.fulfill({ status: 404, body: "" }))
  await context.route("**/heights/**", (r) => r.abort())
  await context.route("**/tiles/**", (r) => r.fulfill({ status: 404, body: "" }))
  await context.route("**/maps/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/maps/areas.json") return route.fulfill({ json: CATALOGUE })
    if (path === "/maps/test-valley.pmtiles") return serve(route, AREA_FILE)
    return route.fulfill({ status: 404, body: "" })
  })

  await page.goto("/name")
  await page.getByRole("textbox", { name: "Your name" }).fill("Asha")
  await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await page.getByRole("radio", { name: /^Not now/ }).check()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "No trips yet" })).toBeVisible()

  await go(page, "/new")
  await page.getByRole("textbox", { name: "Trip name" }).fill("Valley walk")
  await page.getByLabel("First day").fill("2027-07-01")
  await page.getByLabel("Last day").fill("2027-07-03")
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Valley walk" })).toBeVisible()
  const id = new URL(page.url()).pathname.split("/")[2]!

  // A track 6.2 km east, 400 m up and 100 m down, a point every 0.001°.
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
      tx.objectStore("tracks").put({ key, file: "valley.gpx", loadedAt: "2027-06-30T18:00:00Z", points, heights, heightsAt: "2027-06-30T18:00:00Z", heightsSource: "Terrain Tiles" })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  }, `${id}/2027-07-02`)

  // No saved map yet: the climb doesn't guess.
  await go(page, `/climb/${id}/2027-07-02`)
  await expect(page.getByText("6.2 km, 400 m up")).toBeVisible()
  await expect(page.getByText("Not known: no saved map covers this track")).toBeVisible()
  await expect(page.getByText(/^About 1 hour 50 minutes for the whole track, without stops$/)).toBeVisible()

  // Save the map that covers it.
  await openSettings(page)
  await page.getByRole("link", { name: /Offline maps/ }).click()
  await page.getByRole("button", { name: "Save another area" }).click()
  await page.getByRole("button", { name: /Test Valley/ }).click()
  await page.getByRole("button", { name: "Download", exact: true }).click()
  await expect(page.getByText(/^1 area saved/)).toBeVisible({ timeout: 20_000 })

  // Now the crossing is there, from the map, with where it came from.
  await go(page, `/climb/${id}/2027-07-02`)
  const row = page.locator(".climb-row", { hasText: "Stream crossing" })
  await expect(row).toContainText("Test Brook, at 3.1 km.")
  await expect(page.getByText(/^Rivers and streams from the map saved on this .+ \(OpenStreetMap, built /)).toContainText("doesn’t say whether there’s a bridge")

  // A note at the crossing stays with it, on this phone.
  await row.getByRole("button", { name: "Add a note" }).click()
  await page.getByRole("textbox", { name: "Note" }).fill("Cross early")
  await page.getByRole("button", { name: "Keep the note" }).click()
  await expect(row).toContainText("Your note: Cross early")
  await expect(page.getByText(/^Your notes stay on this .+ They aren’t part of the trip/)).toBeVisible()

  // And it is still there when the climb opens again.
  await go(page, `/trip/${id}`)
  await go(page, `/climb/${id}/2027-07-02`)
  await expect(page.locator(".climb-row", { hasText: "Stream crossing" })).toContainText("Your note: Cross early")
})
