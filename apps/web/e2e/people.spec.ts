import { expect, test, type Browser, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"

// Taking someone off a trip, and leaving one (design 19). Two browser
// contexts stand in for two phones that can't connect: the trip passes
// between them as a file. Sharing is switched off, so files download.

type TripFile = { name: string; buffer: Buffer }

async function phone(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true })
  })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.route("**/api/places**", (r) => r.abort())
  await page.goto("/name")
  await page.getByRole("textbox", { name: "Your name" }).fill(name)
  await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await page.getByRole("radio", { name: /^Not now/ }).check()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "No trips yet" })).toBeVisible()
  return page
}

/** Moves within the app, as a tap would: a reload could drop a change not yet stored. */
async function go(page: Page, path: string) {
  await page.evaluate((p) => {
    history.pushState(null, "", p)
    dispatchEvent(new PopStateEvent("popstate"))
  }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
}

async function sendTrip(page: Page, id: string): Promise<TripFile> {
  await go(page, `/invite/${id}`)
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Send the trip file" }).click()
  const file = await download
  return { name: file.suggestedFilename(), buffer: await readFile((await file.path())!) }
}

async function openTrip(page: Page, file: TripFile, label = "Open a trip file") {
  await go(page, "/")
  await page.getByRole("button", { name: label, exact: true }).setInputFiles({ ...file, mimeType: "application/octet-stream" })
}

async function addLine(page: Page, id: string, text: string) {
  await go(page, `/trip/${id}/2027-07-01`)
  await page.getByRole("button", { name: "Add a line" }).click()
  await page.getByLabel("Time").fill("")
  const line = page.getByRole("combobox", { name: "New line in this day" })
  await line.fill(text)
  await line.press("Enter")
  await expect(page.getByRole("main").getByText(text).first()).toBeVisible()
}

test("someone taken off can't change the trip by file, and leaving goes out at the next sync", async ({ browser }) => {
  const a = await phone(browser, "Asha")
  const b = await phone(browser, "Ben")

  await go(a, "/new")
  await a.getByRole("textbox", { name: "Trip name" }).fill("Kungsleden")
  await a.getByLabel("First day").fill("2027-07-01")
  await a.getByLabel("Last day").fill("2027-07-03")
  await a.getByRole("button", { name: "Start planning" }).click()
  await expect(a.getByRole("heading", { level: 1, name: "Kungsleden" })).toBeVisible()
  const id = new URL(a.url()).pathname.split("/")[2]!

  await openTrip(b, await sendTrip(a, id), "I have an invite")
  await expect(b.getByRole("heading", { level: 1, name: "Kungsleden" })).toBeVisible()
  await openTrip(a, await sendTrip(b, id))
  await expect(a.getByText(/Updated Kungsleden/)).toBeVisible()

  // Asha takes Ben off.
  await go(a, `/people/${id}`)
  await a.getByRole("button", { name: "Remove" }).click()
  await a.getByRole("button", { name: "Remove Ben" }).click()
  await expect(a.getByText("Ben removed. The others see this when you next sync.")).toBeVisible()
  await expect(a.getByText(/^Taken off by You/)).toBeVisible()
  await expect(a.getByText("Nobody else is on this trip now.")).toBeVisible()
  await go(a, `/invite/${id}`)
  await expect(a.getByText("Nobody else has opened this trip yet.")).toBeVisible()
  await go(a, `/history/${id}`)
  await expect(a.getByText("Took Ben off the trip")).toBeVisible()

  // Ben, still on the trip as far as his phone knows, adds a line and sends it.
  await addLine(b, id, "Reindeer at the hut")
  await openTrip(a, await sendTrip(b, id))
  await expect(a.getByRole("main").getByRole("alert")).toContainText("This file has new changes from Ben, who is off this trip. Nothing was changed.")
  await go(a, `/trip/${id}/2027-07-01`)
  await expect(a.getByText("Reindeer at the hut")).toHaveCount(0)

  // Brought back, his file goes in.
  await go(a, `/people/${id}`)
  await a.getByRole("button", { name: "Bring back" }).click()
  await openTrip(a, await sendTrip(b, id))
  await expect(a.getByText(/Updated Kungsleden/)).toBeVisible()
  await go(a, `/trip/${id}/2027-07-01`)
  await expect(a.getByText("Reindeer at the hut")).toBeVisible()

  // Ben leaves on his own, and both phones say so.
  await go(b, `/people/${id}`)
  await b.getByRole("button", { name: "Leave Kungsleden" }).click()
  await expect(b.getByRole("heading", { name: "You left this trip" })).toBeVisible()
  await expect(b.getByText("Asha sees this when you next sync.", { exact: false })).toBeVisible()
  await expect(b.getByRole("button", { name: "Remove" })).toHaveCount(0)
  await go(b, `/trip/${id}`)
  await expect(b.getByText("You left this trip.")).toBeVisible()
  await openTrip(a, await sendTrip(b, id))
  await expect(a.getByText(/Updated Kungsleden/)).toBeVisible()
  await go(a, `/people/${id}`)
  await expect(a.getByText(/^Left the trip, /)).toBeVisible()
  await go(a, `/history/${id}`)
  await expect(a.getByText("Left the trip")).toBeVisible()

  // He changes his mind: his own Undo comes in by file.
  await go(b, `/people/${id}`)
  await b.getByRole("button", { name: "Undo" }).click()
  await expect(b.getByRole("button", { name: "Leave Kungsleden" })).toBeVisible()
  await openTrip(a, await sendTrip(b, id))
  await expect(a.getByText(/Updated Kungsleden/)).toBeVisible()
  await go(a, `/people/${id}`)
  await expect(a.getByRole("button", { name: "Remove" })).toBeVisible()
})
