import type { Position } from "@hutbook/core"
import { addProtocol, LngLatBounds, Map as MapLibre, setWorkerUrl, type GeoJSONSource, type Marker } from "maplibre-gl"
// MapLibre 6 runs its tile work in a separate file; Vite bundles it and gives its address.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"
import { pmtilesProtocol } from "./protocol.js"
import { useEffect, useMemo, useRef, useState } from "react"
import type { SavedArea } from "../platform/mapStore.js"
import { useLatestRecorded, useOnlyWhenTapped } from "../platform/track.js"
import type { Device } from "../sync/device.js"
import { areaTiles, covers, stripShape } from "./areas.js"
import { readTile } from "./tripArea.js"
import { addLines, type MapLine } from "./lines.js"
import { drawHoles, type TileId } from "./holes.js"
import { addLabels, labelGoesLeft, labelMarker } from "./labels.js"
import { clock, lastPosition, locate, useMyPosition } from "./myPosition.js"
import { mapColours, mapStyle } from "./style.js"
import { worldUrl } from "./world.js"
import { MapVeil } from "./MapVeil.js"
import { useTheme } from "../platform/theme.js"
import { deviceWord } from "../deviceWord.js"

const NO_LINES: MapLine[] = []
const NO_STOPS: [number, number][] = []

// A map drawn only from an area saved on this phone (decision D13). Points
// sit exactly where their source put them. "Where am I" asks the GPS once,
// when tapped, and shows the answer with its accuracy and time. With "Location
// only when I tap" off, the latest point recorded while the app is open shows
// too. The view moves to take in your position and the trip's places when
// you ask, or when you leave the view, never for each small change.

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
const builtShort = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })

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

/** Room round the places when the view fits them. At the top of a screen: under the back button and the credit, above the notes and the fade. */
const ROOM_TOP = { top: 146, bottom: 84, left: 60, right: 60 }
const ROOM_BOX = { top: 40, bottom: 40, left: 40, right: 40 }
/** Past these edges your position has left the view, and the view follows. */
const EDGE_TOP = { top: 70, bottom: 40, left: 16, right: 16 }
const EDGE_BOX = { top: 12, bottom: 12, left: 12, right: 12 }
/** The map's own names: at the top of a trip, shown only once you zoom in. */
const QUIET = ["places", "road-labels"]
/** Past the first view (zoom 12 at most), the map's own names show at the top of a trip, as on any map. */
const NAMES_FROM = 12.5
/** Saved tiles stop at street level; past this, zooming in shows nothing new. */
const MAX_ZOOM = 18
/** Short, so the view moves rather than jumps. */
const EASE_MS = 900

/** The newer of two positions. */
function newest(a?: Position, b?: Position): Position | undefined {
  if (!a || !b) return a ?? b
  return b.at > a.at ? b : a
}

/** The places, and your position if known, as [lon, lat]. */
function coordsOf(points: MapPoint[], p?: Position): [number, number][] {
  return [...points.map((q) => [q.lon, q.lat] as [number, number]), ...(p ? [[p.lon, p.lat] as [number, number]] : [])]
}

/** The trip's places, as the map's "points" source has them. */
function pointsData(places: MapPoint[]) {
  return {
    type: "FeatureCollection" as const,
    features: places.map((p) => ({ type: "Feature" as const, properties: { label: p.label, left: labelGoesLeft(p, places) }, geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] } })),
  }
}

/** Stops in order, joined by straight lines: not the route (rule 3). Empty with fewer than two. */
function stopsData(line: [number, number][]) {
  return {
    type: "FeatureCollection" as const,
    features: line.length > 1 ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: line } }] : [],
  }
}

/** A layer's filter, leaving out the names the trip's own labels already show. */
function withoutOwnNames(base: unknown, places: MapPoint[]): never {
  const own = ["literal", places.map((p) => p.label.split(",")[0]!.trim())]
  return ["all", base ?? true, ["!", ["in", ["get", "name"], own]]] as never
}

