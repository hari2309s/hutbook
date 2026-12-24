import type { Location, Position } from "@hutbook/core"
import { deviceWord } from "../deviceWord.js"
import { localStore } from "./local.js"

// GPS only when tapped (rule 6), unless the person turns off "Location only
// when I tap" in Settings (D31): then `watch` records a track, and only
// while the app is open.

export class LocationError extends Error {
  constructor(
    readonly reason: "denied" | "unavailable" | "timeout" | "unsupported",
    message: string,
  ) {
    super(message)
  }
}

export const phoneLocation: Location = {
  current(): Promise<Position> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new LocationError("unsupported", `This ${deviceWord()} can’t share its position with the app.`))
      navigator.geolocation.getCurrentPosition(
        (p) =>
          resolve({
            lat: p.coords.latitude,
            lon: p.coords.longitude,
            accuracy: p.coords.accuracy,
            at: new Date(p.timestamp).toISOString(),
            source: `this ${deviceWord()}’s GPS`,
          }),
        (e) =>
          reject(
            e.code === e.PERMISSION_DENIED
              ? new LocationError("denied", "Location is turned off for this app. Turn it on in the phone’s settings.")
              : e.code === e.TIMEOUT
                ? new LocationError("timeout", "No position yet. Stand in the open and try again.")
                : new LocationError("unavailable", "The phone couldn’t find its position."),
          ),
        // A fresh reading, never an old one passed off as new.
        { enableHighAccuracy: true, maximumAge: 0, timeout: 3 * 60_000 },
      )
    })
  },
}

/** Follows the position until stopped. Only for the track the person asked for (D31). */
export function watchPosition(onPosition: (p: Position) => void, onError: (e: LocationError) => void): () => void {
  if (!navigator.geolocation) {
    onError(new LocationError("unsupported", `This ${deviceWord()} can’t share its position with the app.`))
    return () => {}
  }
  const id = navigator.geolocation.watchPosition(
    (p) => onPosition({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, at: new Date(p.timestamp).toISOString(), source: `this ${deviceWord()}’s GPS` }),
    (e) => onError(e.code === e.PERMISSION_DENIED ? new LocationError("denied", "Location is turned off for this app. Turn it on in the phone’s settings.") : new LocationError("unavailable", "The phone couldn’t find its position.")),
    { enableHighAccuracy: true, maximumAge: 0 },
  )
  return () => navigator.geolocation.clearWatch(id)
}

// The last position found, kept on this phone so it is still there after a
// reload, until the next "Find me". Only here: never in a trip, never sent.
// Always shown with when and how it was found (rule 2).
const LAST = "hutbook-last-position"

export function keepPosition(p: Position): void {
  try {
    localStore.set(LAST, JSON.stringify(p))
  } catch {
    // Storage full or blocked: the position still shows for this visit.
  }
}

export function keptPosition(): Position | undefined {
  try {
    const p = JSON.parse(localStore.get(LAST) ?? "null") as Position | null
    return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.accuracy) && typeof p.at === "string" && typeof p.source === "string" ? p : undefined
  } catch {
    return undefined
  }
}
