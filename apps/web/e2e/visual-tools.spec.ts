import { expect, test, type Locator, type Page } from "@playwright/test"
import { join } from "node:path"

// Screenshot checks for the trip tools (money, wedding, history, the
// finished trip, the hut and its book, ideas, packing, check in, battery,
// the drive and two bookings), beyond what e2e/visual.spec.ts covers. The
// safety net for moving their styles to Tailwind (docs/plans/tailwind.md).
// Same helpers and stabilising as visual.spec.ts, run by the same config.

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
    stylePath: join(import.meta.dirname, "visual.css"),
    mask,
  })
}

/** Adds to a day with its quick box: a note or a stay, by name only. */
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

/** Adds a place looked up with \place (screens 58 and 59), so it has a position. */
async function addPlace(page: Page, name: string) {
  await page.getByRole("button", { name: "Add a line" }).click()
  await page.getByRole("combobox", { name: "New line in this day" }).fill(`\\place ${name}`)
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click()
  await page.getByRole("button", { name: /^Add at/ }).click()
  await expect(page.getByRole("link", { name: `Change ${name}` })).toBeVisible()
}

async function start(page: Page, theme: Theme) {
  await page.clock.setFixedTime(NOW)
  // With the clock stopped, costs, packing and pages added one after another
  // have the same time, and lists then sort them by id. Ids that count up,
  // through reloads too, keep them in the order they were added.
  await page.addInitScript(() => {
    let n = Number(sessionStorage.getItem("visual-uuid") ?? 0)
    crypto.randomUUID = (() => {
      n += 1
      sessionStorage.setItem("visual-uuid", String(n))
      return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
    }) as typeof crypto.randomUUID
  })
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

/** Moves to a screen without reloading, and waits for something on it. */
async function to(page: Page, path: string, ready: string | RegExp) {
  await page.evaluate((p) => {
    history.pushState(null, "", p)
    dispatchEvent(new PopStateEvent("popstate"))
  }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
  await seen(page, ready)
}

async function seen(page: Page, text: string | RegExp) {
  await expect(page.getByRole("main").getByText(text).first()).toBeVisible()
}

const HIKE = { name: "Haute Route", start: "2027-07-01", end: "2027-07-04", kinds: ["Far from roads"] }

for (const theme of ["light", "dark"] as const) {
  test(`money, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    await start(page, theme)
    const hike = await newTrip(page, HIKE)
    await to(page, `/money/${hike}`, "Add what you pay for on this trip.")
    await shot(page, `${theme}-money-empty`)

    await to(page, `/cost/${hike}`, "Type how much it was.")
    await shot(page, `${theme}-cost`)
    await page.getByRole("button", { name: "Add the cost" }).click()
    await seen(page, "Say what it was for.")
    await shot(page, `${theme}-cost-error`)

    await page.getByRole("textbox", { name: "What for" }).fill("Hut in Arolla")
    await page.getByRole("textbox", { name: "How much, in euros" }).fill("84.50")
    await page.getByRole("button", { name: "Add the cost" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "€84.50 spent" })).toBeVisible()

    await page.getByRole("link", { name: "Hut in Arolla, correct it" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Correct a cost" })).toBeVisible()
    await shot(page, `${theme}-cost-correct`)
    await page.getByRole("textbox", { name: "How much, in euros" }).fill("80")
    await page.getByRole("button", { name: "Save the correction" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "€80 spent" })).toBeVisible()
    await shot(page, `${theme}-money-corrected`)
  })

  test(`wedding guests, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    await start(page, theme)
    const wedding = await newTrip(page, { name: "Mira and Tom", start: "2027-09-10", end: "2027-09-12", kinds: ["A celebration"] })
    await to(page, `/trip/${wedding}/2027-09-10`, /10 September/)
    await addToDay(page, "Note", "Dinner in the barn")
    await to(page, `/guests/${wedding}`, /Mira and Tom/)
    for (const [i, name] of ["Nora", "Jun"].entries()) {
      await page.getByRole("textbox", { name: "Guest’s name" }).fill(name)
      await page.getByRole("button", { name: "Add", exact: true }).click()
      await expect(page.getByText(new RegExp(`^Mira and Tom.*\\. ${i + 1} invited$`))).toBeVisible()
    }
    await page.getByRole("button", { name: "Everyone by name" }).click()
    await page.getByRole("button", { name: "Archive" }).last().click()
    await expect(page.getByText("Archived guests (1)")).toBeVisible()
    await page.getByRole("button", { name: "Which parts guests are invited to" }).click()
    await expect(page.getByRole("checkbox", { name: /Dinner in the barn/ })).toBeVisible()
    await shot(page, `${theme}-guests-parts`)
  })

  test(`history and the finished trip, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    await start(page, theme)
    const hike = await newTrip(page, HIKE)
    await to(page, `/trip/${hike}/2027-07-02`, /2 July/)
    await addToDay(page, "Note", "Leave early for the glacier")
    await addToDay(page, "Stay", "Cabane des Dix")

    await to(page, `/history/${hike}`, "Look back further")
    await shot(page, `${theme}-history`)
    await to(page, `/history/${hike}/start`, /Nothing here can be changed/)
    await shot(page, `${theme}-history-start`)

    await to(page, `/story/${hike}`, "Each phone it’s shared with keeps its own copy.")
    await shot(page, `${theme}-story`)
    await page.getByRole("button", { name: /Leave early for the glacier/ }).click()
    await page.getByRole("textbox", { name: /Your line for/ }).fill("Ice before sunrise")
    await shot(page, `${theme}-story-editing`)
    await page.getByRole("button", { name: "Keep this line" }).click()
    await seen(page, "Ice before sunrise")
    await shot(page, `${theme}-story-line`)

    await to(page, `/clash/${hike}/2027-07-02`, "Settled")
    await shot(page, `${theme}-clash-settled`)
  })

  test(`hut and hut book, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    await start(page, theme)
    const hike = await newTrip(page, HIKE)
    await to(page, `/trip/${hike}/2027-07-02`, /2 July/)
    await addToDay(page, "Stay", "Cabane des Dix")
    await page.getByRole("link", { name: "Hut", exact: true }).click()
    await seen(page, "How far is it?")
    await shot(page, `${theme}-hut`)

    await page.getByRole("button", { name: "Add what you know" }).click()
    await page.getByRole("textbox", { name: "Sleeps" }).fill("6, first come")
    await page.getByRole("textbox", { name: "Water" }).fill("From the lake, 40 m. Boil it")
    await shot(page, `${theme}-hut-editing`)
    await page.getByRole("button", { name: "Keep these details" }).click()
    await seen(page, "By you, today")

    await page.getByRole("link", { name: "Write in the hut book" }).click()
    await seen(page, "Nobody on this trip has written in it yet.")
    await shot(page, `${theme}-book`)
    for (const words of ["Snow on the col, crampons needed", "Stove works, no gas left"]) {
      await page.getByRole("textbox", { name: /Your page/ }).fill(words)
      await page.getByRole("button", { name: "Add it to my trip" }).click()
      await seen(page, words)
      // The box empties once the page is stored: wait, or the next words go too.
      await expect(page.getByRole("textbox", { name: /Your page/ })).toHaveValue("")
    }
    await page.getByRole("button", { name: "Archive" }).last().click()
    await seen(page, "Archived pages (1)")
    await shot(page, `${theme}-book-pages`)

    await page.getByRole("link", { name: "Back to the hut" }).first().click()
    await seen(page, "Latest in the hut book")
    await shot(page, `${theme}-hut-filled`)
  })

  test(`ideas and packing, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    await start(page, theme)
    const hike = await newTrip(page, HIKE)
    await to(page, `/ideas/${hike}`, "No ideas yet. Add the first one below.")
    await shot(page, `${theme}-ideas-empty`)
    for (const idea of ["Swim in Lac Bleu", "Cheese in Evolène"]) {
      await page.getByRole("textbox", { name: "Add your own idea" }).fill(idea)
      await page.getByRole("textbox", { name: "Add your own idea" }).press("Enter")
      await seen(page, idea)
    }
    await page.getByRole("button", { name: "Cheese in Evolène: I’m in" }).click()
    await expect(page.getByRole("button", { name: "Cheese in Evolène: Count me in" })).toBeVisible()
    await page.getByRole("button", { name: "Plan the one you all want" }).click()
    await seen(page, "Which day?")
    await shot(page, `${theme}-ideas`)

    await to(page, `/packing/${hike}`, "Add something to pack")
    await shot(page, `${theme}-packing-empty`)
    await page.getByRole("button", { name: "Add something to pack" }).click()
    await page.getByRole("textbox", { name: "What to pack" }).fill("Head torches")
    await page.getByRole("textbox", { name: "A note, if you like" }).fill("Spare batteries too")
    await page.getByRole("button", { name: "Someone without a phone" }).click()
    await page.getByRole("textbox", { name: "Their name" }).fill("Lotte")
    await shot(page, `${theme}-packing-adding`)
    await page.getByRole("button", { name: "Add to the list" }).click()
    await seen(page, "Lotte has no phone.")
    for (const thing of ["Sun hat", "Rain covers"]) {
      await page.getByRole("textbox", { name: "What to pack" }).fill(thing)
      await page.getByRole("button", { name: "Add to the list" }).click()
      await expect(page.getByRole("button", { name: new RegExp(`^${thing}`) })).toBeVisible()
    }
    await page.getByRole("button", { name: "Done adding" }).click()
    await page.getByRole("button", { name: /Head torches/ }).click()
    await expect(page.getByRole("heading", { level: 1, name: /1 of 3/ })).toBeVisible()
    await page.getByRole("button", { name: "Take things off the list" }).click()
    await page.getByRole("button", { name: "Take off" }).last().click()
    await seen(page, "Taken off the list (1)")
    await shot(page, `${theme}-packing`)
  })

  test(`check in, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    await start(page, theme)
    const hike = await newTrip(page, HIKE)
    await to(page, `/checkin/${hike}`, "Who should hear from you?")
    await shot(page, `${theme}-checkin-setup`)
    await page.getByRole("button", { name: "Keep it" }).click()
    await seen(page, "Add who should hear from you.")
    await shot(page, `${theme}-checkin-setup-error`)
    await page.getByRole("textbox", { name: "Their name" }).fill("Mum")
    await page.getByRole("button", { name: "Keep it" }).click()
    await seen(page, "When will you be back?")
    await shot(page, `${theme}-checkin`)
    await page.getByRole("button", { name: /Another time/ }).click()
    await expect(page.getByLabel("Back by")).toBeVisible()
    await shot(page, `${theme}-checkin-other`)
  })

  test(`battery, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    // As on an iPhone: the phone doesn't say, so levels are noted by hand.
    // Two noted 4 hours apart give 1% an hour.
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "getBattery", { value: undefined, configurable: true })
      localStorage.setItem(
        "hutbook-battery",
        JSON.stringify([
          { level: 80, charging: false, at: "2027-06-01T03:00:00.000Z", source: "you" },
          { level: 76, charging: false, at: "2027-06-01T07:00:00.000Z", source: "you" },
        ]),
      )
    })
    await start(page, theme)
    const short = await newTrip(page, { name: "Three lakes", start: "2027-06-01", end: "2027-06-03", kinds: ["Far from roads"] })
    await to(page, `/battery/${short}`, /Enough to reach/)
    await shot(page, `${theme}-battery-enough`)
    const hike = await newTrip(page, HIKE)
    await to(page, `/battery/${hike}`, /Not enough to reach/)
    await shot(page, `${theme}-battery-low`)
    await to(page, "/battery", /About 1% an hour/)
    await shot(page, `${theme}-battery-rate`)
  })

  test(`battery with nothing noted, ${theme}`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "getBattery", { value: undefined, configurable: true })
    })
    await start(page, theme)
    await to(page, "/battery", "No estimate yet")
    await shot(page, `${theme}-battery-none`)
  })

  test(`the drive, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000)
    await start(page, theme)
    const car = await newTrip(page, { name: "Lake road", start: "2027-08-01", end: "2027-08-02", kinds: ["By car"] })
    await to(page, `/drive/${car}/2027-08-02`, "Nothing to drive yet")
    await shot(page, `${theme}-drive-empty`, [page.locator(".overview canvas")])
    await to(page, `/trip/${car}/2027-08-01`, /1 August/)
    for (const place of ["Geneva", "Lausanne", "Bern"]) await addPlace(page, place)
    await to(page, `/drive/${car}/2027-08-01`, /in straight lines/)
    await shot(page, `${theme}-drive`, [page.locator(".overview canvas")])
    await page.getByRole("button", { name: /^Geneva to Lausanne/ }).click()
    await seen(page, "Who drives to Lausanne?")
    await shot(page, `${theme}-drive-editing`, [page.locator(".overview canvas")])
  })
}
