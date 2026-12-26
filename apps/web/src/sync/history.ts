import * as A from "@automerge/automerge"
import type { PlanDoc } from "@hutbook/core"
import type { TripHandle } from "./trips.js"

// A trip's history, for "What changed" (design 29). Every change made on
// this phone carries a short note saying which phone made it (and, for an
// undo, which change it undoes). Changes made before this note existed, or
// by older versions, have no name: they show as "Someone".

let author: string | undefined

/** Called once the phone's identity is known. */
export function setAuthor(deviceId: string) {
  author = deviceId
}

/** `fill`: only made empty maps up front (D55); nobody changed anything. */
export type ChangeNote = { undo?: string; fill?: true }

export function changeOptions(note?: ChangeNote): { message: string } | undefined {
  if (!author) return undefined
  return { message: JSON.stringify({ by: author, ...note }) }
}

export type Step = {
  hash: string
  deps: string[]
  /** From the clock of the phone that made it, in milliseconds. */
  time: number
  by?: string
  undo?: string
}

function docOf(handle: TripHandle): A.Doc<PlanDoc> {
  return handle.doc() as A.Doc<PlanDoc>
}

function stepOf(c: { hash: string; deps: string[]; time: number; message: string | null }): Step {
  let note: { by?: unknown; undo?: unknown } = {}
  try {
    note = c.message ? JSON.parse(c.message) : {}
  } catch {
    // A message that isn't ours: no name.
  }
  return {
    hash: c.hash,
    deps: c.deps,
    time: c.time * 1000,
    by: typeof note.by === "string" ? note.by : undefined,
    undo: typeof note.undo === "string" ? note.undo : undefined,
  }
}

// Each trip's steps, read once: after a change only the new ones are read.
const knownSteps = new WeakMap<object, { heads: string[]; steps: Step[] }>()
const sameHeads = (a: string[], b: string[]) => a.length === b.length && a.every((h) => b.includes(h))

/** Every change to the trip, oldest first: each one after the changes it builds on. A new array each time. */
export function planSteps(handle: TripHandle): Step[] {
  const doc = docOf(handle)
  const heads = A.getHeads(doc)
  const known = knownSteps.get(handle)
  if (known && sameHeads(known.heads, heads)) return [...known.steps]
  let steps: Step[]
  try {
    steps = known ? [...known.steps, ...A.getChangesMetaSince(doc, known.heads).map(stepOf)] : A.getChangesMetaSince(doc, []).map(stepOf)
  } catch {
    steps = A.getChangesMetaSince(doc, []).map(stepOf)
  }
  knownSteps.set(handle, { heads, steps })
  return [...steps]
}

/** The trip as it was at these heads. Nothing can be changed in it. */
export function planAt(handle: TripHandle, heads: string[]): Partial<PlanDoc> {
  if (heads.length === 0) return {}
  return A.view(docOf(handle), heads) as Partial<PlanDoc>
}

/**
 * What one change did: only the parts of the trip it touched, as they were
 * just before it and just after it. Enough for describe() and undoStep(),
 * which compare the two, and small enough to keep for every change.
 */
export type StepDiff = { before: Partial<PlanDoc>; after: Partial<PlanDoc> }

/** Collections kept entry by entry: only the entries a change touched. */
const ENTRIES = new Set(["items", "costs", "packing", "dayTitles", "drives", "huts", "hutBook"])
/** Kept whole in both, changed or not: small, and used to name people. */
const WHOLE = new Set(["schemaVersion", "members", "companions"])

type Json = Record<string, unknown>
const json = (v: unknown) => JSON.stringify(v ?? null)
const plain = (v: unknown) => (v === undefined ? undefined : JSON.parse(json(v)))
const record = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {})

function slim(before: Json, after: Json): StepDiff {
  const b: Json = {}
  const a: Json = {}
  const put = (k: string, bv: unknown, av: unknown) => {
    if (bv !== undefined) b[k] = plain(bv)
    if (av !== undefined) a[k] = plain(av)
  }
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const bv = before[k]
    const av = after[k]
    if (WHOLE.has(k)) put(k, bv, av)
    else if (ENTRIES.has(k)) {
      const bs: Json = {}
      const as: Json = {}
      const br = record(bv)
      const ar = record(av)
      for (const id of new Set([...Object.keys(br), ...Object.keys(ar)])) {
        if (json(br[id]) === json(ar[id])) continue
        if (br[id] !== undefined) bs[id] = plain(br[id])
        if (ar[id] !== undefined) as[id] = plain(ar[id])
      }
      if (Object.keys(bs).length > 0 || Object.keys(as).length > 0) {
        if (bv !== undefined) b[k] = bs
        if (av !== undefined) a[k] = as
      }
    } else if (json(bv) !== json(av)) put(k, bv, av)
  }
  // What the words name, unchanged: the stop a drive, a hut detail or a hut
  // book page belongs to, and the cost a correction corrects.
  const also = (k: "items" | "costs", id: string) => {
    for (const [side, whole] of [
      [b, before],
      [a, after],
    ] as const) {
      const v = record(whole[k])[id]
      if (v === undefined || record(side[k])[id] !== undefined) continue
      side[k] = { ...record(side[k]), [id]: plain(v) }
    }
  }
  for (const k of ["drives", "huts", "hutBook"]) for (const id of new Set([...Object.keys(record(b[k])), ...Object.keys(record(a[k]))])) also("items", id)
  for (const c of Object.values(record(a.costs))) {
    const reverses = record(c).reverses
    if (typeof reverses === "string") also("costs", reverses)
  }
  return { before: b as Partial<PlanDoc>, after: a as Partial<PlanDoc> }
}

