import { noteTripAccess } from "./access.js"
import { binaryToDocumentId, type DocHandle, type DocumentId, type Repo } from "@automerge/automerge-repo"
import {
  addEmptyParts,
  addTrip,
  archivedTrips,
  checkPlanShape,
  emptyPartsMissing,
  myTrips,
  newPlan,
  personalGenesis,
  setPlanMemberName,
  setTripArchived,
  type NewPlan,
  type PersonalDoc,
  type PlanChange,
  type PlanDoc,
} from "@hutbook/core"
import { useEffect, useMemo, useState } from "react"
import type { Device, Opening } from "./device.js"
import { trackSave } from "./saving.js"
import { changeOptions, type ChangeNote } from "./history.js"
import { deviceWord } from "../deviceWord.js"

// Your trip list (the personal document) and the trips in it. Each trip is
// its own plan document; the list only says which plans are yours.

// The personal document has a fixed ID, so a second phone of yours (or a
// restore) merges into the same list. "hutbook-personal" then zero bytes.
const PERSONAL_BYTES = new Uint8Array(32)
PERSONAL_BYTES.set(new TextEncoder().encode("hutbook-personal"))
type BinaryDocumentId = Parameters<typeof binaryToDocumentId>[0]
export const PERSONAL_ID: DocumentId = binaryToDocumentId(PERSONAL_BYTES as BinaryDocumentId)

export function openPersonal<R extends Repo<any>>(repo: R) {
  return repo.import<PersonalDoc>(personalGenesis(), { docId: PERSONAL_ID })
}

/**
 * A document as the screens hold it. They read it, and follow or change it
 * only through the functions in sync/ (useDoc, changePlan...), never through
 * Automerge itself, so a native shell can bring its own.
 */
export interface DocRef<T> {
  readonly documentId: string
  doc(): T
}

/** A trip's plan, as the screens hold it. */
export type TripHandle = DocRef<PlanDoc>

type PlanHandle = DocHandle<PlanDoc, any>

/** For sync/ only: the Automerge handle behind a document the screens hold. */
export function handleOf<T>(ref: DocRef<T>): DocHandle<T, any> {
  return ref as DocHandle<T, any>
}

/** Follows a document's contents. */
export function useDoc<T>(ref: DocRef<T> | undefined): T | undefined {
  const [doc, setDoc] = useState<T | undefined>(() => ref?.doc())
  useEffect(() => {
    if (!ref) return
    const handle = handleOf(ref)
    const update = () => setDoc(handle.doc())
    update()
    handle.on("change", update)
    return () => {
      handle.off("change", update)
    }
  }, [ref])
  return ref ? doc : undefined
}

// A trip from another phone could hold anything. Screens show a trip only if
// it has the shape they read; else a plain message, and nothing is changed.
// Checked once per version of the document: each change makes a new one.
const readable = new WeakMap<object, boolean>()
export function planReadable(doc: unknown): boolean {
  if (typeof doc !== "object" || doc === null) return false
  let ok = readable.get(doc)
  if (ok === undefined) readable.set(doc, (ok = checkPlanShape(doc)))
  return ok
}
export const UNREADABLE_TRIP = "This trip has something in it the app can’t read."

// Open plan handles, shared by every screen that shows the same trip.
const plans = new Map<string, Promise<PlanHandle>>()
// The same handles once they have opened, so a screen shown again has its
// trip at once instead of an empty frame while a promise settles.
const openPlans = new Map<string, Opening<PlanHandle>>()
// Trips in your list whose last open failed: not on this phone yet. Your
// trips leaves them out at once rather than waiting on them each time.
const notHere = new Set<string>()

function keepOpen(id: string, handle: PlanHandle) {
  openPlans.set(id, { state: "open", value: handle })
  notHere.delete(id)
}

/**
 * Makes the empty maps a trip from before D55, or a stay or day another
 * phone just added, doesn't have yet, so entries two phones add while apart
 * are both kept. Only on a trip the screens can read; nothing already there
 * changes. Runs when the trip opens or changes, never on a timer.
 */
