import { PbfWriter } from "pbf"
import { describe, expect, it } from "vitest"
import { emptyVectorTile } from "../../scripts/pmtiles-fixture.js"
import { bestMatches, fold, indoorKind, kindWords, matchTier, type Candidate } from "./mapMatch.js"
import { placesInTile } from "./mapTiles.js"

// Offline place search in saved maps: the matching, the ranking, and reading
// names out of a tile. Synthetic tiles only: the test archive's tiles are
// empty, with no places or points of interest in them.

const c = (name: string, lat: number, lon: number, rank = 15, alt: string[] = []): Candidate => ({ name, lat, lon, rank, keys: [name, ...alt].map(fold) })

describe("folding names", () => {
  it("takes off accents and case, and the letters that don't come apart", () => {
    expect(fold("Lübeck")).toBe("lubeck")
    expect(fold("Tromsø")).toBe("tromso")
    expect(fold("  Straße  am   See ")).toBe("strasse am see")
    expect(fold("Łódź")).toBe("lodz")
    expect(fold("ÆRØ")).toBe("aero")
  })
})

describe("matching", () => {
  it("needs two letters", () => {
    expect(matchTier(["oslo"], "o")).toBeUndefined()
    expect(bestMatches([c("Oslo", 59.9, 10.7)], "O")).toEqual([])
  })

  it("matches the whole name, its start, or the start of a word in it", () => {
    expect(matchTier(["neuschwanstein"], "neuschwanstein")).toBe(0)
    expect(matchTier(["neuschwanstein"], "neus")).toBe(1)
    expect(matchTier(["schloss neuschwanstein"], "neus")).toBe(2)
    expect(matchTier(["saint-malo"], "malo")).toBe(2)
    expect(matchTier(["schloss neuschwanstein"], "schwan")).toBeUndefined()
  })

  it("matches other names the map gives a place", () => {
    expect(bestMatches([c("Wien", 48.2, 16.37, 4, ["Vienna"])], "vien").map((p) => p.name)).toEqual(["Wien"])
  })

  it("ranks the name's start before a word in it, then the nearest", () => {
    const near = { lat: 47.56, lon: 10.75 }
    const got = bestMatches(
      [c("Altes Schloss", 47.6, 10.8), c("Schlosspark", 48.5, 11.5), c("Schloss Hohenschwangau", 47.555, 10.74), c("Schloss Neuschwanstein", 47.557, 10.75)],
      "schloss",
      { near, limit: 10 },
    )
    expect(got.map((p) => p.name)).toEqual(["Schloss Neuschwanstein", "Schloss Hohenschwangau", "Schlosspark", "Altes Schloss"])
  })

  it("puts the exact name first, and better known places first when there is no near", () => {
    const got = bestMatches([c("Bergen op Zoom", 51.5, 4.3, 10), c("Bergen", 60.39, 5.32, 6), c("Bergenhus", 60.4, 5.3, 14)], "bergen", { limit: 10 })
    expect(got.map((p) => p.name)).toEqual(["Bergen", "Bergen op Zoom", "Bergenhus"])
  })

  it("keeps one of the same name within about 150 m, and both when further apart", () => {
    const got = bestMatches([c("Kirche", 50, 8), c("Kirche", 50.0008, 8), c("Kirche", 50.01, 8)], "kirche", { limit: 10 })
    expect(got).toHaveLength(2)
    expect(got[1]!.lat).toBe(50.01)
  })

  it("gives at most the limit, five unless asked", () => {
    const many = Array.from({ length: 9 }, (_, i) => c(`Hütte ${i}`, 47 + i / 10, 11))
    expect(bestMatches(many, "hutte")).toHaveLength(5)
    expect(bestMatches(many, "hutte", { limit: 2 })).toHaveLength(2)
  })
})

describe("kinds", () => {
  it("calls only reliably indoor kinds indoors", () => {
    for (const k of ["museum", "gallery", "cinema", "theatre", "library", "aquarium", "planetarium", "mall"]) expect(indoorKind(k), k).toBe(true)
    for (const k of ["castle", "place_of_worship", "station", "viewpoint", "attraction", "zoo", "village", "art"]) expect(indoorKind(k), k).toBe(false)
  })

  it("says kinds in plain words", () => {
    expect(kindWords("station")).toBe("Train stop")
    expect(kindWords("halt")).toBe("Train stop")
    expect(kindWords("castle")).toBe("Castle")
    expect(kindWords("village")).toBe("Village")
    expect(kindWords("peak")).toBe("Peak")
    expect(kindWords("ski_resort")).toBe("Ski resort")
    expect(kindWords("")).toBe("Place")
  })
})

// ---------------------------------------------------------------- a tile

type Value = string | number
type Feature = { type: 1 | 2 | 3; geometry: number[]; props: Record<string, Value> }

