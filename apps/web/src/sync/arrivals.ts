import * as A from "@automerge/automerge"
import type { DocHandle } from "@automerge/automerge-repo"
import { archivedTrips, myTrips, type PersonalDoc, type PlanDoc } from "@hutbook/core"
import { useSyncExternalStore } from "react"
import { describe } from "../trips/historyWords.js"
import { nameOf } from "../trips/money.js"
import type { Device } from "./device.js"
import { planAt } from "./history.js"
import { handleOf, openPlan } from "./trips.js"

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
  const watched = new Map<string, { off: () => void }>()
  let ended = false

  const watch = (id: string, isNew: boolean) => {
    if (watched.has(id)) return
    watched.set(id, { off: () => {} })
    if (isNew && state) {
      state = { ...state, fresh: [...state.fresh, id] }
      emit()
    }
    openPlan(device, id).then(
      (trip) => {
        if (ended) return
        const handle = handleOf(trip)
        // What this phone had when it started watching: only changes after
        // it count. A trip this phone has never had: everything in it arrived.
        const seen = { heads: isNew ? [] : A.getHeads(handle.doc() as A.Doc<PlanDoc>) }
        const read = () => look(handle, seen)
        handle.on("change", read)
        watched.set(id, { off: () => handle.off("change", read) })
        if (isNew) read()
      },
      () => watched.delete(id),
    )
  }

  // Only the changes since the last look are read, never the whole history
  // again, so a big first sync doesn't slow down as it goes.
  const look = (handle: DocHandle<PlanDoc, any>, seen: { heads: A.Heads }) => {
    if (!state) return
    const doc = handle.doc() as A.Doc<PlanDoc> | undefined
    if (!doc) return
    const plan = doc as PlanDoc
    const changes = A.getChangesMetaSince(doc, seen.heads)
    seen.heads = A.getHeads(doc)
    const fresh: Arrival[] = []
    let count = 0
    // Describing a change compares the trip before and after it, so only
    // the newest few are described: the screen shows at most 20.
    const describeFrom = changes.length - 20
    for (const [n, c] of changes.entries()) {
      let by: string | undefined
      let fill = false
      try {
        const note = c.message ? (JSON.parse(c.message) as { by?: unknown; fill?: unknown }) : {}
        by = typeof note.by === "string" ? note.by : undefined
        fill = note.fill === true
      } catch {
        // Not one of ours: no name.
      }
      // Empty maps made up front (D55) aren't anything anyone did.
      if (by === me || fill) continue
      count++
      if (n < describeFrom) continue
      const words = describe(planAt(handle, c.deps), planAt(handle, [c.hash]), (id) => nameOf(plan, id, me))
      if (words[0]) fresh.push({ key: c.hash, text: words[0], who: by ? nameOf(plan, by, me) : "Someone", time: c.time * 1000, trip: plan.name, tripId: handle.documentId })
    }
    if (count === 0) return
    state = { ...state, count: state.count + count, recent: [...fresh.reverse(), ...state.recent].slice(0, 20) }
    emit()
  }

  // The trips this phone has now, and any the other phone gives it while
  // linked (offers.ts lists them, D36).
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
