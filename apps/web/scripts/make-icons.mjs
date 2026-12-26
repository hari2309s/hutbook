// Makes every icon size from public/icons/icon-512.png, the app icon (D19),
// and the browser tab's from public/icons/favicon.svg, the same picture
// without its clay square.
// Run with: node scripts/make-icons.mjs
// Draws in a headless browser (Playwright, already used for tests), so no
// image library is needed.

import { chromium } from "@playwright/test"
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons")
const icon = "data:image/png;base64," + readFileSync(join(dir, "icon-512.png")).toString("base64")
const tab = "data:image/svg+xml;base64," + readFileSync(join(dir, "favicon.svg")).toString("base64")

// File, size in px, share of the square the picture fills, background, source.
// Phones cut maskable icons into circles, and iPhones fill see-through
// corners with black, so those two get white and room around the picture.
// The tab's has no background at all.
const JOBS = [
  ["icon-192.png", 192, 1, null, icon],
  ["maskable-512.png", 512, 0.72, "#FFFFFF", icon],
  ["apple-touch-icon.png", 180, 0.84, "#FFFFFF", icon],
  ["favicon-32.png", 32, 1, null, tab],
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, size, share, bg, src] of JOBS) {
  const data = await page.evaluate(
    async ({ src, size, share, bg }) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const c = document.createElement("canvas")
      c.width = c.height = size
      const g = c.getContext("2d")
      g.imageSmoothingQuality = "high"
      if (bg) {
        g.fillStyle = bg
        g.fillRect(0, 0, size, size)
      }
      const s = size * share
      const o = (size - s) / 2
      g.drawImage(img, o, o, s, s)
      return c.toDataURL("image/png").split(",")[1]
    },
    { src, size, share, bg },
  )
  writeFileSync(join(dir, file), Buffer.from(data, "base64"))
  console.log(file)
}
await browser.close()
