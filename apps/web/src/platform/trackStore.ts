import { resample, type Crossing, type TrackPoint } from "@hutbook/core"
import { useEffect, useState } from "react"
import { slotName } from "./slot.js"

// A day's track (design 35), kept on this phone in its own IndexedDB
// database, never in a trip (data rule: track points stay out of Automerge).
// Each phone loads its own copy of the GPX file.

export type SavedTrack = {
  /** `${tripId}/${day}` */
  key: string
  /** The GPX file's name, as it was loaded. */
  file: string
  loadedAt: string
  points: TrackPoint[]
  /**
   * Where each piece of the track after the first starts, as indexes into
   * `points`: a GPX file's separate segments, never joined up. Absent when
   * the track is one piece, and in tracks loaded before this was added.
   */
  breaks?: number[]
  /** Heights in metres at each point, once read while online. */
  heights?: number[]
  heightsAt?: string
  heightsSource?: string
  /**
   * Where the track crosses rivers, streams and canals on the maps saved on
   * this phone (D58), as last read. `stamp` is the maps' `mapsStamp` then:
   * when it differs, the maps have changed and this is read again.
   */
  crossings?: {
    list: Crossing[]
    cover: "all" | "part" | "none"
    maps: { source: string; builtAt: string }[]
    stamp: string
    readAt: string
  }
  /** The person's own notes on the track (design 35), kept on this phone only. */
  notes?: TrackNote[]
}

/**
 * A note at a spot on the track. Its place is kept, not its distance, so it
 * stays where it was put when another track is loaded. Archived, never
 * deleted (data rule).
 */
export type TrackNote = { id: string; lat: number; lon: number; text: string; at: string; archived?: true }

let db: Promise<IDBDatabase> | undefined
function open(slot: string | undefined): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(slotName("hutbook-tracks", slot), 1)
    req.onupgradeneeded = () => req.result.createObjectStore("tracks", { keyPath: "key" })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("Could not open track storage"))
  })
  return db
}

const listeners = new Set<() => void>()

export async function readTrack(slot: string | undefined, key: string): Promise<SavedTrack | undefined> {
  const d = await open(slot)
  return new Promise((resolve, reject) => {
    const req = d.transaction("tracks").objectStore("tracks").get(key)
    req.onsuccess = () => resolve(req.result as SavedTrack | undefined)
    req.onerror = () => reject(req.error ?? new Error("Could not read the track"))
  })
}

/** Resolves once the track is really stored. */
export async function writeTrack(slot: string | undefined, track: SavedTrack): Promise<void> {
  const d = await open(slot)
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction("tracks", "readwrite")
    tx.objectStore("tracks").put(track)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error("The track wasn’t stored"))
    tx.onabort = () => reject(tx.error ?? new Error("The track wasn’t stored"))
  })
  for (const l of [...listeners]) l()
}

/**
 * Changes the stored track in one step, reading it and writing it back in
 * the same transaction, so a change made meanwhile (heights arriving while
 * crossings are read) is never lost. `change` gets the track as stored, and
 * returns it changed, or undefined to leave it. Resolves to whether it was
 * changed and really stored.
 */
export async function updateTrack(slot: string | undefined, key: string, change: (t: SavedTrack) => SavedTrack | undefined): Promise<boolean> {
  const d = await open(slot)
  const changed = await new Promise<boolean>((resolve, reject) => {
    const tx = d.transaction("tracks", "readwrite")
    const store = tx.objectStore("tracks")
    let wrote = false
    const req = store.get(key)
    req.onsuccess = () => {
      const now = req.result as SavedTrack | undefined
      const next = now && change(now)
      if (next) {
        store.put(next)
        wrote = true
      }
    }
    tx.oncomplete = () => resolve(wrote)
    tx.onerror = () => reject(tx.error ?? new Error("The track wasn’t stored"))
    tx.onabort = () => reject(tx.error ?? new Error("The track wasn’t stored"))
  })
  if (changed) for (const l of [...listeners]) l()
  return changed
}

/** The stored track for a day: undefined while reading, null when there's none. */
export function useTrack(slot: string | undefined, key: string): SavedTrack | null | undefined {
  const [track, setTrack] = useState<SavedTrack | null>()
  useEffect(() => {
    let live = true
    const load = () => void readTrack(slot, key).then((t) => live && setTrack(t ?? null), () => live && setTrack(null))
    load()
    listeners.add(load)
    return () => {
      live = false
      listeners.delete(load)
    }
  }, [slot, key])
  return track
}

/** The track's pieces, as separate lines: a gap between two pieces is never drawn. */
export function trackPieces(track: Pick<SavedTrack, "points" | "breaks">): TrackPoint[][] {
  const starts = [0, ...(track.breaks ?? []), track.points.length]
  return starts.slice(1).map((end, n) => track.points.slice(starts[n], end))
}

/**
 * The points of a GPX file's tracks (or its routes, if it has no track),
 * thinned to about 50 m apart (D25). Each `<trkseg>` (or `<rte>`) stays its
 * own piece: `breaks` says where each piece after the first starts. A point
 * with no readable position is left out, never guessed.
 */
export function readGpx(text: string): Pick<SavedTrack, "points" | "breaks"> {
  const doc = new DOMParser().parseFromString(text, "application/xml")
  if (doc.querySelector("parsererror")) throw new Error("This file isn’t a GPX track.")
  const read = (n: Element) => {
    const lat = n.getAttribute("lat")
    const lon = n.getAttribute("lon")
    // Number("") and Number(null) are 0: a missing position would sit at 0, 0.
    if (lat === null || lon === null || lat.trim() === "" || lon.trim() === "") return undefined
    const p = { lat: Number(lat), lon: Number(lon) }
    return Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? p : undefined
  }
  const piecesOf = (parent: string, child: string) =>
    [...doc.getElementsByTagName(parent)].map((s) => [...s.getElementsByTagName(child)].map(read).filter((p): p is TrackPoint => p !== undefined)).filter((p) => p.length > 0)
  let pieces = piecesOf("trkseg", "trkpt")
  // Some apps write track points with no <trkseg> around them.
  if (pieces.length === 0) pieces = piecesOf("trk", "trkpt")
  if (pieces.length === 0) pieces = piecesOf("rte", "rtept")
  if (pieces.reduce((n, p) => n + p.length, 0) < 2) throw new Error("This file has no track in it.")
  const points: TrackPoint[] = []
  const breaks: number[] = []
  for (const piece of pieces) {
    if (points.length > 0) breaks.push(points.length)
    points.push(...resample(piece, 50))
  }
  return breaks.length ? { points, breaks } : { points }
}
