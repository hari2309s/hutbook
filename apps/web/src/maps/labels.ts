import { Marker, type Map as MapLibre } from "maplibre-gl"

// Place names on a map in the app's own font (designs 12 and 26), each on
// the side away from its nearest neighbour so it stays clear of the line.

type Labelled = { lat: number; lon: number; label?: string }

/** Left of the dot, unless the nearest other place is to its left. */
export function labelGoesLeft(p: Labelled, all: Labelled[]): boolean {
  let near: Labelled | undefined
  let best = Infinity
  for (const q of all) {
    if (q === p) continue
    const d = (q.lat - p.lat) ** 2 + ((q.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180)) ** 2
    if (d < best) {
      best = d
      near = q
    }
  }
  return !near || near.lon >= p.lon
}

/** Adds a name beside each labelled place. Returns the markers, to remove later. */
export function addLabels(m: MapLibre, places: Labelled[]): Marker[] {
  return places.flatMap((p) => {
    if (!p.label) return []
    const left = labelGoesLeft(p, places)
    return [labelMarker(p.label, left).setLngLat([p.lon, p.lat]).addTo(m)]
  })
}

/** A name beside a dot, not yet on a map. */
export function labelMarker(text: string, left: boolean): Marker {
  const el = document.createElement("span")
  el.className = "map-label"
  el.textContent = text
  return new Marker({ element: el, anchor: left ? "right" : "left", offset: [left ? -12 : 12, -3] })
}
