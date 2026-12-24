import type { Position } from "@hutbook/core"
import { useSyncExternalStore } from "react"
import { watchPosition, type LocationError } from "./location.js"
import { deviceWord } from "../deviceWord.js"

// "Location only when I tap" (design 31, D31). On, the default: GPS only
// when tapped (rule 6). Off: the app records a track while it is open and
// on screen, and stops when it's closed or hidden. The track stays on this
// phone only, never in a trip (track points never go into Automerge). It
// is kept apart from the day tracks loaded from GPX files (trackStore).

const KEY = "hutbook-location-tap"
const TRACK = "hutbook-track"
/** About a day of walking at one point every few seconds. Oldest go first. */
const MOST = 5000

export type RecordedPoint = { lat: number; lon: number; accuracy: number; at: string }

let onlyWhenTapped = read()
let error: string | undefined
/** Only from this visit: an older point is never shown as where you are. */
let latest: Position | undefined
let stop: (() => void) | undefined
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off"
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
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, "off")
  } catch {
    // Not stored: it still applies while the app is open.
  }
  update()
}

/** The track recorded on this phone, oldest first. */
export function readRecorded(): RecordedPoint[] {
  try {
    const v = JSON.parse(localStorage.getItem(TRACK) ?? "[]")
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** The last point recorded while the app was open this time, if recording is on. */
export function useLatestRecorded(): Position | undefined {
  return useSyncExternalStore(subscribe, () => (onlyWhenTapped ? undefined : latest))
}

function keep(p: Position) {
  latest = p
  const points = readRecorded()
  points.push({ lat: p.lat, lon: p.lon, accuracy: p.accuracy, at: p.at })
  try {
    localStorage.setItem(TRACK, JSON.stringify(points.slice(-MOST)))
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
    stop = watchPosition(keep, (e: LocationError) => {
      error = e.message
      tell()
    })
  } else if (!want && stop) {
    stop()
    stop = undefined
  }
  tell()
}

/** Starts listening for the app being shown or hidden. Call once. */
export function startTrack() {
  document.addEventListener("visibilitychange", update)
  update()
}
