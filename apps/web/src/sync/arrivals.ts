import * as A from "@automerge/automerge"
import type { DocHandle } from "@automerge/automerge-repo"
import { archivedTrips, myTrips, type PersonalDoc, type PlanDoc } from "@hutbook/core"
import { useSyncExternalStore } from "react"
import { describe } from "../trips/historyWords.js"
import { nameOf } from "../trips/money.js"
import type { Device } from "./device.js"
import { planAt } from "./history.js"
import { openPlan } from "./trips.js"

// What another phone brought while syncing side by side (design 55). Counted
// from the moment the link connects: changes made by someone else that this
// phone didn't have. There is no "3 of 5": neither phone knows how much the
// other is missing until it has arrived, so only what has arrived is counted.
// Driven by the trips' own change events, never a timer.

export type Arrival = { key: string; text: string; who: string; time: number; trip: string; tripId: string }
/** `fresh`: trips this phone didn't have when the link connected (design 06). */
export type Syncing = { since: number; count: number; recent: Arrival[]; fresh: string[] }

let state: Syncing | undefined
let stop: (() => void) | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Starts counting what arrives. Called when a link to another phone connects. */
export function startArrivals(device: Device) {
  if (stop) return
  state = { since: Date.now(), count: 0, recent: [], fresh: [] }
  emit()
  const me = device.identity.deviceId
  const watched = new Map<string, { handle: DocHandle<PlanDoc, any>; known: Set<string>; off: () => void }>()
  let ended = false

  const hashes = (h: DocHandle<PlanDoc, any>) => A.getAllChanges(h.doc() as A.Doc<PlanDoc>).map((raw) => A.decodeChange(raw))

  const watch = (id: string, isNew: boolean) => {
    if (watched.has(id)) return
    watched.set(id, { handle: undefined as never, known: new Set(), off: () => {} })
    if (isNew && state) {
      state = { ...state, fresh: [...state.fresh, id] }
      emit()
    }
    openPlan(device, id).then(
      (handle) => {
        if (ended) return
        // A trip this phone has never had: everything in it arrived.
        const known = new Set(isNew ? [] : hashes(handle).map((c) => c.hash))
        const read = () => look(handle, known)
        handle.on("change", read)
        watched.set(id, { handle, known, off: () => handle.off("change", read) })
        if (isNew) read()
      },
      () => watched.delete(id),
    )
  }

  const look = (handle: DocHandle<PlanDoc, any>, known: Set<string>) => {
    if (!state) return
    const plan = handle.doc() as PlanDoc | undefined
    if (!plan) return
    const fresh: Arrival[] = []
    let count = 0
    for (const c of hashes(handle)) {
      if (known.has(c.hash)) continue
      known.add(c.hash)
      let by: string | undefined
      try {
        const note = c.message ? (JSON.parse(c.message) as { by?: unknown }) : {}
        by = typeof note.by === "string" ? note.by : undefined
      } catch {
        // Not one of ours: no name.
      }
      if (by === me) continue
      count++
      const words = describe(planAt(handle, c.deps), planAt(handle, [c.hash]), (id) => nameOf(plan, id, me))
      if (words[0]) fresh.push({ key: c.hash, text: words[0], who: by ? nameOf(plan, by, me) : "Someone", time: c.time * 1000, trip: plan.name, tripId: handle.documentId })
    }
    if (count === 0) return
    state = { ...state, count: state.count + count, recent: [...fresh.reverse(), ...state.recent].slice(0, 20) }
    emit()
  }

  // The trips this phone has now, and any that arrive while syncing.
  const tripIds = (p: PersonalDoc | undefined) => (p ? [...myTrips(p), ...archivedTrips(p)].map((t) => t.id as string) : [])
  for (const id of tripIds(device.personal.doc() as PersonalDoc | undefined)) watch(id, false)
  const onPersonal = () => {
    for (const id of tripIds(device.personal.doc() as PersonalDoc | undefined)) watch(id, true)
  }
  device.personal.on("change", onPersonal)

  stop = () => {
    ended = true
    device.personal.off("change", onPersonal)
    for (const w of watched.values()) w.off()
    watched.clear()
  }
}

/** Stops counting and forgets the count. */
export function stopArrivals() {
  stop?.()
  stop = undefined
  state = undefined
  emit()
}

export function useArrivals(): Syncing | undefined {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}
