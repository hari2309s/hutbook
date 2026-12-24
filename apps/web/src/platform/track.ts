import type { Position } from "@hutbook/core"
import { useSyncExternalStore } from "react"
import { watchPosition, type LocationError } from "./location.js"
import { deviceWord } from "../deviceWord.js"
import { localStore } from "./local.js"

// "Location only when I tap" (design 31, D31). On, the default: GPS only
// when tapped (rule 6). Off: the app records a track while it is open and
// on screen, and stops when it's closed or hidden. The track stays on this
// phone only, never in a trip (track points never go into Automerge). It
// is kept apart from the day tracks loaded from GPX files (trackStore).

const KEY = "hutbook-location-tap"
const TRACK = "hutbook-track"
/**
 * A point is kept only once you have moved at least 10 m from the last one
 * (more, when the reading is rougher than that), so this is 50 km or more:
 * a long day of walking. Oldest go first.
 */
const MOST = 5000
const STEP_M = 10
/** New points are written to storage in batches, not one by one. */
const BATCH = 20

export type RecordedPoint = { lat: number; lon: number; accuracy: number; at: string }

let onlyWhenTapped = read()
let error: string | undefined
/** Only from this visit: an older point is never shown as where you are. */
let latest: Position | undefined
let stop: (() => void) | undefined
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStore.get(KEY) !== "off"
  } catch {
    return true
  }
}

function tell() {
  for (const l of listeners) l()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useOnlyWhenTapped(): boolean {
  return useSyncExternalStore(subscribe, () => onlyWhenTapped)
}

export function useTrackError(): string | undefined {
  return useSyncExternalStore(subscribe, () => error)
}

export function setOnlyWhenTapped(on: boolean) {
  onlyWhenTapped = on
  try {
    if (on) localStore.remove(KEY)
    else localStore.set(KEY, "off")
  } catch {
    // Not stored: it still applies while the app is open.
  }
  update()
}

function readStored(): RecordedPoint[] {
  try {
    const v = JSON.parse(localStore.get(TRACK) ?? "[]")
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

// The track, read from storage once per recording and then kept here. New
// points join it here and go to storage in batches (see `write`).
let points: RecordedPoint[] | undefined
let unwritten = 0

/** The track recorded on this phone, oldest first, with points not yet written. */
export function readRecorded(): RecordedPoint[] {
  return [...(points ?? readStored())]
}

/** The last point recorded while the app was open this time, if recording is on. */
export function useLatestRecorded(): Position | undefined {
  return useSyncExternalStore(subscribe, () => (onlyWhenTapped ? undefined : latest))
}

/** Metres between two points: near enough for "has it moved 10 m". */
function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.sqrt(x * x + y * y) * 6_371_000
}

function keep(p: Position) {
  // Always the newest position, so where you are is never out of date.
  latest = p
  points ??= readStored()
  const last = points.at(-1)
  if (!last || metres(last, p) >= Math.max(STEP_M, p.accuracy)) {
    points.push({ lat: p.lat, lon: p.lon, accuracy: p.accuracy, at: p.at })
    if (points.length > MOST) points.splice(0, points.length - MOST)
    if (++unwritten >= BATCH) write()
  }
  tell()
}

/** Writes the track to storage, if it has points not written yet. */
function write() {
  if (!points || unwritten === 0) return
  try {
    localStore.set(TRACK, JSON.stringify(points))
    unwritten = 0
    error = undefined
  } catch {
    error = `This ${deviceWord()} is full, so the track isn’t being kept.`
  }
  tell()
}

/** Records only while the switch is off and the app is on screen. */
function update() {
  const want = !onlyWhenTapped && document.visibilityState === "visible"
  if (want && !stop) {
    // Read again: another tab may have recorded since.
    points = undefined
    unwritten = 0
    stop = watchPosition(keep, (e: LocationError) => {
      error = e.message
      tell()
    })
  } else if (!want && stop) {
    stop()
    stop = undefined
    write()
  }
  tell()
}

/** Starts listening for the app being shown or hidden. Call once. */
export function startTrack() {
  // Hidden or closing: write what's left now. The browser may not wait long.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") write()
    update()
  })
  addEventListener("pagehide", write)
  update()
}

/** For "Delete everything": forgets the track here too, so nothing writes it back. */
export function forgetTrack() {
  // The switch goes back to its default with everything else.
  onlyWhenTapped = true
  stop?.()
  stop = undefined
  points = []
  unwritten = 0
  latest = undefined
}
