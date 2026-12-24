import type { AreaInfo } from "../areas.js"

// Map downloads as jobs (D37): what was asked for, and how it stands or
// ended. A pure state machine, with no reading or writing of its own: the
// runner does the work and tells this file what happened, one event at a
// time. Progress itself lives only in the saved area (`SavedArea.stored`,
// `tiles.done`), written in the same step as each part, so a job can never
// claim more than is stored (rule 2).

export type JobKind = "trip" | "file"

export type JobState =
  /** Waiting its turn. */
  | "queued"
  /** A trip map reading the build and storing its list of parts; an area file opening. */
  | "preparing"
  | "running"
  /** Reading every part back (design 50). */
  | "checking"
  /** The person tapped Pause. Only a tap carries it on. */
  | "paused"
  /** Stopped for a reason that passes: see `HeldReason`. */
  | "held"
  /** No internet. Carries on by itself when the internet returns. */
  | "offline"
  /** Stopped by a problem. An ending: needs a tap, or one try when the app comes back if `retry`. */
  | "failed"
  /** The browser would store no more. An ending. */
  | "full"
  /** The check found damaged or missing parts. An ending, until they are fetched again (design 52). */
  | "damaged"
  /** Every part stored, and for a trip map, checked. An ending. */
  | "done"

/**
 * Why a job is held:
 * - `hidden`: the app went to the background or was closed. Carries on by itself when it's back.
 * - `elsewhere`: another window of the app is downloading. Carries on when that window lets go.
 * - `stretch`: Stretch mode holds anything automatic (D23). Carries on when it's off, or with a tap.
 * - `data`: known mobile data, with more than 100 MB left. Only a tap carries it on.
 */
export type HeldReason = "hidden" | "elsewhere" | "stretch" | "data"

/** Why the runner stopped a download loop. */
export type StopReason = "hidden" | "person" | "cancel" | "elsewhere"

export type MapJob = {
  /** The area's id: one job per area. */
  id: string
  kind: JobKind
  /** The trip's or the area's name. */
  name: string
  tripId?: string
  /** The area list's entry, so an area file can carry on without fetching the list again. */
  info?: AreaInfo
  /** What the person last asked for. */
  want: "run" | "pause"
  state: JobState
  /** Only when `held`. */
  reason?: HeldReason
  /** Only when `failed`: what went wrong, in plain words. */
  words?: string
  /** Only when `failed`: trying again could help (a server or connection problem). */
  retry?: boolean
  /** Only when `damaged`: how many parts. */
  bad?: number
  /** ISO time. The queue goes in this order. */
  queuedAt: string
  /** ISO time, for endings. */
  endedAt?: string
  /** For endings: the person has seen its notice, or opened the map. */
  seen: boolean
}

export type JobEvent =
  /** The runner starts this job: it's its turn. */
  | { type: "start" }
  /** The list of parts is stored, or the file is open. */
  | { type: "prepared" }
  /** Every part is stored. A trip map goes on to be checked; an area file is done. */
  | { type: "fetched"; at: string }
  /** The check read every part back. */
  | { type: "checked"; bad: number; at: string }
  /** The loop ended because the runner told it to stop. */
  | { type: "stopped"; reason: StopReason }
  /** The loop ended with an error, already sorted by `classify`. */
  | { type: "error"; cause: "quota" | "offline" | "failed"; words?: string; retry?: boolean; at: string }
  /** A tap on Pause. */
  | { type: "pause" }
  /** A tap on Carry on or Try again. */
  | { type: "carryOn" }
  /** A tap on Fix it: the damaged parts were dropped and are fetched again. */
  | { type: "fix" }
  /**
   * The app opened, came back to the front, the internet returned, or
   * Stretch mode changed. Never a timer (rule 6). `left` is roughly how many
   * bytes are still to come, if known.
   */
  | { type: "auto"; trigger: "open" | "visible" | "online" | "stretch"; stretch: boolean; online: boolean; mobileData: boolean; left?: number }
  /** Another window holds the download. */
  | { type: "elsewhere" }
  /** No window holds it now. */
  | { type: "lockFree" }
  /** OK, or the map was opened. */
  | { type: "seen" }
  /** The map is being removed. */
  | { type: "remove" }

/** More than this left on mobile data waits for a tap (owner's decision, 24 December 2026). */
export const MOBILE_DATA_LIMIT = 100 * 1e6

