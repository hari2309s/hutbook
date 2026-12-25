import { areaTiles, hasTileList, isUsable, learnStrip, mapStore, tileLat, tileLon, tileX, tileY, usableAt } from "../maps/areas.js"
import type { MapStore, SavedArea } from "../platform/mapStore.js"
import { slotName } from "../platform/slot.js"
import type { Device } from "../sync/device.js"
import { bestMatches, fold, indoorKind, kindWords, km, type Candidate } from "./mapMatch.js"
import { placesInTile, tileBytes, type TilePlace } from "./mapTiles.js"

// Finding places by name in the maps saved on this phone, with no signal.
// Loaded only when someone searches (`import("./places/mapSearch.js")`), so
// the first script stays small. Positions are exactly as the saved map's
// data has them (rule 3). Each area's names are read once, around where the
// person is looking, and kept in their own database on the phone: never in
// a trip document. Work is done only when asked, gives way to the page
// between tiles, and stops when the search is called off (rule 6).

export type MapPlace = {
  name: string
  lat: number
  lon: number
  source: string // "OpenStreetMap" (positions exactly as in the saved map's data)
  kind: string // the tile's own kind, such as "castle", "station", "museum", "village"
  kindWords: string // plain words for a person: "Castle", "Train stop", "Museum", "Village"
  indoor: boolean // only true when the kind is reliably indoors
  areaId: string
}

export { indoorKind }

/** Names are read from tiles within about this far of where the person is looking. */
const RADIUS_KM = 30
/** At most this many tiles are read for one search; a later search reads on from there. */
const TILES_PER_SEARCH = 1500

type Entry = TilePlace & { keys: string[] }

/** One area's names, and which of its tiles have been read. */
type AreaIndex = {
  id: string
  /** Changes when the area is saved again, grows, or has a newer map. */
  stamp: string
  zoom: number
  tiles: Set<string>
  entries: Entry[]
}

/** As kept on the phone. Folded names are worked out again when read. */
type StoredIndex = { id: string; v: 1; stamp: string; zoom: number; tiles: string[]; entries: TilePlace[] }

const stampOf = (a: SavedArea) => `${a.savedAt}|${a.tiles?.done ?? ""}|${a.builtAt}`

const withKeys = (p: TilePlace): Entry => ({ ...p, keys: [p.name, ...(p.alt ?? [])].map(fold) })

// ---------------------------------------------------------------- the phone's copy

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("Storage request failed"))
  })
}

const dbs = new Map<string, Promise<IDBDatabase | undefined>>()

/** The name index's own database, or undefined if storage can't open: the index then lives in memory only. */
function indexDb(device: Device, areaIds: string[]): Promise<IDBDatabase | undefined> {
  const name = slotName("hutbook-mapindex", device.slot)
  let db = dbs.get(name)
  if (!db) {
    db = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 1)
      req.onupgradeneeded = () => req.result.createObjectStore("areas", { keyPath: "id" })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error("Could not open the map name index"))
    }).then(
      async (open) => {
        // Once a session: forget the names of areas no longer on the phone.
        try {
          const keep = new Set(areaIds)
          const keys = await request(open.transaction("areas").objectStore("areas").getAllKeys())
          const gone = keys.map(String).filter((k) => !keep.has(k))
          if (gone.length) {
            const tx = open.transaction("areas", "readwrite")
            for (const k of gone) tx.objectStore("areas").delete(k)
          }
        } catch {
          // Only tidying.
        }
        return open
      },
      () => undefined,
    )
    dbs.set(name, db)
  }
  return db
}

async function loadIndex(db: IDBDatabase | undefined, id: string): Promise<StoredIndex | undefined> {
  if (!db) return undefined
  try {
    const got = await request<StoredIndex | undefined>(db.transaction("areas").objectStore("areas").get(id))
    return got?.v === 1 ? got : undefined
  } catch {
    return undefined
  }
}

async function saveIndex(db: IDBDatabase | undefined, index: AreaIndex): Promise<void> {
  if (!db) return
  const stored: StoredIndex = {
    id: index.id,
    v: 1,
    stamp: index.stamp,
    zoom: index.zoom,
    tiles: [...index.tiles],
    entries: index.entries.map(({ keys: _keys, ...p }) => p),
  }
  try {
    const tx = db.transaction("areas", "readwrite")
    tx.objectStore("areas").put(stored)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error("Storage write failed"))
      tx.onabort = () => reject(tx.error ?? new Error("Storage write was stopped"))
    })
  } catch {
    // Kept in memory for this session; read again from the map next time.
  }
}

