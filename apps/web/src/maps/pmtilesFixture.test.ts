import { PMTiles, type Source } from "pmtiles"
import { describe, expect, it } from "vitest"
import { emptyVectorTile, pmtilesFixture, tilesIn } from "../../scripts/pmtiles-fixture.js"

// The test archive must be one the app's own reader (pmtiles 4.5.0) reads,
// or browser tests of saving a trip map would test nothing.

function reader(bytes: Uint8Array): PMTiles {
  const source: Source = {
    getKey: () => `fixture-${bytes.length}`,
    getBytes: async (offset, length) => ({ data: bytes.slice(offset, offset + length).buffer as ArrayBuffer }),
  }
  return new PMTiles(source)
}

describe("the PMTiles test archive", () => {
  it("reads back: header, metadata and every tile", async () => {
    const bytes = pmtilesFixture({ name: "Small" })
    const p = reader(bytes)
    const h = await p.getHeader()
    expect(h).toMatchObject({ specVersion: 3, minZoom: 0, maxZoom: 2, tileType: 1, numAddressedTiles: 21, clustered: true, leafDirectoryLength: 0 })
    expect(await p.getMetadata()).toMatchObject({ name: "Small" })
    const empty = emptyVectorTile()
    for (const t of tilesIn([-180, -85, 180, 85], 0, 2)) {
      const got = await p.getZxy(t.z, t.x, t.y)
      expect(new Uint8Array(got!.data)).toEqual(empty)
    }
  })

  it("keeps each tile's own bytes, and has nothing where no tile was given", async () => {
    const tiles = [
      { z: 0, x: 0, y: 0, data: new Uint8Array([1, 2, 3]) },
      { z: 3, x: 4, y: 2, data: new Uint8Array([9]) },
      { z: 3, x: 1, y: 1 },
    ]
    const p = reader(pmtilesFixture({ tiles }))
    expect(new Uint8Array((await p.getZxy(0, 0, 0))!.data)).toEqual(new Uint8Array([1, 2, 3]))
    expect(new Uint8Array((await p.getZxy(3, 4, 2))!.data)).toEqual(new Uint8Array([9]))
    expect(new Uint8Array((await p.getZxy(3, 1, 1))!.data)).toEqual(emptyVectorTile())
    expect(await p.getZxy(3, 0, 0)).toBeUndefined()
  })

  it("uses leaf directories when the root would not fit in the first fetch", async () => {
    // Every tile from zoom 0 to 7: 21,845 of them.
    const tiles = tilesIn([-180, -85, 180, 85], 0, 7).map((t) => ({ ...t, data: new Uint8Array([t.z, t.x % 256, t.y % 256]) }))
    expect(tiles.length).toBe(21845)
    const p = reader(pmtilesFixture({ tiles }))
    const h = await p.getHeader()
    expect(h.leafDirectoryLength).toBeGreaterThan(0)
    expect(h.rootDirectoryOffset + h.rootDirectoryLength).toBeLessThanOrEqual(16384)
    for (const t of [tiles[0]!, tiles[tiles.length - 1]!, ...tiles.filter((_, i) => i % 997 === 0)]) {
      expect(new Uint8Array((await p.getZxy(t.z, t.x, t.y))!.data)).toEqual(t.data)
    }
  })

  it("lists the tiles around a trip", () => {
    // Around Svolvær, Lofoten: one tile at zoom 0, a handful at zoom 14.
    const tiles = tilesIn([14.5, 68.2, 14.6, 68.25], 0, 14)
    expect(tiles.filter((t) => t.z === 0)).toEqual([{ z: 0, x: 0, y: 0 }])
    expect(tiles.filter((t) => t.z === 14).length).toBeGreaterThan(4)
    expect(new Set(tiles.map((t) => `${t.z}/${t.x}/${t.y}`)).size).toBe(tiles.length)
  })
})
