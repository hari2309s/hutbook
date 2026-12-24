import { slotName } from "./slot.js"
import { localStore } from "./local.js"

// Which phones this phone has handed each trip to, or got it from, side by
// side (D36). Kept on this phone only: never in a trip, never synced, never
// in the recovery file. Keyed by trip, then a list of phone keys.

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
  const all = loadSharedWith(slot)
  const peers = all[trip] ?? []
  if (peers.includes(peer)) return
  all[trip] = [...peers, peer]
  try {
    localStore.set(key(slot), JSON.stringify(all))
  } catch {
    // Storage full or refused: the trip still syncs while the app stays open.
  }
}
