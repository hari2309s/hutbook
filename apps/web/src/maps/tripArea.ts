import { FetchSource, PMTiles } from "pmtiles"
import type { MapStore, SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { LastingError, mapStore, markChanged, tileLat, tileLon, tileX, tileY, type Progress } from "./areas.js"
import type { MapPoint } from "./MapView.js"

// Saving the map around a trip, anywhere (decision D14). Tiles come from
// Protomaps' daily OpenStreetMap build, always through our own address
// (/tiles/, a Vercel rewrite), and are stored one by one on the phone.

/**
 * Street level, and the single places on it: cafés, castles, stations and
 * huts appear only from zoom 15 in Protomaps' build (agreed 25 December
 * 2026, D42). Maps saved earlier keep their own zoom (`tiles.maxzoom`).
 */
export const MAX_ZOOM = 15
/**
 * The same ground as 6,000 tiles reached at zoom 14: each zoom has four
 * times the tiles of the one before. Bigger areas are refused, not trimmed.
 */
export const MAX_TILES = 24_000

type Bounds = [number, number, number, number]

/** The tiles covering the bounds at every zoom up to street level. */
export function tilesFor([w, s, e, n]: Bounds, maxzoom = MAX_ZOOM): [number, number, number][] {
  const out: [number, number, number][] = []
  for (let z = 0; z <= maxzoom; z++) {
    for (let x = tileX(w, z); x <= tileX(e, z); x++) {
      for (let y = tileY(n, z); y <= tileY(s, z); y++) out.push([z, x, y])
    }
  }
  return out
}

/** A box around the trip's places, at least about 6 km across, with a margin. */
export function boundsAround(points: MapPoint[]): Bounds {
  let w = Math.min(...points.map((p) => p.lon))
  let e = Math.max(...points.map((p) => p.lon))
  let s = Math.min(...points.map((p) => p.lat))
  let n = Math.max(...points.map((p) => p.lat))
  const midLat = (s + n) / 2
  const minLat = 0.03
  const minLon = 0.03 / Math.max(0.2, Math.cos((midLat * Math.PI) / 180))
  const padLat = Math.max(minLat, (n - s) * 0.15)
  const padLon = Math.max(minLon, (e - w) * 0.15)
  w -= padLon
  e += padLon
  s -= padLat
  n += padLat
  return [Math.max(-180, w), Math.max(-85, s), Math.min(180, e), Math.min(85, n)]
}

export async function latestBuild(): Promise<string> {
  const r = await fetch("/tiles/builds.json", { cache: "no-cache" })
  if (!r.ok) throw new Error("The map service isn’t answering. Try again later.")
  const builds = (await r.json()) as { key: string }[]
  const key = builds.at(-1)?.key
  if (!key || !/^\d{8}\.pmtiles$/.test(key)) throw new Error("The map service gave an answer the app doesn’t understand.")
  return key
}

export class AreaTooBig extends LastingError {}

/** A map saved before the app kept each map's list of parts: it can't carry on. */
export class OlderSave extends LastingError {
  constructor() {
    super("This map was saved by an older version. Choose an area again.")
  }
}

/** How far either side of the route a strip reaches. */
export const STRIP_KM = 3
/** How far past the trip's places the whole area reaches, widest first. */
const AREA_KM = [15, 10, 6]

/** The number of tiles `tilesFor` would give, without listing them. */
function tileCount([w, s, e, n]: Bounds, maxzoom = MAX_ZOOM): number {
  let count = 0
  for (let z = 0; z <= maxzoom; z++) count += (tileX(e, z) - tileX(w, z) + 1) * (tileY(s, z) - tileY(n, z) + 1)
  return count
}

/** Bounds widened by `km` on every side. */
function widen([w, s, e, n]: Bounds, km: number): Bounds {
  const lat = km / 111
  const lon = km / (111 * Math.max(0.2, Math.cos((((s + n) / 2) * Math.PI) / 180)))
  return [Math.max(-180, w - lon), Math.max(-85, s - lat), Math.min(180, e + lon), Math.min(85, n + lat)]
}

/**
 * The whole area: room for a detour well past the strip on every side. As
 * wide as still fits in one map, and never smaller than the strip's box.
 */
function areaBounds(points: MapPoint[]): Bounds {
  const box = boundsAround(points)
  for (const km of AREA_KM) {
    const b = widen(box, km)
    if (tileCount(b) <= MAX_TILES) return b
  }
  return widen(box, STRIP_KM)
}
/**
 * Used only to say about how big a map will be before saving it: OpenStreetMap
 * tiles vary a lot, so it is shown as "about", and the real size as it saves.
 */
export const TYPICAL_TILE = 25_000

export type Tile = [number, number, number]
export type AreaPlan = { kind: "strip" | "area"; bounds: Bounds; tiles: Tile[]; about: string; estimate: number }

const R = 6371

/** Distance in km from a point to a polyline, on a local flat projection. */
function kmToLine(lat: number, lon: number, line: { lat: number; lon: number }[]): number {
  const k = Math.cos((lat * Math.PI) / 180)
  const px = (p: { lat: number; lon: number }) => [((p.lon - lon) * Math.PI * R * k) / 180, ((p.lat - lat) * Math.PI * R) / 180] as const
  let best = Infinity
  for (let i = 0; i < line.length; i++) {
    const [ax, ay] = px(line[i]!)
    if (line.length === 1) return Math.hypot(ax, ay)
    if (i === line.length - 1) break
    const [bx, by] = px(line[i + 1]!)
    const dx = bx - ax
    const dy = by - ay
    const t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return best
}

/**
 * The two choices of design 47. A strip follows the day tracks loaded from
 * GPX files when there are any; otherwise the straight lines between stops,
 * and it says which (rule 3). The whole area is the box around everything.
 * `legs` are the runs of stops to join (trips/points.ts `mapLegs`, D47):
 * journeys break them. Without them, all the points are one run.
 */
export function planArea(kind: "strip" | "area", points: MapPoint[], tracks: { lat: number; lon: number }[][], legs: MapPoint[][] = [points]): AreaPlan {
  const all = [...points, ...tracks.flat().map((p) => ({ ...p, label: "" }))]
  if (kind === "area") {
    const bounds = areaBounds(all)
    const tiles = tilesFor(bounds)
    return { kind, bounds, tiles, about: "The whole area around the trip’s places", estimate: tiles.length * TYPICAL_TILE }
  }
  // Every place gets the strip round it too, so a hut off the day's track is
  // never inside the outline (which says "covered") with no map there.
  const lines = tracks.length > 0 ? [...tracks, ...points.map((p) => [p])] : legs
  // Widen the box so the strip fits at its ends.
  const bounds = widen(boundsAround(all), STRIP_KM)
  const tiles: Tile[] = []
  for (const [z, x, y] of tilesFor(bounds)) {
    const lat = tileLat(y + 0.5, z)
    const lon = tileLon(x + 0.5, z)
    const half = (Math.hypot(1, 1) * 40075 * Math.cos((lat * Math.PI) / 180)) / 2 ** z / 2
    if (lines.some((l) => kmToLine(lat, lon, l) <= STRIP_KM + half)) tiles.push([z, x, y])
  }
  const about =
    tracks.length > 0 ? `A strip about ${STRIP_KM} km each side of your day tracks, and round each place` : `A strip about ${STRIP_KM} km each side of the straight lines between stops`
  return { kind, bounds, tiles, about, estimate: tiles.length * TYPICAL_TILE }
}

async function fingerprint(bytes: ArrayBuffer): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

const listOf = (tiles: Tile[]) => tiles.map((t) => t.join("/")).join(",")
const tilesOf = (list: string): Tile[] => (list ? list.split(",").map((k) => k.split("/").map(Number) as Tile) : [])

/** The area's list of tiles, wherever it is kept, or undefined for older saves without one. */
async function tileListOf(store: Pick<MapStore, "tileList">, area: SavedArea): Promise<string | undefined> {
  if (area.tiles?.list !== undefined) return area.tiles.list
  return area.tiles?.listed ? store.tileList(area.id) : undefined
}

/** The area with its list of tiles kept on its own, so it stays small. */
function withList(area: SavedArea): SavedArea {
  return { ...area, tiles: { ...area.tiles!, list: undefined, listed: true } }
}

/**
 * Gets a planned area ready to save: finds the latest map build, and stores
 * the area with its list of tiles. Starts from scratch if the build changed;
 * with a different choice, keeps the parts already here. Fetches no tiles.
 */
export async function prepareTripArea(device: Device, id: string, name: string, plan: AreaPlan): Promise<SavedArea> {
  if (plan.tiles.length > MAX_TILES) throw new AreaTooBig()
  const store = mapStore(device)
  const build = await latestBuild()
  const list = listOf(plan.tiles)
  let area = await store.area(id)
  // A different build would mix two dates of map: start again.
  if (area && area.tiles?.build !== build) {
    await store.remove(id)
    area = undefined
  }
  // The same build with a different choice (more places, the whole area):
  // keep the parts already here and fetch only the rest (design 54).
  if (area && (await tileListOf(store, area)) !== list) {
    let have = 0
    for (const [z, x, y] of plan.tiles) if (await store.hasTile(id, z, x, y)) have++
    // A map saved at zoom 14 that grows takes today's zoom too: the new list reaches it.
    area = { ...area, about: plan.about, bounds: plan.bounds, complete: false, tiles: { ...area.tiles!, total: plan.tiles.length, done: have, kind: plan.kind, maxzoom: MAX_ZOOM, list, checkedAt: undefined, bad: undefined } }
  }
  area ??= {
    id,
    name,
    about: plan.about,
    bounds: plan.bounds,
    bytes: 0,
    stored: 0,
    complete: false,
    builtAt: `${build.slice(0, 4)}-${build.slice(4, 6)}-${build.slice(6, 8)}`,
    source: "OpenStreetMap",
    savedAt: new Date().toISOString(),
    tiles: { total: plan.tiles.length, done: 0, build, maxzoom: MAX_ZOOM, kind: plan.kind, list },
  }
  await store.putTileList(withList(area), list)
  markChanged()
  return withList(area)
}

/**
 * Ends with `AbortError` as soon as `signal` stops it, even if the request
 * under it carries on: pmtiles reads the archive's header without the
 * signal, so a slow header would otherwise hold up Pause and Remove.
 */
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    // Its own ending no longer matters.
    work.catch(() => undefined)
    return Promise.reject(signal.reason)
  }
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener("abort", stop, { once: true })
    work.then(
      (v) => (signal.removeEventListener("abort", stop), resolve(v)),
      (e: unknown) => (signal.removeEventListener("abort", stop), reject(e)),
    )
  })
}

