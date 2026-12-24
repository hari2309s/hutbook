import { PMTiles, type RangeResponse, type Source } from "pmtiles"
import { useEffect, useState, useSyncExternalStore } from "react"
import { CHUNK, MapStore, type SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { words } from "../errorWords.js"

// Offline map areas (decision D13): a catalogue served from our own address
// (/maps/, rewritten to file storage), downloads that stop when the phone
// locks and carry on later, and a PMTiles reader over the stored pieces.

export type AreaInfo = {
  id: string
  name: string
  about: string
  bounds: [number, number, number, number]
  bytes: number
  builtAt: string
  source: string
  file: string
}

export async function fetchCatalogue(): Promise<AreaInfo[]> {
  // Say what actually went wrong: no internet, nothing offered yet, or a server problem.
  if (!navigator.onLine) throw new Error("No internet. Map areas need internet to download.")
  let r: Response
  try {
    r = await fetch("/maps/areas.json", { cache: "no-cache" })
  } catch {
    throw new Error("The list of map areas can’t be reached. Check the connection and try again.")
  }
  if (r.status === 404) throw new Error("No map areas are offered yet.")
  if (!r.ok || !r.headers.get("content-type")?.includes("json")) throw new Error("The list of map areas can’t be reached right now. Try again later.")
  const body = (await r.json()) as { areas?: AreaInfo[] }
  return (body.areas ?? []).filter((a) => a.id && a.file && Array.isArray(a.bounds) && a.bytes > 0)
}

const stores = new Map<string, MapStore>()
export function mapStore(device: Device): MapStore {
  const key = device.slot ?? ""
  let s = stores.get(key)
  if (!s) stores.set(key, (s = new MapStore(device.slot)))
  return s
}

// ---------------------------------------------------------------- saved areas

let version = 0
const listeners = new Set<() => void>()
export function markChanged() {
  changed()
}
function changed() {
  version++
  for (const l of [...listeners]) l()
}

// The list as last read, so a screen shown again has it on its first frame
// instead of drawing without its map and then again with it. Used only if
// nothing has changed since it was read.
const lastRead = new Map<string, { version: number; areas: SavedArea[] }>()

/** Areas on this phone, refreshed whenever one changes. */
export function useSavedAreas(device: Device): SavedArea[] | undefined {
  const v = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => version,
  )
  const slot = device.slot ?? ""
  const [areas, setAreas] = useState<SavedArea[] | undefined>(() => (lastRead.get(slot)?.version === v ? lastRead.get(slot)?.areas : undefined))
  useEffect(() => {
    let stale = false
    const store = mapStore(device)
    store
      .areas()
      .then(async (a) => {
        // A strip's own tiles are read with it, so the first frame that has
        // the area can already say truly where its map reaches.
        await Promise.all(a.map((area) => readStrip(store, area)))
        const sorted = a.sort((x, y) => x.name.localeCompare(y.name))
        lastRead.set(slot, { version: v, areas: sorted })
        if (!stale) setAreas(sorted)
      })
    return () => {
      stale = true
    }
  }, [device, slot, v])
  return areas
}

/**
 * Removes an area. A download still saving it is stopped first, and the
 * removal waits for it to end, so its next part can't write the area back.
 */
export async function removeArea(device: Device, id: string, store: Pick<MapStore, "remove"> = mapStore(device)) {
  const job = running.get(id)
  if (job) {
    downloads.get(id)?.abort.abort()
    await job.catch(() => undefined)
  }
  await store.remove(id)
  if (downloads.delete(id)) downloadChanged()
  changed()
}

// ---------------------------------------------------------------- downloads

export type DownloadState = {
  state: "running" | "stopped" | "failed"
  stored: number
  bytes: number
  error?: string
  /** For areas saved tile by tile: tiles stored, and how many in all. */
  done?: number
  total?: number
}
const downloads = new Map<string, DownloadState & { abort: AbortController }>()

// Progress is told only to the screens showing a download. The saved areas
// are read again only when a download starts, stops or ends, not for each
// part, so a big map doesn't make every screen read every area thousands of
// times.
let downloadVersion = 0
const downloadListeners = new Set<() => void>()
function downloadChanged() {
  downloadVersion++
  for (const l of [...downloadListeners]) l()
}

