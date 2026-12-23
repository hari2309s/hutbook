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

/**
 * Design 53: the parts of a map not here yet, as page-coloured squares with a
 * thin edge, over the empty background, so a gap never looks like empty land.
 */
export function drawHoles(m: MapLibre, holes: TileId[], C: { clay: string; soft: string }) {
  const data = { type: "FeatureCollection" as const, features: holes.map((t) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: tilePolygon(t) } })) }
  const src = m.getSource("holes") as { setData?: (d: typeof data) => void } | undefined
  if (src?.setData) return src.setData(data)
  m.addSource("holes", { type: "geojson", data })
  m.addLayer({ id: "holes", type: "fill", source: "holes", paint: { "fill-color": C.clay } })
  m.addLayer({ id: "holes-edge", type: "line", source: "holes", paint: { "line-color": C.soft, "line-width": 1 } })
}
