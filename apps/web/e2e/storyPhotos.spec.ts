import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"

// Photos in a finished trip's book (D51, designs 80 to 82c): picked through
// the phone's own picker, set on the day each was taken, kept on this phone,
// then captioned, moved, made the cover, taken out and put back.

/** A JPEG drawn in the page, with a camera date written in by hand when given. */
async function jpeg(page: Page, w: number, h: number, shade: string, taken?: string): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ({ w, h, shade }) => {
      const c = new OffscreenCanvas(w, h)
      const g = c.getContext("2d")!
      g.fillStyle = shade
      g.fillRect(0, 0, w, h)
      const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.9 })
      let s = ""
      for (const x of new Uint8Array(await blob.arrayBuffer())) s += String.fromCharCode(x)
      return btoa(s)
    },
    { w, h, shade },
  )
  const raw = Buffer.from(b64, "base64")
  if (!taken) return raw
  // An EXIF block as a camera writes it: one entry, DateTime (0x0132), 20 bytes at offset 26.
  const tiff = Buffer.alloc(46)
  tiff.write("MM", 0, "latin1")
  tiff.writeUInt16BE(0x2a, 2)
  tiff.writeUInt32BE(8, 4)
  tiff.writeUInt16BE(1, 8)
  tiff.writeUInt16BE(0x0132, 10)
  tiff.writeUInt16BE(2, 12)
  tiff.writeUInt32BE(20, 14)
  tiff.writeUInt32BE(26, 18)
  tiff.write(`${taken}\0`, 26, "latin1")
  const app1 = Buffer.alloc(10)
  app1.writeUInt16BE(0xffe1, 0)
  app1.writeUInt16BE(2 + 6 + tiff.length, 2)
  app1.write("Exif\0\0", 4, "latin1")
  return Buffer.concat([raw.subarray(0, 2), app1, tiff, raw.subarray(2)])
}

test("photos in a finished trip's book", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/name")
  await page.getByRole("textbox", { name: "Your name" }).fill("John")
  await page.getByRole("button", { name: /^(Save name|Continue)$/ }).click()
  await page.getByRole("radio", { name: /^Not now/ }).check()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await page.goto("/new")
  await page.getByRole("textbox", { name: "Trip name" }).fill("Amsterdam, tulips and windmills")
  await page.getByLabel("First day").fill("2026-04-12")
  await page.getByLabel("Last day").fill("2026-04-16")
  await page.getByRole("button", { name: "Start planning" }).click()
  await expect(page.getByRole("heading", { level: 1, name: /Amsterdam/ })).toBeVisible()
  const trip = new URL(page.url()).pathname.split("/")[2]!

  // Five days, 4 photos each.
  await page.goto(`/story/${trip}`)
  await expect(page.getByRole("heading", { level: 1, name: "Five days, one book" })).toBeVisible()
  await expect(page.getByText("Room for 20 more photos")).toBeVisible()

  // One taken on the 14th, one with no date, one taken in May.
  const files = [
    { name: "tulips.jpg", mimeType: "image/jpeg", buffer: await jpeg(page, 1200, 800, "#7a5a4a", "2026:04:14 14:12:00") },
    { name: "nodate.jpg", mimeType: "image/jpeg", buffer: await jpeg(page, 600, 900, "#5a6a4a") },
    { name: "may.jpg", mimeType: "image/jpeg", buffer: await jpeg(page, 900, 900, "#4a4a5a", "2026:05:05 09:00:00") },
  ]
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Add photos", exact: true }).click()
  await (await chooser).setFiles(files)
  await expect(page.getByRole("heading", { level: 1, name: "Three photos, by day" })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText("Two photos need a day")).toBeVisible()
  await expect(page.getByText("Taken at 14:12")).toBeVisible()
  // The one with no date comes last among those waiting.
  await page.getByRole("combobox", { name: "Day for this photo" }).nth(1).selectOption("2026-04-13")
  await expect(page.getByText("It was taken on 5 May, 19 days after the trip.")).toBeVisible()
  await page.getByRole("button", { name: "Keep them" }).click()

  await expect(page.getByRole("heading", { level: 1, name: "Five days, one book" })).toBeVisible()
  await expect(page.getByText("Room for 17 more photos")).toBeVisible()
  await expect(page.getByText("One photo needs a day")).toBeVisible()

  // One photo: caption, cover, move, take out, put back.
  await page.getByRole("link", { name: /^Photo 1 of 1, Tue 14 April/ }).click()
  await expect(page.getByText(/^Photo \d of 3$/)).toBeVisible()
  await page.getByRole("textbox", { name: "Caption" }).fill("The first field past Lisse")
  await page.getByRole("textbox", { name: "Caption" }).press("Enter")
  await page.getByRole("button", { name: "Cover photo" }).click()
  await expect(page.getByRole("button", { name: "Cover photo" })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "Move to another day" }).click()
  await page.getByRole("button", { name: "Wed 15 April" }).click()
  await expect(page.getByRole("definition").getByText("Wed 15 April")).toBeVisible()
  await page.getByRole("button", { name: "Take it out" }).click()
  await expect(page.getByRole("heading", { name: "Taken out of the book" })).toBeVisible()
  await expect(page.getByText(/It isn’t deleted\..*There’s room for 18 more now\./)).toBeVisible()
  await page.getByRole("button", { name: "Put it back" }).click()
  await expect(page.getByRole("textbox", { name: "Caption" })).toHaveValue("The first field past Lisse")
  // Taken out, it stopped being the cover.
  await expect(page.getByRole("button", { name: "Cover photo" })).toHaveAttribute("aria-pressed", "false")

  // Still there after a reload: the picture is kept on this phone.
  await page.reload()
  await expect(page.getByRole("img", { name: "The first field past Lisse" })).toBeVisible()
  await page.getByRole("link", { name: "Back to the book" }).click()
  await expect(page.getByRole("link", { name: /Photo 1 of 1, Wed 15 April/ })).toBeVisible()

  // A line kept out of the book (D53): shown here, never in the book.
  await page.getByRole("button", { name: /: add a line$/ }).first().click()
  await page.getByRole("textbox", { name: /^Your line for/ }).fill("Only for the two of us")
  await page.getByRole("checkbox", { name: /Keep it out of the book/ }).check()
  await page.getByRole("button", { name: "Keep this line" }).click()
  await expect(page.getByText(", not in the book")).toBeVisible()

  // The book (D52): read it first, then download it as one file. Never "saved".
  await page.getByRole("link", { name: "Read the book" }).click()
  await expect(page.locator("iframe[title='The book, as it will be saved']")).toBeVisible({ timeout: 60_000 })
  await page.getByRole("button", { name: "Save the book" }).click()
  await expect(page.getByText(/^One file, /)).toBeVisible({ timeout: 60_000 })
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download the book" }).click()
  // WebKit on Linux turns the spaces into underscores when it saves a download.
  expect((await download).suggestedFilename().replaceAll("_", " ")).toBe("Amsterdam, tulips and windmills.html")
  // The photos go to people only inside the book (D52): each is in the file
  // itself, and nothing points back to this phone.
  const html = await readFile(await (await download).path(), "utf8")
  expect(html.match(/<img [^>]*src="data:image\/(jpeg|webp|png);base64,/g)?.length).toBe(2)
  expect(html).not.toContain("blob:")
  expect(html).toContain("img-src data:")
  expect(html).not.toContain("Only for the two of us")
  await expect(page.getByText("Downloading.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Download again" })).toBeVisible()
})
