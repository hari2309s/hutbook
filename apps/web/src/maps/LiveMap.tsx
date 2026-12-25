import type { Position } from "@hutbook/core"
import { Map as MapLibre, setWorkerUrl, type GeoJSONSource } from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"
import { pmtilesProtocol } from "./protocol.js"
import { useEffect, useRef, useState } from "react"
import { mapColours, mapStyle, useMapTheme } from "./style.js"
import { latestBuild } from "./tripArea.js"
import { addLines, type MapLine } from "./lines.js"
import { MAP, MAP_CANVAS, MAP_CAPTION, MapVeil } from "./MapVeil.js"
import { deviceWord } from "../deviceWord.js"

const NO_LINES: MapLine[] = []

// An online map around a position (design 07), for when no saved map covers
// it and the phone has internet. Read from Protomaps' OpenStreetMap build
// through our own address (D14), never kept. Says it needs the internet.

setWorkerUrl(workerUrl)


/** "20261222.pmtiles" → 22 December 2026. */
function buildDate(build: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(build)
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : build
}

function circle(lat: number, lon: number, metres: number): [number, number][][] {
  const pts: [number, number][] = []
  const dLat = metres / 111_320
  const dLon = metres / (111_320 * Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI
    pts.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)])
  }
  return [pts]
}

export default function LiveMap({ p, lines = NO_LINES }: { p: Position; lines?: MapLine[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [build, setBuild] = useState<string>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let gone = false
    latestBuild().then(
      (b) => !gone && setBuild(b),
      () => !gone && setError("The online map can’t be reached right now."),
    )
    return () => {
      gone = true
    }
  }, [])

  const theme = useMapTheme()
  const map = useRef<MapLibre>(undefined)
  const [drawn, setDrawn] = useState(false)
  // The latest position and lines, for the map to start from.
  const now = useRef({ p, lines })
  now.current = { p, lines }

  // The map is made once per build and theme. A new position moves the dot
  // and the view; it doesn't make the map again, which showed an empty box.
  useEffect(() => {
    if (!box.current || !build) return
    const C = mapColours()
    pmtilesProtocol()
    const { p } = now.current
    setDrawn(false)
    const m = new MapLibre({
      container: box.current,
      style: mapStyle({ type: "vector", url: `pmtiles://${location.origin}/tiles/basemap/${build}` }),
      center: [p.lon, p.lat],
      zoom: 14,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    m.touchZoomRotate.disableRotation()
    map.current = m
    m.once("idle", () => setDrawn(true))
    m.on("load", () => {
      const { p, lines } = now.current
      addLines(m, lines, C)
      m.addSource("here", { type: "geojson", data: hereData(p) })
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
      map.current = undefined
      m.remove()
    }
  }, [build, theme])

  useEffect(() => {
    const m = map.current
    const src = m?.getSource("here") as GeoJSONSource | undefined
    if (!m || !src) return // The map draws them once loaded.
    src.setData(hereData(p))
    addLines(m, lines, mapColours())
    m.easeTo({ center: [p.lon, p.lat], duration: 900 })
  }, [p, lines])

  if (error) return <p className="no-map">{error}</p>
  return (
    <figure className={MAP}>
      <div className="map-box relative">
        <div ref={box} className={MAP_CANVAS} role="group" aria-label="Online map around your position" />
        <MapVeil drawn={drawn} />
      </div>
      <figcaption className={MAP_CAPTION}>
        Online map from OpenStreetMap{build ? `, built ${buildDate(build)}` : ""}. Needs internet, not saved on this {deviceWord()}. © OpenStreetMap contributors.
      </figcaption>
    </figure>
  )
}

/** Your position as a dot, with its accuracy as a circle around it. */
function hereData(p: Position): Parameters<GeoJSONSource["setData"]>[0] {
  return {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: circle(p.lat, p.lon, p.accuracy) } },
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } },
    ],
  }
}
