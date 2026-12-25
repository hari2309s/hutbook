import { sessionStore } from "../platform/local.js"
import type { FoundPlace } from "./findPlace.js"

// The place just picked from `\place` results, carried to the Place found
// screen (59) and back. Kept for this tab only: it is a choice in progress,
// not part of the trip, and Back to the results finds the search again.

export type PickedPlace = {
  tripId: string
  day: string
  /** The time the line had, "14:00". */
  time: string
  /** What was typed after \place, to search again on Back. */
  query: string
  place: FoundPlace
}

const KEY = "hutbook-picked-place"

export function keepPicked(p: PickedPlace): void {
  try {
    sessionStore.set(KEY, JSON.stringify(p))
  } catch {
    // Not kept: the screen then says there is no place to show.
  }
}

export function pickedPlace(tripId: string, day: string): PickedPlace | undefined {
  try {
    const v = JSON.parse(sessionStore.get(KEY) ?? "null") as PickedPlace | null
    if (!v || v.tripId !== tripId || v.day !== day || !v.place || typeof v.place.lat !== "number" || typeof v.place.lon !== "number") return undefined
    return v
  } catch {
    return undefined
  }
}

/** A search to open again when coming back to the day ("Back to the results"). */
const AGAIN = "hutbook-search-again"

export function searchAgain(tripId: string, day: string, time: string, query: string): void {
  try {
    sessionStore.set(AGAIN, JSON.stringify({ tripId, day, time, query }))
  } catch {
    // The day then opens without the search.
  }
}

/** Takes the search to open again, once. */
export function takeSearchAgain(tripId: string, day: string): { time: string; query: string } | undefined {
  try {
    const v = JSON.parse(sessionStore.get(AGAIN) ?? "null") as { tripId?: string; day?: string; time?: string; query?: string } | null
    sessionStore.remove(AGAIN)
    if (!v || v.tripId !== tripId || v.day !== day || typeof v.time !== "string" || typeof v.query !== "string") return undefined
    return { time: v.time, query: v.query }
  } catch {
    return undefined
  }
}