function fillEmptyParts(handle: PlanHandle) {
  const doc = handle.doc()
  if (!doc || !planReadable(doc) || !emptyPartsMissing(doc)) return
  // Nobody asked for this: a failure shows in the save line, and it is tried again on the next change.
  void trackSave(handle.change(addEmptyParts, changeOptions({ fill: true }))).catch(() => undefined)
}

/** Opens a trip's plan, or rejects if it isn't on this phone. */
export function openPlan(device: Device, id: string): Promise<TripHandle> {
  return openHandle(device, id)
}

function openHandle(device: Device, id: string): Promise<PlanHandle> {
  let p = plans.get(id)
  if (!p) {
    p = device.repo.find<PlanDoc>(id as DocumentId) as Promise<PlanHandle>
    p.then(
      (handle) => {
        keepOpen(id, handle)
        // Who this phone syncs the trip with follows who is on it (design 19).
        noteTripAccess(id, handle.doc())
        fillEmptyParts(handle)
        handle.on("change", () => {
          noteTripAccess(id, handle.doc())
          fillEmptyParts(handle)
        })
      },
      // A failed open may succeed later (a peer brings it): don't keep the failure.
      () => {
        plans.delete(id)
        notHere.add(id)
      },
    )
    plans.set(id, p)
  }
  return p
}

/**
 * Opens the trips in your list that aren't archived. Part of opening the
 * phone's storage, so Your trips and any trip have their plans on their first
 * frame, with no blank page after "Opening your trips". Trips not on this
 * phone fail at once (no other phone is connected yet) and are left out.
 * Archived trips open only when a screen asks for them, so opening the app
 * doesn't slow down as trips pile up (they are never deleted).
 */
export async function openAllTrips(device: Device): Promise<void> {
  await Promise.allSettled(myTrips(device.personal.doc()).map((r) => openPlan(device, r.id)))
}

/** The trips a list of yours covers: active ones, and archived ones if asked. */
function refsOf(personal: PersonalDoc, archived: boolean) {
  return archived ? [...myTrips(personal), ...archivedTrips(personal)] : myTrips(personal)
}

const OPENING: Opening<never> = { state: "opening" }
const UNREADABLE: Opening<never> = { state: "failed", error: UNREADABLE_TRIP }

export function usePlan(device: Device, id: string | undefined): Opening<TripHandle> {
  // What the last open of this screen's trip came to, for the trip it was for.
  const [settled, setSettled] = useState<{ id: string; result: Opening<TripHandle> }>()
  const cached = id ? openPlans.get(id) : undefined
  const result = cached ?? (id && settled?.id === id ? settled.result : OPENING)
  const handle = result.state === "open" ? result.value : undefined
  // Shows the message instead if a change makes the trip unreadable, or readable again.
  const [, setUnreadable] = useState(false)
  useEffect(() => {
    if (!handle) return
    const check = () => setUnreadable(!planReadable(handle.doc()))
    handle.on("change", check)
    return () => {
      handle.off("change", check)
    }
  }, [handle])
  useEffect(() => {
    if (!id || openPlans.has(id)) return
    let cancelled = false
    openPlan(device, id).then(
      (value) => !cancelled && setSettled({ id, result: { state: "open", value } }),
      () => !cancelled && setSettled({ id, result: { state: "failed", error: `This trip isn’t on this ${deviceWord()}.` } }),
    )
    return () => {
      cancelled = true
    }
  }, [device, id])
  if (handle && !planReadable(handle.doc())) return UNREADABLE
  return result
}

/**
 * Makes a new trip on this phone and adds it to your list. Resolves with its
 * ID. `fill` adds things to it before it is first stored, in the same step,
 * so a failure never leaves an empty trip behind.
 */
export async function createTrip(device: Device, fields: Omit<NewPlan, "by" | "byName">, fill?: PlanChange): Promise<string> {
  const { identity } = device
  const start = newPlan({ ...fields, by: identity.deviceId, byName: identity.displayName ?? "" })
  fill?.(start)
  const handle = await trackSave(device.repo.create<PlanDoc>(start))
  plans.set(handle.documentId, Promise.resolve(handle as PlanHandle))
  keepOpen(handle.documentId, handle as PlanHandle)
  await trackSave(device.personal.change(addTrip(handle.documentId, new Date().toISOString())))
  return handle.documentId
}

