import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "@playwright/test"

// The first script draws the frame before Automerge's WASM has compiled
// (loading.ts, D37 plan section 2.1). It must stay free of MapLibre,
// pmtiles and Automerge, and small. Reads the build the web server made;
// no browser needed, so it runs once. Its partner, src/firstScript.test.ts,
// finds the import that would break this before anything is built.

/** About 230 kB: the first script was about 223 kB before map downloads joined the frame. */
const LIMIT = 230 * 1024

test("the first script has no maps code or Automerge, and stays small", ({ browserName }) => {
  test.skip(browserName !== "chromium", "Reads the build only: once is enough")
  const assets = join(import.meta.dirname, "..", "dist", "assets")
  const entries = readdirSync(assets).filter((f) => /^index-[\w-]+\.js$/.test(f))
  expect(entries).toHaveLength(1)
  const bytes = readFileSync(join(assets, entries[0]!))
  const code = bytes.toString("utf8").toLowerCase()
  for (const name of ["maplibre", "pmtiles", "automerge"]) expect(code.includes(name), `the first script mentions ${name}`).toBe(false)
  expect(bytes.length).toBeLessThan(LIMIT)
})
