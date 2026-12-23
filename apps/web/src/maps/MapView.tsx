import type { Position } from "@hutbook/core"
import { addProtocol, Map as MapLibre, setWorkerUrl, type GeoJSONSource } from "maplibre-gl"
// MapLibre 6 runs its tile work in a separate file; Vite bundles it and gives its address.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"
import { pmtilesProtocol } from "./protocol.js"
import { useEffect, useRef, useState } from "react"
import { LocationError, phoneLocation } from "../platform/location.js"
import type { SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { areaTiles, covers } from "./areas.js"
import { readTile } from "./tripArea.js"
import { addLines, type MapLine } from "./lines.js"
import { drawHoles, type TileId } from "./holes.js"
import { mapColours, mapStyle } from "./style.js"
import { useTheme } from "../platform/theme.js"

const NO_LINES: MapLine[] = []

// A map drawn only from an area saved on this phone (decision D13). Points
// sit exactly where their source put them. "Where am I" asks the GPS once,
// when tapped, and shows the answer with its accuracy and time.

export type MapPoint = { lat: number; lon: number; label: string }

setWorkerUrl(workerUrl)

// Tiles saved around a trip are read from this phone: hutbook://<area>/<z>/<x>/<y>.
const tileAreas = new Map<string, { device: Device; area: SavedArea }>()
let tileProtocol = false
function savedTileProtocol() {
  if (tileProtocol) return
  tileProtocol = true
  addProtocol("hutbook", async (params) => {
    const m = /^hutbook:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url)
    const entry = m && tileAreas.get(decodeURIComponent(m[1]!))
    if (!m || !entry) return { data: new ArrayBuffer(0) }
    return { data: await readTile(entry.device, entry.area, Number(m[2]), Number(m[3]), Number(m[4])) }
  })
}


const builtLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })

/** A circle of `metres` around a point, as a polygon: for showing accuracy, never a position. */
function circle(lat: number, lon: number, metres: number): { type: "Polygon"; coordinates: [number, number][][] } {
  const points: [number, number][] = []
  const dLat = metres / 111_320
  const dLon = metres / (111_320 * Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI
    points.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)])
  }
  return { type: "Polygon", coordinates: [points] }
}

