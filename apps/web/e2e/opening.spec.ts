import { expect, test, type Page } from "@playwright/test"
import { openSettings } from "./helpers.js"

// "Opening your trips" (design 07) is for the first open of this phone's
// storage only. Moving between screens afterwards must never show it again,
// not even for a moment, and never a blank page or an empty map either.

declare global {
  interface Window {
    openingSeen: string[]
    openingOverScreen: boolean
    /** What each painted frame showed, each change once: "opening", "blank", or the headline. */
    painted: string[]
    /** How many different world maps were put on screens. */
    worldMaps: number
  }
}

/**
 * Notes every time the opening screen is put on the page, with the screen it
 * was on, and whether it was ever still there once a screen had its headline.
 * And, frame by frame, what a person would see: the opening screen, a blank
 * page (no headline, or one faded to nothing), or a screen's headline.
 */
async function watchOpening(page: Page) {
  await page.addInitScript(() => {
    window.openingSeen = []
    window.openingOverScreen = false
    window.painted = []
    window.worldMaps = 0
    const maps = new WeakSet<Element>()
    const isOpening = (n: Node) => n instanceof Element && (n.matches(".opening") || !!n.querySelector(".opening") || !!n.textContent?.includes("Opening your trips"))
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (isOpening(n)) window.openingSeen.push(location.pathname)
      if (document.querySelector(".opening") && document.querySelector(".page h1:not(.opening-title)")) window.openingOverScreen = true
      for (const c of document.querySelectorAll(".overview canvas")) {
        if (!maps.has(c)) {
          maps.add(c)
          window.worldMaps++
        }
      }
    }).observe(document, { subtree: true, childList: true })

    const seen = (el: Element) => {
      if (el.closest("[hidden]")) return false
      for (let e: Element | null = el; e; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 0.05) return false
      return true
    }
    const frame = () => {
      const main = document.querySelector("main.page")
      let now = "blank"
      if (document.querySelector(".opening")) now = "opening"
      else {
        const h1 = [...(main?.querySelectorAll("h1") ?? [])].find(seen)
        if (h1) now = h1.textContent?.trim() ?? ""
      }
      if (main && window.painted.at(-1) !== now) window.painted.push(now)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
}

async function to(page: Page, hash: string, heading: RegExp | string) {
  await page.evaluate((h) => (location.hash = h), hash)
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible()
}

async function newTrip(page: Page) {
  await page.goto("/#new")
  await page.getByLabel("First day").fill("2027-07-01")
  await page.getByLabel("Last day").fill("2027-07-03")
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "A trip in July" })).toBeVisible()
  // The trip's old-style address ("#trip/<id>"): opened as a hash, it still
  // leads to the plain address, so the rest of these tests use both.
  return `#${new URL(page.url()).pathname.slice(1)}`
}

