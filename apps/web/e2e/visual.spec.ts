import { expect, test, type Locator, type Page } from "@playwright/test"
import { join } from "node:path"

// Screenshot checks: the safety net for moving styles.css to Tailwind
// (docs/plans/tailwind.md). Each main screen, light and dark, at phone and
// tablet width (the projects in playwright.visual.config.ts). A screen that
// looks different by even a little fails, and the report shows where.
//
// Not part of the normal e2e run: `pnpm --filter @hutbook/web test:visual`,
// and `test:visual:update` after a change that is meant to look different.
// The pictures are made on macOS: fonts draw slightly differently on Linux,
// so CI doesn't run these.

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

/** Adds to a day with its quick box: a note, a place, a stay or travel. */
async function addToDay(page: Page, kind: "Note" | "Stay", text: string) {
  await page.getByRole("button", { name: "Add a line" }).click()
  // No time, so the screens that show the day stay as they were before lines had times.
  await page.getByLabel("Time").fill("")
  const line = page.getByRole("combobox", { name: "New line in this day" })
  await line.fill(text)
  if (kind !== "Note") await page.getByRole("button", { name: kind, exact: true }).click()
  await line.press("Enter")
  await expect(page.getByRole("main").getByText(text).first()).toBeVisible()
}

async function start(page: Page, theme: Theme) {
  await page.clock.setFixedTime(NOW)
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" })
  // Setup: a name, then "skip for now" on the way back in.
  await page.goto("/name")
  await page.getByRole("textbox", { name: "Your name" }).fill("Asha")
  await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await page.getByRole("radio", { name: /^Not now/ }).check()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "No trips yet" })).toBeVisible()
}

async function newTrip(page: Page, f: { name: string; start: string; end: string; kinds: string[] }): Promise<string> {
  await page.goto("/new")
  await page.getByRole("textbox", { name: "Trip name" }).fill(f.name)
  await page.getByLabel("First day").fill(f.start)
  await page.getByLabel("Last day").fill(f.end)
  for (const k of f.kinds) await page.getByRole("checkbox", { name: new RegExp(k) }).click()
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name: f.name })).toBeVisible()
  return new URL(page.url()).pathname.split("/")[2]!
}

async function to(page: Page, path: string, heading: string | RegExp) {
  await page.evaluate((p) => {
    history.pushState(null, "", p)
    dispatchEvent(new PopStateEvent("popstate"))
  }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: heading })).toBeVisible()
}

for (const theme of ["light", "dark"] as const) {
  test(`main screens, ${theme}`, async ({ page }, info) => {
    test.setTimeout(90_000)
    await start(page, theme)
    // In the dark on a phone, the world map's thin lines came out a little
    // different from run to run, so the map is covered there, as in stretch
    // mode. The other three pictures of this screen still check it.
    const flaky = theme === "dark" && info.project.name === "phone"
    await shot(page, `${theme}-trips-empty`, flaky ? [page.locator(".overview canvas")] : [])

    const hike = await newTrip(page, { name: "Haute Route", start: "2027-07-01", end: "2027-07-04", kinds: ["Far from roads"] })
    await to(page, `/trip/${hike}/2027-07-02`, /2 July/)
    await addToDay(page, "Note", "Leave early for the glacier")
    await addToDay(page, "Stay", "Cabane des Dix")
    await shot(page, `${theme}-day`)
    await to(page, `/trip/${hike}`, "Haute Route")
    await shot(page, `${theme}-trip`)
    await to(page, `/cost/${hike}`, /cost/i)
    await page.getByRole("textbox", { name: "What for" }).fill("Hut in Arolla")
    await page.getByRole("textbox", { name: "How much, in euros" }).fill("84.50")
    await page.getByRole("button", { name: "Add the cost" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "€84.50 spent" })).toBeVisible()
    await shot(page, `${theme}-money`)

    const wedding = await newTrip(page, { name: "Mira and Tom", start: "2027-09-10", end: "2027-09-12", kinds: ["A celebration"] })
    await to(page, `/guests/${wedding}`, "Wedding replies")
    for (const [i, name] of ["Nora", "Jun", "Priya"].entries()) {
      await page.getByRole("textbox", { name: "Guest’s name" }).fill(name)
      await page.getByRole("button", { name: "Add", exact: true }).click()
      await expect(page.getByText(`Mira and Tom. ${i + 1} invited`)).toBeVisible()
    }
    await page.getByRole("button", { name: "Everyone by name" }).click()
    await expect(page.getByText("Priya")).toBeVisible()
    await shot(page, `${theme}-guests`)

    await to(page, "/", "Your trips")
    await shot(page, `${theme}-trips`)
    await to(page, "/settings", "Your settings")
    await shot(page, `${theme}-settings`, [page.getByLabel("Device ID")])
    await to(page, "/sync", "No internet needed")
    await shot(page, `${theme}-sync`)
    // On a tablet, the world map stands in until a trip map is saved.
    await to(page, "/here", "Where you are")
    await shot(page, `${theme}-here`)
    await to(page, "/offline-maps", "Offline maps")
    await shot(page, `${theme}-offline-maps`)
    // The trail screens: true black in the dark theme (designs 41 to 43).
    await to(page, `/climb/${hike}/2027-07-02`, "Day 2, the climb")
    await shot(page, `${theme}-climb`)
  })
}

// The bottom menu on a phone, the side menu on a tablet lying down.
for (const theme of ["light", "dark"] as const) {
  test(`the menu, ${theme}`, async ({ page }, info) => {
    await start(page, theme)
    await page.evaluate(() => document.fonts.ready)
    const menu = page.locator(info.project.name === "tablet" ? ".side-menu" : ".bottom-nav")
    await expect.soft(menu).toHaveScreenshot(`${theme}-menu.png`)
  })
}

// Stretch mode (design 36): true black on every screen, whatever the theme.
test("stretch mode", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hutbook-stretch", "on"))
  await start(page, "light")
  // The world map's thin lines on black came out a little different from
  // run to run, so the map is covered here. The dark screens check it.
  await shot(page, "stretch-trips-empty", [page.locator(".overview canvas")])
  await to(page, "/settings", "Your settings")
  await shot(page, "stretch-settings", [page.getByLabel("Device ID")])
})
