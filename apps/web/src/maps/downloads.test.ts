import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CHUNK, type SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { downloadOf, fetchAreaFile, removeArea, runDownload, type AreaFileStore, type AreaInfo } from "./areas.js"
import { fetchTiles, type TileSource, type TileStore } from "./tripArea.js"

// The download loops with the phone's storage and the network replaced by
// small fakes kept in memory: there is no IndexedDB here.

const device = {} as Device

class FakeStore implements AreaFileStore, TileStore {
  records = new Map<string, SavedArea>()
  parts = new Map<string, unknown>()
  writes = 0
  async area(id: string) {
    return this.records.get(id)
  }
  async putArea(area: SavedArea) {
    this.writes++
    this.records.set(area.id, area)
  }
  async remove(id: string) {
    this.records.delete(id)
    for (const k of [...this.parts.keys()]) if (k.startsWith(`${id}:`)) this.parts.delete(k)
  }
  async writeChunk(area: SavedArea, index: number, bytes: ArrayBuffer) {
    this.writes++
    this.parts.set(`${area.id}:${index}`, bytes)
    this.records.set(area.id, area)
  }
  async hasChunks(id: string, count: number) {
    for (let i = 0; i < count; i++) if (!this.parts.has(`${id}:${i}`)) return false
    return true
  }
  async tileList(id: string) {
    return this.parts.get(`${id}:list`) as string | undefined
  }
  async putTileList(area: SavedArea, list: string) {
    this.writes++
    this.parts.set(`${area.id}:list`, list)
    this.records.set(area.id, area)
  }
  async putTile(area: SavedArea, z: number, x: number, y: number, bytes: ArrayBuffer) {
    this.writes++
    this.parts.set(`${area.id}:t:${z}/${x}/${y}`, bytes)
    this.records.set(area.id, area)
  }
  async hasTile(id: string, z: number, x: number, y: number) {
    return this.parts.has(`${id}:t:${z}/${x}/${y}`)
  }
  tileCount(id: string) {
    return [...this.parts.keys()].filter((k) => k.startsWith(`${id}:t:`)).length
  }
}

const settle = () => new Promise((r) => setTimeout(r, 20))
/** Settles only when the signal stops it, as a fetch does. */
const stopped = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason as Error)
    signal.addEventListener("abort", () => reject(signal.reason as Error))
  })

/** A trip map of `n` street-level tiles, its list stored, nothing fetched. */
async function tripArea(store: FakeStore, id: string, n: number): Promise<SavedArea> {
  const list = Array.from({ length: n }, (_, i) => `14/${i}/0`).join(",")
  const area: SavedArea = {
    id,
    name: "Test",
    about: "",
    bounds: [10, 46, 10.2, 46.1],
    bytes: 0,
    stored: 0,
    complete: false,
    builtAt: "2026-12-01",
    source: "OpenStreetMap",
    savedAt: "2026-12-01T00:00:00Z",
    tiles: { total: n, done: 0, build: "20261201.pmtiles", maxzoom: 14, kind: "area", listed: true },
  }
  await store.putTileList(area, list)
  return area
}

const tile = () => new Uint8Array([1, 2, 3]).buffer

describe("saving a map tile by tile", () => {
  it("stores every tile, counts only what is stored, and calls it complete", async () => {
    const store = new FakeStore()
    const start = await tripArea(store, "trip-a", 20)
    const seen: number[] = []
    await fetchTiles(device, start, new AbortController().signal, (p) => seen.push(p.done!), { store, source: async () => tile() })
    const area = store.records.get("trip-a")!
    expect(area.complete).toBe(true)
    expect(area.tiles!.done).toBe(20)
    expect(store.tileCount("trip-a")).toBe(20)
    expect(seen.at(-1)).toBe(20)
  })

  it("stops when told to, with progress matching what is stored, and writes nothing after", async () => {
    const store = new FakeStore()
    const start = await tripArea(store, "trip-b", 40)
    const abort = new AbortController()
    let calls = 0
    const source: TileSource = async (_z, _x, _y, signal) => {
      if (++calls === 10) abort.abort()
      signal.throwIfAborted()
      return tile()
    }
    await expect(fetchTiles(device, start, abort.signal, () => undefined, { store, source })).rejects.toMatchObject({ name: "AbortError" })
    const writes = store.writes
    const area = store.records.get("trip-b")!
    expect(area.complete).toBe(false)
    expect(area.tiles!.done).toBe(store.tileCount("trip-b"))
    expect(store.tileCount("trip-b")).toBeLessThan(40)
    await settle()
    expect(store.writes).toBe(writes)
  })

  it("stops every loop when one part fails, and passes that failure on", async () => {
    const store = new FakeStore()
    const start = await tripArea(store, "trip-c", 40)
    let calls = 0
    const source: TileSource = async () => {
      if (++calls === 5) throw new Error("offline")
      return tile()
    }
    await expect(fetchTiles(device, start, new AbortController().signal, () => undefined, { store, source })).rejects.toThrow("offline")
    expect(calls).toBeLessThan(40)
    const writes = store.writes
    await settle()
    expect(store.writes).toBe(writes)
  })
})