const ENDINGS: ReadonlySet<JobState> = new Set(["failed", "full", "damaged", "done"])
const ACTIVE: ReadonlySet<JobState> = new Set(["preparing", "running", "checking"])

/** An ending: it stays until a tap (or, for a failure worth trying again, the app coming back). */
export function isEnded(state: JobState): boolean {
  return ENDINGS.has(state)
}

/** Running in this window now: one at a time. */
export function isActive(state: JobState): boolean {
  return ACTIVE.has(state)
}

/** A new job, waiting its turn. */
export function newJob(fields: Pick<MapJob, "id" | "kind" | "name" | "tripId" | "info">, at: string): MapJob {
  const job: MapJob = { id: fields.id, kind: fields.kind, name: fields.name, want: "run", state: "queued", queuedAt: at, seen: false }
  if (fields.tripId !== undefined) job.tripId = fields.tripId
  if (fields.info !== undefined) job.info = fields.info
  return job
}

/** The job with a new state, and none of the old state's details. */
function to(job: MapJob, state: JobState, extra: Partial<MapJob> = {}): MapJob {
  const { reason: _r, words: _w, retry: _t, bad: _b, endedAt: _e, ...rest } = job
  return { ...rest, state, ...extra }
}

function ended(job: MapJob, state: "failed" | "full" | "damaged" | "done", at: string, extra: Partial<MapJob> = {}): MapJob {
  return to(job, state, { ...extra, endedAt: at, seen: false })
}

/**
 * What a job becomes after an event. `null` means the job is gone (the map
 * was removed). An event that doesn't apply returns the same object, so
 * callers can tell nothing changed.
 */
export function next(job: MapJob, event: JobEvent): MapJob | null {
  const { state } = job
  switch (event.type) {
    case "remove":
      return null

    case "start":
      return state === "queued" ? to(job, "preparing", { want: "run" }) : job

    case "prepared":
      return state === "preparing" ? to(job, "running") : job

    case "fetched":
      if (state !== "preparing" && state !== "running") return job
      return job.kind === "trip" ? to(job, "checking") : ended(job, "done", event.at)

    case "checked":
      if (state !== "checking") return job
      return event.bad > 0 ? ended(job, "damaged", event.at, { bad: event.bad }) : ended(job, "done", event.at)

    case "stopped":
      if (event.reason === "cancel") return null
      // A loop told to stop after the job already moved on (Pause is shown at
      // once) changes nothing.
      if (!isActive(state)) return job
      if (event.reason === "person") return to(job, "paused", { want: "pause" })
      return to(job, "held", { reason: event.reason })

    case "error":
      if (!isActive(state)) return job
      if (event.cause === "quota") return ended(job, "full", event.at)
      if (event.cause === "offline") return to(job, "offline")
      return ended(job, "failed", event.at, {
        ...(event.words !== undefined ? { words: event.words } : {}),
        ...(event.retry ? { retry: true } : {}),
      })

    case "pause":
      if (isEnded(state) || state === "paused") return job
      return to(job, "paused", { want: "pause" })

    case "carryOn":
      if (state === "paused" || state === "held" || state === "offline" || state === "failed" || state === "full") return to(job, "queued", { want: "run", seen: false })
      if ((state === "queued" || isActive(state)) && job.want !== "run") return { ...job, want: "run" }
      return job

    case "fix":
      return state === "damaged" ? to(job, "queued", { want: "run", seen: false }) : job

    case "auto": {
      const waits = (state === "held" && (job.reason === "hidden" || job.reason === "stretch")) || state === "offline"
      if (waits) {
        if (event.stretch) return job.reason === "stretch" ? job : to(job, "held", { reason: "stretch" })
        if (!event.online) return state === "offline" ? job : to(job, "offline")
        if (event.mobileData && (event.left === undefined || event.left > MOBILE_DATA_LIMIT)) return to(job, "held", { reason: "data" })
        return to(job, "queued", { want: "run" })
      }
      // A failure worth trying again gets one try each time the app comes
      // back, but only when it can really run: otherwise its notice stays.
      if (state === "failed" && job.retry && !event.stretch && event.online && !(event.mobileData && (event.left === undefined || event.left > MOBILE_DATA_LIMIT))) {
        return to(job, "queued", { want: "run", seen: false })
      }
      return job
    }

    case "elsewhere":
      return state === "queued" || state === "preparing" ? to(job, "held", { reason: "elsewhere" }) : job

    case "lockFree":
      return state === "held" && job.reason === "elsewhere" ? to(job, "queued", { want: "run" }) : job

    case "seen":
      return isEnded(state) && !job.seen ? { ...job, seen: true } : job
  }
}

