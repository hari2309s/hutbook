import { isValidDocumentId, type DocHandle } from "@automerge/automerge-repo"
import type { SubductionExtensions } from "@automerge/automerge-repo-subduction"
import { addTrip, setTripArchived, type ListDoc } from "@hutbook/core"
import { noteSharedWith } from "../platform/sharedWith.js"
import { allowTrip, mayShare } from "./access.js"
import type { Device } from "./device.js"
import { trackSave } from "./saving.js"
import { SHARED_LIST_ID } from "./sharedList.js"
import { openPlan, PERSONAL_ID } from "./trips.js"
import { useSyncExternalStore } from "react"

// Handing a trip to the phone next to you (D36). Linking two phones shares
// nothing by itself: one person picks a trip to give the other. The offer
// goes as an ephemeral message on the sync test list (not stored, not
// synced) to that one phone. Both phones then allow that trip, and only that
// trip, between the two, and remember it. The trip itself comes over the
// link like any change.

const KIND = "hutbook-offer"

type Offer = { kind: typeof KIND; to: string; trip: string }

/** Trips handed over on this link, so the screen can say so. Not stored. */
let given: ReadonlySet<string> = new Set()
/**
 * Trips handed to this phone, waiting to be noticed: the notice shows once
 * the trip is really here, until OK. Not stored: a reload forgets them.
 */
let received: readonly Received[] = []
export type Received = { trip: string; from: string }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

let started = false

/** Listens for trips the other phone hands to this one. */
export function startOffers(device: Device) {
  if (started) return
  started = true
  const me = device.identity.deviceId
  const list = device.list as DocHandle<ListDoc, SubductionExtensions>
  list.on("ephemeral-message", ({ senderId, message }) => {
    const m = message as Partial<Offer> | undefined
    if (m?.kind !== KIND || m.to !== me || typeof m.trip !== "string") return
    void receive(device, String(senderId), m.trip)
  })
}

async function receive(device: Device, from: string, trip: string) {
  // Never your trip list or the test list, whatever a message says.
  if (!isValidDocumentId(trip) || trip === PERSONAL_ID || trip === SHARED_LIST_ID) return
  allowTrip(trip, from)
  // Someone this trip took off: it stays shut, so don't list it either.
  if (!mayShare(trip, from)) return
  noteSharedWith(device.slot, trip, from)
  if (!received.some((r) => r.trip === trip)) {
    received = [...received, { trip, from }]
    emit()
  }
  const entry = device.personal.doc().trips[trip]
  // Listed now, as before it arrives: the sync screen shows it coming in.
  if (!entry) await trackSave(device.personal.change(addTrip(trip, new Date().toISOString()))).catch(() => undefined)
  else if (entry.archived) await trackSave(device.personal.change(setTripArchived(trip, false))).catch(() => undefined)
  openPlan(device, trip).catch(() => undefined)
}

/** Hands `trip` to `peer`, the phone on the other end of the link. */
export function offerTrip(device: Device, trip: string, peer: string) {
  allowTrip(trip, peer)
  noteSharedWith(device.slot, trip, peer)
  ;(device.list as DocHandle<ListDoc, SubductionExtensions>).broadcast({ kind: KIND, to: peer, trip } satisfies Offer)
  given = new Set([...given, `${trip}:${peer}`])
  emit()
}

/** Whether this phone handed `trip` to `peer` while the app has been open. */
export function useGiven(): (trip: string, peer: string) => boolean {
  const set = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => given,
  )
  return (trip, peer) => set.has(`${trip}:${peer}`)
}

/** Trips handed to this phone that haven't been noticed yet. */
export function useReceived(): readonly Received[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => received,
  )
}

/** The notice for `trip` was seen: OK. */
export function dismissReceived(trip: string) {
  received = received.filter((r) => r.trip !== trip)
  emit()
}
