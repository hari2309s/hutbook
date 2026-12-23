import type { Position } from "@hutbook/core"
import { useSyncExternalStore } from "react"
import { LocationError, phoneLocation } from "../platform/location.js"

// Where this phone is, shared by every map. Asked from the GPS only when
// someone taps (rule 6), once, never watched. Kept in memory for this visit
// only, always shown with the time it was found (rule 2).

export type MyPosition = { state: "none" } | { state: "looking"; last?: Position } | { state: "found"; p: Position } | { state: "failed"; message: string; denied?: boolean; last?: Position }

let current: MyPosition = { state: "none" }
const listeners = new Set<() => void>()

function set(s: MyPosition) {
  current = s
  for (const l of [...listeners]) l()
}

const lastOf = (s: MyPosition) => (s.state === "found" ? s.p : s.state === "none" ? undefined : s.last)

/** Asks the GPS once. */
export async function locate(): Promise<void> {
  if (current.state === "looking") return
  const last = lastOf(current)
  set({ state: "looking", last })
  try {
    set({ state: "found", p: await phoneLocation.current() })
  } catch (e) {
    set({
      state: "failed",
      message: e instanceof LocationError ? e.message : "The phone couldn’t find its position.",
      denied: e instanceof LocationError && e.reason === "denied",
      last,
    })
  }
}

export function useMyPosition(): MyPosition {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

/** The last position found, even while looking again or after a failed try. */
export function lastPosition(s: MyPosition): Position | undefined {
  return lastOf(s)
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