/** Archives a trip in your list, or brings it back. Trips are never deleted. */
export function archiveTrip(device: Device, id: string, archived: boolean): Promise<unknown> {
  return trackSave(device.personal.change(setTripArchived(id, archived)))
}

/** Whether your list has any trips that aren't archived. */
export function hasTrips(device: Device): boolean {
  return myTrips(device.personal.doc()).length > 0
}

export function changePlan(trip: TripHandle, fn: PlanChange, note?: ChangeNote): Promise<unknown> {
  return trackSave(handleOf(trip).change(fn, changeOptions(note)))
}

/** Your trips with their plans, for the home screen. Trips not yet on this phone are left out. */
export type TripSummary = { id: string; plan: PlanDoc; archived: boolean }

/**
 * Your trips the screens can read, and the IDs of those on this phone that
 * fail the check (`planReadable`). Those are left out of the list but kept
 * on the phone as they are, never changed or deleted, and Your trips says
 * how many there are, so none goes missing without a word.
 */
export type TripLists = { trips: TripSummary[]; unreadable: string[] }

function lists(handles: PlanHandle[], personal: PersonalDoc): TripLists {
  const archived = new Set(archivedTrips(personal).map((t) => t.id))
  const trips: TripSummary[] = []
  const unreadable: string[] = []
  for (const h of handles) {
    if (planReadable(h.doc())) trips.push({ id: h.documentId as string, plan: h.doc(), archived: archived.has(h.documentId) })
    else unreadable.push(h.documentId as string)
  }
  return { trips, unreadable }
}

/** Your trips straight away, if every one of them has already opened or failed to; else nothing yet. */
function tripsIfOpen(personal: PersonalDoc | undefined, archived: boolean): Opening<TripLists> {
  if (!personal) return OPENING
  const handles: PlanHandle[] = []
  for (const r of refsOf(personal, archived)) {
    const open = openPlans.get(r.id)
    if (open?.state === "open") handles.push(open.value)
    else if (!notHere.has(r.id)) return OPENING
  }
  return { state: "open", value: lists(handles, personal) }
}

/** Your trips the screens can read: see `useTripLists`. */
export function useMyTrips(device: Device, options: { archived?: boolean } = {}): Opening<TripSummary[]> {
  const result = useTripLists(device, options)
  return useMemo(() => (result.state === "open" ? { state: "open", value: result.value.trips } : result), [result])
}

/**
 * Your trips that aren't archived, with their plans, and those that can't be
 * read. `archived: true` adds the archived ones, opening them first if they
 * aren't open yet.
 */
export function useTripLists(device: Device, { archived = false }: { archived?: boolean } = {}): Opening<TripLists> {
  const personal = useDoc<PersonalDoc>(device.personal)
  const [result, setResult] = useState<Opening<TripLists>>(() => tripsIfOpen(personal, archived))

  useEffect(() => {
    if (!personal) return
    let cancelled = false
    const handles: PlanHandle[] = []
    const refs = refsOf(personal, archived)
    const read = () => {
      if (cancelled) return
      setResult({ state: "open", value: lists(handles, personal) })
    }
    Promise.allSettled(refs.map((r) => openHandle(device, r.id))).then((settled) => {
      for (const s of settled) if (s.status === "fulfilled") handles.push(s.value)
      for (const h of handles) h.on("change", read)
      read()
    })
    return () => {
      cancelled = true
      for (const h of handles) h.off("change", read)
    }
  }, [device, personal, archived])

  return result
}

/** Records this phone's name in a trip it has open, if it changed. */
export function noteMyName(device: Device, handle: TripHandle) {
  const name = device.identity.displayName
  if (name && handle.doc().members[device.identity.deviceId]?.name !== name) {
    // Nobody asked for this: a failure shows in the save line, not here.
    void changePlan(handle, setPlanMemberName(device.identity.deviceId, name)).catch(() => undefined)
  }
}
