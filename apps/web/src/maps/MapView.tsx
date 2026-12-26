import type { Position } from "@hutbook/core"
import { HINT, ICON_BUTTON, OUTLINE_BUTTON } from "../ui/classes.js"
import { addProtocol, LngLatBounds, Map as MapLibre, setWorkerUrl, type GeoJSONSource, type Marker, type StyleSpecification } from "maplibre-gl"
// MapLibre 6 runs its tile work in a separate file; Vite bundles it and gives its address.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"
import { pmtilesProtocol } from "./protocol.js"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { SavedArea } from "../platform/mapStore.js"
import { useLatestRecorded, useOnlyWhenTapped } from "../platform/track.js"
import type { Device } from "../sync/device.js"
import { areaTiles, covers, stripShape } from "./areas.js"
import { readTile } from "./tripArea.js"
import { addLines, type MapLine } from "./lines.js"
import { clearHoles, drawHoles, type TileId } from "./holes.js"
import { addLabels, labelGoesLeft, labelMarker } from "./labels.js"
import { clock, lastPosition, locate, useMyPosition } from "./myPosition.js"
import { mapColours, mapStyle, useMapTheme } from "./style.js"
import { worldUrl } from "./world.js"
import { MAP, MAP_CANVAS, MAP_CAPTION, MapVeil } from "./MapVeil.js"
import { moveTo, park, takeAway } from "./parking.js"
import { deviceWord } from "../deviceWord.js"

/**
 * Words over a saved map at the top of a trip (designs 12, 26, 53, 54), laid
 * out like the world map, with no box: the credit top right under Where am I,
 * your position bottom left above the fade. A thin halo all round, so they
 * read over land, water and lines alike.
 */
const ON_MAP =
  "pointer-events-none absolute z-1 m-0 text-14 leading-[1.35] text-ink [text-shadow:-1.5px_-1.5px_0_var(--map-halo),0_-1.75px_0_var(--map-halo),1.5px_-1.5px_0_var(--map-halo),1.75px_0_0_var(--map-halo),1.5px_1.5px_0_var(--map-halo),0_1.75px_0_var(--map-halo),-1.5px_1.5px_0_var(--map-halo),-1.75px_0_0_var(--map-halo)]"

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

const EMPTY = { type: "FeatureCollection" as const, features: [] }

// The saved map is kept between screens, as the world map is (OverviewMap):
// leaving a trip for one of its days and coming back finds the same map,
// already drawn, rather than a new one with its own drawing context, tiles
// and copy of the world map. Only one is kept, for one area, theme and kind
// of screen; showing another drops it first. A second is made only while
// two screens show a saved map at once, and dropped as soon as it goes.

/** A saved map and what a screen has put on it. */
type Live = {
  /** The area, theme and kind of screen it was made for. */
  key: string
  map: MapLibre
  /** The map's own element, moved into whichever screen shows the map. */
  el: HTMLDivElement
  /** Loaded, with every layer a screen fills in. */
  ready: boolean
  whenReady?: () => void
  /** Drawn once: until then design 53's squares cover the map. */
  drawn: boolean
  whenDrawn?: () => void
  taken: boolean
  /** The map's own name layers as the style has them, before the trip's names are left out. */
  quietBase: Map<string, unknown>
  /** The trip's names in the app's font, at the top of a trip. */
  labels: Marker[]
  you?: Marker
  /** What the map shows now, so a screen taking it over redraws only what differs. */
  shown: { places?: MapPoint[]; line?: [number, number][]; lines?: MapLine[]; here?: string }
  /** How much of the area was saved when the map last read its tiles. */
  stored: number
}

let kept: Live | undefined

