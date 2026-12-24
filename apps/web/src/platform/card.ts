import { useSyncExternalStore } from "react"
import { slotName } from "./slot.js"
import { localStore } from "./local.js"

// The emergency card (design 39), kept on this phone only: never in a trip,
// never synced, never in the recovery file (D28). Medical details stay with
// the person they belong to.

export const CARD_FIELDS = ["name", "allergy", "medicine", "blood", "speaks", "carrying", "callName", "callWho", "callNumber"] as const
export type CardField = (typeof CARD_FIELDS)[number]
export type EmergencyCard = Partial<Record<CardField, string>> & { changedAt?: string }

const listeners = new Set<() => void>()
const cache = new Map<string, EmergencyCard | null>()
const key = (slot: string | undefined) => slotName("hutbook-card", slot)

function read(slot: string | undefined): EmergencyCard | null {
  const k = key(slot)
  if (!cache.has(k)) {
    let card: EmergencyCard | null = null
    try {
      card = JSON.parse(localStore.get(k) ?? "null")
    } catch {
      card = null
    }
    cache.set(k, card)
  }
  return cache.get(k)!
}

/** Keeps the card. Throws if the phone refuses to store it, so the screen never says it's kept when it isn't. */
export function writeCard(slot: string | undefined, card: EmergencyCard) {
  const clean: EmergencyCard = { changedAt: new Date().toISOString() }
  for (const f of CARD_FIELDS) {
    const v = card[f]?.trim()
    if (v) clean[f] = v
  }
  localStore.set(key(slot), JSON.stringify(clean))
  cache.set(key(slot), clean)
  for (const l of listeners) l()
}

export function useCard(slot: string | undefined): EmergencyCard | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => read(slot),
  )
}

/** True when nothing but the time has been filled in. */
export function cardEmpty(card: EmergencyCard | null): boolean {
  return !card || CARD_FIELDS.every((f) => !card[f])
}
