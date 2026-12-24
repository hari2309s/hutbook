import { PMTiles, type RangeResponse, type Source } from "pmtiles"
import { useEffect, useState, useSyncExternalStore } from "react"
import { CHUNK, MapStore, type SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"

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
    mapStore(device)
      .areas()
      .then((a) => {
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

export async function removeArea(device: Device, id: string) {
  await mapStore(device).remove(id)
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

export function setDownload(id: string, s: DownloadState, abort: AbortController) {
  downloads.set(id, { ...s, abort })
  changed()
}
export function clearDownload(id: string) {
  downloads.delete(id)
  changed()
}
export function downloadOf(id: string): DownloadState | undefined {
  return downloads.get(id)
}

export function useDownload(id: string): DownloadState | undefined {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => version,
  )
  return downloads.get(id)
}

/**
 * Downloads an area, carrying on from what is already stored. Each 4 MB piece
 * is written before the next is counted, so progress never runs ahead of
 * what is on the phone. Stops when the phone locks or the network drops.
 */
export async function downloadArea(device: Device, info: AreaInfo): Promise<void> {
  if (downloads.get(info.id)?.state === "running") return
  const store = mapStore(device)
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
  const abort = new AbortController()
  const set = (s: Partial<DownloadState>) => {
    downloads.set(info.id, { ...(downloads.get(info.id) ?? { state: "running", stored: area.stored, bytes: info.bytes, abort }), ...s, abort })
    changed()
  }
  set({ state: "running", stored: area.stored, bytes: info.bytes, error: undefined })

  // Downloads stop when the app goes to the background: say so, don't pretend.
  const onHide = () => document.visibilityState === "hidden" && abort.abort()
  document.addEventListener("visibilitychange", onHide)

  try {
    await store.putArea(area)
    const start = area.stored
    const r = await fetch(`/maps/${info.file}`, {
      headers: start > 0 ? { Range: `bytes=${start}-` } : {},
      signal: abort.signal,
    })
    if (!r.ok || !r.body) throw new Error("The map file can’t be reached")
    if (start > 0 && r.status !== 206) throw new Error("The server can’t carry on a download. Remove the area and start again.")
    const reader = r.body.getReader()
    let buffer = new Uint8Array(CHUNK)
    let filled = 0
    let index = start / CHUNK
    for (;;) {
      const { done, value } = await reader.read()
      if (value) {
        let at = 0
        while (at < value.length) {
          const take = Math.min(CHUNK - filled, value.length - at)
          buffer.set(value.subarray(at, at + take), filled)
          filled += take
          at += take
          if (filled === CHUNK) {
            area = { ...area, stored: area.stored + CHUNK }
            await store.writeChunk(area, index++, buffer.buffer)
            buffer = new Uint8Array(CHUNK)
            filled = 0
            set({ stored: area.stored })
          }
        }
      }
      if (done) break
    }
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
    downloads.delete(info.id)
    changed()
  } catch (e) {
    const stopped = abort.signal.aborted
    set({
      state: stopped ? "stopped" : "failed",
      stored: area.stored,
      error: stopped ? undefined : e instanceof Error ? e.message : String(e),
    })
  } finally {
    document.removeEventListener("visibilitychange", onHide)
  }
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

/** True if the point is inside the area's outline. */
export function covers(area: SavedArea, lat: number, lon: number): boolean {
  const [w, s, e, n] = area.bounds
  return lon >= w && lon <= e && lat >= s && lat <= n
}
