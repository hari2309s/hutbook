import { useEffect, useState } from "react"
import { slotName } from "./slot.js"

// Story photos (D51), kept on this phone in their own IndexedDB database,
// never in a trip: the plan only says what each photo is and where it goes.
// Each photo is a smaller copy (about 1600 px) and a thumbnail, both made on
// the phone with the photo's hidden details left out (photos/prepare.ts).

export type StoredPhoto = {
  id: string
  tripId: string
  full: Blob
  thumb: Blob
}

let db: Promise<IDBDatabase> | undefined
function open(slot: string | undefined): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(slotName("hutbook-photos", slot), 1)
    req.onupgradeneeded = () => req.result.createObjectStore("photos", { keyPath: "id" })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("Could not open photo storage"))
  })
  return db
}

const listeners = new Set<() => void>()

/** As stored: bytes plus type, as in files.ts, because Safari can't always store a Blob. */
type Row = { id: string; tripId: string; type: string; full: ArrayBuffer; thumb: ArrayBuffer }

/** Resolves once every photo is really stored. */
export async function writePhotos(slot: string | undefined, photos: StoredPhoto[]): Promise<void> {
  // Read before the transaction opens: it closes itself while anything else is awaited.
  const rows: Row[] = await Promise.all(photos.map(async (p) => ({ id: p.id, tripId: p.tripId, type: p.full.type || "image/jpeg", full: await p.full.arrayBuffer(), thumb: await p.thumb.arrayBuffer() })))
  const d = await open(slot)
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction("photos", "readwrite")
    for (const r of rows) tx.objectStore("photos").put(r)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error("The photos weren’t stored"))
    tx.onabort = () => reject(tx.error ?? new Error("The photos weren’t stored"))
  })
  for (const l of [...listeners]) l()
}

export async function readPhoto(slot: string | undefined, id: string): Promise<StoredPhoto | undefined> {
  const d = await open(slot)
  const row = await new Promise<Row | undefined>((resolve, reject) => {
    const req = d.transaction("photos").objectStore("photos").get(id)
    req.onsuccess = () => resolve(req.result as Row | undefined)
    req.onerror = () => reject(req.error ?? new Error("Could not read the photo"))
  })
  return row && { id: row.id, tripId: row.tripId, full: new Blob([row.full], { type: row.type }), thumb: new Blob([row.thumb], { type: row.type }) }
}

/**
 * A photo from this phone's storage as an address the page can show:
 * undefined while reading, null when it isn't on this phone. The address is
 * let go when the screen no longer needs it.
 */
export function usePhotoUrl(slot: string | undefined, id: string | undefined, size: "full" | "thumb"): string | null | undefined {
  const [url, setUrl] = useState<string | null>()
  useEffect(() => {
    if (!id) return setUrl(null)
    let live = true
    let made: string | undefined
    const load = () =>
      void readPhoto(slot, id).then(
        (p) => {
          if (!live) return
          if (made) URL.revokeObjectURL(made)
          made = p ? URL.createObjectURL(p[size]) : undefined
          setUrl(made ?? null)
        },
        () => live && setUrl(null),
      )
    load()
    listeners.add(load)
    return () => {
      live = false
      listeners.delete(load)
      if (made) URL.revokeObjectURL(made)
    }
  }, [slot, id, size])
  return url
}