export default function MapView({
  device,
  area,
  points,
  findMe: showFindMe = true,
  lines = NO_LINES,
  holes,
}: {
  device: Device
  area: SavedArea
  points: MapPoint[]
  findMe?: boolean
  lines?: MapLine[]
  /** Parts not saved yet (design 53). */
  holes?: TileId[]
}) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre>(undefined)
  const holesNow = useRef(holes)
  holesNow.current = holes
  useEffect(() => {
    const m = map.current
    if (m?.loaded() && holes) drawHoles(m, holes, mapColours())
  }, [holes])
  const [here, setHere] = useState<{ state: "idle" } | { state: "looking" } | { state: "found"; p: Position } | { state: "failed"; message: string }>({
    state: "idle",
  })

  const theme = useTheme()
  useEffect(() => {
    if (!box.current) return
    const C = mapColours()
    const [w, s, e, n] = area.bounds
    let style
    if (area.tiles) {
      savedTileProtocol()
      tileAreas.set(area.id, { device, area })
      style = mapStyle({ type: "vector", tiles: [`hutbook://${encodeURIComponent(area.id)}/{z}/{x}/{y}`], minzoom: 0, maxzoom: area.tiles.maxzoom, bounds: [w, s, e, n] })
    } else {
      const tiles = areaTiles(device, area.id)
      pmtilesProtocol().add(tiles)
      style = mapStyle({ type: "vector", url: `pmtiles://${tiles.source.getKey()}` })
    }
    // Places outside the saved area stay on the map, on blank ground past the
    // dashed line (design 54): the view and its limits take them in.
    const lons = points.map((p) => p.lon)
    const lats = points.map((p) => p.lat)
    const outside = points.some((p) => p.lon < w || p.lon > e || p.lat < s || p.lat > n)
    const all: [number, number, number, number] = [Math.min(w, ...lons), Math.min(s, ...lats), Math.max(e, ...lons), Math.max(n, ...lats)]
    const m = new MapLibre({
      container: box.current,
      style,
      bounds: outside ? [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] : points.length ? undefined : [w, s, e, n],
      fitBoundsOptions: { padding: 40 },
      center: !outside && points.length ? [points[0]!.lon, points[0]!.lat] : undefined,
      zoom: !outside && points.length ? 11 : undefined,
      maxBounds: [all[0] - 0.5, all[1] - 0.5, all[2] + 0.5, all[3] + 0.5],
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    m.touchZoomRotate.disableRotation()
    map.current = m
    m.on("load", () => {
      m.addSource("outline", {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } },
      })
      if (holesNow.current) drawHoles(m, holesNow.current, C)
      m.addLayer({ id: "outline", type: "line", source: "outline", paint: { "line-color": C.muted, "line-width": 1.5, "line-dasharray": [4, 3] } })
      addLines(m, lines, C)
      m.addSource("points", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: points.map((p) => ({ type: "Feature", properties: { label: p.label }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
        },
      })
      m.addLayer({
        id: "points",
        type: "circle",
        source: "points",
        paint: { "circle-radius": 6.5, "circle-color": C.clay, "circle-stroke-color": C.ink, "circle-stroke-width": 2.5 },
      })
      m.addLayer({
        id: "point-labels",
        type: "symbol",
        source: "points",
        layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Medium"], "text-size": 13, "text-offset": [0, 1.3], "text-anchor": "top" },
        paint: { "text-color": C.text, "text-halo-color": C.halo, "text-halo-width": 2 },
      })
      m.addSource("here", { type: "geojson", data: { type: "FeatureCollection", features: [] } })
      m.addLayer({ id: "here-accuracy", type: "fill", source: "here", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": C.text, "fill-opacity": 0.12 } })
      m.addLayer({
        id: "here-dot",
        type: "circle",
        source: "here",
        filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 6, "circle-color": C.text, "circle-stroke-color": C.halo, "circle-stroke-width": 2.5 },
      })
    })
    return () => {
      m.remove()
      map.current = undefined
    }
  }, [device, area, points, lines, theme])

  const findMe = async () => {
    setHere({ state: "looking" })
    try {
      const p = await phoneLocation.current()
      setHere({ state: "found", p })
      const m = map.current
      const src = m?.getSource("here") as GeoJSONSource | undefined
      src?.setData({
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: {}, geometry: circle(p.lat, p.lon, p.accuracy) },
          { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } },
        ],
      })
      if (covers(area, p.lat, p.lon)) m?.flyTo({ center: [p.lon, p.lat], zoom: Math.max(m.getZoom(), 13) })
    } catch (e) {
      setHere({ state: "failed", message: e instanceof LocationError ? e.message : "The phone couldn’t find its position." })
    }
  }

  return (
    <figure className="map">
      <div ref={box} className="map-canvas" role="img" aria-label={`Map of ${area.name}`} />
      <figcaption className="map-caption">
        Map from {area.source}, built {builtLabel(area.builtAt)}. Saved on this phone. © OpenStreetMap contributors.
      </figcaption>
      {showFindMe && <div className="map-here">
        <button type="button" className="outline-button" disabled={here.state === "looking"} onClick={() => void findMe()}>
          {here.state === "looking" ? "Looking for satellites…" : "Where am I"}
        </button>
        <p className="hint" role="status" aria-label="Position">
          {here.state === "looking"
            ? "Stand in the open, away from cliffs. With no phone signal this can take a few minutes."
            : here.state === "found"
              ? `Position from ${here.p.source} at ${new Date(here.p.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}, accurate to about ${Math.round(here.p.accuracy)} m.${covers(area, here.p.lat, here.p.lon) ? "" : " You’re outside this saved map."}`
              : here.state === "failed"
                ? here.message
                : "Uses GPS once, only when you tap."}
        </p>
      </div>}
    </figure>
  )
}