/** Moves the view to take in every coordinate: eased when asked, else at once. */
function fit(m: MapLibre, coords: [number, number][], room: typeof ROOM_TOP, ease: boolean) {
  if (coords.length === 0) return
  const b = coords.reduce((b, c) => b.extend(c), new LngLatBounds(coords[0], coords[0]))
  m.fitBounds(b, { padding: room, maxZoom: coords.length === 1 ? 12 : 14, duration: ease ? EASE_MS : 0 })
}

export default function MapView({
  device,
  area: given,
  points,
  stops = NO_STOPS,
  findMe: showFindMe = true,
  lines = NO_LINES,
  holes,
  top = false,
  short = false,
}: {
  device: Device
  area: SavedArea
  points: MapPoint[]
  /** The trip's stops in order, joined by straight lines that say so (rule 3). */
  stops?: [number, number][]
  findMe?: boolean
  lines?: MapLine[]
  /** Parts not saved yet (design 53). */
  holes?: TileId[]
  /** Full width at the top of the screen, under the back button, fading into the page (designs 12, 26, 53, 54). */
  top?: boolean
  /** Less tall, for a map with a message under it (designs 53, 54). */
  short?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre>(undefined)
  const holesNow = useRef(holes)
  holesNow.current = holes
  /** Whether the map was whole at the last reading of its squares. */
  const whole = useRef(!holes?.length)
  const roomNow = useRef(top ? ROOM_TOP : ROOM_BOX)
  roomNow.current = top ? ROOM_TOP : ROOM_BOX
  useEffect(() => {
    const m = map.current
    // The squares are first drawn when the map loads; after that each new
    // reading updates them, even while tiles are still coming in (when
    // loaded() is false). Once the map is whole, the last ones fade away too,
    // and the view moves in from the whole area to the trip's places.
    if (!m?.getSource("holes")) return
    drawHoles(m, holes ?? [], mapColours())
    if (!holes?.length && !whole.current) fit(m, coordsOf(placesNow.current, here.current), roomNow.current, true)
    whole.current = !holes?.length
  }, [holes])

  // A screen may hand over new arrays with the same places on each render:
  // the map is made again only when they really change. The same goes for
  // the area: while it saves, it is read again as parts arrive, and making
  // the map again each time meant it never finished drawing (design 53).
  const areaKey = `${given.id}|${given.bounds.join(",")}|${given.tiles?.build ?? ""}|${given.tiles?.maxzoom ?? ""}|${given.tiles?.kind ?? ""}|${given.tiles?.total ?? ""}`
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const area = useMemo(() => given, [areaKey])
  const pointsKey = JSON.stringify(points)
  const stopsKey = JSON.stringify(stops)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const places = useMemo(() => points, [pointsKey])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const line = useMemo(() => stops, [stopsKey])
  const room = top ? ROOM_TOP : ROOM_BOX

  // Your position: the last one asked for, or the latest recorded, whichever is newer.
  const me = useMyPosition()
  const recorded = useLatestRecorded()
  const onlyWhenTapped = useOnlyWhenTapped()
  const p = showFindMe ? newest(lastPosition(me), recorded) : undefined
  const here = useRef(p)
  here.current = p
  const placesNow = useRef(places)
  placesNow.current = places
  const lineNow = useRef(line)
  lineNow.current = line
  const linesNow = useRef(lines)
  linesNow.current = lines
  /** Set by a tap on Where am I: the next position moves the view. */
  const asked = useRef(false)
  const youLabel = useRef<Marker>(undefined)
  /** The trip's names in the app's font, at the top of a trip. */
  const labels = useRef<Marker[]>([])
  /** The map's own name layers as the style has them, before the trip's names are left out. */
  const quietBase = useRef(new Map<string, unknown>())

  const theme = useTheme()
  /** Drawn once: until then design 53's squares cover the map. */
  const [drawn, setDrawn] = useState(false)
  // The map is made once for an area, theme and kind of screen. New places,
  // stops or lines are put on the map it has (below), rather than starting
  // a new map, with its own drawing and copy of the world map, each time.
  useEffect(() => {
    if (!box.current) return
    setDrawn(false)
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
    // At the top of a trip, seen whole, only the trip's own places are named
    // (designs 12, 26): the map's town and street names would crowd them.
    // Zoomed in, the map's names show as on any map, so a city has its
    // districts and streets; a name the trip already shows isn't repeated.
    quietBase.current = new Map()
    if (top) {
      for (const l of style.layers) if (QUIET.includes(l.id) && l.type === "symbol") quietBase.current.set(l.id, l.filter)
      style = {
        ...style,
        layers: style.layers.map((l) =>
          QUIET.includes(l.id) && l.type === "symbol" ? { ...l, minzoom: Math.max(l.minzoom ?? 0, NAMES_FROM), filter: withoutOwnNames(l.filter, placesNow.current) } : l,
        ),
      }
    }
    // Places outside the saved area, and your position, stay on the map, on
    // blank ground past the dashed line (design 54): the view and its limits
    // take them in.
    const start = coordsOf(placesNow.current, here.current)
    const m = new MapLibre({
      container: box.current,
      style,
      bounds: [w, s, e, n],
      // No limits: past the dashed line the world map shows, so the map
      // moves and zooms freely, as the world map on Your trips does.
      maxZoom: MAX_ZOOM,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    m.touchZoomRotate.disableRotation()
    // Still loading (design 53): the whole area, so its squares can be seen
    // filling in. Once it's all here the view moves in to the places.
    if (holesNow.current?.length) fit(m, [[w, s], [e, n]], room, false)
    else fit(m, start, room, false)
    map.current = m
    m.once("idle", () => setDrawn(true))
    m.on("load", () => {
      const places = placesNow.current
      // The dashed line runs where the saved map really ends: round the box,
      // or for a strip along the route, round the tiles it saved.
      const box = { type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }
      const strip = stripShape(area)
      m.addSource("outline", {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: strip ? { type: "MultiLineString", coordinates: strip.edge } : box },
      })
      m.addSource("ground", {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: strip ? { type: "MultiPolygon", coordinates: strip.ground } : box },
      })
      // Past the saved area: the bundled Natural Earth world map, so the map
      // runs edge to edge as in design 12, with real land, sea, lakes, rivers
      // and borders, only less detailed. Inside the dashed line it is covered,
      // so its rougher coast never shows as land over the sea there.
      m.setPaintProperty("background", "background-color", C.water)
      // Without smoothing, so the strip's rectangles meet with no seam.
      m.addLayer({ id: "saved-ground", type: "fill", source: "ground", paint: { "fill-color": C.water, "fill-antialias": false } }, "earth")
      // By address, so MapLibre's worker reads it off the main thread.
      for (const k of ["land", "lakes", "rivers", "borders"] as const) m.addSource(`world-${k}`, { type: "geojson", data: worldUrl(k) })
      const before = "saved-ground"
      m.addLayer({ id: "world-land", type: "fill", source: "world-land", paint: { "fill-color": C.land } }, before)
      m.addLayer({ id: "world-coast", type: "line", source: "world-land", paint: { "line-color": C.waterEdge, "line-width": 0.8 } }, before)
      m.addLayer({ id: "world-lakes", type: "fill", source: "world-lakes", paint: { "fill-color": C.water, "fill-outline-color": C.waterEdge } }, before)
      m.addLayer({ id: "world-rivers", type: "line", source: "world-rivers", paint: { "line-color": C.waterEdge, "line-width": 1.1 } }, before)
      m.addLayer({ id: "world-borders", type: "line", source: "world-borders", paint: { "line-color": C.border, "line-width": 1, "line-dasharray": [5, 3] } }, before)
      if (holesNow.current) drawHoles(m, holesNow.current, C)
      m.addLayer({ id: "outline", type: "line", source: "outline", paint: { "line-color": C.muted, "line-width": 1.5, "line-dasharray": [4, 3] } })
      addLines(m, linesNow.current, C)
      // Stops in order, joined by straight lines: not the route (rule 3).
      m.addSource("stops", { type: "geojson", data: stopsData(lineNow.current) })
      m.addLayer({ id: "stops", type: "line", source: "stops", paint: { "line-color": C.text, "line-width": 2.4, "line-dasharray": [1, 1.5] } })
      m.addSource("points", { type: "geojson", data: pointsData(places) })
      m.addLayer({
        id: "points",
        type: "circle",
        source: "points",
        paint: { "circle-radius": 6.5, "circle-color": C.clay, "circle-stroke-color": C.ink, "circle-stroke-width": 2.5 },
      })
      // At the top of a trip, names in the app's font as on the world map
      // (design 12); elsewhere the map's own labels, which keep clear of its names.
      if (top) {
        labels.current = addLabels(m, places)
        // The names above sit over the map, which can't see them: an unseen
        // copy in the map's own font holds their room, so the map's names
        // (shown when zoomed in) keep clear of them.
        m.addLayer({
          id: "own-label-room",
          type: "symbol",
          source: "points",
          layout: {
            "text-field": ["get", "label"],
            "text-font": ["Noto Sans Medium"],
            "text-size": 16,
            "text-anchor": ["case", ["get", "left"], "right", "left"],
            "text-offset": ["case", ["get", "left"], ["literal", [-0.8, -0.2]], ["literal", [0.8, -0.2]]],
            "text-allow-overlap": true,
            "text-padding": 4,
          },
          paint: { "text-opacity": 0 },
        })
      } else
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
        paint: { "circle-radius": 7, "circle-color": C.text, "circle-stroke-color": C.halo, "circle-stroke-width": 3 },
      })
      showHere(m, here.current)
    })
    return () => {
      for (const l of labels.current) l.remove()
      labels.current = []
      youLabel.current?.remove()
      youLabel.current = undefined
      // Frees its drawing context: phones allow only a few at once.
      m.remove()
      map.current = undefined
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, area, theme, top])

  // New places or stops: put on the map it has, and the view moved to them,
  // as a new map would have been. Before the map has loaded it takes them
  // in as it loads.
  useEffect(() => {
    const m = map.current
    const points = m?.getSource("points") as GeoJSONSource | undefined
    if (!m || !points) return
    points.setData(pointsData(places))
    ;(m.getSource("stops") as GeoJSONSource | undefined)?.setData(stopsData(line))
    if (top) {
      for (const l of labels.current) l.remove()
      labels.current = addLabels(m, places)
      for (const [id, base] of quietBase.current) if (m.getLayer(id)) m.setFilter(id, withoutOwnNames(base, places))
    }
    if (!holesNow.current?.length) fit(m, coordsOf(places, here.current), roomNow.current, false)
  }, [places, line, top])

  // New lines (a track, or the one being recorded): drawn on the map it has.
  useEffect(() => {
    const m = map.current
    if (!m?.getSource("points")) return
    const had = !!m.getSource("lines")
    addLines(m, lines, mapColours())
    // Lines added after the map loaded sit under the stops and places, as when it loads with them.
    if (!had) for (const id of ["route", "recorded"]) if (m.getLayer(id)) m.moveLayer(id, "stops")
  }, [lines])

  /** Puts your position on the map: a dark dot, its accuracy, and when it was found. */
  function showHere(m: MapLibre, p: Position | undefined) {
    ;(m.getSource("here") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: p
        ? [
            { type: "Feature", properties: {}, geometry: circle(p.lat, p.lon, p.accuracy) },
            { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } },
          ]
        : [],
    })
    youLabel.current?.remove()
    youLabel.current = undefined
    if (!p) return
    // On the side facing the trip's places, so it stays on the map.
    const lons = coordsOf(placesNow.current, p).map((c) => c[0])
    const left = p.lon > (Math.min(...lons) + Math.max(...lons)) / 2
    youLabel.current = labelMarker(`You, ${clock(p.at)}`, left).setLngLat([p.lon, p.lat]).addTo(m)
  }

  // A new position: move the dot. Move the view, eased, when you asked or
  // when the dot has left the view; small changes inside it leave it still.
  const pKey = p ? `${p.lat} ${p.lon} ${p.accuracy} ${p.at}` : ""
  useEffect(() => {
    const m = map.current
    if (!m?.getSource("here")) return // The map draws it once loaded.
    const p = here.current
    showHere(m, p)
    if (!p) return
    const all = coordsOf(placesNow.current, p)
    // Looser than the room a fit leaves, so a dot fitted at the edge can
    // move a little without the view following it.
    const at = m.project([p.lon, p.lat])
    const { clientWidth: width, clientHeight: height } = m.getContainer()
    const edge = top ? EDGE_TOP : EDGE_BOX
    const inView = at.x >= edge.left && at.x <= width - edge.right && at.y >= edge.top && at.y <= height - edge.bottom
    if (asked.current || !inView) fit(m, all, room, true)
    asked.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pKey])

  const findMe = () => {
    asked.current = true
    void locate()
  }

  const looking = me.state === "looking"
  const failed = showFindMe && me.state === "failed" ? me.message : undefined
  // Short, as on the Here screen, so it fits inside the map.
  const status = looking
    ? "Looking for satellites. Stand in the open, away from cliffs. This can take minutes."
    : p
      ? `From ${p.source} at ${clock(p.at)}, within ${Math.round(p.accuracy)} m.${covers(area, p.lat, p.lon) ? "" : " Outside the saved map."}${failed ? ` ${failed}` : ""}`
      : (failed ?? (onlyWhenTapped ? "Uses GPS once, only when you tap." : "Your track is recorded while the app is open."))

  if (top) {
    return (
      <figure className={`overview saved-map${short ? " short" : ""}`}>
        <div ref={box} className="overview-canvas" role="group" aria-label={`Map of ${area.name}`} />
        {/* A partly saved map shows its own squares, for the parts still to come. */}
        {!holes?.length && <MapVeil drawn={drawn} />}
        <figcaption className="saved-map-credit">
          Map: © OpenStreetMap contributors
          <br />
          Past the dashed line: Natural Earth
          <br />
          Built {builtShort(area.builtAt)}, saved on this {deviceWord()}
          {line.length > 1 && (
            <>
              <br />
              Straight lines, not the route
            </>
          )}
        </figcaption>
        {showFindMe && (
          <button type="button" className="icon-button overview-locate" aria-label="Where am I" disabled={looking} onClick={findMe}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="6" />
              <path d="M12 2V6M12 18V22M2 12H6M18 12H22" />
              {p && <circle cx="12" cy="12" r="2" fill="currentColor" />}
            </svg>
          </button>
        )}
        {showFindMe && (
          <p className="saved-map-status" role="status">
            {status}
          </p>
        )}
      </figure>
    )
  }

  return (
    <figure className="map">
      <div className="map-box">
        <div ref={box} className="map-canvas" role="group" aria-label={`Map of ${area.name}`} />
        {!holes?.length && <MapVeil drawn={drawn} />}
      </div>
      <figcaption className="map-caption">
        Map from {area.source}, built {builtLabel(area.builtAt)}. Saved on this {deviceWord()}. © OpenStreetMap contributors.
        {line.length > 1 && " Lines between stops are straight, not the route."}
      </figcaption>
      {showFindMe && <div className="map-here">
        <button type="button" className="outline-button" disabled={looking} onClick={findMe}>
          {looking ? "Looking for satellites…" : "Where am I"}
        </button>
        <p className="hint" role="status">
          {status}
        </p>
      </div>}
    </figure>
  )
}
