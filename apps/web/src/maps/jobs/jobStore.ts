import { slotName } from "../../platform/slot.js"
import type { MapJob } from "./machine.js"

// Where map download jobs are kept between visits (D37): what was asked for
// and how it ended, never progress (that is in the saved area). Written only
// when a job's state changes, never for each part.
//
// Its own small database, not a new version of `hutbook-maps`: opening that
// at version 2 would be blocked by another tab still on version 1.

export interface JobStore {
  all(): Promise<MapJob[]>
  put(job: MapJob): Promise<void>
  remove(id: string): Promise<void>
  /** For "Delete everything on this phone". */
  clear(): Promise<void>
}

export const JOB_DB = "hutbook-map-jobs"

/** Only records that look like a job: a later version may add fields, never take them away. */
function isJob(v: unknown): v is MapJob {
  if (!v || typeof v !== "object") return false
  const j = v as Partial<MapJob>
  return typeof j.id === "string" && (j.kind === "trip" || j.kind === "file") && typeof j.name === "string" && typeof j.state === "string" && typeof j.queuedAt === "string"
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

export class IdbJobStore implements JobStore {
  #db: Promise<IDBDatabase> | undefined
  constructor(readonly slot: string | undefined) {}

  #open(): Promise<IDBDatabase> {
    this.#db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(slotName(JOB_DB, this.slot), 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore("jobs", { keyPath: "id" })
      }
      req.onsuccess = () => {
        const db = req.result
        // Let a newer version (another tab, after an update) or the wipe
        // take the database, instead of blocking it.
        db.onversionchange = () => {
          db.close()
          this.#db = undefined
        }
        resolve(db)
      }
      req.onerror = () => {
        this.#db = undefined
        reject(req.error ?? new Error("Could not open map download storage"))
      }
    })
    return this.#db
  }

  async all(): Promise<MapJob[]> {
    const db = await this.#open()
    const rows = await request<unknown[]>(db.transaction("jobs").objectStore("jobs").getAll())
    return rows.filter(isJob)
  }

  async put(job: MapJob): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction("jobs", "readwrite")
    tx.objectStore("jobs").put(job)
    await done(tx)
  }

  async remove(id: string): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction("jobs", "readwrite")
    tx.objectStore("jobs").delete(id)
    await done(tx)
  }

  async clear(): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction("jobs", "readwrite")
    tx.objectStore("jobs").clear()
    await done(tx)
  }
}

/**
 * The same, in memory, for tests. Copies on the way in and out, as
 * IndexedDB does, so a caller changing a job afterwards changes nothing
 * stored.
 */
export class MemoryJobStore implements JobStore {
  #jobs = new Map<string, MapJob>()
  /** Every write, for tests that check what was written and when. */
  writes = 0

  async all(): Promise<MapJob[]> {
    return [...this.#jobs.values()].map((j) => structuredClone(j))
  }

  async put(job: MapJob): Promise<void> {
    this.writes++
    this.#jobs.set(job.id, structuredClone(job))
  }

  async remove(id: string): Promise<void> {
    this.writes++
    this.#jobs.delete(id)
  }

  async clear(): Promise<void> {
    this.writes++
    this.#jobs.clear()
  }
}

const stores = new Map<string, JobStore>()

/** The job store for this device slot (`?device=b` gets its own). */
export function jobStore(slot: string | undefined): JobStore {
  const key = slot ?? ""
  let s = stores.get(key)
  if (!s) stores.set(key, (s = new IdbJobStore(slot)))
  return s
}
