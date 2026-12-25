import { expect, test, type BrowserContext, type Locator, type Page, type Route } from "@playwright/test"
import { join } from "node:path"
import { pmtilesFixture } from "../scripts/pmtiles-fixture.ts"

// Screenshot checks for the app frame and the account and setup screens, the
// ones e2e/visual.spec.ts doesn't show: first run, the lock screen, Install,
// deleting everything, the account screens and the map download notices.
// Light and dark, at phone and tablet width. They guard the move from
// styles.css to Tailwind (docs/plans/tailwind.md), like visual.spec.ts, and
// run with its config. Not part of the normal e2e run.
//
// The account screens show only in a build with an account key
// (VITE_SUPABASE_ANON_KEY): without one, that test skips itself.

/** A fixed "now", so dates, "in 30 days" and "today" never change. */
const NOW = new Date("2027-06-01T09:00:00+02:00")

type Theme = "light" | "dark"

/** The same page each time: no animations, no caret, fonts loaded. */
async function shot(page: Page, name: string, mask: Locator[] = []) {
  await page.evaluate(() => document.fonts.ready)
  // Let a screen that has just changed settle (motion is reduced, not off).
  await page.waitForTimeout(300)
  await expect.soft(page).toHaveScreenshot(`${name}.png`, {
    fullPage: true,
    // The whole page, so a change below the fold shows too, without the
    // bottom menu (see visual.css).
    stylePath: join(import.meta.dirname, "visual.css"),
    mask,
  })
}

/** One part of the page, such as the floating notices. */
async function part(page: Page, el: Locator, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await expect.soft(el).toHaveScreenshot(`${name}.png`)
}

async function begin(page: Page, theme: Theme) {
  await page.clock.setFixedTime(NOW)
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" })
}

