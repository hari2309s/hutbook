import type { Position } from "@hutbook/core"
import { Map as MapLibre, setWorkerUrl } from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"
import { pmtilesProtocol } from "./protocol.js"
import { useEffect, useRef, useState } from "react"
import { mapColours, mapStyle } from "./style.js"
import { useTheme } from "../platform/theme.js"
import { latestBuild } from "./tripArea.js"
import { addLines, type MapLine } from "./lines.js"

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

  const theme = useTheme()
  useEffect(() => {
    if (!box.current || !build) return
    const C = mapColours()
    pmtilesProtocol()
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
    m.on("load", () => {
      addLines(m, lines, C)
      m.addSource("here", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [
            { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: circle(p.lat, p.lon, p.accuracy) } },
            { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } },
          ],
        },
      })
      m.addLayer({ id: "here-accuracy", type: "fill", source: "here", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": C.text, "fill-opacity": 0.12 } })
      m.addLayer({
        id: "here-dot",
        type: "circle",
        source: "here",
        filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 6, "circle-color": C.text, "circle-stroke-color": C.halo, "circle-stroke-width": 2.5 },
      })
    })
    return () => m.remove()
  }, [build, p, lines, theme])

  if (error) return <p className="no-map">{error}</p>
  return (
    <figure className="map">
      <div ref={box} className="map-canvas" role="img" aria-label="Online map around your position" />
      <figcaption className="map-caption">
        Online map from OpenStreetMap{build ? `, built ${buildDate(build)}` : ""}. Needs internet, not saved on this phone. © OpenStreetMap contributors.
      </figcaption>
    </figure>
  )
}