/** What saving tiles needs from the phone's map storage. */
export type TileStore = Pick<MapStore, "tileList" | "putTileList" | "putTile" | "putArea" | "hasTile">
/** One tile from the map service, or undefined where the map has nothing. */
export type TileSource = (z: number, x: number, y: number, signal: AbortSignal) => Promise<ArrayBuffer | undefined>

/**
 * Fetches every tile not yet stored, and stores it. Carries on from what's
 * there. Progress counts only tiles written to the phone. Ends when `signal`
 * stops it, or when a tile can't be fetched or stored, by throwing; once it
 * has ended, nothing more is written.
 */
export async function fetchTiles(
  device: Device,
  start: SavedArea,
  signal: AbortSignal,
  onProgress: (p: Progress) => void,
  via: { store?: TileStore; source?: TileSource } = {},
): Promise<void> {
  const id = start.id
  const store = via.store ?? mapStore(device)
  let current = start
  try {
    const kept = await tileListOf(store, start)
    if (kept === undefined) throw new OlderSave()
    // An older save keeps its list in the area: move it out once, so writing
    // the progress after each part doesn't write the whole list again.
    if (start.tiles!.list !== undefined) {
      current = withList(start)
      await store.putTileList(current, kept)
    }
    const list = tilesOf(kept)
    const total = list.length
    onProgress({ stored: current.stored, bytes: 0, done: current.tiles!.done, total })
    let source = via.source
    if (!source) {
      const remote = new PMTiles(new FetchSource(`/tiles/basemap/${current.tiles!.build}`))
      source = async (z, x, y, s) => (await remote.getZxy(z, x, y, s))?.data
    }
    const fetchTile = source
    const order = fetchOrder(list, current.tiles!.maxzoom)
    let next = 0
    // The first part that fails stops the others.
    let failed = false
    // Writes are serialised so progress and tiles always agree.
    let writing = Promise.resolve()
    const work = async () => {
      try {
        while (next < list.length && !signal.aborted && !failed) {
          const [z, x, y] = order[next++]!
          if (await store.hasTile(id, z, x, y)) continue
          const bytes = (await abortable(fetchTile(z, x, y, signal), signal)) ?? new ArrayBuffer(0)
          const hash = await fingerprint(bytes)
          if (signal.aborted || failed) break
          writing = writing.then(async () => {
            current = {
              ...current,
              stored: current.stored + bytes.byteLength,
              tiles: { ...current.tiles!, done: Math.min(list.length, current.tiles!.done + 1) },
            }
            // The area written with each part is small: its list is kept apart.
            await store.putTile(current, z, x, y, bytes, hash)
            onProgress({ stored: current.stored, bytes: 0, done: current.tiles!.done, total })
          })
          await writing
        }
      } catch (e) {
        failed = true
        throw e
      }
    }
    // Every loop, and its last write, has ended before this one does.
    const ends = await Promise.allSettled(Array.from({ length: 6 }, work))
    signal.throwIfAborted()
    const broke = ends.find((r) => r.status === "rejected")
    if (broke) throw broke.reason
    // Count what is really stored before calling it complete.
    let missing = 0
    for (const [z, x, y] of list) if (!(await store.hasTile(id, z, x, y))) missing++
    if (missing) throw new Error(`${missing} parts didn’t arrive. Try again to finish.`)
    current = { ...current, complete: true, bytes: current.stored, tiles: { ...current.tiles!, done: list.length, checkedAt: undefined, bad: undefined } }
    await store.putArea(current)
  } finally {
    markChanged()
  }
}

