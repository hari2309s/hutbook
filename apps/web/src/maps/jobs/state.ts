import { useSyncExternalStore } from "react"
import { isActive, isEnded, order, type MapJob } from "./machine.js"

// What screens and the app frame know about map downloads (D37). The runner,
// which loads later with the screens, writes here; anything can read. Kept
// in the first script, so it brings nothing but React and the pure machine:
// no pmtiles, no maps code.
//
// Two speeds of news, as before (`areas.ts`):
// - A screen showing one download hears every part (`useMapJob`).
// - The frame hears only when a state changes or the whole percent moves
//   (`useJobsSummary`): about 100 redraws per download, not 6,000.
//
// One store per device slot, so `?device=b` never sees device a's jobs.

/** How far a job has got: as in the saved area, never ahead of it (rule 2). */
export type JobProgress = {
  /** Bytes stored. */
  stored: number
  /** Bytes in all: 0 while unknown (a trip map before it is complete). */
  bytes: number
  /** Parts stored, or while checking, parts read back. */
  done?: number
  /** Parts in all. */
  total?: number
}

export type JobSnapshot = Readonly<MapJob> & { readonly progress?: Readonly<JobProgress> }

/** Taps the frame passes on to the runner. Until it has loaded, they do nothing. */
export type JobActions = {
  /** OK, or the map was opened: the ending's notice goes. */
  seen(id: string): void
  /** Carry on, or Try again. */
  carryOn(id: string): void
}

export type JobsSummary = {
  /**
   * The job the progress line is about: the one running, else the first one
   * waiting, held or paused. Undefined when no download is in hand.
   */
  readonly current?: JobSnapshot
  /** `current`'s whole percent, when known. Its counts are as at this percent. */
  readonly percent?: number
  /** The next job waiting its turn after `current`. */
  readonly next?: JobSnapshot
  /** Endings whose notice hasn't been seen, oldest first. */
  readonly endings: readonly JobSnapshot[]
}

type Store = {
  jobs: Map<string, JobSnapshot>
  list: readonly JobSnapshot[]
  summary: JobsSummary
  summaryKey: string
  listeners: Set<() => void>
  summaryListeners: Set<() => void>
  actions: JobActions | undefined
  /** Kept, so hooks don't subscribe again on every redraw. */
  subscribe: (cb: () => void) => () => void
  subscribeSummary: (cb: () => void) => () => void
}

const EMPTY: JobsSummary = { endings: [] }
const NO_ACTIONS: JobActions = { seen() {}, carryOn() {} }
const stores = new Map<string, Store>()

function store(slot: string | undefined): Store {
  const key = slot ?? ""
  let s = stores.get(key)
  if (!s) {
    const listeners = new Set<() => void>()
    const summaryListeners = new Set<() => void>()
    const add = (set: Set<() => void>) => (cb: () => void) => {
      set.add(cb)
      return () => {
        set.delete(cb)
      }
    }
    s = { jobs: new Map(), list: [], summary: EMPTY, summaryKey: "", listeners, summaryListeners, actions: undefined, subscribe: add(listeners), subscribeSummary: add(summaryListeners) }
    stores.set(key, s)
  }
  return s
}

/** Whole percent, or undefined while the size is unknown. */
export function percentOf(p: JobProgress | undefined): number | undefined {
  if (!p) return undefined
  const f = p.total ? (p.done ?? 0) / p.total : p.bytes > 0 ? p.stored / p.bytes : undefined
  return f === undefined ? undefined : Math.max(0, Math.min(100, Math.floor(f * 100)))
}