// ---------------------------------------------------------------- reading an area

/** Indexes in memory, by slot and area. */
const memory = new Map<string, AreaIndex>()
/** One reading of an area at a time; the next waits for it and reads on. */
const busy = new Map<string, Promise<unknown>>()

/** Gives the page a turn to draw and take taps. No timer is left running. */
async function yieldToPage(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  if (s?.yield) await s.yield()
  else await Promise.resolve()
}

/** The point of the area nearest to `p`: the point itself when inside. */
function nearestIn(area: SavedArea, p: { lat: number; lon: number }): { lat: number; lon: number } {
  const [w, s, e, n] = area.bounds
  return { lat: Math.min(n, Math.max(s, p.lat)), lon: Math.min(e, Math.max(w, p.lon)) }
}

const centreOf = (area: SavedArea) => {
  const [w, s, e, n] = area.bounds
  return { lat: (s + n) / 2, lon: (w + e) / 2 }
}

/** The area's own tiles at a zoom, as "x/y", for a map saved tile by tile; undefined if it doesn't know them. */
async function ownTiles(store: MapStore, area: SavedArea, z: number): Promise<Set<string> | undefined> {
  if (!area.tiles || !hasTileList(area)) return undefined
  const list = area.tiles.list ?? (await store.tileList(area.id))
  if (list === undefined) return undefined
  const out = new Set<string>()
  for (const k of list ? list.split(",") : []) {
    const [tz, x, y] = k.split("/")
    if (Number(tz) === z) out.add(`${x}/${y}`)
  }
  return out
}

/** Tiles at zoom `z` within the radius of `centre` and inside the area, nearest first. */
function tilesAround(area: SavedArea, centre: { lat: number; lon: number }, z: number): [number, number][] {
  const [w, s, e, n] = area.bounds
  const dLat = RADIUS_KM / 111
  const dLon = RADIUS_KM / (111 * Math.max(0.05, Math.cos((centre.lat * Math.PI) / 180)))
  const west = Math.max(w, centre.lon - dLon)
  const east = Math.min(e, centre.lon + dLon)
  const south = Math.max(s, centre.lat - dLat)
  const north = Math.min(n, centre.lat + dLat)
  if (west > east || south > north) return []
  const tileKm = (40075 * Math.cos((centre.lat * Math.PI) / 180)) / 2 ** z
  const out: { t: [number, number]; d: number }[] = []
  for (let x = tileX(west, z); x <= tileX(east, z); x++) {
    for (let y = tileY(north, z); y <= tileY(south, z); y++) {
      const mid = { lat: (tileLat(y, z) + tileLat(y + 1, z)) / 2, lon: (tileLon(x, z) + tileLon(x + 1, z)) / 2 }
      const d = km(centre, mid)
      if (d <= RADIUS_KM + tileKm * 0.71) out.push({ t: [x, y], d })
    }
  }
  return out.sort((a, b) => a.d - b.d).map((o) => o.t)
}

/**
 * The area's name index, read on from the map until it reaches the radius
 * around `centre` or this search's share of tiles. Tiles already read are
 * not read again. What has been read is kept even if the search is called
 * off part way; the search then ends with the signal's reason.
 */
