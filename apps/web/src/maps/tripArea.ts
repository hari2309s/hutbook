import { FetchSource, PMTiles } from "pmtiles"
import type { SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { mapStore, markChanged, setDownload, clearDownload, downloadOf } from "./areas.js"
import type { MapPoint } from "./MapView.js"

// Saving the map around a trip, anywhere (decision D14). Tiles come from
// Protomaps' daily OpenStreetMap build, always through our own address
// (/tiles/, a Vercel rewrite), and are stored one by one on the phone.

export const MAX_ZOOM = 14
/** About 150 km² at street level. Bigger areas are refused, not trimmed. */
export const MAX_TILES = 6000

type Bounds = [number, number, number, number]

const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z)
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}

/** The tiles covering the bounds at every zoom up to street level. */
export function tilesFor([w, s, e, n]: Bounds, maxzoom = MAX_ZOOM): [number, number, number][] {
  const out: [number, number, number][] = []
  for (let z = 0; z <= maxzoom; z++) {
    for (let x = lon2x(w, z); x <= lon2x(e, z); x++) {
      for (let y = lat2y(n, z); y <= lat2y(s, z); y++) out.push([z, x, y])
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

export class AreaTooBig extends Error {}

/**
 * Saves the map around a trip's places. Carries on from tiles already stored.
 * Progress counts only tiles written to the phone. Stops when the app goes
 * to the background.
 */
export async function saveTripArea(device: Device, id: string, name: string, points: MapPoint[]): Promise<void> {
  if (downloadOf(id)?.state === "running") return
  if (!navigator.onLine) throw new Error("No internet. Saving a map needs internet.")
  const store = mapStore(device)
  const bounds = boundsAround(points)
  const list = tilesFor(bounds)
  if (list.length > MAX_TILES) throw new AreaTooBig()

  const build = await latestBuild()
  let area = await store.area(id)
  // A different build would mix two dates of map: start again.
  if (area && (area.tiles?.build !== build || area.bounds.join() !== bounds.join())) {
    await store.remove(id)
    area = undefined
  }
  area ??= {
    id,
    name,
    about: "Around this trip’s places",
    bounds,
    bytes: 0,
    stored: 0,
    complete: false,
    builtAt: `${build.slice(0, 4)}-${build.slice(4, 6)}-${build.slice(6, 8)}`,
    source: "OpenStreetMap",
    savedAt: new Date().toISOString(),
    tiles: { total: list.length, done: 0, build, maxzoom: MAX_ZOOM },
  }
  await store.putArea(area)
  markChanged()

  const abort = new AbortController()
  const onHide = () => document.visibilityState === "hidden" && abort.abort()
  document.addEventListener("visibilitychange", onHide)
  setDownload(id, { state: "running", stored: area.stored, bytes: 0, done: area.tiles!.done, total: list.length }, abort)

  const remote = new PMTiles(new FetchSource(`/tiles/basemap/${build}`))
  let next = 0
  let current = area
  // Writes are serialised so progress and tiles always agree.
  let writing = Promise.resolve()
  const work = async () => {
    while (next < list.length && !abort.signal.aborted) {
      const [z, x, y] = list[next++]!
      if (await store.hasTile(id, z, x, y)) continue
      const tile = await remote.getZxy(z, x, y, abort.signal)
      const bytes = tile?.data ?? new ArrayBuffer(0)
      writing = writing.then(async () => {
        current = {
          ...current,
          stored: current.stored + bytes.byteLength,
          tiles: { ...current.tiles!, done: current.tiles!.done + 1 },
        }
        await store.putTile(current, z, x, y, bytes)
        setDownload(id, { state: "running", stored: current.stored, bytes: 0, done: current.tiles!.done, total: list.length }, abort)
      })
      await writing
    }
  }
  try {
    await Promise.all(Array.from({ length: 6 }, work))
    await writing
    if (abort.signal.aborted) throw new Error("stopped")
    // Count what is really stored before calling it complete.
    let missing = 0
    for (const [z, x, y] of list) if (!(await store.hasTile(id, z, x, y))) missing++
    if (missing) throw new Error(`${missing} parts didn’t arrive. Try again to finish.`)
    current = { ...current, complete: true, bytes: current.stored, tiles: { ...current.tiles!, done: list.length } }
    await store.putArea(current)
    clearDownload(id)
  } catch (e) {
    const stopped = abort.signal.aborted
    setDownload(
      id,
      {
        state: stopped ? "stopped" : "failed",
        stored: current.stored,
        bytes: 0,
        done: current.tiles!.done,
        total: list.length,
        error: stopped ? undefined : e instanceof Error ? e.message : String(e),
      },
      abort,
    )
  } finally {
    document.removeEventListener("visibilitychange", onHide)
    markChanged()
  }
}

/** Reads a saved tile for the map. Missing tiles draw as empty, never invented. */
export async function readTile(device: Device, area: SavedArea, z: number, x: number, y: number): Promise<ArrayBuffer> {
  return (await mapStore(device).tile(area.id, z, x, y)) ?? new ArrayBuffer(0)
}
