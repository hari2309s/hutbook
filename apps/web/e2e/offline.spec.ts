import { expect, test } from "@playwright/test"
import { addItem as add, go } from "./helpers.js"

test("after one visit, the app opens with no network", async ({ page, context }) => {
  await page.goto("/#list")
  await add(page, "Tent")
  // Wait until the offline cache is installed and active.
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    if (!registration.active) throw new Error("No active service worker")
  })

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole("textbox", { name: "New item" })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole("list", { name: "Items" })).toContainText("Tent")

  // Editing still works offline, and is kept.
  await add(page, "Stove")
  await page.reload()
  await expect(page.getByRole("list", { name: "Items" })).toContainText("Stove")
})

test("the app never asks another site for anything", async ({ page, baseURL }) => {
  const elsewhere: string[] = []
  page.on("request", (r) => {
    const url = r.url()
    if (!url.startsWith(baseURL!) && !url.startsWith("data:") && !url.startsWith("blob:")) elsewhere.push(url)
  })
  await page.goto("/#list")
  await add(page, "Tent")
  await go(page, "Sync")
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page.getByRole("img", { name: "Your code as a QR code" })).toBeVisible({ timeout: 15_000 })
  expect(elsewhere).toEqual([])
})

test("the install manifest names the app and its icons", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json()
  expect(manifest).toMatchObject({ name: "Hutbook", display: "standalone", start_url: "/" })
  for (const icon of manifest.icons) {
    expect((await request.get(icon.src)).ok()).toBe(true)
  }
})