test("moving between screens never shows the opening screen again, or a blank page", async ({ page }) => {
  await watchOpening(page)
  const trip = await newTrip(page)
  await expect(page.getByText("Opening your trips")).toHaveCount(0)
  // From here on, the first open is over.
  await page.evaluate(() => {
    window.openingSeen = []
    window.painted = []
  })

  const menu = page.getByRole("navigation", { name: "Main menu" })
  for (let round = 0; round < 2; round++) {
    await menu.getByRole("link", { name: "Trips", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Your trips" })).toBeVisible()
    await page.getByRole("link", { name: /A trip in July/ }).click()
    await expect(page.getByRole("heading", { level: 1, name: "A trip in July" })).toBeVisible()
    await to(page, `${trip}/2027-07-02`, /2 July/)
    await page.getByRole("link", { name: "Back to the trip" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "A trip in July" })).toBeVisible()
    await to(page, `${trip.replace("#trip/", "#ideas/")}`, /Ideas for/)
    await openSettings(page)
    await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()
    await menu.getByRole("link", { name: "Sync", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1, name: "No internet needed" })).toBeVisible()
    await menu.getByRole("link", { name: "Here", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
    await menu.getByLabel("Plan a trip").click()
    await expect(page.getByRole("heading", { level: 1, name: "Plan a trip" })).toBeVisible()
    await page.goBack()
    await page.goBack()
    await page.goBack()
    await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()
  }

  expect(await page.evaluate(() => window.openingSeen)).toEqual([])
  expect(await page.evaluate(() => window.openingOverScreen)).toBe(false)
  // Every frame had a screen on it: no fading out to nothing and in again.
  const painted = await page.evaluate(() => window.painted)
  expect(painted.filter((p) => p === "blank" || p === "opening")).toEqual([])
})

test("the world map is there at once when you come back to a screen", async ({ page }) => {
  await watchOpening(page)
  await newTrip(page)
  const menu = page.getByRole("navigation", { name: "Main menu" })
  for (let round = 0; round < 3; round++) {
    await menu.getByRole("link", { name: "Trips", exact: true }).click()
    await expect(page.getByRole("figure").getByRole("img", { name: /World map/ })).toBeVisible()
    await page.getByRole("link", { name: /A trip in July/ }).click()
    await expect(page.getByRole("figure").getByRole("img", { name: /World map/ })).toBeVisible()
    await openSettings(page)
    await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()
  }
  // One map, drawn once and moved from screen to screen. A new one on each
  // screen stood empty while it started, for half a second or more on a phone.
  expect(await page.evaluate(() => window.worldMaps)).toBe(1)
})

test("the opening screen shows on a cold start, then goes", async ({ page }) => {
  await watchOpening(page)
  await page.goto("/#settings")
  await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()
  await expect(page.getByText("Opening your trips")).toHaveCount(0)
  expect(await page.evaluate(() => window.openingSeen)).toEqual(["/settings"])
  // Gone the moment storage is open, not fading out over the screen.
  expect(await page.evaluate(() => window.openingOverScreen)).toBe(false)
})

test("refreshing a first-run screen never shows the app's menus, not even for a frame", async ({ page }) => {
  // Before setup, the account and log in screens (and the rest of first run)
  // have no menus. They showed them for a moment on each refresh, until the
  // trips had opened and the app knew this phone wasn't set up yet.
  await page.addInitScript(() => {
    ;(window as unknown as { menuSeen: string[] }).menuSeen = []
    const frame = () => {
      if (document.querySelector("nav")) (window as unknown as { menuSeen: string[] }).menuSeen.push(location.pathname)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  await page.goto("/")
  await expect(page).toHaveURL(/\/start$/)
  for (const [path, heading] of [
    ["/login", "Log in"],
    ["/account", "Account"],
    ["/name", /friends/],
    ["/restore", /trips back/],
    ["/start", /no signal/],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { menuSeen: string[] }).menuSeen)).toEqual([])
  }
  // The welcome screen takes the place of Your trips' address, so Back goes
  // to the screen before, not to the address that sent it on again.
  await page.goto("/login")
  await page.goto("/")
  await expect(page).toHaveURL(/\/start$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible()
})

test("a screen loaded later shows its own headline on a refresh, not a stand-in first", async ({ page }) => {
  await watchOpening(page)
  const trip = await newTrip(page)
  await page.goto(`/${trip.replace("#trip/", "story/")}`)
  await page.reload()
  await expect(page.getByRole("heading", { level: 1, name: /one book/ })).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.painted.at(-1))).toMatch(/one book/)
  // "The finished trip" was the stand-in while the screen's code loaded.
  expect(await page.evaluate(() => window.painted)).not.toContain("The finished trip")
})

test("opening a trip's own address goes straight from the opening screen to the trip", async ({ page }) => {
  await watchOpening(page)
  const trip = await newTrip(page)
  for (const [hash, heading] of [
    [trip, "A trip in July"],
    [`${trip}/2027-07-02`, "Fri, 2 July"],
    ["#", "Your trips"],
  ] as const) {
    await page.goto(`/${hash}`)
    await page.reload()
    // Exact: "Opening your trips" also contains "your trips".
    await expect(page.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible()
    // The record is written on the next frame, so it can trail the heading.
    await expect.poll(() => page.evaluate(() => window.painted.at(-1))).toBe(heading)
    // Before the first frame there is nothing yet; after that, the opening
    // screen and then the screen itself, with no blank page between them.
    const painted = await page.evaluate(() => window.painted)
    expect(painted.slice(painted.indexOf("opening") === -1 ? 0 : painted.indexOf("opening"))).not.toContain("blank")
  }
})
