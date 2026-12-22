import { slotName } from "./slot.js"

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
      if (!chunk) throw new Error("Part of this map isn’t on this phone")
      const start = pos - index * CHUNK
      const take = Math.min(length - at, chunk.byteLength - start)
      if (take <= 0) throw new Error("This map file is shorter than expected")
      out.set(new Uint8Array(chunk, start, take), at)
      at += take
    }
    return out.buffer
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
