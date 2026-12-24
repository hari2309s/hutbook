import { zxyToTileId } from "pmtiles"

// A tiny, valid PMTiles v3 archive for tests (plan section 7, approved by
// the owner on 24 December 2026), so browser tests can serve map tiles with
// `page.route` and never reach Protomaps. No dependency: it uses only the
// tile numbering from `pmtiles`, which the app already has.
//
// Layout, as the spec has it: the 127-byte header, the root directory,
// the metadata, leaf directories (only when the root would not fit in the
// first 16 KiB, which is all a reader fetches first), then the tiles. No
// compression anywhere, and each tile is stored once, in tile order.
//
// To write one to a file: `node scripts/write-pmtiles-fixture.ts out.pmtiles`.

export type FixtureTile = { z: number; x: number; y: number; data?: Uint8Array }

export type FixtureOptions = {
  /** Default: every tile at zooms 0 to 2. Each gets an empty vector tile unless it brings its own bytes. */
  tiles?: FixtureTile[]
  /** West, south, east, north. Default: the whole world. */
  bounds?: [number, number, number, number]
  /** Goes in the metadata. */
  name?: string
}

const HEADER = 127
const FIRST_FETCH = 16384
const NONE = 1 // compression: none
const MVT = 1 // tile type: Mapbox Vector Tile

/** A vector tile with one layer and nothing in it: valid, and draws as empty. */
export function emptyVectorTile(layer = "earth"): Uint8Array {
  const name = new TextEncoder().encode(layer)
  // Layer: version 2 (field 15), name (field 1), extent 4096 (field 5).
  const body = [0x78, 0x02, 0x0a, name.length, ...name, 0x28, 0x80, 0x20]
  // Tile: one layer (field 3).
  return new Uint8Array([0x1a, body.length, ...body])
}

/** Every tile touching a box, at each zoom from `minZoom` to `maxZoom`. */
export function tilesIn(bounds: [number, number, number, number], minZoom: number, maxZoom: number): FixtureTile[] {
  const [w, s, e, n] = bounds
  const out: FixtureTile[] = []
  for (let z = minZoom; z <= maxZoom; z++) {
    const [x0, y0] = tileAt(w, n, z)
    const [x1, y1] = tileAt(e, s, z)
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push({ z, x, y })
  }
  return out
}

function tileAt(lon: number, lat: number, z: number): [number, number] {
  const size = 2 ** z
  const r = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180
  const x = Math.floor(((lon + 180) / 360) * size)
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * size)
  return [Math.max(0, Math.min(size - 1, x)), Math.max(0, Math.min(size - 1, y))]
}

type Entry = { tileId: number; offset: number; length: number; runLength: number }

function varint(out: number[], n: number) {
  // Arithmetic, not bit operations: tile ids and offsets can pass 2^31.
  while (n >= 0x80) {
    out.push((n % 0x80) | 0x80)
    n = Math.floor(n / 0x80)
  }
  out.push(n)
}

function directory(entries: Entry[]): Uint8Array {
  const out: number[] = []
  varint(out, entries.length)
  let last = 0
  for (const e of entries) {
    varint(out, e.tileId - last)
    last = e.tileId
  }
  for (const e of entries) varint(out, e.runLength)
  for (const e of entries) varint(out, e.length)
  entries.forEach((e, i) => {
    const prev = entries[i - 1]
    // 0 means "straight after the previous one"; otherwise offset + 1.
    varint(out, i > 0 && prev && e.offset === prev.offset + prev.length ? 0 : e.offset + 1)
  })
  return new Uint8Array(out)
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** The archive's bytes. */
export function pmtilesFixture(opts: FixtureOptions = {}): Uint8Array {
  const tiles = (opts.tiles ?? tilesIn([-180, -85, 180, 85], 0, 2)).map((t) => ({ ...t, id: zxyToTileId(t.z, t.x, t.y) }))
  if (tiles.length === 0) throw new Error("A PMTiles archive needs at least one tile")
  tiles.sort((a, b) => a.id - b.id)
  if (tiles.some((t, i) => i > 0 && tiles[i - 1]!.id === t.id)) throw new Error("The same tile is listed twice")

  const fallback = emptyVectorTile()
  const datas = tiles.map((t) => t.data ?? fallback)
  const entries: Entry[] = []
  let offset = 0
  tiles.forEach((t, i) => {
    const length = datas[i]!.length
    entries.push({ tileId: t.id, offset, length, runLength: 1 })
    offset += length
  })
  const tileData = concat(datas)

  // The root, or a root of leaves if it is too big for the first fetch.
  let root: Uint8Array = directory(entries)
  let leaves: Uint8Array = new Uint8Array(0)
  if (HEADER + root.length > FIRST_FETCH) {
    const leafParts: Uint8Array[] = []
    const rootEntries: Entry[] = []
    let leafOffset = 0
    for (let i = 0; i < entries.length; i += 2048) {
      const leaf = directory(entries.slice(i, i + 2048))
      rootEntries.push({ tileId: entries[i]!.tileId, offset: leafOffset, length: leaf.length, runLength: 0 })
      leafParts.push(leaf)
      leafOffset += leaf.length
    }
    root = directory(rootEntries)
    leaves = concat(leafParts)
    if (HEADER + root.length > FIRST_FETCH) throw new Error("Too many tiles for a test archive")
  }

  const [w, s, e, n] = opts.bounds ?? [-180, -85, 180, 85]
  const zooms = tiles.map((t) => t.z)
  const minZoom = Math.min(...zooms)
  const maxZoom = Math.max(...zooms)
  const metadata = new TextEncoder().encode(
    JSON.stringify({
      name: opts.name ?? "Test map",
      description: "Made for tests by scripts/pmtiles-fixture.ts. Not real map data.",
      vector_layers: [{ id: "earth", fields: {}, minzoom: minZoom, maxzoom: maxZoom }],
    }),
  )

  const rootOffset = HEADER
  const metadataOffset = rootOffset + root.length
  const leafOffset = metadataOffset + metadata.length
  const tileOffset = leafOffset + leaves.length

  const header = new Uint8Array(HEADER)
  const view = new DataView(header.buffer)
  header.set(new TextEncoder().encode("PMTiles"), 0)
  view.setUint8(7, 3)
  const u64 = (at: number, v: number) => {
    view.setUint32(at, v % 2 ** 32, true)
    view.setUint32(at + 4, Math.floor(v / 2 ** 32), true)
  }
  u64(8, rootOffset)
  u64(16, root.length)
  u64(24, metadataOffset)
  u64(32, metadata.length)
  u64(40, leafOffset)
  u64(48, leaves.length)
  u64(56, tileOffset)
  u64(64, tileData.length)
  u64(72, tiles.length) // addressed tiles
  u64(80, tiles.length) // tile entries
  u64(88, tiles.length) // tile contents
  view.setUint8(96, 1) // clustered: tiles are in tile order
  view.setUint8(97, NONE)
  view.setUint8(98, NONE)
  view.setUint8(99, MVT)
  view.setUint8(100, minZoom)
  view.setUint8(101, maxZoom)
  const e7 = (deg: number) => Math.round(deg * 1e7)
  view.setInt32(102, e7(w), true)
  view.setInt32(106, e7(s), true)
  view.setInt32(110, e7(e), true)
  view.setInt32(114, e7(n), true)
  view.setUint8(118, minZoom)
  view.setInt32(119, e7((w + e) / 2), true)
  view.setInt32(123, e7((s + n) / 2), true)

  return concat([header, root, metadata, leaves, tileData])
}
