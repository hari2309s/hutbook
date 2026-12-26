import { expect, test, type Page } from "@playwright/test"

// Today's forecast on Here (design 38): what this phone saved when the day's
// weather was checked, with its age and source, for the place it is for.

const NOW = new Date("2027-07-01T09:00:00+02:00")

async function go(page: Page, path: string) {
  await page.evaluate((p) => {
    history.pushState(null, "", p)
    dispatchEvent(new PopStateEvent("popstate"))
  }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
}

test("Here shows today's saved forecast, its age and its source", async ({ page }) => {
  await page.clock.setFixedTime(NOW)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.route("**/api/places**", (r) => r.abort())
  // Our weather server, answering for whatever points it is asked about:
  // rain all day, from a forecast MET made at 06:00 in Ljubljana.
  await page.route("**/api/weather**", (r) => {
    const points = new URL(r.request().url()).searchParams.get("points")!.split(";")
    const series = Array.from({ length: 36 }, (_, h) => ({ time: new Date(Date.UTC(2027, 5, 30, 18 + h)).toISOString(), hours: 1, tempC: 11.4, rainChance: 70, rainMm: 1.2, symbol: "rain" }))
    void r.fulfill({
      json: {
        source: "MET Norway",
        points: points.map((k) => {
          const [lat, lon] = k.split(",").map(Number)
          return { lat, lon, updatedAt: "2027-07-01T04:00:00Z", series }
        }),
      },
    })
  })
  await page.goto("/name")
  await page.getByRole("textbox", { name: "Your name" }).fill("Asha")
  await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await page.getByRole("radio", { name: /^Not now/ }).check()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "No trips yet" })).toBeVisible()

  await go(page, "/new")
  await page.getByRole("textbox", { name: "Trip name" }).fill("Ljubljana")
  await page.getByLabel("First day").fill("2027-07-01")
  await page.getByLabel("Last day").fill("2027-07-03")
  await page.getByRole("combobox", { name: "Where" }).fill("Ljubl")
  await page.getByRole("option", { name: /^Ljubljana/ }).click()
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Ljubljana" })).toBeVisible()
  const id = new URL(page.url()).pathname.split("/")[2]!

  // No stop with a time yet: nothing to forecast, so Here says nothing about it.
  await go(page, "/here")
  await expect(page.getByRole("button", { name: "Find me" })).toBeVisible()
  await expect(page.getByText(/forecast/i)).toHaveCount(0)

  await go(page, `/trip/${id}/2027-07-01`)
  await page.getByRole("button", { name: "Add a line" }).click()
  await page.getByLabel("Time").fill("12:00")
  const line = page.getByRole("combobox", { name: "New line in this day" })
  await line.fill("Lunch at the bridge")
  await line.press("Enter")
  await expect(page.getByRole("main").getByText("Lunch at the bridge").first()).toBeVisible()

  // A stop to forecast, but nothing checked yet: Here doesn't ask by itself.
  await go(page, "/here")
  await expect(page.getByText("No forecast for today on this computer.")).toBeVisible()

  // Opening the day's weather checks it, and Here then shows what was saved.
  await page.getByRole("link", { name: "Check the weather" }).click()
  await expect(page.getByText(/Source: MET Norway, checked/)).toBeVisible()
  await go(page, "/here")
  await expect(page.getByText(/^Ljubljana at 12:00/)).toContainText("11°, rain likely.")
  await expect(page.getByText(/Forecast 3 hours old, from MET Norway\./)).toBeVisible()
})
