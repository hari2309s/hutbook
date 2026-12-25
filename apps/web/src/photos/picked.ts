import type { DateString } from "@hutbook/core"
import type { PreparedPhoto } from "./prepare.js"

// Photos just picked for a trip's story, ready but not kept yet (design 81).
// In memory only: nothing is stored until "Keep them", and going back drops them.

export type PickedPhoto = PreparedPhoto & {
  id: string
  /** The file's own name, for words when something goes wrong. */
  name: string
  /** The day it will go on, or null while it waits for one. */
  day: DateString | null
}

let picked: { tripId: string; photos: PickedPhoto[] } | null = null
const listeners = new Set<() => void>()

export function setPicked(tripId: string, photos: PickedPhoto[]) {
  picked = { tripId, photos }
  for (const l of [...listeners]) l()
}

/** The photos picked for this trip, if any. */
export function pickedFor(tripId: string): PickedPhoto[] | null {
  return picked?.tripId === tripId ? picked.photos : null
}

export function clearPicked() {
  picked = null
  for (const l of [...listeners]) l()
}
