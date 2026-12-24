import { slotName } from "./slot.js"
import { localStore } from "./local.js"

// Which phones this phone has handed each trip to, or got it from, side by
// side (D36). Kept on this phone, never in a trip or synced. The recovery
// file carries a copy, so a restored phone keeps syncing with the same
// people. Keyed by trip, then a list of phone keys.

export type SharedWith = Record<string, string[]>

const key = (slot: string | undefined) => slotName("hutbook-shared-with", slot)

export function loadSharedWith(slot: string | undefined): SharedWith {
  try {
    const v = JSON.parse(localStore.get(key(slot)) ?? "{}") as unknown
    if (!v || typeof v !== "object" || Array.isArray(v)) return {}
    const out: SharedWith = {}
    for (const [trip, peers] of Object.entries(v)) {
      if (Array.isArray(peers)) out[trip] = peers.filter((p): p is string => typeof p === "string")
    }
    return out
  } catch {
    return {}
  }
}

/** Notes that `trip` was handed to or received from `peer`. */
export function noteSharedWith(slot: string | undefined, trip: string, peer: string): void {
  mergeSharedWith(slot, { [trip]: [peer] })
}

/** Adds `more` to what this phone remembers, keeping what it had. */
export function mergeSharedWith(slot: string | undefined, more: SharedWith): void {
  const all = loadSharedWith(slot)
  let changed = false
  for (const [trip, peers] of Object.entries(more)) {
    const had = all[trip] ?? []
    const added = peers.filter((p) => !had.includes(p))
    if (added.length === 0) continue
    all[trip] = [...had, ...added]
    changed = true
  }
  if (!changed) return
  try {
    localStore.set(key(slot), JSON.stringify(all))
  } catch {
    // Storage full or refused: the trip still syncs while the app stays open.
  }
}
