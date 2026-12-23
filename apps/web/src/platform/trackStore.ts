import { resample, type TrackPoint } from "@hutbook/core"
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
  /** Heights in metres at each point, once read while online. */
  heights?: number[]
  heightsAt?: string
  heightsSource?: string
}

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

/** The points of a GPX file's tracks (or its route, if it has no track), about 50 m apart. */
export function readGpx(text: string): TrackPoint[] {
  const doc = new DOMParser().parseFromString(text, "application/xml")
  if (doc.querySelector("parsererror")) throw new Error("This file isn’t a GPX track.")
  let nodes = [...doc.getElementsByTagName("trkpt")]
  if (nodes.length === 0) nodes = [...doc.getElementsByTagName("rtept")]
  const points = nodes
    .map((n) => ({ lat: Number(n.getAttribute("lat")), lon: Number(n.getAttribute("lon")) }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)
  if (points.length < 2) throw new Error("This file has no track in it.")
  return resample(points, 50)
}