export function setDownload(id: string, s: DownloadState, abort: AbortController) {
  downloads.set(id, { ...s, abort })
  downloadChanged()
}
export function clearDownload(id: string) {
  downloads.delete(id)
  downloadChanged()
}
export function downloadOf(id: string): DownloadState | undefined {
  return downloads.get(id)
}

function subscribeDownloads(cb: () => void) {
  downloadListeners.add(cb)
  return () => {
    downloadListeners.delete(cb)
  }
}

export function useDownload(id: string): DownloadState | undefined {
  useSyncExternalStore(subscribeDownloads, () => downloadVersion)
  return downloads.get(id)
}

/** Draws again as any download moves on: read each one with `downloadOf`. */
export function useDownloads(): void {
  useSyncExternalStore(subscribeDownloads, () => downloadVersion)
}

/** How far a download has got: only what is already written to the phone. */
export type Progress = Omit<DownloadState, "state" | "error">

/** Downloads saving now, each ending when its loop has stopped writing. */
const running = new Map<string, Promise<void>>()

/**
 * Runs one download with the progress the screens show, until a runner
 * takes this over: one at a time per area, stopped when the app goes to the
 * background, and "stopped" or "failed" kept when it ends early. `first`,
 * if given, claims the area at once, so a second tap can't start another.
 * Until there is progress to show, a failure is passed on, not shown.
 */
export async function runDownload(
  id: string,
  first: Progress | undefined,
  work: (signal: AbortSignal, onProgress: (p: Progress) => void) => Promise<void>,
): Promise<void> {
  if (downloads.get(id)?.state === "running") return
  const abort = new AbortController()
  let last = first
  if (first) setDownload(id, { state: "running", ...first }, abort)
  // Downloads stop when the app goes to the background: say so, don't pretend.
  const onHide = () => document.visibilityState === "hidden" && abort.abort()
  document.addEventListener("visibilitychange", onHide)
  const job = (async () => {
    try {
      await work(abort.signal, (p) => {
        last = p
        setDownload(id, { state: "running", ...p }, abort)
      })
      clearDownload(id)
    } catch (e) {
      if (!last) throw e
      const stopped = abort.signal.aborted
      setDownload(id, { state: stopped ? "stopped" : "failed", ...last, error: stopped ? undefined : words(e) }, abort)
    } finally {
      document.removeEventListener("visibilitychange", onHide)
      running.delete(id)
    }
  })()
  running.set(id, job)
  return job
}

/** Downloads an area file for the offline maps screen. See `fetchAreaFile`. */
export async function downloadArea(device: Device, info: AreaInfo): Promise<void> {
  try {
    await runDownload(info.id, undefined, (signal, onProgress) => fetchAreaFile(device, info, signal, onProgress))
  } finally {
    changed()
  }
}

/** What saving an area file needs from the phone's map storage. */
export type AreaFileStore = Pick<MapStore, "area" | "remove" | "putArea" | "writeChunk" | "hasChunks">

/**
 * Fetches an area file and stores it, carrying on from what is already
 * stored. Each 4 MB piece is written before it is counted, so progress never
 * runs ahead of what is on the phone. Ends when `signal` stops it, or when
 * the network drops, by throwing; nothing is written after it has ended.
 */