/** A new map for an area, in its box, with every layer a screen fills in, all empty. */
function makeMap(box: HTMLElement, key: string, device: Device, area: SavedArea, top: boolean, places: MapPoint[]): Live {
  const C = mapColours()
  const [w, s, e, n] = area.bounds
  let style: StyleSpecification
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
  const quietBase = new Map<string, unknown>()
  if (top) {
    for (const l of style.layers) if (QUIET.includes(l.id) && l.type === "symbol") quietBase.set(l.id, l.filter)
    style = {
      ...style,
      layers: style.layers.map((l) => (QUIET.includes(l.id) && l.type === "symbol" ? { ...l, minzoom: Math.max(l.minzoom ?? 0, NAMES_FROM), filter: withoutOwnNames(l.filter, places) } : l)),
    }
  }
  const el = document.createElement("div")
  el.style.width = "100%"
  el.style.height = "100%"
  // In its box before it starts, so it starts at the box's size.
  box.appendChild(el)
  const m = new MapLibre({
    container: el,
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
  const live: Live = { key, map: m, el, ready: false, drawn: false, taken: false, quietBase, labels: [], shown: {}, stored: area.stored }
  m.once("idle", () => {
    live.drawn = true
    live.whenDrawn?.()
  })
  m.on("load", () => {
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
    m.addLayer({ id: "world-rivers", type: "line", source: "world-rivers", paint: { "line-color": C.river, "line-width": 1.1 } }, before)
    m.addLayer({ id: "world-borders", type: "line", source: "world-borders", paint: { "line-color": C.border, "line-width": 1, "line-dasharray": [5, 3] } }, before)
    // Room for design 53's squares, the lines, stops, places and your
    // position, in that order from the bottom: each screen fills them in.
    drawHoles(m, [], C)
    m.addLayer({ id: "outline", type: "line", source: "outline", paint: { "line-color": C.muted, "line-width": 1.5, "line-dasharray": [4, 3] } })
    addLines(m, [], C)
    // Stops in order, joined by straight lines: not the route (rule 3).
    m.addSource("stops", { type: "geojson", data: EMPTY })
    m.addLayer({ id: "stops", type: "line", source: "stops", paint: { "line-color": C.text, "line-width": 2.4, "line-dasharray": [1, 1.5] } })
    m.addSource("points", { type: "geojson", data: EMPTY })
    m.addLayer({
      id: "points",
      type: "circle",
      source: "points",
      paint: { "circle-radius": 6.5, "circle-color": C.clay, "circle-stroke-color": C.ink, "circle-stroke-width": 2.5 },
    })
    // At the top of a trip, names in the app's font as on the world map
    // (design 12); elsewhere the map's own labels, which keep clear of its names.
    if (top) {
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
    m.addSource("here", { type: "geojson", data: EMPTY })
    m.addLayer({ id: "here-accuracy", type: "fill", source: "here", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": C.text, "fill-opacity": 0.12 } })
    m.addLayer({
      id: "here-dot",
      type: "circle",
      source: "here",
      filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-radius": 7, "circle-color": C.text, "circle-stroke-color": C.halo, "circle-stroke-width": 3 },
    })
    live.ready = true
    live.whenReady?.()
  })
  return live
}

function drop(live: Live) {
  // Frees its drawing context: phones allow only a few at once.
  live.map.remove()
  takeAway(live.el)
}

/** The kept map for this screen if it's free and the same; else a new one. */
function take(box: HTMLElement, key: string, make: (box: HTMLElement) => Live): Live {
  let live: Live
  if (kept && !kept.taken && kept.key === key) live = kept
  else {
    // Only one is kept: the one it replaces goes first, so two never wait.
    const keep = !kept?.taken
    if (keep && kept) drop(kept)
    live = make(box)
    if (keep) kept = live
  }
  live.taken = true
  moveTo(live.el, box)
  // Same size as before, nothing to do; else fit the new box.
  live.map.resize()
  return live
}

/** Parks the kept map with nothing of this screen's on it, or drops a spare one. */
function release(live: Live) {
  live.taken = false
  live.whenReady = undefined
  live.whenDrawn = undefined
  for (const l of live.labels) l.remove()
  live.labels = []
  live.you?.remove()
  live.you = undefined
  if (live !== kept) return drop(live)
  if (live.ready) {
    const m = live.map
    for (const k of ["points", "stops", "here", "lines"]) (m.getSource(k) as GeoJSONSource | undefined)?.setData(EMPTY)
    clearHoles(m)
  }
  live.shown = {}
  park(live.el)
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
  const live = useRef<Live>(undefined)
  const holesNow = useRef(holes)
  holesNow.current = holes
  /** Whether the map was whole at the last reading of its squares. */
  const whole = useRef(!holes?.length)
  const roomNow = useRef(top ? ROOM_TOP : ROOM_BOX)
  roomNow.current = top ? ROOM_TOP : ROOM_BOX
  const storedNow = useRef(given.stored)
  storedNow.current = given.stored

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
  const pKey = p ? `${p.lat} ${p.lon} ${p.accuracy} ${p.at}` : ""
  const here = useRef(p)
  here.current = p
  const pKeyNow = useRef(pKey)
  pKeyNow.current = pKey
  const placesNow = useRef(places)
  placesNow.current = places
  const lineNow = useRef(line)
  lineNow.current = line
  const linesNow = useRef(lines)
  linesNow.current = lines
  /** Set by a tap on Where am I: the next position moves the view. */
  const asked = useRef(false)

  const theme = useMapTheme()
  // The map is made once for an area, theme and kind of screen, and kept
  // between screens that show the same. New places, stops or lines are put
  // on the map it has (below).
  const key = `${device.slot ?? ""}|${areaKey}|${theme}|${top ? "top" : "box"}`
  const [drawn, setDrawn] = useState(() => !!kept && !kept.taken && kept.key === key && kept.drawn)

  /** The trip's own names, at the top of a trip, and the map's own left out where they'd repeat them. */
  function nameOwn(l: Live, places: MapPoint[]) {
    for (const m of l.labels) m.remove()
    l.labels = addLabels(l.map, places)
    for (const [id, base] of l.quietBase) if (l.map.getLayer(id)) l.map.setFilter(id, withoutOwnNames(base, places))
  }

  /** Puts your position on the map: a dark dot, its accuracy, and when it was found. */
  function showHere(l: Live, p: Position | undefined) {
    ;(l.map.getSource("here") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: p
        ? [
            { type: "Feature", properties: {}, geometry: circle(p.lat, p.lon, p.accuracy) },
            { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } },
          ]
        : [],
    })
    l.you?.remove()
    l.you = undefined
    if (!p) return
    // On the side facing the trip's places, so it stays on the map.
    const lons = coordsOf(placesNow.current, p).map((c) => c[0])
    const left = p.lon > (Math.min(...lons) + Math.max(...lons)) / 2
    l.you = labelMarker(`You, ${clock(p.at)}`, left).setLngLat([p.lon, p.lat]).addTo(l.map)
  }

  /** Everything this screen shows, put on a loaded map, and drawn now. */
  function fill(l: Live) {
    const m = l.map
    const C = mapColours()
    const places = placesNow.current
    ;(m.getSource("points") as GeoJSONSource | undefined)?.setData(pointsData(places))
    ;(m.getSource("stops") as GeoJSONSource | undefined)?.setData(stopsData(lineNow.current))
    addLines(m, linesNow.current, C)
    drawHoles(m, holesNow.current ?? [], C)
    if (top) nameOwn(l, places)
    showHere(l, here.current)
    l.shown = { places, line: lineNow.current, lines: linesNow.current, here: pKeyNow.current }
    m.redraw()
  }

  // Before the first paint, so a kept map shows on the screen's first frame.
  useLayoutEffect(() => {
    if (!box.current) return
    const l = take(box.current, key, (into) => makeMap(into, key, device, area, top, placesNow.current))
    live.current = l
    if (area.tiles) tileAreas.set(area.id, { device, area })
    // More was saved since this map last read its tiles: read them again.
    if (l.ready && l.stored !== storedNow.current) l.map.refreshTiles("area")
    l.stored = storedNow.current
    // Places outside the saved area, and your position, stay on the map, on
    // blank ground past the dashed line (design 54): the view takes them in.
    // Still loading (design 53): the whole area, so its squares can be seen
    // filling in. Once it's all here the view moves in to the places.
    const [w, s, e, n] = area.bounds
    const start = coordsOf(placesNow.current, here.current)
    fit(l.map, holesNow.current?.length || start.length === 0 ? [[w, s], [e, n]] : start, roomNow.current, false)
    setDrawn(l.drawn)
    if (!l.drawn) l.whenDrawn = () => setDrawn(true)
    if (l.ready) fill(l)
    else l.whenReady = () => fill(l)
    return () => {
      live.current = undefined
      release(l)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const firstHoles = useRef(true)
  useEffect(() => {
    const first = firstHoles.current
    firstHoles.current = false
    const l = live.current
    // The squares are first drawn when the map loads; after that each new
    // reading updates them, even while tiles are still coming in (when
    // loaded() is false). Once the map is whole, the last ones fade away too,
    // and the view moves in from the whole area to the trip's places.
    if (!l?.ready) return
    const m = l.map
    drawHoles(m, holes ?? [], mapColours())
    // A new reading means more parts arrived: the map reads its tiles again,
    // so a square that has gone shows its map, not the blank read before.
    if (!first) m.refreshTiles("area")
    if (!holes?.length && !whole.current) fit(m, coordsOf(placesNow.current, here.current), roomNow.current, true)
    whole.current = !holes?.length
  }, [holes])

  // New places or stops: put on the map it has, and the view moved to them,
  // as a new map would have been. Before the map has loaded it takes them
  // in as it loads.
  useEffect(() => {
    const l = live.current
    if (!l?.ready || (l.shown.places === places && l.shown.line === line)) return
    const m = l.map
    ;(m.getSource("points") as GeoJSONSource | undefined)?.setData(pointsData(places))
    ;(m.getSource("stops") as GeoJSONSource | undefined)?.setData(stopsData(line))
    if (top) nameOwn(l, places)
    l.shown.places = places
    l.shown.line = line
    if (!holesNow.current?.length) fit(m, coordsOf(places, here.current), roomNow.current, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, line, top])

  // New lines (a track, or the one being recorded): drawn on the map it has.
  useEffect(() => {
    const l = live.current
    if (!l?.ready || l.shown.lines === lines) return
    addLines(l.map, lines, mapColours())
    l.shown.lines = lines
  }, [lines])

  // A new position: move the dot. Move the view, eased, when you asked or
  // when the dot has left the view; small changes inside it leave it still.
  useEffect(() => {
    const l = live.current
    if (!l?.ready || l.shown.here === pKey) return // The map draws it once loaded.
    l.shown.here = pKey
    const m = l.map
    const p = here.current
    showHere(l, p)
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
        <div ref={box} className="h-full w-full" role="group" aria-label={`Map of ${area.name}`} />
        {/* A partly saved map shows its own squares, for the parts still to come. */}
        {!holes?.length && <MapVeil drawn={drawn} />}
        <figcaption className={`${ON_MAP} top-[calc(74px+env(safe-area-inset-top))] right-5 left-24 text-right`}>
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
          <button type="button" className={`${ICON_BUTTON} overview-locate absolute top-[calc(20px+env(safe-area-inset-top))] right-5 z-2`} aria-label="Where am I" disabled={looking} onClick={findMe}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="6" />
              <path d="M12 2V6M12 18V22M2 12H6M18 12H22" />
              {p && <circle cx="12" cy="12" r="2" fill="currentColor" />}
            </svg>
          </button>
        )}
        {showFindMe && (
          <p className={`${ON_MAP} right-5 bottom-[34px] left-5 max-w-[340px]`} role="status">
            {status}
          </p>
        )}
      </figure>
    )
  }

  return (
    <figure className={MAP}>
      <div className="map-box relative">
        <div ref={box} className={MAP_CANVAS} role="group" aria-label={`Map of ${area.name}`} />
        {!holes?.length && <MapVeil drawn={drawn} />}
      </div>
      <figcaption className={MAP_CAPTION}>
        Map from {area.source}, built {builtLabel(area.builtAt)}. Saved on this {deviceWord()}. © OpenStreetMap contributors.
        {line.length > 1 && " Lines between stops are straight, not the route."}
      </figcaption>
      {showFindMe && <div className="map-here mt-2.5 grid gap-1.5">
        <button type="button" className={OUTLINE_BUTTON} disabled={looking} onClick={findMe}>
          {looking ? "Looking for satellites…" : "Where am I"}
        </button>
        <p className={HINT} role="status">
          {status}
        </p>
      </div>}
    </figure>
  )
}