/** Parent of a tile at a lower zoom, as "z/x/y". */
const parentKey = ([z, x, y]: Tile, at: number): string => `${at}/${x >> (z - at)}/${y >> (z - at)}`

/** The zoom whose tiles are design 53's squares: at most about 40 of them. */
function squareZoom(top: Tile[], maxzoom: number): number {
  let g = maxzoom
  while (g > 0 && new Set(top.map((t) => parentKey(t, g))).size > 40) g--
  return g
}

/**
 * The order to fetch in: the overview zooms first, then street level one
 * square at a time, row by row, so each square of design 53 fills in on its
 * own rather than a whole column at the end.
 */
function fetchOrder(list: Tile[], maxzoom: number): Tile[] {
  const low = list.filter(([z]) => z < maxzoom)
  const top = list.filter(([z]) => z === maxzoom)
  const g = squareZoom(top, maxzoom)
  const k = maxzoom - g
  top.sort((a, b) => (a[2] >> k) - (b[2] >> k) || (a[1] >> k) - (b[1] >> k) || a[2] - b[2] || a[1] - b[1])
  return [...low, ...top]
}

/**
 * Design 53: the map in squares, each "here" once every street-level part in
 * it is stored. The square size is picked so there are at most about 40.
 */
export async function savedSquares(device: Device, id: string): Promise<{ holes: Tile[]; here: number; total: number } | undefined> {
  const store = mapStore(device)
  const area = await store.area(id)
  const kept = area && (await tileListOf(store, area))
  if (!area?.tiles || !kept) return undefined
  const top = tilesOf(kept).filter(([z]) => z === area.tiles!.maxzoom)
  if (top.length === 0) return undefined
  const g = squareZoom(top, area.tiles.maxzoom)
  const groups = new Map<string, boolean>()
  for (const t of top) {
    const k = parentKey(t, g)
    if (groups.get(k) === false) continue
    groups.set(k, await store.hasTile(id, ...t))
  }
  const holes = [...groups].filter(([, ok]) => !ok).map(([k]) => k.split("/").map(Number) as Tile)
  return { holes, here: groups.size - holes.length, total: groups.size }
}

