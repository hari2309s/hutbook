import type { Position } from "@hutbook/core"
import { useSyncExternalStore } from "react"
import { keepPosition, keptPosition, LocationError, phoneLocation } from "../platform/location.js"

// Where this phone is, shared by every map. Asked from the GPS only when
// someone taps (rule 6), once, never watched. The last one found is kept on
// this phone until the next, so a reload doesn't lose it, and is always
// shown with when it was found (rule 2).

export type MyPosition = { state: "none" } | { state: "looking"; last?: Position } | { state: "found"; p: Position } | { state: "failed"; message: string; denied?: boolean; last?: Position }

const kept = keptPosition()
let current: MyPosition = kept ? { state: "found", p: kept } : { state: "none" }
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
    const p = await phoneLocation.current()
    keepPosition(p)
    set({ state: "found", p })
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

/** "14:20" today; "yesterday, 14:20" or "Mon 21 Dec, 14:20" before, as a kept position can be old. */
export function clock(iso: string): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  const day = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`
  const now = new Date()
  if (day(d) === day(now)) return time
  const y = new Date(now)
  y.setDate(now.getDate() - 1)
  if (day(d) === day(y)) return `yesterday, ${time}`
  return `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${time}`
}

/** "32 minutes", "3 hours", "2 days": how old a position is. */
export function ageWords(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 120) return `${min} minutes`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h} hours`
  return `${Math.floor(h / 24)} days`
}