async function indexArea(device: Device, area: SavedArea, centre: { lat: number; lon: number }, db: IDBDatabase | undefined, signal?: AbortSignal): Promise<AreaIndex> {
  const key = `${device.slot ?? ""}|${area.id}`
  const before = busy.get(key)
  const run = (async () => {
    await before?.catch(() => undefined)
    signal?.throwIfAborted()
    const stamp = stampOf(area)
    let index = memory.get(key)
    if (index?.stamp !== stamp) {
      const stored = await loadIndex(db, area.id)
      index =
        stored?.stamp === stamp
          ? { id: area.id, stamp, zoom: stored.zoom, tiles: new Set(stored.tiles), entries: stored.entries.map(withKeys) }
          : undefined
    }
    const store = mapStore(device)
    // A map saved tile by tile reads its own tiles; an area file through its reader.
    const reader = area.tiles ? undefined : areaTiles(device, area.id)
    const zoom = index?.zoom ?? area.tiles?.maxzoom ?? (await reader!.getHeader()).maxZoom
    index ??= { id: area.id, stamp, zoom, tiles: new Set(), entries: [] }
    memory.set(key, index)
    const own = area.tiles ? await ownTiles(store, area, zoom) : undefined
    const todo = tilesAround(area, centre, zoom)
      .filter(([x, y]) => !index.tiles.has(`${x}/${y}`) && (!own || own.has(`${x}/${y}`)))
      .slice(0, TILES_PER_SEARCH)
    if (todo.length === 0) return index
    let read = 0
    try {
      for (const [x, y] of todo) {
        signal?.throwIfAborted()
        let data: ArrayBuffer | undefined
        try {
          data = reader ? (await reader.getZxy(zoom, x, y))?.data : await store.tile(area.id, zoom, x, y)
        } catch {
          // Unreadable just now: not counted as read, so a later search tries again.
          continue
        }
        // A tile the map has nothing in is read: it has no names.
        if (data) for (const p of placesInTile(await tileBytes(data), zoom, x, y)) index.entries.push(withKeys(p))
        index.tiles.add(`${x}/${y}`)
        read++
        await yieldToPage()
      }
    } finally {
      if (read > 0) await saveIndex(db, index)
    }
    return index
  })()
  busy.set(key, run)
  try {
    return await run
  } finally {
    if (busy.get(key) === run) busy.delete(key)
  }
}

// ---------------------------------------------------------------- searching

type Found = Candidate & { kind: string; areaId: string }

/**
 * Places in the usable saved maps whose name, or a word in it, starts with
 * the text (2 letters or more; accents and case don't matter). Best match
 * first, then nearest to `near`. With `near`, only areas within about 30 km
 * of it are searched, and only their names within about 30 km; without it,
 * each area around its centre. Ends with the signal's reason when aborted.
 */
export async function searchSavedMaps(device: Device, text: string, opts: { near?: { lat: number; lon: number }; limit?: number; signal?: AbortSignal } = {}): Promise<MapPlace[]> {
  const { near, signal } = opts
  const limit = opts.limit ?? 5
  if (fold(text).length < 2 || limit <= 0) return []
  signal?.throwIfAborted()
  const all = await mapStore(device).areas()
  const db = await indexDb(
    device,
    all.map((a) => a.id),
  )
  const looked: { area: SavedArea; centre: { lat: number; lon: number }; d: number }[] = []
  for (const area of all.filter(isUsable)) {
    const centre = near ? nearestIn(area, near) : centreOf(area)
    const d = near ? km(near, centre) : 0
    if (d <= RADIUS_KM) looked.push({ area, centre, d })
  }
  looked.sort((a, b) => a.d - b.d)
  const found: Found[] = []
  for (const { area, centre } of looked) {
    signal?.throwIfAborted()
    const index = await indexArea(device, area, centre, db, signal)
    for (const e of index.entries) found.push({ ...e, areaId: area.id })
  }
  signal?.throwIfAborted()
  return bestMatches(found, text, { near, limit }).map((p) => ({
    name: p.name,
    lat: p.lat,
    lon: p.lon,
    source: "OpenStreetMap",
    kind: p.kind,
    kindWords: kindWords(p.kind),
    indoor: indoorKind(p.kind),
    areaId: p.areaId,
  }))
}

/** True if a usable saved map covers the point: inside its box, and for a strip, inside its saved tiles. */
export async function onSavedMap(device: Device, lat: number, lon: number): Promise<boolean> {
  const store = mapStore(device)
  const areas = await store.areas()
  await Promise.all(
    areas.map(async (a) => {
      if (a.tiles?.kind !== "strip" || !hasTileList(a)) return
      try {
        const list = a.tiles.list ?? (await store.tileList(a.id))
        if (list !== undefined) learnStrip(a, list)
      } catch {
        // Unread, the strip covers nothing: never called covered on a guess (rule 2).
      }
    }),
  )
  return !!usableAt(areas, lat, lon)
}
