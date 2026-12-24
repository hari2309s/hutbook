import { useSyncExternalStore } from "react"
import { slotName } from "./slot.js"
import { localStore } from "./local.js"

// Check-in (design 32, D29): who should hear from you and when you planned to
// be back, kept on this phone only, per trip. The app never sends anything
// itself: the phone's own message app does. So `lastHandedOver` is when a
// message was passed to that app, not when it arrived.

export type CheckInSetup = {
  name: string
  number?: string
  /** ISO time you planned to be back. */
  backBy: string
  lastHandedOver?: { at: string; backBy: string }
}

const listeners = new Set<() => void>()
const cache = new Map<string, CheckInSetup | null>()
const key = (slot: string | undefined, tripId: string) => `${slotName("hutbook-checkin", slot)}:${tripId}`

function read(k: string): CheckInSetup | null {
  if (!cache.has(k)) {
    let v: CheckInSetup | null = null
    try {
      v = JSON.parse(localStore.get(k) ?? "null")
    } catch {
      v = null
    }
    cache.set(k, v)
  }
  return cache.get(k)!
}

/** Keeps the setup. Throws if the phone refuses to store it. */
export function writeCheckIn(slot: string | undefined, tripId: string, setup: CheckInSetup) {
  const k = key(slot, tripId)
  localStore.set(k, JSON.stringify(setup))
  cache.set(k, setup)
  for (const l of listeners) l()
}

export function useCheckIn(slot: string | undefined, tripId: string): CheckInSetup | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => read(key(slot, tripId)),
  )
}