export async function fetchAreaFile(
  device: Device,
  info: AreaInfo,
  signal: AbortSignal,
  onProgress: (p: Progress) => void,
  via: { store?: AreaFileStore; fetch?: typeof fetch } = {},
): Promise<void> {
  const store = via.store ?? mapStore(device)
  let area: SavedArea = (await store.area(info.id)) ?? {
    id: info.id,
    name: info.name,
    about: info.about,
    bounds: info.bounds,
    bytes: info.bytes,
    stored: 0,
    complete: false,
    builtAt: info.builtAt,
    source: info.source,
    savedAt: new Date().toISOString(),
  }
  // A newer build of the area starts again from the beginning.
  if (area.builtAt !== info.builtAt || area.bytes !== info.bytes) {
    await store.remove(info.id)
    area = { ...area, bytes: info.bytes, builtAt: info.builtAt, stored: 0, complete: false, savedAt: new Date().toISOString() }
  }
  if (area.complete) return
  // Carry on from the last whole piece. Only whole pieces are kept, but an
  // older version could keep a short one: that piece is fetched again.
  if (area.stored % CHUNK !== 0) area = { ...area, stored: Math.floor(area.stored / CHUNK) * CHUNK }
  onProgress({ stored: area.stored, bytes: info.bytes })

  await store.putArea(area)
  changed()
  const start = area.stored
  const r = await (via.fetch ?? fetch)(`/maps/${info.file}`, {
    headers: start > 0 ? { Range: `bytes=${start}-` } : {},
    signal,
  })
  if (!r.ok || !r.body) throw new Error("The map file can’t be reached")
  if (start > 0 && r.status !== 206) throw new Error("The server can’t carry on a download. Remove the area and start again.")
  const reader = r.body.getReader()
  let buffer = new Uint8Array(CHUNK)
  let filled = 0
  let index = start / CHUNK
  for (;;) {
    signal.throwIfAborted()
    const { done, value } = await reader.read()
    if (value) {
      let at = 0
      while (at < value.length) {
        const take = Math.min(CHUNK - filled, value.length - at)
        buffer.set(value.subarray(at, at + take), filled)
        filled += take
        at += take
        if (filled === CHUNK) {
          signal.throwIfAborted()
          area = { ...area, stored: area.stored + CHUNK }
          await store.writeChunk(area, index++, buffer.buffer)
          buffer = new Uint8Array(CHUNK)
          filled = 0
          onProgress({ stored: area.stored, bytes: info.bytes })
        }
      }
    }
    if (done) break
  }
  signal.throwIfAborted()
  // A short last piece is kept only if it really is the end of the file.
  // If the download ended early it is dropped, so the next try starts on a
  // whole piece and every piece keeps its place.
  if (filled > 0 && area.stored + filled === info.bytes) {
    area = { ...area, stored: area.stored + filled }
    await store.writeChunk(area, index, buffer.slice(0, filled).buffer)
  }
  if (area.stored !== info.bytes) throw new Error("The map file was shorter than expected. Try again.")
  // Count what is really stored before calling it complete.
  if (!(await store.hasChunks(info.id, Math.ceil(info.bytes / CHUNK)))) throw new Error("Parts of the map file are missing. Remove the area and start again.")
  area = { ...area, complete: true }
  await store.putArea(area)
}

export function stopDownload(id: string) {
  downloads.get(id)?.abort.abort()
}

// ---------------------------------------------------------------- reading

class StoredSource implements Source {
  constructor(
    readonly store: MapStore,
    readonly id: string,
  ) {}
  getKey() {
    return `hutbook-area-${this.id}`
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    return { data: await this.store.read(this.id, offset, length) }
  }
}

/** A PMTiles reader for a stored, complete area. */
export function areaTiles(device: Device, id: string): PMTiles {
  return new PMTiles(new StoredSource(mapStore(device), id))
}

// ---------------------------------------------------------------- where a map reaches

/** The map tile column and row a position falls in, at zoom `z`. */
export const tileX = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z)
export const tileY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}
/** The west edge of tile column `x`, and the north edge of tile row `y`, at zoom `z`. */
export const tileLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180
export const tileLat = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

/**
 * A map saved as a strip along the route covers much less than the box
 * around it: only its street-level tiles, as "x/y", read with the list of
 * areas. Kept by the area as read, so each reading has its own.
 */
const strips = new WeakMap<SavedArea, { z: number; cells: Set<string> }>()

/** True for a map saved as a strip that knows its tiles. */
function isStrip(area: SavedArea): boolean {
  return area.tiles?.kind === "strip" && hasTileList(area)
}

/** Learns a strip's street-level tiles from its list of tiles ("z/x/y", comma separated). */
export function learnStrip(area: SavedArea, list: string): void {
  const z = area.tiles!.maxzoom
  const cells = new Set<string>()
  for (const k of list ? list.split(",") : []) {
    const [tz, x, y] = k.split("/")
    if (Number(tz) === z) cells.add(`${x}/${y}`)
  }
  strips.set(area, { z, cells })
}

async function readStrip(store: MapStore, area: SavedArea): Promise<void> {
  if (!isStrip(area)) return
  try {
    const list = area.tiles!.list ?? (await store.tileList(area.id))
    if (list !== undefined) learnStrip(area, list)
  } catch {
    // Unread, the strip covers nothing: never called covered on a guess (rule 2).
  }
}

/**
 * True if the area has map under the point: inside its outline box, and for
 * a strip, inside one of the tiles it saved. A strip whose tiles couldn't be
 * read covers nothing.
 */
