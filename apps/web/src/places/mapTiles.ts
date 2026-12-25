import { VectorTile } from "@mapbox/vector-tile"
import { PbfReader } from "pbf"

// Reading named places out of one saved map tile (Protomaps basemap, D13,
// D14). Only mapSearch.ts imports this, and it is loaded only when someone
// searches, so the first script never carries vector tile code.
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

/** A tile's bytes, opened if they are still gzipped (the map reader normally opens them). */
export async function tileBytes(data: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
