import { slotName } from "./slot.js"
import { deviceWord } from "../deviceWord.js"

// Offline map areas on this phone (decision D13). Each area file is kept as
// 4 MB pieces in IndexedDB, so a download can stop and carry on, and the map
// reads only the bytes it needs. Map files never go into a document.

export const CHUNK = 4 * 1024 * 1024

export type SavedArea = {
  id: string
  name: string
  about: string
  bounds: [number, number, number, number]
  /** Size of the whole file. */
  bytes: number
  /** Bytes stored so far, always a whole number of pieces unless complete. */
  stored: number
  complete: boolean
  /** When the map data was built from OpenStreetMap (ISO date). */
  builtAt: string
  source: string
  savedAt: string
  /**
   * Set for an area saved tile by tile around a trip (decision D14), instead
   * of one prepared file. `bytes` is then unknown (0) until complete.
   */
  tiles?: {
    total: number
    done: number
    build: string
    maxzoom: number
    /** "strip": along the route; "area": the whole box. Older saves have neither. */
    kind?: "strip" | "area"
    /**
     * Every tile in the area as "z/x/y", comma separated, so it can be checked
     * later. Older saves kept it here; it is now kept once on its own
     * (`MapStore.tileList`), so saving each tile doesn't write it again.
     */
    list?: string
    /** True when the list of tiles is kept on its own. */
    listed?: boolean
    /** When every tile was read back and matched what arrived (design 50). */
    checkedAt?: string
    /** How many parts the last check found damaged or missing, until they are fetched again. */
    bad?: number
  }
  /** Show "remove it" once this day has passed (design 51), as YYYY-MM-DD. */
  removeAfter?: string
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("Storage request failed"))
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error("Storage write failed"))
    tx.onabort = () => reject(tx.error ?? new Error("Storage write was stopped"))
  })
}

export class MapStore {
  #db: Promise<IDBDatabase> | undefined
  constructor(readonly slot: string | undefined) {}

  #open(): Promise<IDBDatabase> {
    this.#db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(slotName("hutbook-maps", this.slot), 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore("areas", { keyPath: "id" })
        req.result.createObjectStore("chunks")
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error("Could not open map storage"))
    })
    return this.#db
  }

  async areas(): Promise<SavedArea[]> {
    const db = await this.#open()
    return request<SavedArea[]>(db.transaction("areas").objectStore("areas").getAll())
  }

  async area(id: string): Promise<SavedArea | undefined> {
    const db = await this.#open()
    return request<SavedArea | undefined>(db.transaction("areas").objectStore("areas").get(id))
  }

  async putArea(area: SavedArea): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction("areas", "readwrite")
    tx.objectStore("areas").put(area)
    await done(tx)
  }

  /** Writes one piece and the new progress together, so they never disagree. */
  async writeChunk(area: SavedArea, index: number, bytes: ArrayBuffer): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction(["chunks", "areas"], "readwrite")
    tx.objectStore("chunks").put(bytes, `${area.id}:${index}`)
    tx.objectStore("areas").put(area)
    await done(tx)
  }

  /** True if every piece of an area file, 0 to count - 1, is stored. */
  async hasChunks(id: string, count: number): Promise<boolean> {
    const db = await this.#open()
    const keys = await request(db.transaction("chunks").objectStore("chunks").getAllKeys(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`)))
    const have = new Set(keys.map(String))
    for (let i = 0; i < count; i++) if (!have.has(`${id}:${i}`)) return false
    return true
  }

  /** Bytes from a stored area file. */
  async read(id: string, offset: number, length: number): Promise<ArrayBuffer> {
    const db = await this.#open()
    const store = db.transaction("chunks").objectStore("chunks")
    const out = new Uint8Array(length)
    let at = 0
    while (at < length) {
      const pos = offset + at
      const index = Math.floor(pos / CHUNK)
      const chunk = await request<ArrayBuffer | undefined>(store.get(`${id}:${index}`))
      if (!chunk) throw new Error(`Part of this map isn’t on this ${deviceWord()}`)
      const start = pos - index * CHUNK
      const take = Math.min(length - at, chunk.byteLength - start)
      if (take <= 0) throw new Error("This map file is shorter than expected")
      out.set(new Uint8Array(chunk, start, take), at)
      at += take
    }
    return out.buffer
  }

  /** The list of an area's tiles, kept once on its own: see `SavedArea.tiles.list`. */
  async tileList(id: string): Promise<string | undefined> {
    const db = await this.#open()
    return request<string | undefined>(db.transaction("chunks").objectStore("chunks").get(`${id}:list`))
  }

  /** Stores an area's list of tiles and the area together. */
  async putTileList(area: SavedArea, list: string): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction(["chunks", "areas"], "readwrite")
    tx.objectStore("chunks").put(list, `${area.id}:list`)
    tx.objectStore("areas").put(area)
    await done(tx)
  }

  /** Stores one map tile and the area's progress together. The area is small: its list of tiles is kept apart. */
  async putTile(area: SavedArea, z: number, x: number, y: number, bytes: ArrayBuffer, hash?: string): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction(["chunks", "areas"], "readwrite")
    tx.objectStore("chunks").put(bytes, `${area.id}:t:${z}/${x}/${y}`)
    // A fingerprint of the tile as it arrived, to check it later (design 50).
    if (hash) tx.objectStore("chunks").put(hash, `${area.id}:h:${z}/${x}/${y}`)
    tx.objectStore("areas").put(area)
    await done(tx)
  }

  async tileHash(id: string, z: number, x: number, y: number): Promise<string | undefined> {
    const db = await this.#open()
    return request<string | undefined>(db.transaction("chunks").objectStore("chunks").get(`${id}:h:${z}/${x}/${y}`))
  }

  /** Forgets some tiles, so they are fetched again. */
  async dropTiles(id: string, tiles: [number, number, number][]): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction("chunks", "readwrite")
    for (const [z, x, y] of tiles) {
      tx.objectStore("chunks").delete(`${id}:t:${z}/${x}/${y}`)
      tx.objectStore("chunks").delete(`${id}:h:${z}/${x}/${y}`)
    }
    await done(tx)
  }

  /** A stored tile, an empty one if the map has nothing there, or undefined if not saved. */
  async tile(id: string, z: number, x: number, y: number): Promise<ArrayBuffer | undefined> {
    const db = await this.#open()
    return request<ArrayBuffer | undefined>(db.transaction("chunks").objectStore("chunks").get(`${id}:t:${z}/${x}/${y}`))
  }

  async hasTile(id: string, z: number, x: number, y: number): Promise<boolean> {
    const db = await this.#open()
    return (await request(db.transaction("chunks").objectStore("chunks").count(`${id}:t:${z}/${x}/${y}`))) > 0
  }

  /** Removes an area and its pieces. Maps are a cache, not trip data. */
  async remove(id: string): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction(["chunks", "areas"], "readwrite")
    tx.objectStore("chunks").delete(IDBKeyRange.bound(`${id}:`, `${id}:￿`))
    tx.objectStore("areas").delete(id)
    await done(tx)
  }
}
