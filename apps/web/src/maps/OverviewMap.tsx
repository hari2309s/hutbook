import { Map as MapLibre, ScaleControl, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"
import { useEffect, useRef } from "react"
import { goToTrip } from "../nav.js"
import { MAP_COLOURS as C } from "./style.js"

// The world map at the top of Your trips and a trip (designs 01, 02, 21,
// decision D17). Drawn from Natural Earth 1:50m, bundled with the app, so it
// works with no network. It only knows countries, coasts, lakes and big
// rivers: places sit exactly where their source put them, lines between
// stops are straight and say so, and it never zooms in past what it knows.

setWorkerUrl(workerUrl)

export type OverviewPlace = { lat: number; lon: number; label?: string; tripId?: string }

type World = { source: string; layers: Record<"land" | "borders" | "lakes" | "rivers", GeoJSON> }
type GeoJSON = { type: "FeatureCollection"; features: unknown[] }

let world: Promise<World> | undefined
function loadWorld(): Promise<World> {
  world ??= fetch("/overview/world.json").then((r) => {
    if (!r.ok) throw new Error("No world map")
    return r.json() as Promise<World>
  })
  world.catch(() => (world = undefined))
  return world
}

/** Beyond this the 1:50m map has nothing more to show. */
const MAX_ZOOM = 7

const empty: GeoJSON = { type: "FeatureCollection", features: [] }

function style(): StyleSpecification {
  return {
    version: 8,
    glyphs: "/fonts/{fontstack}/{range}.pbf",
    sources: {
      land: { type: "geojson", data: empty },
      borders: { type: "geojson", data: empty },
      lakes: { type: "geojson", data: empty },
      rivers: { type: "geojson", data: empty },
    },
    layers: [
      { id: "sea", type: "background", paint: { "background-color": C.water } },
      { id: "land", type: "fill", source: "land", paint: { "fill-color": C.land } },
      { id: "coast", type: "line", source: "land", paint: { "line-color": C.waterEdge, "line-width": 0.6 } },
      { id: "lakes", type: "fill", source: "lakes", paint: { "fill-color": C.water, "fill-outline-color": C.waterEdge } },
      { id: "rivers", type: "line", source: "rivers", paint: { "line-color": C.waterEdge, "line-width": 0.6 } },
      { id: "borders", type: "line", source: "borders", paint: { "line-color": C.line, "line-width": 1 } },
    ],
  }
}

export default function OverviewMap({ places, stops = [], label }: { places: OverviewPlace[]; stops?: [number, number][]; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre>(undefined)
  const whenReady = useRef<() => void>(undefined)

  useEffect(() => {
    if (!box.current) return
    const m = new MapLibre({
      container: box.current,
      style: style(),
      center: [10, 35],
      zoom: 0.6,
      maxZoom: MAX_ZOOM,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    m.touchZoomRotate.disableRotation()
    m.addControl(new ScaleControl({ unit: "metric", maxWidth: 90 }), "bottom-left")
    map.current = m
    let gone = false
    m.on("load", () => {
      void loadWorld()
        .then((w) => {
          if (gone) return
          for (const k of ["land", "borders", "lakes", "rivers"] as const) (m.getSource(k) as GeoJSONSource).setData(w.layers[k] as never)
        })
        .catch(() => undefined)
      m.addSource("stops", { type: "geojson", data: empty as never })
      m.addLayer({ id: "stops", type: "line", source: "stops", paint: { "line-color": C.green, "line-width": 2, "line-dasharray": [2, 1.5] } })
      m.addSource("places", { type: "geojson", data: empty as never })
      m.addLayer({
        id: "places",
        type: "circle",
        source: "places",
        paint: { "circle-radius": 6, "circle-color": "#FFFFFF", "circle-stroke-color": C.green, "circle-stroke-width": 2.5 },
      })
      m.addLayer({
        id: "place-labels",
        type: "symbol",
        source: "places",
        filter: ["has", "label"],
        layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Medium"], "text-size": 14, "text-anchor": "bottom-left", "text-offset": [0.4, -0.4] },
        paint: { "text-color": C.ink, "text-halo-color": "#FFFFFF", "text-halo-width": 2 },
      })
      m.on("click", "places", (e) => {
        const id = e.features?.[0]?.properties?.tripId as string | undefined
        if (id) goToTrip(id)
      })
      m.on("mouseenter", "places", () => (m.getCanvas().style.cursor = "pointer"))
      m.on("mouseleave", "places", () => (m.getCanvas().style.cursor = ""))
      whenReady.current?.()
    })
    return () => {
      gone = true
      m.remove()
      map.current = undefined
    }
  }, [])

  // Places and lines change without redrawing the map.
  const key = JSON.stringify([places, stops])
  useEffect(() => {
    const m = map.current
    if (!m) return
    const show = () => {
      ;(m.getSource("places") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: places.map((p) => ({ type: "Feature", properties: { label: p.label, tripId: p.tripId }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
      })
      ;(m.getSource("stops") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: stops.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: stops } }] : [],
      })
      const all = [...places.map((p) => [p.lon, p.lat] as [number, number]), ...stops]
      if (all.length) {
        const lons = all.map((c) => c[0])
        const lats = all.map((c) => c[1])
        const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header")) || 88
        m.fitBounds(
          [
            [Math.min(...lons), Math.min(...lats)],
            [Math.max(...lons), Math.max(...lats)],
          ],
          { padding: { top: header + 40, bottom: 40, left: 50, right: 50 }, maxZoom: 5, animate: false },
        )
      }
    }
    if (m.getSource("places")) show()
    else whenReady.current = show
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <figure className="overview">
      <div ref={box} className="overview-canvas" role="img" aria-label={label} />
      <figcaption className="overview-source">Map: Natural Earth</figcaption>
      {stops.length > 1 && <span className="overview-note">Straight lines, not the route</span>}
    </figure>
  )
}
