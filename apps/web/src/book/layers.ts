import { VectorTile } from "@mapbox/vector-tile"
import { PbfReader } from "pbf"
import { areaTiles, covers, isUsable, mapStore, tileX, tileY } from "../maps/areas.js"
import { worldUrl, type GeoJSON, type WorldLayer } from "../maps/world.js"
import { tileBytes } from "../places/mapTiles.js"
import { heightTile } from "../platform/heightTiles.js"
import type { Device } from "../sync/device.js"
import { contourStep, traceContours, type Contour } from "./contours.js"
import { unproject, viewBounds, type Ring, type View } from "./mapSvg.js"

// What the book's maps are drawn from (D52): Natural Earth, which comes with
// the app; water from a map saved on this phone; and heights for contours.
// Each is optional: a map with less data says so in its credit line, never
// fills the gap with a guess.

// ---------------------------------------------------------------- Natural Earth

const world = new Map<WorldLayer, Promise<unknown[]>>()

/** A Natural Earth layer's features, kept once read. Empty if it can't be read. */
export function worldLayer(layer: WorldLayer): Promise<unknown[]> {
  let p = world.get(layer)
  if (!p) {
    p = fetch(worldUrl(layer))
      .then((r) => (r.ok ? (r.json() as Promise<GeoJSON>) : { type: "FeatureCollection" as const, features: [] }))
      .then((g) => g.features ?? [])
      .catch(() => {
        world.delete(layer)
        return []
      })
    world.set(layer, p)
  }
  return p
}

// ---------------------------------------------------------------- heights and contours

const mercX = (lon: number) => (lon + 180) / 360
const mercY = (lat: number) => {
  const r = (lat * Math.PI) / 180
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2
}
const MOST_TILES = 24
const GRID_STEP = 3

/**
 * The contour lines over a view, from height tiles kept on this phone or
 * asked for now. Undefined if any tile it needs can't be had: then the map
 * has no contours, rather than contours with a hole.
 */
export async function contoursFor(v: View): Promise<Contour[] | undefined> {
  // One tile pixel to about three of the map's.
  let z = Math.max(8, Math.min(14, Math.round(Math.log2(v.scale / (256 * GRID_STEP)))))
  const [w, s, e, n] = viewBounds(v, 0.03)
  let range: { x0: number; x1: number; y0: number; y1: number }
  for (;;) {
    const t = 2 ** z
    range = { x0: Math.floor(mercX(w) * t), x1: Math.floor(mercX(e) * t), y0: Math.floor(mercY(n) * t), y1: Math.floor(mercY(s) * t) }
    if ((range.x1 - range.x0 + 1) * (range.y1 - range.y0 + 1) <= MOST_TILES || z <= 8) break
    z--
  }
  const tiles = new Map<string, Float32Array>()
  for (let x = range.x0; x <= range.x1; x++) {
    for (let y = range.y0; y <= range.y1; y++) {
      const t = await heightTile(z, x, y).catch(() => undefined)
      if (!t) return undefined
      tiles.set(`${x}/${y}`, t)
    }
  }
  const size = 256 * 2 ** z
  const at = (gx: number, gy: number): number => {
    const tx = Math.floor(gx / 256)
    const ty = Math.floor(gy / 256)
    const t = tiles.get(`${tx}/${ty}`)
    return t ? t[(gy - ty * 256) * 256 + (gx - tx * 256)]! : NaN
  }
  const cols = Math.ceil((v.w + 12) / GRID_STEP) + 1
  const rows = Math.ceil((v.h + 12) / GRID_STEP) + 1
  const values = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = unproject(v, -6 + c * GRID_STEP, -6 + r * GRID_STEP)
      // Read straight between the four nearest pixels' middles.
      const fx = mercX(p.lon) * size - 0.5
      const fy = mercY(p.lat) * size - 0.5
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      const a = fx - x0
      const b = fy - y0
      values[r * cols + c] = (at(x0, y0) * (1 - a) + at(x0 + 1, y0) * a) * (1 - b) + (at(x0, y0 + 1) * (1 - a) + at(x0 + 1, y0 + 1) * a) * b
    }
  }
  let low = Infinity
  let high = -Infinity
  for (const h of values)
    if (Number.isFinite(h)) {
      low = Math.min(low, h)
      high = Math.max(high, h)
    }
  if (!Number.isFinite(low)) return undefined
  return traceContours({ values, cols, rows, step: GRID_STEP, x0: -6, y0: -6 }, contourStep(low, high))
}

// ---------------------------------------------------------------- water from a saved map

const MOST_WATER_TILES = 36

/**
 * The water over a view from a map saved on this phone (OpenStreetMap data,
 * D14), if one saved map covers all of it. Undefined otherwise: a map is
 * never part saved data and part guess.
 */
export async function savedWater(device: Device, v: View): Promise<Ring[][] | undefined> {
  let areas
  try {
    areas = await mapStore(device).areas()
  } catch {
    return undefined
  }
  const corners = [unproject(v, 0, 0), unproject(v, v.w, 0), unproject(v, 0, v.h), unproject(v, v.w, v.h), unproject(v, v.w / 2, v.h / 2)]
  // A strip along a route has gaps inside its box: water there would be missing, not absent.
  const area = areas.find((a) => isUsable(a) && a.tiles?.kind !== "strip" && corners.every((c) => covers(a, c.lat, c.lon)))
  if (!area) return undefined
  try {
    const store = mapStore(device)
    const reader = area.tiles ? undefined : areaTiles(device, area.id)
    const maxzoom = area.tiles?.maxzoom ?? (await reader!.getHeader()).maxZoom
    const [w, s, e, n] = viewBounds(v, 0.02)
    let z = Math.max(0, Math.min(maxzoom, Math.round(Math.log2(v.scale / 512))))
    for (; z > 0; z--) {
      if ((tileX(e, z) - tileX(w, z) + 1) * (tileY(s, z) - tileY(n, z) + 1) <= MOST_WATER_TILES) break
    }
    const out: Ring[][] = []
    for (let x = tileX(w, z); x <= tileX(e, z); x++) {
      for (let y = tileY(n, z); y <= tileY(s, z); y++) {
        const data = reader ? (await reader.getZxy(z, x, y))?.data : await store.tile(area.id, z, x, y)
        if (!data) continue
        const bytes = await tileBytes(data)
        if (bytes.length === 0) continue
        const layer = new VectorTile(new PbfReader(bytes)).layers.water
        if (!layer) continue
        for (let i = 0; i < layer.length; i++) {
          const f = layer.feature(i)
          // 3 is an area in the vector tile format.
          if (f.type !== 3) continue
          const g = f.toGeoJSON(x, y, z).geometry
          if (g.type === "Polygon") out.push(g.coordinates as Ring[])
          else if (g.type === "MultiPolygon") out.push(...(g.coordinates as Ring[][]))
        }
      }
    }
    return out
  } catch {
    return undefined
  }
}