describe("saving an area file", () => {
  const info: AreaInfo = { id: "alps", name: "Alps", about: "", bounds: [10, 46, 11, 47], bytes: 3 * CHUNK, builtAt: "2026-12-01", source: "OpenStreetMap", file: "alps.pmtiles" }

  /** Serves one piece, then holds the rest until the download is stopped. */
  const slowFile = (async (_url: string, init?: RequestInit) => {
    const signal = init!.signal!
    let sent = false
    const body = new ReadableStream<Uint8Array>({
      async pull(c) {
        if (!sent) {
          sent = true
          c.enqueue(new Uint8Array(CHUNK))
          return
        }
        await stopped(signal)
      },
    })
    return new Response(body, { status: 200 })
  }) as typeof fetch

  it("stops when told to, keeping only whole pieces, and writes nothing after", async () => {
    const store = new FakeStore()
    const abort = new AbortController()
    const run = fetchAreaFile(device, info, abort.signal, (p) => p.stored === CHUNK && abort.abort(), { store, fetch: slowFile })
    await expect(run).rejects.toMatchObject({ name: "AbortError" })
    const writes = store.writes
    const area = store.records.get("alps")!
    expect(area.complete).toBe(false)
    expect(area.stored).toBe(CHUNK)
    expect(await store.hasChunks("alps", 1)).toBe(true)
    expect(store.parts.has("alps:1")).toBe(false)
    await settle()
    expect(store.writes).toBe(writes)
  })
})

describe("the screens' download wrapper", () => {
  let page: EventTarget & { visibilityState: string }
  beforeEach(() => {
    page = Object.assign(new EventTarget(), { visibilityState: "visible" })
    vi.stubGlobal("document", page)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("stops when the app goes to the background, and says stopped, not failed", async () => {
    const store = new FakeStore()
    const start = await tripArea(store, "trip-d", 40)
    let calls = 0
    const source: TileSource = async (_z, _x, _y, signal) => {
      if (++calls === 3) {
        page.visibilityState = "hidden"
        page.dispatchEvent(new Event("visibilitychange"))
      }
      signal.throwIfAborted()
      return tile()
    }
    const first = { stored: 0, bytes: 0, done: 0, total: 40 }
    await runDownload("trip-d", first, (signal, onProgress) => fetchTiles(device, start, signal, onProgress, { store, source }))
    expect(downloadOf("trip-d")).toMatchObject({ state: "stopped", error: undefined, done: store.tileCount("trip-d") })
  })

  it("removing a map while it saves stops the download first, so the map stays gone", async () => {
    const store = new FakeStore()
    const start = await tripArea(store, "trip-e", 40)
    let release!: () => void
    const late = new Promise<void>((r) => (release = r))
    let calls = 0
    // One tile arrives, one arrives late whatever happens, the rest wait until stopped.
    const source: TileSource = async (_z, _x, _y, signal) => {
      const n = ++calls
      if (n === 1) return tile()
      if (n === 2) return late.then(tile)
      return stopped(signal)
    }
    let written!: () => void
    const firstWritten = new Promise<void>((r) => (written = r))
    const first = { stored: 0, bytes: 0, done: 0, total: 40 }
    const job = runDownload("trip-e", first, (signal, onProgress) =>
      fetchTiles(device, start, signal, (p) => (onProgress(p), p.done === 1 && written()), { store, source }),
    )
    await firstWritten

    let removed = false
    const removing = removeArea(device, "trip-e", store).then(() => (removed = true))
    await settle()
    // Still waiting for the late tile's loop to end.
    expect(removed).toBe(false)
    release()
    await removing
    await job
    await settle()
    expect(store.records.has("trip-e")).toBe(false)
    expect(store.parts.size).toBe(0)
    expect(downloadOf("trip-e")).toBeUndefined()
  })
})