export type CheckResult = { total: number; missing: Tile[]; damaged: Tile[] }

/**
 * Design 50: reads every tile back from this phone and compares it with the
 * fingerprint taken as it arrived. Nothing comes from the network here.
 * Stops, by throwing, when `signal` is aborted; then nothing is written.
 */
export async function checkTripArea(device: Device, id: string, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<CheckResult> {
  const store = mapStore(device)
  const area = await store.area(id)
  const kept = area && (await tileListOf(store, area))
  if (!area?.tiles || !kept) throw new LastingError("This map was saved by an older version, so it can’t be checked.")
  const list = tilesOf(kept)
  const missing: Tile[] = []
  const damaged: Tile[] = []
  for (let i = 0; i < list.length; i++) {
    signal?.throwIfAborted()
    const [z, x, y] = list[i]!
    const bytes = await store.tile(id, z, x, y)
    const hash = await store.tileHash(id, z, x, y)
    if (bytes === undefined) missing.push([z, x, y])
    else if (hash !== undefined && hash !== (await fingerprint(bytes))) damaged.push([z, x, y])
    if (i % 50 === 0 || i === list.length - 1) onProgress?.(i + 1, list.length)
  }
  // Kept, so every screen can say the map isn't ready, not only this one.
  // Read again first: the area may have changed while its parts were read.
  const bad = missing.length + damaged.length
  signal?.throwIfAborted()
  const now = await store.area(id)
  if (now?.complete && now.tiles) {
    await store.putArea({ ...now, tiles: { ...now.tiles, checkedAt: bad ? undefined : new Date().toISOString(), bad: bad || undefined } })
    markChanged()
  }
  return { total: list.length, missing, damaged }
}

/**
 * Design 52: forgets the bad tiles, so the next save fetches just those
 * again. Storage only: the download manager (`jobs/runner.ts`) fetches them.
 */
export async function forgetTiles(device: Device, id: string, tiles: Tile[], store: Pick<MapStore, "area" | "dropTiles" | "putArea"> = mapStore(device)): Promise<void> {
  const area = await store.area(id)
  if (!area?.tiles) return
  await store.dropTiles(id, tiles)
  await store.putArea({ ...area, complete: false, tiles: { ...area.tiles, done: Math.max(0, area.tiles.done - tiles.length), checkedAt: undefined, bad: undefined } })
  markChanged()
}

/** Design 51: offer to remove the map once the trip is over. */
export async function setRemoveAfter(device: Device, id: string, day: string | undefined): Promise<void> {
  const store = mapStore(device)
  const area = await store.area(id)
  if (!area) return
  await store.putArea({ ...area, removeAfter: day })
  markChanged()
}

/** Reads a saved tile for the map. Missing tiles draw as empty, never invented. */
export async function readTile(device: Device, area: SavedArea, z: number, x: number, y: number): Promise<ArrayBuffer> {
  return (await mapStore(device).tile(area.id, z, x, y)) ?? new ArrayBuffer(0)
}
