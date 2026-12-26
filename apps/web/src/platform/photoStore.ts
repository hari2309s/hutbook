import { emptyPhotoBook, fromTrip, type PhotoBook, type PhotoChange, type PlanDoc } from "@hutbook/core"
import { useEffect, useRef, useState } from "react"
import { slotName } from "./slot.js"

// Story photos (D51, D52), kept on this phone in their own IndexedDB
// database, never in a trip. Each phone makes its own book: the pictures and
// this phone's notes about them (day, caption, cover, taken out) live here
// together, and reach other people only inside a book someone shares. Each
// picture is a smaller copy (about 1600 px) and a thumbnail, both made on the
// phone with the photo's hidden details left out (photos/prepare.ts).

export type StoredPhoto = {
  id: string
  tripId: string
  full: Blob
  thumb: Blob
}

let db: Promise<IDBDatabase> | undefined
function open(slot: string | undefined): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(slotName("hutbook-photos", slot), 2)
    req.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) req.result.createObjectStore("photos", { keyPath: "id" })
      // Version 2 (D52): each trip's photo book on this phone.
      if (e.oldVersion < 2) req.result.createObjectStore("books", { keyPath: "tripId" })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("Could not open photo storage"))
  })
  return db
}

const listeners = new Set<() => void>()
const bookListeners = new Set<() => void>()

/** As stored: bytes plus type, as in files.ts, because Safari can't always store a Blob. */
type Row = { id: string; tripId: string; type: string; full: ArrayBuffer; thumb: ArrayBuffer }
type BookRow = { tripId: string; book: PhotoBook }

/** A plain copy, safe to store: never a live trip object. */
const plain = (b: PhotoBook): PhotoBook => JSON.parse(JSON.stringify(b)) as PhotoBook

/**
 * In transaction `t`, this phone's photo book for a trip, then `then(book)`.
 * The first time, it is made from the photos this phone noted in the trip
 * before they moved here (D52), and kept.
 */
function bookIn(t: IDBTransaction, tripId: string, plan: PlanDoc, then: (book: PhotoBook) => void) {
  const get = t.objectStore("books").get(tripId)
  get.onsuccess = () => {
    const row = get.result as BookRow | undefined
    if (row) return then(row.book)
    const keys = t.objectStore("photos").getAllKeys()
    keys.onsuccess = () => {
      const here = new Set(keys.result as IDBValidKey[])
      const book = plain(fromTrip(plan, (id) => here.has(id)))
      t.objectStore("books").put({ tripId, book } satisfies BookRow)
      then(book)
    }
  }
}

function done(t: IDBTransaction, what: string): Promise<void> {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve()
    t.onerror = () => reject(t.error ?? new Error(what))
    t.onabort = () => reject(t.error ?? new Error(what))
  })
}

/** This phone's photo book for a trip. */
export async function readPhotoBook(slot: string | undefined, tripId: string, plan: PlanDoc): Promise<PhotoBook> {
  const d = await open(slot)
  const t = d.transaction(["books", "photos"], "readwrite")
  let found: PhotoBook = emptyPhotoBook()
  bookIn(t, tripId, plan, (b) => (found = b))
  await done(t, "Could not read the photos")
  return found
}

/**
 * Changes this phone's photo book for a trip, and stores any new pictures in
 * the same step, so a note never points at a picture that isn't here.
 * Resolves once it is really stored.
 */
export async function changePhotoBook(slot: string | undefined, tripId: string, plan: PlanDoc, fn: PhotoChange, pictures: StoredPhoto[] = []): Promise<void> {
  // Read before the transaction opens: it closes itself while anything else is awaited.
  const rows: Row[] = await Promise.all(pictures.map(async (p) => ({ id: p.id, tripId: p.tripId, type: p.full.type || "image/jpeg", full: await p.full.arrayBuffer(), thumb: await p.thumb.arrayBuffer() })))
  const d = await open(slot)
  const t = d.transaction(["books", "photos"], "readwrite")
  for (const r of rows) t.objectStore("photos").put(r)
  bookIn(t, tripId, plan, (b) => {
    const book = plain(b)
    fn(book)
    t.objectStore("books").put({ tripId, book } satisfies BookRow)
  })
  await done(t, rows.length > 0 ? "The photos weren’t stored" : "Not stored")
  if (rows.length > 0) for (const l of [...listeners]) l()
  for (const l of [...bookListeners]) l()
}

/**
 * This phone's photo book for a trip, kept up to date: undefined while
 * reading. Reads again whenever this window changes it.
 */
export function usePhotoBook(slot: string | undefined, tripId: string, plan: PlanDoc | undefined): { book?: PhotoBook; failed?: string } {
  const [state, setState] = useState<{ book?: PhotoBook; failed?: string }>({})
  // Only needed the first time, to copy across; a newer trip changes nothing.
  const planNow = useRef(plan)
  planNow.current = plan
  const ready = plan !== undefined
  useEffect(() => {
    if (!ready) return
    let live = true
    const load = () =>
      void readPhotoBook(slot, tripId, planNow.current!).then(
        (book) => live && setState({ book }),
        (e: unknown) => live && setState({ failed: e instanceof Error ? e.message : "Could not read the photos" }),
      )
    load()
    bookListeners.add(load)
    return () => {
      live = false
      bookListeners.delete(load)
    }
  }, [slot, tripId, ready])
  return state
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
