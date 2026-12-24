import { describe, expect, it } from "vitest"
import type { SavedArea } from "../platform/mapStore.js"
import { covers, learnStrip, stripShape, tileLat, tileLon, tileX, tileY, usableAt } from "./areas.js"

const Z = 14

function area(kind: "strip" | "area" | undefined): SavedArea {
  return {
    id: `trip-${kind}`,
    name: "Test",
    about: "",
    bounds: [10, 46, 10.2, 46.1],
    bytes: 1,
    stored: 1,
    complete: true,
    builtAt: "2026-12-01",
    source: "OpenStreetMap",
    savedAt: "2026-12-01T00:00:00Z",
    tiles: { total: 0, done: 0, build: "20261201.pmtiles", maxzoom: Z, kind, listed: true, checkedAt: "2026-12-01T00:00:00Z" },
  }
}

/** The middle of a street-level tile. */
const middle = (x: number, y: number) => ({ lat: (tileLat(y, Z) + tileLat(y + 1, Z)) / 2, lon: (tileLon(x, Z) + tileLon(x + 1, Z)) / 2 })

describe("where a saved map reaches", () => {
  // Three tiles in an L, inside the box, and one more inside the box that wasn't saved.
  const x0 = tileX(10.05, Z)
  const y0 = tileY(46.05, Z)
  const saved = [
    [x0, y0],
    [x0 + 1, y0],
    [x0, y0 + 1],
  ]
  const list = [`0/0/0`, ...saved.map(([x, y]) => `${Z}/${x}/${y}`)].join(",")

  it("a whole-area map covers its box", () => {
    const a = area("area")
    const p = middle(x0 + 1, y0 + 1)
    expect(covers(a, p.lat, p.lon)).toBe(true)
    expect(covers(a, 47, 10.1)).toBe(false)
  })

  it("a strip covers only the tiles it saved, not the rest of its box", () => {
    const a = area("strip")
    learnStrip(a, list)
    for (const [x, y] of saved) expect(covers(a, middle(x!, y!).lat, middle(x!, y!).lon)).toBe(true)
    const off = middle(x0 + 1, y0 + 1)
    expect(covers(a, off.lat, off.lon)).toBe(false)
    expect(usableAt([a], off.lat, off.lon)).toBeUndefined()
  })

  it("a strip whose tiles weren't read covers nothing", () => {
    const a = area("strip")
    const p = middle(x0, y0)
    expect(covers(a, p.lat, p.lon)).toBe(false)
  })

  it("the strip's line runs along the edges of its tiles, round the outside only", () => {
    const a = area("strip")
    learnStrip(a, list)
    const shape = stripShape(a)!
    // An L of three tiles has six sides: two rows of ground.
    expect(shape.ground).toHaveLength(2)
    expect(shape.edge).toHaveLength(6)
    const lons = new Set(shape.edge.flat().map((c) => c[0]))
    const lats = new Set(shape.edge.flat().map((c) => c[1]))
    expect([...lons].sort()).toEqual([tileLon(x0, Z), tileLon(x0 + 1, Z), tileLon(x0 + 2, Z)].sort())
    expect([...lats].sort()).toEqual([tileLat(y0, Z), tileLat(y0 + 1, Z), tileLat(y0 + 2, Z)].sort())
    expect(stripShape(area("area"))).toBeUndefined()
  })
})
