import { expect, test, type Page } from "@playwright/test"

// "Opening your trips" (design 07) is for the first open of this phone's
// storage only. Moving between screens afterwards must never show it again,
// not even for a moment.

declare global {
  interface Window {
    openingSeen: string[]
    openingOverScreen: boolean
  }
}

/**
 * Notes every time the opening screen is put on the page, with the screen it
 * was on, and whether it was ever still there once a screen had its headline.
 */
async function watchOpening(page: Page) {
  await page.addInitScript(() => {
    window.openingSeen = []
    window.openingOverScreen = false
    const isOpening = (n: Node) => n instanceof Element && (n.matches(".opening") || !!n.querySelector(".opening") || !!n.textContent?.includes("Opening your trips"))
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (isOpening(n)) window.openingSeen.push(location.hash || "#")
      if (document.querySelector(".opening") && document.querySelector(".page h1:not(.opening-title)")) window.openingOverScreen = true
    }).observe(document, { subtree: true, childList: true })
  })
}

async function to(page: Page, hash: string, heading: RegExp | string) {
  await page.evaluate((h) => (location.hash = h), hash)
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible()
}

test("moving between screens never shows the opening screen again", async ({ page }) => {
  await watchOpening(page)
  await page.goto("/#new")
  await page.getByLabel("First day").fill("2027-07-01")
  await page.getByLabel("Last day").fill("2027-07-03")
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "A trip in July" })).toBeVisible()
  await expect(page.getByText("Opening your trips")).toHaveCount(0)
  const trip = new URL(page.url()).hash
  // From here on, the first open is over.
  await page.evaluate(() => (window.openingSeen = []))

  const menu = page.getByRole("navigation", { name: "Main menu" })
  for (let round = 0; round < 2; round++) {
    await menu.getByRole("link", { name: "Trips", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Your trips" })).toBeVisible()
    await page.getByRole("link", { name: /A trip in July/ }).click()
    await expect(page.getByRole("heading", { level: 1, name: "A trip in July" })).toBeVisible()
    await to(page, `${trip}/2027-07-02`, /2 July/)
    await to(page, `${trip.replace("#trip/", "#ideas/")}`, /Ideas for/)
    await menu.getByRole("link", { name: "Settings", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()
    await menu.getByRole("link", { name: "Sync", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1, name: "No internet needed" })).toBeVisible()
    await menu.getByRole("link", { name: "Here", exact: true }).click()
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
    await page.goBack()
    await page.goBack()
    await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()
  }

  expect(await page.evaluate(() => window.openingSeen)).toEqual([])
  expect(await page.evaluate(() => window.openingOverScreen)).toBe(false)
})

test("the opening screen shows on a cold start, then goes", async ({ page }) => {
  await watchOpening(page)
  await page.goto("/#settings")
  await expect(page.getByRole("heading", { level: 1, name: "Your settings" })).toBeVisible()
  await expect(page.getByText("Opening your trips")).toHaveCount(0)
  expect(await page.evaluate(() => window.openingSeen)).toEqual(["#settings"])
  // Gone the moment storage is open, not fading out over the screen.
  expect(await page.evaluate(() => window.openingOverScreen)).toBe(false)
})