function summarise(list: readonly JobSnapshot[]): { summary: JobsSummary; key: string } {
  const open = list.filter((j) => !isEnded(j.state))
  const current = open.find((j) => isActive(j.state)) ?? open[0]
  const nextUp = open.find((j) => j !== current && j.state === "queued")
  const endings = list.filter((j) => isEnded(j.state) && !j.seen).sort((a, b) => ((a.endedAt ?? "") < (b.endedAt ?? "") ? -1 : (a.endedAt ?? "") > (b.endedAt ?? "") ? 1 : 0))
  const percent = percentOf(current?.progress)
  const key = JSON.stringify([
    list.map((j) => [j.id, j.kind, j.name, j.tripId, j.state, j.reason, j.words, j.bad, j.seen, j.endedAt]),
    current?.id,
    percent,
    nextUp?.id,
  ])
  const summary: JobsSummary = { endings, ...(current ? { current } : {}), ...(percent !== undefined ? { percent } : {}), ...(nextUp ? { next: nextUp } : {}) }
  return { summary, key }
}

function changed(s: Store) {
  s.list = order([...s.jobs.values()]) as JobSnapshot[]
  const { summary, key } = summarise(s.list)
  const summaryMoved = key !== s.summaryKey
  if (summaryMoved) {
    s.summary = summary
    s.summaryKey = key
  }
  for (const l of [...s.listeners]) l()
  if (summaryMoved) for (const l of [...s.summaryListeners]) l()
}

// ---------------------------------------------------------------- writing (the runner)

/** A job's new state. Its progress so far is kept. */
export function putJob(slot: string | undefined, job: MapJob): void {
  const s = store(slot)
  const progress = s.jobs.get(job.id)?.progress
  s.jobs.set(job.id, progress ? { ...job, progress } : { ...job })
  changed(s)
}

/** A part was stored (or read back). Ignored for a job this store doesn't know. */
export function setProgress(slot: string | undefined, id: string, progress: JobProgress): void {
  const s = store(slot)
  const job = s.jobs.get(id)
  if (!job) return
  s.jobs.set(id, { ...job, progress: { ...progress } })
  changed(s)
}

export function dropJob(slot: string | undefined, id: string): void {
  const s = store(slot)
  if (s.jobs.delete(id)) changed(s)
}

/** Every job at once, as read back and matched on open. */
export function loadJobs(slot: string | undefined, jobs: readonly MapJob[]): void {
  const s = store(slot)
  s.jobs = new Map(jobs.map((j) => [j.id, { ...j }]))
  changed(s)
}

/** The runner's answers to taps. Returns a function that takes them away again. */
export function setJobActions(slot: string | undefined, actions: JobActions): () => void {
  const s = store(slot)
  s.actions = actions
  return () => {
    if (s.actions === actions) s.actions = undefined
  }
}

// ---------------------------------------------------------------- reading

export function jobActions(slot: string | undefined): JobActions {
  return store(slot).actions ?? NO_ACTIONS
}

export function jobOf(slot: string | undefined, id: string): JobSnapshot | undefined {
  return store(slot).jobs.get(id)
}

/** Every job, in the queue's order. The same array until something changes. */
export function jobsOf(slot: string | undefined): readonly JobSnapshot[] {
  return store(slot).list
}

/** The same object until a state changes or the whole percent moves. */
export function summaryOf(slot: string | undefined): JobsSummary {
  return store(slot).summary
}

/** Told of every change, each part included. */
export function subscribeJobs(slot: string | undefined, cb: () => void): () => void {
  return store(slot).subscribe(cb)
}

/** Told only when `summaryOf` changes. */
export function subscribeSummary(slot: string | undefined, cb: () => void): () => void {
  return store(slot).subscribeSummary(cb)
}

// ---------------------------------------------------------------- hooks

/** One job, redrawn for each part: for the screen that shows it. */
export function useMapJob(slot: string | undefined, id: string): JobSnapshot | undefined {
  const get = () => jobOf(slot, id)
  return useSyncExternalStore(store(slot).subscribe, get, get)
}

/** Every job, redrawn for each part. */
export function useMapJobs(slot: string | undefined): readonly JobSnapshot[] {
  const get = () => jobsOf(slot)
  return useSyncExternalStore(store(slot).subscribe, get, get)
}

/** Rough progress, for the frame: redrawn only on a state change or a new whole percent. */
export function useJobsSummary(slot: string | undefined): JobsSummary {
  const get = () => summaryOf(slot)
  return useSyncExternalStore(store(slot).subscribeSummary, get, get)
}
