import { Map as MapLibre, setWorkerUrl, type GeoJSONSource, type StyleSpecification, Marker } from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"
import { useLayoutEffect, useRef } from "react"
import { goToTrip } from "../nav.js"
import { mapColours } from "./style.js"
import { useTheme } from "../platform/theme.js"
import { clock, lastPosition, locate, useMyPosition } from "./myPosition.js"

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
  const C = mapColours()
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
      { id: "coast", type: "line", source: "land", paint: { "line-color": C.waterEdge, "line-width": 0.8 } },
      { id: "lakes", type: "fill", source: "lakes", paint: { "fill-color": C.water, "fill-outline-color": C.waterEdge } },
      { id: "rivers", type: "line", source: "rivers", paint: { "line-color": C.waterEdge, "line-width": 1.1 } },
      { id: "borders", type: "line", source: "borders", paint: { "line-color": C.border, "line-width": 1, "line-dasharray": [5, 3] } },
    ],
  }
}

// The world map is kept for the whole visit and moved from screen to screen,
// so Your trips and each trip show it on their first frame. Made afresh on
// each screen, it stood empty for half a second or more on a phone while the
// map started and read the world again: a blank band at the top of nearly
// every screen, like the "Opening your trips" page.

type Live = {
  map: MapLibre
  /** The map's own element, moved into whichever screen shows the map. */
  el: HTMLDivElement
  theme: string
  ready: boolean
  whenReady?: () => void
  labels: Marker[]
  taken: boolean
  gone: boolean
}

/** The kept map, if one was made. A second one is made only if two screens show a map at once. */
let kept: Live | undefined
/** Where the kept map waits between screens: off screen, at the size it was shown. */
let parking: HTMLDivElement | undefined

const START = { center: [10, 35] as [number, number], zoom: 0.6 }

function makeMap(theme: string): Live {
  const C = mapColours()
  const el = document.createElement("div")
  el.style.width = "100%"
  el.style.height = "100%"
  const m = new MapLibre({
    container: el,
    style: style(),
    ...START,
    maxZoom: MAX_ZOOM,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
  })
  m.touchZoomRotate.disableRotation()
  const live: Live = { map: m, el, theme, ready: false, labels: [], taken: false, gone: false }
  m.on("load", () => {
    void loadWorld()
      .then((w) => {
        if (live.gone) return
        for (const k of ["land", "borders", "lakes", "rivers"] as const) (m.getSource(k) as GeoJSONSource).setData(w.layers[k] as never)
      })
      .catch(() => undefined)
    m.addSource("stops", { type: "geojson", data: empty as never })
    m.addLayer({ id: "stops", type: "line", source: "stops", paint: { "line-color": C.text, "line-width": 2.4, "line-dasharray": [1, 1.5] } })
    m.addSource("places", { type: "geojson", data: empty as never })
    m.addLayer({
      id: "places",
      type: "circle",
      source: "places",
      paint: { "circle-radius": 5.5, "circle-color": C.clay, "circle-stroke-color": C.ink, "circle-stroke-width": 2 },
    })
    m.addSource("me", { type: "geojson", data: empty as never })
    m.addLayer({
      id: "me",
      type: "circle",
      source: "me",
      paint: { "circle-radius": 6, "circle-color": C.text, "circle-stroke-color": C.halo, "circle-stroke-width": 2.5 },
    })
    m.addLayer({
      id: "me-label",
      type: "symbol",
      source: "me",
      layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Medium"], "text-size": 13, "text-anchor": "top-left", "text-offset": [0.5, 0.3] },
      paint: { "text-color": C.text, "text-halo-color": C.halo, "text-halo-width": 2 },
    })
    m.on("click", "places", (e) => {
      const id = e.features?.[0]?.properties?.tripId as string | undefined
      if (id) goToTrip(id)
    })
    m.on("mouseenter", "places", () => (m.getCanvas().style.cursor = "pointer"))
    m.on("mouseleave", "places", () => (m.getCanvas().style.cursor = ""))
    live.ready = true
    live.whenReady?.()
  })
  return live
}

function drop(live: Live) {
  live.gone = true
  live.map.remove()
  live.el.remove()
}

/** The kept map for this screen if it's free and in this theme; else a new one. */
function take(box: HTMLDivElement, theme: string): Live {
  let live: Live
  if (kept && !kept.taken && kept.theme === theme) live = kept
  else {
    live = makeMap(theme)
    if (!kept?.taken) {
      if (kept) drop(kept)
      kept = live
    }
  }
  live.taken = true
  box.appendChild(live.el)
  // Same size as before, nothing to do; else fit the new box.
  live.map.resize()
  return live
}

