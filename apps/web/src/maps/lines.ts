import type { Map as MapLibre } from "maplibre-gl"

// Lines drawn on a map: only real data (rule 3). A day's track from its GPX
// file, thinned to real points of it about 50 m apart (D25), one line per
// piece of the file, and the track this phone recorded from its own GPS.
// Never smoothed, moved or joined up.

export type MapLine = { kind: "route" | "recorded"; coords: [number, number][] }

/** Draws the lines, or redraws them if the map has them already. With none, it makes room for some. */
export function addLines(m: MapLibre, lines: MapLine[], C: { text: string; muted: string }) {
  const data = {
    type: "FeatureCollection" as const,
    features: lines.filter((l) => l.coords.length > 1).map((l) => ({ type: "Feature" as const, properties: { kind: l.kind }, geometry: { type: "LineString" as const, coordinates: l.coords } })),
  }
  const src = m.getSource("lines") as { setData?: (d: typeof data) => void } | undefined
  if (src?.setData) return src.setData(data)
  m.addSource("lines", { type: "geojson", data })
  m.addLayer({ id: "route", type: "line", source: "lines", filter: ["==", ["get", "kind"], "route"], paint: { "line-color": C.text, "line-width": 2.5 } })
  m.addLayer({
    id: "recorded",
    type: "line",
    source: "lines",
    filter: ["==", ["get", "kind"], "recorded"],
    paint: { "line-color": C.text, "line-width": 2.5, "line-dasharray": [1, 1.5] },
  })
}
