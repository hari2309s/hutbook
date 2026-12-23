import type { Map as MapLibre } from "maplibre-gl"

// Lines drawn on a map: only real data (rule 3). A day's track as its GPX
// file has it, and the track this phone recorded from its own GPS. Never
// smoothed or joined up.

export type MapLine = { kind: "route" | "recorded"; coords: [number, number][] }

export function addLines(m: MapLibre, lines: MapLine[], C: { text: string; muted: string }) {
  if (lines.length === 0) return
  m.addSource("lines", {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: lines.filter((l) => l.coords.length > 1).map((l) => ({ type: "Feature", properties: { kind: l.kind }, geometry: { type: "LineString", coordinates: l.coords } })),
    },
  })
  m.addLayer({ id: "route", type: "line", source: "lines", filter: ["==", ["get", "kind"], "route"], paint: { "line-color": C.text, "line-width": 2.5 } })
  m.addLayer({
    id: "recorded",
    type: "line",
    source: "lines",
    filter: ["==", ["get", "kind"], "recorded"],
    paint: { "line-color": C.text, "line-width": 2.5, "line-dasharray": [1, 1.5] },
  })
}
