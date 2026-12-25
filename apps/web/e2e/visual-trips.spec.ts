import { expect, test, type Locator, type Page } from "@playwright/test"
import { join } from "node:path"

// Screenshot checks for the trip screens that e2e/visual.spec.ts doesn't
// cover: planning a trip, place suggestions, a full day, one stop, a ticket,
// adding in your own words, trip details, people, inviting, search, a trip
// arriving, and archived trips. The safety net for moving these screens to
// Tailwind (docs/plans/tailwind.md). Same helpers and stabilising as
// visual.spec.ts, and the same projects: phone and tablet, light and dark.

/** A fixed "now", so dates, "in 30 days" and "today" never change. */
const NOW = new Date("2027-06-01T09:00:00+02:00")

/** A 1 by 1 picture, standing in for a photo of a ticket. */
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")

type Theme = "light" | "dark"

/** The same page each time: no animations, no caret, fonts loaded. */
async function shot(page: Page, name: string, mask: Locator[] = []) {
  await page.evaluate(() => document.fonts.ready)
  // Let a screen that has just changed settle (motion is reduced, not off).
  await page.waitForTimeout(300)
  await expect.soft(page).toHaveScreenshot(`${name}.png`, {
    fullPage: true,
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
  // Online place suggestions never answer, so the list is the same each time.
  await page.route("**/api/places**", (r) => r.abort())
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
  test(`trip screens, ${theme}`, async ({ page }) => {
    test.setTimeout(180_000)
    await start(page, theme)

    // Plan a trip (design 11): empty, with place suggestions, then a mistake.
    await page.goto("/new")
    await expect(page.getByRole("heading", { level: 1, name: "Plan a trip" })).toBeVisible()
    await shot(page, `${theme}-new-empty`)
    await page.getByRole("textbox", { name: "Trip name" }).fill("Julian Alps")
    await page.getByRole("combobox", { name: "Where" }).fill("Ljubl")
    await expect(page.getByRole("option", { name: /^Ljubljana/ })).toBeVisible()
    await expect(page.locator(".suggestions").getByText("Online search isn’t answering. Towns only.")).toBeVisible()
    await shot(page, `${theme}-new-place`)
    await page.getByRole("option", { name: /^Ljubljana/ }).click()
    await page.getByLabel("First day").fill("2027-08-05")
    await page.getByLabel("Last day").fill("2027-08-03")
    await page.getByRole("checkbox", { name: /By train/ }).click()
    await page.getByRole("button", { name: "Start planning" }).click()
    await expect(page.locator(".date-pair + p")).toHaveText("The last day is before the first day.")
    await expect(page.getByRole("alert")).toHaveText("Check the days under “When”.")
    await shot(page, `${theme}-new-error`)

    // A full day (design 03): times, a ticket, two ideas to pick from, a
    // title, and something taken off.
    const hike = await newTrip(page, { name: "Haute Route", start: "2027-07-01", end: "2027-07-04", kinds: ["Far from roads"] })
    await to(page, `/trip/${hike}/2027-07-02`, /2 July/)
    await addToDay(page, "Note", "Leave early for the glacier")
    await addToDay(page, "Stay", "Cabane des Dix")
    await addToDay(page, "Note", "Swim in the lake")

    // One stop (design 15).
    await page.getByRole("link", { name: "Change Leave early for the glacier" }).click()
    await expect(page.getByRole("main").getByRole("heading", { level: 1, name: "Change this stop" })).toBeVisible()
    await page.getByLabel("From").fill("07:00")
    await page.getByRole("textbox", { name: "Note for everyone" }).fill("Bring crampons")
    // One idea: two added at the same fixed time come back in either order.
    await page.getByRole("textbox", { name: "Another idea" }).fill("Glacier walk")
    await page.getByRole("button", { name: "Add idea" }).click()
    await expect(page.locator(".stop-idea").getByText("Glacier walk")).toBeVisible()
    await page.getByLabel("Save a ticket or photo").setInputFiles({ name: "ticket.png", mimeType: "image/png", buffer: PIXEL })
    await expect(page.getByText(/^Saved on this .*\. It opens with no internet\.$/)).toBeVisible()
    await shot(page, `${theme}-stop`, [page.locator(".stop-last")])
    await page.getByRole("button", { name: "Save changes" }).click()
    await expect(page.getByRole("main").getByRole("heading", { level: 1, name: /2 July/ })).toBeVisible()

    await page.getByRole("button", { name: /^Glacier walk/ }).click()
    await expect(page.getByRole("button", { name: /^Glacier walk/ })).toHaveAttribute("aria-pressed", "true")
    await page.getByRole("link", { name: "Change Swim in the lake" }).click()
    await page.getByRole("button", { name: "Take off the plan" }).click()
    await expect(page.getByRole("main").getByRole("heading", { level: 1, name: /2 July/ })).toBeVisible()
    await page.getByText("Archived (1)").click()
    await page.getByRole("button", { name: "Add a title" }).click()
    await page.getByRole("textbox", { name: "Title for this day" }).fill("Glacier day")
    await page.getByRole("button", { name: "Save title" }).click()
    await expect(page.getByRole("heading", { level: 2, name: "Glacier day" })).toBeVisible()
    await shot(page, `${theme}-day-full`)
    await page.getByRole("button", { name: "Change", exact: true }).click()
    await expect(page.getByRole("textbox", { name: "Title for this day" })).toBeVisible()
    await shot(page, `${theme}-day-title`)
    await page.getByRole("button", { name: "Cancel" }).click()

    // A saved ticket (design 27), and its code made bigger.
    await page.getByRole("link", { name: "Ticket", exact: true }).click()
    await expect(page.getByRole("main").getByRole("heading", { level: 1, name: "Leave early for the glacier" })).toBeVisible()
    await expect(page.locator(".ticket-image img")).toHaveJSProperty("complete", true)
    await shot(page, `${theme}-ticket`)
    await page.getByRole("button", { name: "Make the code bigger" }).first().click()
    await expect(page.getByRole("button", { name: "Make the code smaller" }).first()).toBeVisible()
    await shot(page, `${theme}-ticket-big`)

    // Add to the trip in your own words (design 14).
    await to(page, `/add/${hike}/2027-07-02`, "Add to the trip")
    await shot(page, `${theme}-add-empty`)
    await page.getByRole("textbox", { name: "Write it any way you like" }).fill("Castle in Ljubljana on Friday at 10:00")
    await expect(page.getByRole("heading", { level: 2, name: "Three things the app recognised" })).toBeVisible()
    await shot(page, `${theme}-add-read`)

    // The trip with its details open.
    await to(page, `/trip/${hike}`, "Haute Route")
    await page.getByText("Change trip details").click()
    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible()
    await shot(page, `${theme}-trip-details`)

    // Your people (design 19) and inviting someone (design 09).
    await to(page, `/people/${hike}`, "Your people")
    await shot(page, `${theme}-people`)
    await to(page, `/invite/${hike}`, "Invite someone")
    await shot(page, `${theme}-invite-plan`)
    await page.getByRole("button", { name: /^Just look/ }).click()
    // The old words fade out first, which can take a moment on a busy machine.
    await expect(page.getByText(/^Anyone with this page can read it/)).toBeVisible({ timeout: 15_000 })
    await shot(page, `${theme}-invite-look`)

    // Search (design 10): empty, found, and nothing found.
    await to(page, "/search", "Search your trips")
    await shot(page, `${theme}-search-empty`)
    await page.getByRole("searchbox").fill("glacier")
    await expect(page.getByRole("status").filter({ hasText: /results?$/ })).toBeVisible()
    await shot(page, `${theme}-search-results`)
    await page.getByRole("searchbox").fill("zzzz")
    await expect(page.getByText(/^Nothing on this .* matches/)).toBeVisible()
    await shot(page, `${theme}-search-none`)

    // A trip arriving (design 06): one already here, and one still to come.
    await to(page, `/getting/${hike}`, "Getting your trip")
    await expect(page.getByText(/^Checked from this .*’s storage only$/)).toBeVisible()
    await shot(page, `${theme}-getting-here`)
    await to(page, "/getting/not-here-yet", "Getting your trip")
    await expect(page.getByText("Comes next time you sync", { exact: true })).toBeVisible()
    await shot(page, `${theme}-getting-waiting`)

    // Archived trips, opened, under Your trips.
    const old = await newTrip(page, { name: "Spring weekend", start: "2027-05-01", end: "2027-05-03", kinds: [] })
    await to(page, `/trip/${old}`, "Spring weekend")
    await page.getByText("Change trip details").click()
    await page.getByRole("button", { name: "Archive this trip" }).click()
    await expect(page.getByRole("main").getByRole("heading", { level: 1, name: "Your trips" })).toBeVisible()
    await page.getByText("Archived trips (1)").click()
    await expect(page.getByRole("button", { name: "Bring back" })).toBeVisible()
    await shot(page, `${theme}-trips-archived`)
  })
}