const zz = (n: number) => (n << 1) ^ (n >> 31)
/** Point geometry: one MoveTo for each point, as the vector tile format has it. */
const points = (...pts: [number, number][]) => {
  const out = [(pts.length << 3) | 1]
  let x = 0
  let y = 0
  for (const [px, py] of pts) {
    out.push(zz(px - x), zz(py - y))
    x = px
    y = py
  }
  return out
}
/** A closed square, as an area would be. */
const square = (x: number, y: number, s: number) => [9, zz(x), zz(y), (3 << 3) | 2, zz(s), 0, 0, zz(s), zz(-s), 0, 15]

function vectorTile(layers: Record<string, Feature[]>, extent = 4096): Uint8Array {
  const pbf = new PbfWriter()
  for (const [name, features] of Object.entries(layers)) {
    pbf.writeMessage(
      3,
      (_: unknown, p: PbfWriter) => {
        p.writeVarintField(15, 2)
        p.writeStringField(1, name)
        const keys: string[] = []
        const values: Value[] = []
        const index = <T>(list: T[], v: T) => (list.includes(v) ? list.indexOf(v) : list.push(v) - 1)
        for (const f of features) {
          const tags = Object.entries(f.props).flatMap(([k, v]) => [index(keys, k), index(values, v)])
          p.writeMessage(
            2,
            (_f: unknown, q: PbfWriter) => {
              q.writePackedVarint(2, tags)
              q.writeVarintField(3, f.type)
              q.writePackedVarint(4, f.geometry)
            },
            null,
          )
        }
        for (const k of keys) p.writeStringField(3, k)
        for (const v of values) p.writeMessage(4, (_v: unknown, q: PbfWriter) => (typeof v === "string" ? q.writeStringField(1, v) : q.writeDoubleField(3, v)), null)
        p.writeVarintField(5, extent)
      },
      null,
    )
  }
  return pbf.finish()
}

/** The tile edges, as the map's own numbering has them. */
const lonAt = (x: number, z: number) => (x / 2 ** z) * 360 - 180
const latAt = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

describe("reading names out of a tile", () => {
  const z = 14
  const x = 8681
  const y = 5765

  it("finds nothing in the test archive's empty tiles", () => {
    expect(placesInTile(emptyVectorTile(), z, x, y)).toEqual([])
    expect(placesInTile(new Uint8Array(0), z, x, y)).toEqual([])
  })

  it("reads named points from places and pois exactly where the tile has them", () => {
    const tile = vectorTile({
      places: [{ type: 1, geometry: points([0, 0]), props: { name: "Schwangau", kind: "locality", kind_detail: "village", min_zoom: 11, population: 3300 } }],
      pois: [
        { type: 1, geometry: points([2048, 2048]), props: { name: "Schloss Neuschwanstein", "name:en": "Neuschwanstein Castle", kind: "castle", min_zoom: 13 } },
        { type: 1, geometry: points([100, 4000]), props: { name: "Museum der bayerischen Könige", kind: "museum" } },
        { type: 1, geometry: points([300, 300]), props: { kind: "bench" } },
      ],
    })
    const got = placesInTile(tile, z, x, y)
    expect(got.map((p) => [p.name, p.kind, p.rank])).toEqual([
      ["Schwangau", "village", 11],
      ["Schloss Neuschwanstein", "castle", 13],
      ["Museum der bayerischen Könige", "museum", 99],
    ])
    expect(got[0]!.lon).toBeCloseTo(lonAt(x, z), 10)
    expect(got[0]!.lat).toBeCloseTo(latAt(y, z), 10)
    expect(got[1]!.lon).toBeCloseTo(lonAt(x + 0.5, z), 10)
    expect(got[1]!.lat).toBeCloseTo(latAt(y + 0.5, z), 10)
    expect(got[1]!.alt).toEqual(["Neuschwanstein Castle"])
  })

  it("leaves out areas and lines, and the copies of a neighbour's points at the edges", () => {
    const tile = vectorTile({
      pois: [
        { type: 3, geometry: square(100, 100, 50), props: { name: "Museum", kind: "museum" } },
        { type: 1, geometry: points([-20, 500]), props: { name: "Over the edge", kind: "peak" } },
        { type: 1, geometry: points([4096, 500]), props: { name: "Next tile", kind: "peak" } },
        { type: 1, geometry: points([10, 10], [4100, 10]), props: { name: "Two points", kind: "peak" } },
      ],
    })
    expect(placesInTile(tile, z, x, y).map((p) => p.name)).toEqual(["Two points"])
  })

  it("reads older builds' pmap:kind", () => {
    const tile = vectorTile({ pois: [{ type: 1, geometry: points([5, 5]), props: { name: "Hut", "pmap:kind": "alpine_hut", "pmap:min_zoom": 14 } }] })
    expect(placesInTile(tile, z, x, y)).toMatchObject([{ name: "Hut", kind: "alpine_hut", rank: 14 }])
  })
})
