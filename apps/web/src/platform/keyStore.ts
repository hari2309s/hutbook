// A tiny IndexedDB key-value store for device settings and the device key.
// Documents live elsewhere (Subduction's own IndexedDB adapter).

const STORE = "values"

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("Storage request failed"))
  })
}

export class KeyStore {
  #db: Promise<IDBDatabase> | undefined

  constructor(readonly name: string) {}

  #open(): Promise<IDBDatabase> {
    this.#db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(this.name, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error("Could not open storage"))
      req.onblocked = () => reject(new Error("Storage is busy in another tab"))
    })
    return this.#db
  }

  async get<T>(key: string): Promise<T | undefined> {
    const db = await this.#open()
    return request<T | undefined>(db.transaction(STORE).objectStore(STORE).get(key))
  }

  async set(key: string, value: unknown): Promise<void> {
    const db = await this.#open()
    const tx = db.transaction(STORE, "readwrite")
    tx.objectStore(STORE).put(value, key)
    await done(tx)
  }

  /**
   * Stores `create()` under `key` unless something is already there, in one
   * transaction, so two tabs opening at once agree on one value.
   */
  async getOrCreate<T>(key: string, create: () => T): Promise<T> {
    const db = await this.#open()
    const tx = db.transaction(STORE, "readwrite")
    const store = tx.objectStore(STORE)
    const existing = await request<T | undefined>(store.get(key))
    if (existing !== undefined) {
      await done(tx)
      return existing
    }
    const value = create()
    store.put(value, key)
    await done(tx)
    return value
  }
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error("Storage write failed"))
    tx.onabort = () => reject(tx.error ?? new Error("Storage write was cancelled"))
  })
}