export function covers(area: SavedArea, lat: number, lon: number): boolean {
  const [w, s, e, n] = area.bounds
  if (!(lon >= w && lon <= e && lat >= s && lat <= n)) return false
  if (!isStrip(area)) return true
  const strip = strips.get(area)
  return !!strip?.cells.has(`${tileX(lon, strip.z)}/${tileY(lat, strip.z)}`)
}

/** Sorted whole numbers as runs of neighbours, first and last. */
function runs(sorted: number[]): [number, number][] {
  const out: [number, number][] = []
  for (const v of sorted) {
    const last = out.at(-1)
    if (last && v === last[1] + 1) last[1] = v
    else out.push([v, v])
  }
  return out
}

type Ring = [number, number][]

/**
 * For a strip: the ground its street-level tiles cover, as rectangles, and
 * the line round it, along the tiles' own edges. Nothing is smoothed or
 * guessed: past the line there is no saved map. Undefined for a map that
 * covers its whole box.
 */
export function stripShape(area: SavedArea): { ground: Ring[][]; edge: Ring[] } | undefined {
  const strip = isStrip(area) ? strips.get(area) : undefined
  if (!strip) return undefined
  const { z, cells } = strip
  const at = (x: number, y: number): [number, number] => [tileLon(x, z), tileLat(y, z)]
  const has = (x: number, y: number) => cells.has(`${x}/${y}`)
  const push = (m: Map<number, number[]>, k: number, v: number) => (m.get(k) ?? m.set(k, []).get(k)!).push(v)
  const rows = new Map<number, number[]>()
  for (const c of cells) {
    const [x, y] = c.split("/").map(Number) as [number, number]
    push(rows, y, x)
  }
  const ground: Ring[][] = []
  // Edges with no tile on the other side: along row lines, and along column lines.
  const across = new Map<number, number[]>()
  const down = new Map<number, number[]>()
  for (const [y, xs] of rows) {
    xs.sort((a, b) => a - b)
    for (const [a, b] of runs(xs)) ground.push([[at(a, y), at(b + 1, y), at(b + 1, y + 1), at(a, y + 1), at(a, y)]])
    for (const x of xs) {
      if (!has(x, y - 1)) push(across, y, x)
      if (!has(x, y + 1)) push(across, y + 1, x)
      if (!has(x - 1, y)) push(down, x, y)
      if (!has(x + 1, y)) push(down, x + 1, y)
    }
  }
  const edge: Ring[] = []
  for (const [y, xs] of across) for (const [a, b] of runs(xs.sort((p, q) => p - q))) edge.push([at(a, y), at(b + 1, y)])
  for (const [x, ys] of down) for (const [a, b] of runs(ys.sort((p, q) => p - q))) edge.push([at(x, a), at(x, b + 1)])
  return { ground, edge }
}

/**
 * Whether an area can be used with no signal (rule 2). Every part must have
 * arrived, and a map saved around a trip must also have been read back and
 * matched what arrived (design 50): until its check passes, or after it
 * finds damaged or missing parts, it isn't ready. Maps saved by an older
 * version, before parts could be checked, count once complete, as then.
 */
export function isUsable(area: SavedArea): boolean {
  if (!area.complete) return false
  if (!hasTileList(area)) return true
  return !!area.tiles?.checkedAt
}

/** True for a map saved around a trip that knows its own tiles, so it can be checked and carried on. */
export function hasTileList(area: SavedArea): boolean {
  return area.tiles?.list !== undefined || !!area.tiles?.listed
}

/** The first usable area that covers the point. */
export function usableAt(areas: SavedArea[] | undefined, lat: number, lon: number): SavedArea | undefined {
  return areas?.find((a) => isUsable(a) && covers(a, lat, lon))
}

/**
 * How far the usable areas cover some places: how many are inside one, and
 * the first area that covers any of them, to draw.
 */
export function coverage(areas: SavedArea[] | undefined, places: { lat: number; lon: number }[]): { covered: number; area: SavedArea | undefined } {
  const ready = (areas ?? []).filter(isUsable)
  const covered = places.filter((p) => ready.some((a) => covers(a, p.lat, p.lon))).length
  const area = ready.find((a) => places.some((p) => covers(a, p.lat, p.lon)))
  return { covered, area }
}