/** Setup: a name, then "skip for now" on the way back in. */
async function start(page: Page, theme: Theme) {
  await begin(page, theme)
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

const WELCOME = "Plan trips that still work with no signal"

for (const theme of ["light", "dark"] as const) {
  test(`first run and settings, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    await begin(page, theme)
    // Design 01, on a phone with no trips yet.
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1, name: WELCOME })).toBeVisible()
    await shot(page, `${theme}-welcome`)

    await page.getByRole("button", { name: "I’m on another phone already" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Get your trips back" })).toBeVisible()
    await shot(page, `${theme}-restore`)

    await page.goto("/name")
    await page.getByRole("textbox", { name: "Your name" }).fill("Asha")
    // The lock switch shows once the browser has said whether it can lock.
    await expect(page.getByRole("switch", { name: /Lock the app/ })).toBeVisible()
    await shot(page, `${theme}-name`)

    await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
    await expect(page.getByRole("radio", { name: /^Save a recovery file/ })).toBeChecked()
    await shot(page, `${theme}-recovery`)
    await page.getByRole("radio", { name: /^Not now/ }).check()
    await expect(page.getByText(/^Until you do this/)).toBeVisible()
    await shot(page, `${theme}-recovery-later`)
    await page.getByRole("button", { name: "Skip for now" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "No trips yet" })).toBeVisible()

    await to(page, "/install", "Put it on your home screen")
    await shot(page, `${theme}-install`)
    await page.getByRole("button", { name: "iPhone" }).click()
    await expect(page.getByText("Open the Share menu")).toBeVisible()
    await shot(page, `${theme}-install-iphone`)

    await to(page, "/settings", "Your settings")
    await page.getByRole("button", { name: /^Delete everything on this/ }).click()
    await expect(page.getByRole("group", { name: "Delete everything" })).toBeVisible()
    await shot(page, `${theme}-settings-delete`, [page.getByLabel("Device ID")])
  })
}

// Designs 02 and 32: the app locked, and the way in without the lock. The lock
// is set up here by hand; unlocking needs a real phone.
for (const theme of ["light", "dark"] as const) {
  test(`the lock screen, ${theme}`, async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem("hutbook-lock", JSON.stringify({ credentialId: "visual-check", publicKey: { kty: "EC" }, alg: -7, showCard: true })),
    )
    await begin(page, theme)
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1, name: /is locked$/ })).toBeVisible()
    await shot(page, `${theme}-lock`)
    await page.getByRole("button", { name: "Can’t unlock?" }).click()
    await expect(page.getByText(/^Open your recovery file/)).toBeVisible()
    await shot(page, `${theme}-lock-stuck`)
  })
}

// Design 07: the opening screen, held here by storage that never opens. It
// shows only after a short wait, which the screenshot skips to the end of.
for (const theme of ["light", "dark"] as const) {
  test(`the opening screen, ${theme}`, async ({ page }) => {
    await page.addInitScript(() => {
      indexedDB.open = () => Object.assign(new EventTarget(), { readyState: "pending" }) as unknown as IDBOpenDBRequest
    })
    await begin(page, theme)
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1, name: "Opening your trips" })).toBeVisible()
    await shot(page, `${theme}-opening`)
  })
}

// The optional account (D21): sign up during first run, log in from Settings.
for (const theme of ["light", "dark"] as const) {
  test(`accounts, ${theme}`, async ({ page }) => {
    await begin(page, theme)
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1, name: WELCOME })).toBeVisible()
    test.skip((await page.getByText("or keep a copy online").count()) === 0, "This build has no account key.")
    await shot(page, `${theme}-welcome-accounts`)

    await page.getByRole("button", { name: "Sign up with Google or email" }).click()
    await expect(page.getByRole("heading", { level: 2, name: "Keep a copy online" })).toBeVisible()
    await shot(page, `${theme}-account-signup`)

    await start(page, theme)
    await to(page, "/login", "Log in")
    await expect(page.getByRole("button", { name: "I forgot my password" })).toBeVisible()
    await shot(page, `${theme}-account-login`)
  })
}

// Map downloads in the frame (D37): the progress line while an area saves,
// then the notice when it's saved. Every request is answered here.
const CHUNK = 4 * 1024 * 1024
const VALLEY: [number, number, number, number] = [10.0, 46.0, 10.1, 46.1]
const CATALOGUE = {
  areas: [{ id: "test-valley", name: "Test Valley", about: "A small test area", bounds: VALLEY, bytes: 3 * CHUNK, builtAt: "2026-12-01", source: "OpenStreetMap", file: "test-valley.pmtiles" }],
}

function areaFile(): Uint8Array {
  const file = new Uint8Array(3 * CHUNK)
  file.set(pmtilesFixture({ bounds: VALLEY, name: "Test Valley" }))
  return file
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

/** Answers the area list and the area file, the file only once `open` is called. */
async function routeArea(context: BrowserContext): Promise<() => void> {
  let open!: () => void
  const opened = new Promise<void>((r) => (open = r))
  const area = areaFile()
  const quietly = async (f: () => Promise<void> | void) => {
    try {
      await f()
    } catch {
      // The page stopped the request, or closed: nothing to answer.
    }
  }
  await context.route(/^(?!http:\/\/localhost:\d+\/)/, (r) => quietly(() => r.abort()))
  await context.route("**/api/**", (r) => quietly(() => r.fulfill({ status: 404, body: "" })))
  await context.route("**/heights/**", (r) => quietly(() => r.abort()))
  await context.route("**/tiles/**", (r) => quietly(() => r.fulfill({ status: 404, body: "" })))
  await context.route("**/maps/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/maps/areas.json") return quietly(() => route.fulfill({ json: CATALOGUE }))
    if (path !== "/maps/test-valley.pmtiles") return quietly(() => route.fulfill({ status: 404, body: "" }))
    await opened
    await quietly(() => serve(route, area))
  })
  return open
}

for (const theme of ["light", "dark"] as const) {
  test(`map download notices, ${theme}`, async ({ page, context }, info) => {
    test.setTimeout(60_000)
    const open = await routeArea(context)
    await start(page, theme)
    const menu = page.getByRole("navigation", { name: "Main menu" }).filter({ visible: true })
    await menu.getByRole("link", { name: "Settings", exact: true }).click()
    await page.getByRole("link", { name: /Offline maps/ }).click()
    await page.getByRole("button", { name: "Save another area" }).click()
    await page.getByRole("button", { name: /Test Valley/ }).click()
    await page.getByRole("button", { name: "Download", exact: true }).click()
    await menu.getByRole("link", { name: "Settings", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()

    // On a tablet lying down, the line sits in the side menu.
    const tablet = info.project.name === "tablet"
    const line = page.locator(tablet ? ".side-menu .download-line" : ".download-notices .download-line")
    await expect(line).toContainText("Saving Test Valley: 0 of 13 MB.")
    await part(page, page.locator(tablet ? ".side-menu" : ".frame-notices"), `${theme}-download-line`)

    open()
    const ending = page.locator(".download-endings")
    await expect(ending).toContainText(/Test Valley is saved on this/)
    await expect(line).toHaveCount(0)
    await part(page, page.locator(".frame-notices"), `${theme}-download-saved`)
  })
}