/** Parks the kept map with nothing of this screen's on it, or drops a spare one. */
function release(live: Live) {
  live.taken = false
  live.whenReady = undefined
  if (live !== kept) return drop(live)
  for (const l of live.labels) l.remove()
  live.labels = []
  if (live.ready) for (const k of ["places", "stops", "me"]) (live.map.getSource(k) as GeoJSONSource | undefined)?.setData(empty as never)
  if (!parking) {
    parking = document.createElement("div")
    parking.setAttribute("aria-hidden", "true")
    Object.assign(parking.style, { position: "fixed", top: "0", left: "-10000px", visibility: "hidden", pointerEvents: "none" })
    document.body.appendChild(parking)
  }
  // Keep its size, so the map isn't resized (and wiped) while it waits.
  const { width, height } = live.el.getBoundingClientRect()
  if (width && height) Object.assign(parking.style, { width: `${width}px`, height: `${height}px` })
  parking.appendChild(live.el)
}

export default function OverviewMap({ places, stops = [], label, locate: canLocate = true }: { places: OverviewPlace[]; stops?: [number, number][]; label: string; locate?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<Live>(undefined)

  const theme = useTheme()
  // Before the first paint, so the screen never shows the box empty.
  useLayoutEffect(() => {
    if (!box.current) return
    const live = take(box.current, theme)
    map.current = live
    return () => {
      map.current = undefined
      release(live)
    }
  }, [theme])

  const me = useMyPosition()
  const here = lastPosition(me)

  // Places, lines and your position change without redrawing the map.
  const key = JSON.stringify([places, stops, here, theme])
  useLayoutEffect(() => {
    const live = map.current
    if (!live) return
    const m = live.map
    const show = () => {
      ;(m.getSource("places") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: places.map((p) => ({ type: "Feature", properties: { label: p.label, tripId: p.tripId }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
      })
      // Names in the app's own font (design 02), each on the side away
      // from its nearest neighbour so it stays clear of the line.
      for (const l of live.labels) l.remove()
      live.labels = places.flatMap((p) => {
        if (!p.label) return []
        const el = document.createElement("span")
        const left = labelGoesLeft(p, places)
        el.className = "map-label"
        el.textContent = p.label
        return [new Marker({ element: el, anchor: left ? "right" : "left", offset: [left ? -12 : 12, -3] }).setLngLat([p.lon, p.lat]).addTo(m)]
      })
      ;(m.getSource("stops") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: stops.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: stops } }] : [],
      })
      ;(m.getSource("me") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: here ? [{ type: "Feature", properties: { label: `You, ${clock(here.at)}` }, geometry: { type: "Point", coordinates: [here.lon, here.lat] } }] : [],
      })
      const all = [...places.map((p) => [p.lon, p.lat] as [number, number]), ...stops, ...(here ? [[here.lon, here.lat] as [number, number]] : [])]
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
      } else {
        // The kept map may still be where another screen left it.
        m.jumpTo(START)
      }
      // Draw now, in this screen's place, before the screen is painted.
      m.redraw()
    }
    if (live.ready) show()
    else live.whenReady = show
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <figure className="overview">
      <div ref={box} className="overview-canvas" role="img" aria-label={label} />
      <figcaption className="overview-source">Map: Natural Earth</figcaption>
      {stops.length > 1 && <span className="overview-note">Straight lines, not the route</span>}
      {canLocate && (
        <button
          type="button"
          className="icon-button overview-locate"
          aria-label={me.state === "looking" ? "Looking for your position" : here ? `You, found at ${clock(here.at)}. Tap to find again.` : "Where am I"}
          title={me.state === "failed" ? me.message : undefined}
          disabled={me.state === "looking"}
          onClick={() => void locate()}
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="6" />
            <path d="M12 2V6M12 18V22M2 12H6M18 12H22" />
            {here && <circle cx="12" cy="12" r="2" fill="currentColor" />}
          </svg>
        </button>
      )}
      {me.state === "looking" && <span className="overview-status" role="status">Looking for satellites…</span>}
      {me.state === "failed" && <span className="overview-status" role="status">{me.message}</span>}
    </figure>
  )
}

/** Left of the dot, unless the nearest other place is to its left. */
function labelGoesLeft(p: OverviewPlace, all: OverviewPlace[]): boolean {
  let near: OverviewPlace | undefined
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
