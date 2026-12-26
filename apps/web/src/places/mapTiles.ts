import type { Waterway } from "@hutbook/core"
import { VectorTile } from "@mapbox/vector-tile"
import { PbfReader } from "pbf"

// Reading named places, and waterways, out of one saved map tile (Protomaps
// basemap, D13, D14). Only mapSearch.ts and crossings.ts import this, and
// they are loaded only when someone searches or opens the climb, so the
// first script never carries vector tile code.
//
// What the tiles really carry (Protomaps basemap v4, checked against its
// layer docs and its Pois.java on 25 December 2026):
// - `places`: points. `name`, `kind` (country, region, locality,
//   macrohood, neighbourhood), `kind_detail` (city, town, village, hamlet,
//   suburb, quarter, isolated_dwelling...), `population`, `min_zoom`.
// - `pois`: points only. Named areas are already a point on their surface,
//   made when the map was built; unnamed areas are left out. `name`, `kind`
//   (the OSM tag's own value: museum, castle, station, halt, peak...),
//   `kind_detail`, `min_zoom`, `elevation`.
// - Names: `name` is the name's first script; a second and third script are
//   `name2` and `name3`; `name:en` and other languages are there too.
// Older builds (v3) said `pmap:kind` and `pmap:min_zoom`: read those too.

export type TilePlace = {
  name: string
  /** Other names the map gives it, to match as well: `name:en`, `name2`, `name3`. */
  alt?: string[]
  lat: number
  lon: number
  kind: string
  /** The feature's `min_zoom`: lower is better known. 99 if the map doesn't say. */
  rank: number
}

const LAYERS = ["places", "pois"] as const
const ALT = ["name:en", "name2", "name3"]

const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined)

/**
 * The named points in a tile at zoom `z`, column `x`, row `y`, exactly where
 * the tile has them. Only points inside the tile itself: the copies a tile
 * keeps of its neighbours' points at its edges are left to the neighbour.
 * Lines and areas are skipped, never turned into a point here.
 */
export function placesInTile(bytes: Uint8Array, z: number, x: number, y: number): TilePlace[] {
  if (bytes.length === 0) return []
  const tile = new VectorTile(new PbfReader(bytes))
  const out: TilePlace[] = []
  for (const layerName of LAYERS) {
    const layer = tile.layers[layerName]
    if (!layer) continue
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i)
      // 1 is a point (or several points) in the vector tile format.
      if (f.type !== 1) continue
      const p = f.properties
      const name = text(p.name)
      if (!name) continue
      const kind = (layerName === "places" ? text(p.kind_detail) : undefined) ?? text(p.kind) ?? text(p["pmap:kind"]) ?? "other"
      const minZoom = Number(p.min_zoom ?? p["pmap:min_zoom"])
      const alt = ALT.map((k) => text(p[k])).filter((n): n is string => !!n && n !== name)
      const local = f.loadGeometry()
      const geo = f.toGeoJSON(x, y, z).geometry
      const coords = geo.type === "Point" ? [geo.coordinates] : geo.type === "MultiPoint" ? geo.coordinates : []
      local.forEach((line, j) => {
        const at = line[0]
        const c = coords[j]
        if (!at || !c || at.x < 0 || at.y < 0 || at.x >= f.extent || at.y >= f.extent) return
        const [lon, lat] = c as [number, number]
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
        out.push({ name, ...(alt.length ? { alt: [...new Set(alt)] } : {}), lat, lon, kind, rank: Number.isFinite(minZoom) ? minZoom : 99 })
      })
    }
  }
  return out
}

/**
 * Waterways a track can cross (D58): the `water` layer's lines whose `kind`
 * is river, stream or canal, as the map has them. Drains and ditches are
 * left out, and so are lakes and the sea, which are areas. Positions as
 * [lon, lat], exactly as the tile has them (rule 3).
 */
const WATERWAYS = new Set(["river", "stream", "canal"])

export function waterwaysInTile(bytes: Uint8Array, z: number, x: number, y: number): Waterway[] {
  if (bytes.length === 0) return []
  const layer = new VectorTile(new PbfReader(bytes)).layers.water
  if (!layer) return []
  const out: Waterway[] = []
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    // 2 is a line (or several lines) in the vector tile format.
    if (f.type !== 2) continue
    const kind = text(f.properties.kind) ?? text(f.properties["pmap:kind"])
    if (!kind || !WATERWAYS.has(kind)) continue
    const name = text(f.properties.name)
    const geo = f.toGeoJSON(x, y, z).geometry
    const lines = geo.type === "LineString" ? [geo.coordinates] : geo.type === "MultiLineString" ? geo.coordinates : []
    for (const line of lines) {
      const coords = (line as number[][]).filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1])).map((c) => [c[0]!, c[1]!] as [number, number])
      if (coords.length > 1) out.push({ coords, kind, ...(name ? { name } : {}) })
    }
  }
  return out
}

/** A tile's bytes, opened if they are still gzipped (the map reader normally opens them). */
export async function tileBytes(data: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
