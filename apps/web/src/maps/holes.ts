import type { Map as MapLibre } from "maplibre-gl"

export type TileId = [number, number, number]

/** A tile's outline as a polygon, from its z/x/y. */
function tilePolygon([z, x, y]: TileId): [number, number][][] {
  const lon = (x: number) => (x / 2 ** z) * 360 - 180
  const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI
  return [
    [
      [lon(x), lat(y)],
      [lon(x + 1), lat(y)],
      [lon(x + 1), lat(y + 1)],
      [lon(x), lat(y + 1)],
      [lon(x), lat(y)],
    ],
  ]
}

type Shape = { type: "FeatureCollection"; features: { type: "Feature"; properties: object; geometry: { type: "Polygon"; coordinates: [number, number][][] } }[] }
const shape = (tiles: TileId[]): Shape => ({ type: "FeatureCollection", features: tiles.map((t) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: tilePolygon(t) } })) })
const key = (t: TileId) => t.join("/")

/** The squares each map shows as missing, to tell which have just arrived. */
const shown = new WeakMap<MapLibre, Set<string>>()

/**
 * Design 53: the parts of a map not here yet, as page-coloured squares with a
 * thin edge, over the empty background, so a gap never looks like empty land.
 * A square whose parts have all arrived fades away, so the map fills in as it
 * comes. With reduced motion it simply goes.
 */
export function drawHoles(m: MapLibre, holes: TileId[], C: { clay: string; soft: string }) {
  const now = new Set(holes.map(key))
  const before = shown.get(m)
  shown.set(m, now)
  const src = m.getSource("holes") as { setData?: (d: Shape) => void } | undefined
  if (!src?.setData) {
    // The squares just in sit under the missing ones and fade out on their own layer.
    m.addSource("holes-in", { type: "geojson", data: shape([]) })
    m.addLayer({ id: "holes-in", type: "fill", source: "holes-in", paint: { "fill-color": C.clay, "fill-opacity": 0 } })
    m.addLayer({ id: "holes-in-edge", type: "line", source: "holes-in", paint: { "line-color": C.soft, "line-width": 1, "line-opacity": 0 } })
    m.addSource("holes", { type: "geojson", data: shape(holes) })
    m.addLayer({ id: "holes", type: "fill", source: "holes", paint: { "fill-color": C.clay } })
    m.addLayer({ id: "holes-edge", type: "line", source: "holes", paint: { "line-color": C.soft, "line-width": 1 } })
    return
  }
  src.setData(shape(holes))
  const arrived = before ? [...before].filter((k) => !now.has(k)).map((k) => k.split("/").map(Number) as TileId) : []
  if (arrived.length === 0) return
  ;(m.getSource("holes-in") as unknown as { setData: (d: Shape) => void }).setData(shape(arrived))
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  // Shown at once, then faded: two paint changes, the second with a transition.
  for (const [layer, prop] of [["holes-in", "fill-opacity"], ["holes-in-edge", "line-opacity"]] as const) {
    m.setPaintProperty(layer, `${prop}-transition`, { duration: 0, delay: 0 })
    m.setPaintProperty(layer, prop, still ? 0 : 1)
  }
  if (still) return
  requestAnimationFrame(() => {
    for (const [layer, prop] of [["holes-in", "fill-opacity"], ["holes-in-edge", "line-opacity"]] as const) {
      if (!m.getLayer(layer)) return
      m.setPaintProperty(layer, `${prop}-transition`, { duration: 1100, delay: 0 })
      m.setPaintProperty(layer, prop, 0)
    }
  })
}

/** Takes every square off, at once: for a map kept between screens. */
export function clearHoles(m: MapLibre) {
  shown.delete(m)
  for (const id of ["holes", "holes-in"]) (m.getSource(id) as { setData?: (d: Shape) => void } | undefined)?.setData?.(shape([]))
}
