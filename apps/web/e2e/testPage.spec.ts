import { expect, test } from "@playwright/test"
import { go, startAndOpenTestPage } from "./helpers.js"

const IPV4 = /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/
const MDNS_NAME = /[0-9a-f-]{8,}\.local/


test("shows each step in plain words, and a report with no addresses", async ({ page }) => {
  await startAndOpenTestPage(page, false)
  const attempt = page.getByRole("article", { name: "Attempt 1" })
  await expect(attempt).toContainText("Started here: Waiting for the other phone")
  await expect(attempt).toContainText("Finding this phone on the network")
  await expect(attempt).toContainText("Code ready to show")
  await expect(attempt.getByLabel("Addresses found here")).not.toHaveText("not known")
  await expect(page.getByLabel("Same version")).toHaveText("No other phone heard from yet")

  const report = (await page.getByLabel("Report").textContent())!
  expect(report).toContain("Hutbook sync test report")
  expect(report).toContain("Connection attempts: 1")
  expect(report).not.toMatch(IPV4)
  expect(report).not.toMatch(MDNS_NAME)

  // Going back keeps the attempt: the connection isn't dropped by looking.
  await page.getByRole("link", { name: "Back to settings" }).click()
  await go(page, "Sync")
  await expect(page.getByRole("img", { name: "Your code as a QR code" })).toBeVisible()
})