const knownDiffs = new WeakMap<object, Map<string, StepDiff>>()

/** The parts of the trip a list of patches touches: whole keys, or entries of a collection. */
function touchedBy(patches: A.Patch[]): Map<string, Set<string> | "all"> {
  const touched = new Map<string, Set<string> | "all">()
  for (const p of patches) {
    const k = String(p.path[0])
    const was = touched.get(k)
    if (was === "all") continue
    if (ENTRIES.has(k) && p.path.length >= 2) touched.set(k, (was ?? new Set()).add(String(p.path[1])))
    else touched.set(k, "all")
  }
  return touched
}

/** Copies the touched parts out of the trip, with the small parts kept whole and what the words name. */
function copyTouched(state: Json, touched: Map<string, Set<string> | "all">, costs: Set<string>): Json {
  const out: Json = {}
  for (const [k, ids] of touched) {
    if (ids === "all") {
      if (state[k] !== undefined) out[k] = plain(state[k])
      continue
    }
    const from = record(state[k])
    const part: Json = {}
    for (const id of ids) if (from[id] !== undefined) part[id] = plain(from[id])
    if (state[k] !== undefined) out[k] = part
  }
  for (const k of WHOLE) if (state[k] !== undefined) out[k] = plain(state[k])
  // The stop a drive, a hut detail or a hut book page belongs to, and the
  // cost a correction corrects, unchanged, so the words can name them.
  const named = (k: string, id: string) => {
    const v = record(state[k])[id]
    if (v !== undefined && record(out[k])[id] === undefined) out[k] = { ...record(out[k]), [id]: plain(v) }
  }
  for (const k of ["drives", "huts", "hutBook"]) {
    const ids = touched.get(k)
    for (const id of ids === "all" ? Object.keys(record(state[k])) : (ids ?? [])) named("items", id)
  }
  for (const id of costs) named("costs", id)
  return out
}

/**
 * Finds what each change did. Each change is worked out once and kept, by its
 * hash. Rebuilding the whole trip for each change was slow on a phone, so a
 * pass keeps one plain copy of the trip and moves it from change to change
 * with Automerge's own patches, which only carry what differs. Make one for
 * each pass over the history.
 */
export function stepDiffs(handle: TripHandle): (step: Step) => StepDiff {
  let diffs = knownDiffs.get(handle)
  if (!diffs) knownDiffs.set(handle, (diffs = new Map()))
  const known = diffs
  const doc = docOf(handle)
  // The plain copy, and the heads it is at.
  let here: { heads: string[]; state: Json } | undefined
  const moveTo = (heads: string[]) => {
    if (here && sameHeads(here.heads, heads)) return
    if (here) A.applyPatches(here.state, A.diff(doc, here.heads, heads))
    else here = { heads, state: plain(planAt(handle, heads)) as Json }
    here.heads = heads
  }
  const work = (step: Step): StepDiff => {
    moveTo([step.hash])
    const state = here!.state
    // Back to just before the change: these patches touch only what it did.
    const back = step.deps.length > 0 ? A.diff(doc, [step.hash], step.deps) : []
    const touched = touchedBy(back)
    const costs = new Set<string>()
    for (const id of touched.get("costs") === "all" ? Object.keys(record(state.costs)) : (touched.get("costs") ?? [])) {
      const reverses = record(record(state.costs)[id]).reverses
      if (typeof reverses === "string") costs.add(reverses)
    }
    if (step.deps.length === 0) {
      // The first change: before it there was nothing.
      const after = plain(state) as Json
      here = undefined
      return { before: {}, after: after as Partial<PlanDoc> }
    }
    const after = copyTouched(state, touched, costs)
    A.applyPatches(state, back)
    here!.heads = step.deps
    const before = copyTouched(state, touched, costs)
    return { before: before as Partial<PlanDoc>, after: after as Partial<PlanDoc> }
  }
  return (step) => {
    let d = known.get(step.hash)
    if (!d) {
      try {
        d = work(step)
      } catch {
        // The patches couldn't be followed: rebuild the trip on both sides instead.
        here = undefined
        d = slim(planAt(handle, step.deps) as Json, planAt(handle, [step.hash]) as Json)
      }
      known.set(step.hash, d)
    }
    return d
  }
}

/** The newest change that changed this item, and what it did, looking back at most `upTo` changes. */
export function lastItemChange(handle: TripHandle, itemId: string, upTo: number): { step: Step; diff: StepDiff } | undefined {
  const diffOf = stepDiffs(handle)
  const doc = docOf(handle)
  for (const step of planSteps(handle)
    .sort((a, b) => b.time - a.time)
    .slice(0, upTo)) {
    // A cheap look at whether the change touched the item at all, before
    // working out the whole change.
    let touched: boolean
    try {
      touched = A.diffPath(doc, ["items", itemId], step.deps, [step.hash]).length > 0
    } catch {
      // The item isn't there on either side of this change.
      touched = false
    }
    if (!touched) continue
    const diff = diffOf(step)
    if (json(diff.before.items?.[itemId]) !== json(diff.after.items?.[itemId])) return { step, diff }
  }
  return undefined
}

/** The heads of everything made up to `time` (by each phone's clock), or null if the trip didn't exist yet. */
export function headsAt(steps: Step[], time: number): string[] | null {
  const upTo = steps.filter((s) => s.time <= time)
  if (upTo.length === 0) return null
  const used = new Set(upTo.flatMap((s) => s.deps))
  return upTo.filter((s) => !used.has(s.hash)).map((s) => s.hash)
}