// ---------------------------------------------------------------- why it stopped

export type StopFacts = {
  /** Set when the runner stopped the loop on purpose. */
  aborted?: StopReason
  /** The page was hidden at some point while this loop ran. */
  hiddenDuring: boolean
  /** The error's name, such as "QuotaExceededError". */
  errorName?: string
  /** A fetch that never got an answer (a TypeError from fetch). */
  network: boolean
  /** `navigator.onLine` when the error arrived. */
  online: boolean
  /** Plain words for the failure. */
  words?: string
  /** Trying again won't help: the file is gone, or an older save. */
  lasting?: boolean
}

/**
 * Turns how a loop ended into an event. Why it was stopped comes first: a
 * fetch that fails after the page was hidden (as on an iPhone coming back)
 * is a pause, never a failure.
 */
export function classify(f: StopFacts, at: string): JobEvent {
  if (f.aborted) return { type: "stopped", reason: f.aborted }
  if (f.hiddenDuring) return { type: "stopped", reason: "hidden" }
  if (f.errorName === "QuotaExceededError") return { type: "error", cause: "quota", at }
  // No `online` event will come for a connection lost while "online" (a
  // Wi-Fi login page, say), so promising to carry on by itself would be false.
  if (f.network && !f.online) return { type: "error", cause: "offline", at }
  return { type: "error", cause: "failed", at, ...(f.words !== undefined ? { words: f.words } : {}), retry: !f.lasting }
}

// ---------------------------------------------------------------- on open

/** What the saved area says, matched against a stored job on open. */
export type AreaFacts = { complete: boolean; usable: boolean; bad?: number }

/**
 * A job read back when the app opens, matched against its saved area. No
 * loop is running yet, so nothing can be active: whatever was under way is
 * held as if the app had gone to the background, and the open event then
 * carries it on (or holds it for Stretch mode, mobile data or no internet).
 * `null`: forget the job.
 */
export function reconcile(job: MapJob, area: AreaFacts | undefined, at: string): MapJob | null {
  if (isEnded(job.state) && job.seen) return null
  if (!area) {
    // An area file that never stored a byte can start from the beginning:
    // the job keeps the area list's entry. Anything else lost its map.
    return job.kind === "file" && job.info && !isEnded(job.state) ? settle(job) : null
  }
  if (area.complete && area.usable) return job.state === "done" ? job : ended(job, "done", at)
  if (isEnded(job.state)) return job
  if (area.complete && area.bad) return ended(job, "damaged", at, { bad: area.bad })
  return settle(job)
}

function settle(job: MapJob): MapJob {
  if (job.state === "paused" || (job.state === "held" && job.reason === "data")) return job
  return to(job, "held", { reason: "hidden", want: "run" })
}

// ---------------------------------------------------------------- the queue

/** The queue's order: first asked, first served. */
export function order(jobs: readonly MapJob[]): MapJob[] {
  return [...jobs].sort((a, b) => (a.queuedAt < b.queuedAt ? -1 : a.queuedAt > b.queuedAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** The job running now, if any. */
export function activeJob(jobs: readonly MapJob[]): MapJob | undefined {
  return jobs.find((j) => isActive(j.state))
}

/**
 * Applies an event to one job in the list. A job is only started when
 * nothing else is running: one download at a time.
 */
export function step(jobs: readonly MapJob[], id: string, event: JobEvent): MapJob[] {
  const job = jobs.find((j) => j.id === id)
  if (!job) return [...jobs]
  if (event.type === "start" && jobs.some((j) => j.id !== id && isActive(j.state))) return [...jobs]
  const after = next(job, event)
  return after === null ? jobs.filter((j) => j.id !== id) : jobs.map((j) => (j.id === id ? after : j))
}

/** Adds a job, or asks an existing one to run again. An ended one is replaced. */
export function enqueue(jobs: readonly MapJob[], job: MapJob): MapJob[] {
  const old = jobs.find((j) => j.id === job.id)
  if (!old) return [...jobs, job]
  if (isEnded(old.state)) return jobs.map((j) => (j.id === job.id ? job : j))
  return step(jobs, job.id, { type: "carryOn" })
}

/** The job to start now: the first waiting, if nothing is running. */
export function nextToStart(jobs: readonly MapJob[]): MapJob | undefined {
  if (activeJob(jobs)) return undefined
  return order(jobs).find((j) => j.state === "queued")
}
