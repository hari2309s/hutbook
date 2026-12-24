import { writeFileSync } from "node:fs"
import { pmtilesFixture, tilesIn } from "./pmtiles-fixture.ts"

// Writes a test PMTiles archive to a file, for trying the map by hand.
//   node scripts/write-pmtiles-fixture.ts out.pmtiles [west south east north maxzoom]
// Without a box: every tile at zooms 0 to 2. Not real map data.

const [out, ...rest] = process.argv.slice(2)
if (!out) {
  console.error("Usage: node scripts/write-pmtiles-fixture.ts out.pmtiles [west south east north maxzoom]")
  process.exit(1)
}
const nums = rest.map(Number)
const box = nums.length >= 4 ? ([nums[0], nums[1], nums[2], nums[3]] as [number, number, number, number]) : undefined
const bytes = pmtilesFixture(box ? { bounds: box, tiles: tilesIn(box, 0, nums[4] ?? 10) } : {})
writeFileSync(out, bytes)
console.log(`Wrote ${bytes.length} bytes to ${out}`)
