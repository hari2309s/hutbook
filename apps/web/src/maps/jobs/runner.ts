import { words } from "../../errorWords.js"
import type { SavedArea } from "../../platform/mapStore.js"
import { slotName } from "../../platform/slot.js"
import { isStretch, subscribeStretch } from "../../platform/stretch.js"
import type { Device } from "../../sync/device.js"
import { fetchAreaFile, hasTileList, isUsable, LastingError, mapStore, markChanged, type AreaInfo } from "../areas.js"
import { AreaTooBig, checkTripArea, fetchTiles, forgetTiles, MAX_TILES, prepareTripArea, TYPICAL_TILE, type AreaPlan, type CheckResult, type Tile } from "../tripArea.js"
import { jobStore, type JobStore } from "./jobStore.js"
import { classify, enqueue, isActive, isEnded, newJob, next, nextToStart, reconcile, type JobEvent, type MapJob, type StopReason } from "./machine.js"
import { dropJob, percentOf, putJob, setJobActions, setProgress, type JobProgress } from "./state.js"

// The download manager (D37, plan sections 2 and 5). It runs map downloads
// one at a time, outside any screen: started once the device opens
// (`loading.ts`), so it keeps going across screens and while the app lock
// is up. Screens ask it for things; they never run a download themselves.
//
// - It moves only on events: open, back to the front, back from the
//   back-forward cache, internet back, Stretch mode changing, a lock coming
//   free, another window's message, or a tap. No timers, no retry delays
//   (rule 6): a carry-on that fails again waits for the next event or tap.
// - Why a loop stopped comes from the runner itself (`StopReason`), checked
//   before any error is sorted, so a fetch that fails because the page was
//   hidden is a pause, never a failure.
// - Only one window of the app downloads: the one holding a Web Lock. The
//   others show what it is doing, from the job store and its messages, and
//   pass their taps to it. Without Web Locks it behaves as one window.
// - Progress lives in the saved area, written with each part. The job store
//   keeps only what was asked for and how it ended, written on each change
//   of state, never for each part.
//
// Everything it touches comes in through `RunnerDeps`, so tests run it in
// Node with fakes kept in memory.

/** What the runner needs from the phone's map storage. */
export type RunnerStore = {
  areas(): Promise<SavedArea[]>
  area(id: string): Promise<SavedArea | undefined>
  remove(id: string): Promise<void>
}

/** The fetch-and-store loops and the read-back check. Each throws `AbortError` when stopped. */
export type RunnerWork = {
  /** Finds the latest build and stores the area with its list of parts. Fetches nothing. */
  prepareTrip(tripId: string, name: string, plan: AreaPlan): Promise<SavedArea>
  fetchTrip(area: SavedArea, signal: AbortSignal, onProgress: (p: JobProgress) => void): Promise<void>
  fetchFile(info: AreaInfo, signal: AbortSignal, onProgress: (p: JobProgress) => void): Promise<void>
  check(id: string, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<CheckResult>
  /** Forgets some parts, so the next save fetches them again. */
  forgetTiles(id: string, tiles: Tile[]): Promise<void>
}

export type EnvEvent = "hidden" | "visible" | "pageshow" | "online" | "offline" | "stretch"

/** The page and the phone, as far as downloads care. */
export type RunnerEnv = {
  visible(): boolean
  online(): boolean
  stretch(): boolean
  /** Known mobile data. */
  mobileData(): boolean
  now(): string
  /** Tells `on` about each event. Returns a function that stops listening. */
  listen(on: (e: EnvEvent) => void): () => void
}

/** The part of `navigator.locks` used here. */
export type Locks = {
  request(name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, cb: (lock: unknown) => Promise<void> | void): Promise<unknown>
}

/** A tap made in a window that isn't downloading, passed to the one that is. */
export type Ask = { do: "pause" | "carryOn" | "seen" | "fix" | "remove"; id: string } | { do: "enqueue"; job: MapJob }

export type Message =
  /** The job store changed: read it again. */
  | { t: "jobs" }
  /** A whole percent more. */
  | { t: "progress"; id: string; p: JobProgress }
  | { t: "ask"; ask: Ask }

/** Messages between windows of the app (a BroadcastChannel). */
export type Channel = { post(m: Message): void; listen(cb: (m: Message) => void): () => void }

export type RunnerDeps = {
  slot: string | undefined
  jobs: JobStore
  store: RunnerStore
  work: RunnerWork
  env: RunnerEnv
  /** Both or neither: without them, this window behaves as the only one. */
  locks?: Locks
  channel?: Channel
  /** The saved areas changed: screens read them again. */
  areasChanged(): void
}

/** What screens ask of the download manager. */
export type MapJobs = {
  /** Gets a trip map ready now (errors go to the screen), then saves it in its turn. */
  enqueueTripMap(tripId: string, name: string, plan: AreaPlan): Promise<void>
  enqueueAreaFile(info: AreaInfo): Promise<void>
  pause(id: string): Promise<void>
  /** Carry on, or Try again. False when there is nothing to carry on from (an area file needs the list again). */
  carryOn(id: string): Promise<boolean>
  /** Design 52: fetches the damaged or missing parts again. */
  fixDamaged(id: string): Promise<void>
  /** Stops the download, waits for it to end, then removes the map. */
  removeMap(id: string): Promise<void>
  /** OK, or the map was opened. */
  seen(id: string): Promise<void>
  /** Saved but never checked (an older version, or the app closed in between): check it. */
  ensureChecked(tripId: string, name: string): Promise<void>
}

type Loop = { id: string; abort: AbortController; reason?: StopReason; hiddenDuring: boolean; ended: Promise<void> }

const tripIdOf = (id: string) => (id.startsWith("trip-") ? id.slice(5) : undefined)
const wantsLock = (j: MapJob) => j.state === "queued" || (j.state === "held" && j.reason === "elsewhere")
const same = (a: MapJob, b: MapJob) => JSON.stringify(a) === JSON.stringify(b)

/** A job another window is running, as this window shows it. */
function elsewhere(job: MapJob): MapJob {
  if (!isActive(job.state) && job.state !== "queued") return job
  const { reason: _r, words: _w, retry: _t, bad: _b, endedAt: _e, ...rest } = job
  return { ...rest, state: "held", reason: "elsewhere" }
}

export class Runner implements MapJobs {
  #list: MapJob[] = []
  #loop: Loop | undefined
  /** Lets the Web Lock go. Set while this window holds it. */
  #holding: (() => void) | undefined
  #releaseToken: object | undefined
  #waiting: AbortController | undefined
  /** Job store writes, in order. */
  #writes: Promise<void> = Promise.resolve()
  #stopped = false
  #pumping = false
  #again = false
  /**
   * Jobs carrying on after the app was in the background. They keep saying
   * so until new progress arrives, so the line doesn't flash past. The value
   * is the count when the loop started.
   */
  #resuming = new Map<string, number | undefined>()
  /** The bad parts each last check found, so Fix it needn't read everything again. */
  #lastBad = new Map<string, Tile[]>()
  #lastPercent = new Map<string, string>()
  #unlisten: (() => void)[] = []
  #opened: Promise<void> = Promise.resolve()

  constructor(readonly deps: RunnerDeps) {}

  /** Reads the saved jobs, matches them with the saved maps, and starts listening. */
  start(): Promise<void> {
    const { env, channel, slot } = this.deps
    this.#unlisten.push(env.listen((e) => void this.#onEvent(e)))
    if (channel) this.#unlisten.push(channel.listen((m) => void this.#onMessage(m)))
    this.#unlisten.push(setJobActions(slot, { seen: (id) => void this.seen(id), carryOn: (id) => void this.carryOn(id) }))
    this.#opened = this.#open().catch(() => undefined)
    return this.#opened
  }

  /** Jobs as this window knows them, for tests. */
  get jobs(): readonly MapJob[] {
    return this.#list
  }

  /** True while this window may download. */
  get holding(): boolean {
    return !this.deps.locks || !!this.#holding
  }

  async #open() {
    if (await this.#tryLock()) {
      await this.#takeOver("open", true)
      void this.#pump()
    } else {
      await this.#mirror()
      this.#waitForLock()
    }
  }

  // ---------------------------------------------------------------- asked by screens

  async enqueueTripMap(tripId: string, name: string, plan: AreaPlan): Promise<void> {
    if (plan.tiles.length > MAX_TILES) throw new AreaTooBig()
    if (!this.deps.env.online()) throw new Error("No internet. Saving a map needs internet.")
    await this.#opened
    const id = `trip-${tripId}`
    // Already saving: carry on with that, rather than change it under its feet.
    const old = this.#list.find((j) => j.id === id)
    if (old && (wantsLock(old) || isActive(old.state))) {
      await this.carryOn(id)
      return
    }
    await this.deps.work.prepareTrip(tripId, name, plan)
    await this.#submit(newJob({ id, kind: "trip", name, tripId }, this.deps.env.now()))
  }

  async enqueueAreaFile(info: AreaInfo): Promise<void> {
    await this.#opened
    const old = this.#list.find((j) => j.id === info.id)
    if (old && !isEnded(old.state)) {
      await this.carryOn(info.id)
      return
    }
    await this.#submit(newJob({ id: info.id, kind: "file", name: info.name, info }, this.deps.env.now()))
  }

  async ensureChecked(tripId: string, name: string): Promise<void> {
    await this.#opened
    const id = `trip-${tripId}`
    if (this.#list.some((j) => j.id === id && !isEnded(j.state))) return
    const area = await this.deps.store.area(id)
    if (!area?.complete || !hasTileList(area) || area.tiles?.checkedAt || area.tiles?.bad) return
    await this.#submit(newJob({ id, kind: "trip", name, tripId }, this.deps.env.now()))
  }

  async pause(id: string): Promise<void> {
    if (!(await this.#ensureLock())) return this.#ask({ do: "pause", id })
    // Shown as paused at once; the next job waits until this loop has ended.
    this.#apply(id, { type: "pause" })
    const loop = this.#loop
    if (loop?.id === id) this.#stop(loop, "person")
    void this.#pump()
  }

  async carryOn(id: string): Promise<boolean> {
    if (!(await this.#ensureLock())) {
      this.#ask({ do: "carryOn", id })
      return true
    }
    const job = this.#list.find((j) => j.id === id)
    if (job?.state === "damaged") {
      await this.fixDamaged(id)
      return true
    }
    if (job && !(job.state === "done")) {
      this.#apply(id, { type: "carryOn" })
      void this.#pump()
      return true
    }
    // No job (its ending was seen, or saved by an older version): a trip map
    // knows its own parts, so it can carry on. An area file needs the list.
    const area = await this.deps.store.area(id)
    if (!area?.tiles) return false
    this.#enqueue(newJob({ id, kind: "trip", name: area.name, tripId: tripIdOf(id) }, this.deps.env.now()))
    return true
  }

  async fixDamaged(id: string): Promise<void> {
    if (!(await this.#ensureLock())) return this.#ask({ do: "fix", id })
    if (this.#loop?.id === id) return
    // Only parts read on this phone: nothing comes from the network here.
    let tiles = this.#lastBad.get(id)
    if (!tiles) {
      const r = await this.deps.work.check(id, () => undefined)
      tiles = [...r.damaged, ...r.missing]
    }
    if (tiles.length > 0) await this.deps.work.forgetTiles(id, tiles)
    this.#lastBad.delete(id)
    const area = await this.deps.store.area(id)
    const name = this.#list.find((j) => j.id === id)?.name ?? area?.name ?? ""
    this.#enqueue(newJob({ id, kind: "trip", name, tripId: tripIdOf(id) }, this.deps.env.now()))
  }

  async removeMap(id: string): Promise<void> {
    if (!(await this.#ensureLock())) return this.#ask({ do: "remove", id })
    // Stop first and wait, so the loop's next part can't write the map back.
    const loop = this.#loop
    if (loop?.id === id) {
      this.#stop(loop, "cancel")
      await loop.ended
    }
    if (this.#list.some((j) => j.id === id)) this.#apply(id, { type: "remove" })
    else this.#write(id)
    this.#lastBad.delete(id)
    this.#resuming.delete(id)
    await this.deps.store.remove(id)
    this.deps.areasChanged()
    void this.#pump()
  }

  async seen(id: string): Promise<void> {
    if (!(await this.#ensureLock())) return this.#ask({ do: "seen", id })
    this.#apply(id, { type: "seen" })
    void this.#pump()
  }

  /** For "Delete everything": stops every download and listens to nothing more. */
  async stopAll(): Promise<void> {
    this.#stopped = true
    for (const u of this.#unlisten.splice(0)) u()
    this.#waiting?.abort()
    this.#waiting = undefined
    const loop = this.#loop
    if (loop) {
      this.#stop(loop, "cancel")
      await loop.ended
    }
    await this.#writes
    const release = this.#holding
    this.#holding = undefined
    release?.()
  }

  // ---------------------------------------------------------------- jobs

  /** Applies an event to one job, keeps it, and tells the screens. */
  #apply(id: string, event: JobEvent): MapJob | null | undefined {
    const before = this.#list.find((j) => j.id === id)
    if (!before) return undefined
    // One download at a time.
    if (event.type === "start" && this.#list.some((j) => j.id !== id && isActive(j.state))) return before
    const after = next(before, event)
    if (after === before) return before
    if (after === null) {
      this.#list = this.#list.filter((j) => j.id !== id)
      this.#resuming.delete(id)
      this.#write(id)
      dropJob(this.deps.slot, id)
      return null
    }
    this.#list = this.#list.map((j) => (j.id === id ? after : j))
    this.#write(after)
    this.#publish(after)
    return after
  }

  #enqueue(job: MapJob) {
    const before = this.#list.find((j) => j.id === job.id)
    this.#list = enqueue(this.#list, job)
    const after = this.#list.find((j) => j.id === job.id)!
    if (after !== before) {
      this.#write(after)
      this.#publish(after)
    }
    void this.#pump()
  }

  /** In this window, or passed to the window that downloads. */
  async #submit(job: MapJob) {
    if (await this.#ensureLock()) this.#enqueue(job)
    else this.#ask({ do: "enqueue", job })
  }

  /** Writes a job (or removes one, given its id), in order, then tells the other windows. */
  #write(job: MapJob | string) {
    const { jobs, channel } = this.deps
    this.#writes = this.#writes
      .then(() => (typeof job === "string" ? jobs.remove(job) : jobs.put(job)))
      // Not kept: this window still knows. The next change writes it again.
      .catch(() => undefined)
      .then(() => channel?.post({ t: "jobs" }))
  }

  /** Tells the screens, saying "carrying on now" for a job back from the background until new progress arrives. */
  #publish(job: MapJob) {
    const waking = job.state === "queued" || job.state === "preparing" || job.state === "running"
    if (this.#resuming.has(job.id) && !waking) this.#resuming.delete(job.id)
    if (this.#resuming.has(job.id)) {
      const { reason: _r, words: _w, retry: _t, bad: _b, endedAt: _e, ...rest } = job
      putJob(this.deps.slot, { ...rest, state: "held", reason: "hidden" })
    } else putJob(this.deps.slot, job)
  }

  #publishAll(before: readonly MapJob[]) {
    for (const j of before) if (!this.#list.some((k) => k.id === j.id)) dropJob(this.deps.slot, j.id)
    for (const j of this.#list) this.#publish(j)
  }

  /**
   * This window now downloads: read the saved jobs and match each with its
   * saved map. Whatever was under way is held as if the app had been in the
   * background, then carries on (or waits for Stretch mode, mobile data or
   * internet). A failure worth trying again gets its one try only on open.
   */
  async #takeOver(trigger: "open" | "visible", endings: boolean) {
    const { jobs, store, env } = this.deps
    const [stored, areas] = await Promise.all([jobs.all(), store.areas()])
    const byId = new Map(areas.map((a) => [a.id, a]))
    const now = env.now()
    const list: MapJob[] = []
    for (const job of stored) {
      const area = byId.get(job.id)
      const r = reconcile(job, area && { complete: area.complete, usable: isUsable(area), ...(area.tiles?.bad ? { bad: area.tiles.bad } : {}) }, now)
      if (r === null) {
        this.#write(job.id)
        continue
      }
      if (!same(r, job)) this.#write(r)
      list.push(r)
    }
    // A map saved in full but never checked, with no job: the check used to
    // need the save-map screen open. Check it now.
    for (const a of areas) {
      if (list.some((j) => j.id === a.id) || !a.complete || !hasTileList(a) || a.tiles?.checkedAt || a.tiles?.bad) continue
      const j: MapJob = { ...newJob({ id: a.id, kind: "trip", name: a.name, tripId: tripIdOf(a.id) }, now), state: "held", reason: "hidden" }
      this.#write(j)
      list.push(j)
    }
    const before = this.#list
    this.#list = list
    this.#publishAll(before)
    await this.#autoAll(trigger, endings)
  }

  /** This window doesn't download: show what the one that does is doing. */
  async #mirror() {
    const stored = await this.deps.jobs.all()
    if (this.holding) return
    const before = this.#list
    this.#list = stored.map(elsewhere)
    this.#publishAll(before)
    this.deps.areasChanged()
  }

  /** The app came back, the internet returned, or Stretch mode changed. */
  async #auto(trigger: "visible" | "online" | "stretch", endings: boolean) {
    if (this.#stopped || !this.deps.env.visible()) return
    if (!this.holding) {
      if (!this.#list.some((j) => !isEnded(j.state) && j.state !== "paused")) return
      if (!(await this.#tryLock())) {
        await this.#mirror()
        this.#waitForLock()
        return
      }
      await this.#takeOver("visible", false)
    } else await this.#autoAll(trigger, endings)
    void this.#pump()
  }

  async #autoAll(trigger: "open" | "visible" | "online" | "stretch", endings: boolean) {
    const { env, store } = this.deps
    const stretch = env.stretch()
    const online = env.online()
    const mobileData = env.mobileData()
    const left = mobileData ? await this.#left(store) : new Map<string, number>()
    for (const job of [...this.#list]) {
      if (!endings && isEnded(job.state)) continue
      const l = left.get(job.id)
      const after = this.#apply(job.id, { type: "auto", trigger, stretch, online, mobileData, ...(l !== undefined ? { left: l } : {}) })
      if (job.state === "held" && job.reason === "hidden" && after && after !== job && after.state === "queued") {
        this.#resuming.set(job.id, undefined)
        this.#publish(after)
      }
    }
  }

  /** Roughly how many bytes each job has still to fetch. A trip map's size is an estimate until it is complete. */
  async #left(store: RunnerStore): Promise<Map<string, number>> {
    const out = new Map<string, number>()
    const areas = await store.areas().catch(() => [] as SavedArea[])
    for (const job of this.#list) {
      const a = areas.find((x) => x.id === job.id)
      if (a?.tiles) out.set(job.id, a.complete ? 0 : Math.max(0, a.tiles.total - a.tiles.done) * TYPICAL_TILE)
      else if (a) out.set(job.id, Math.max(0, a.bytes - a.stored))
      else if (job.info) out.set(job.id, job.info.bytes)
    }
    return out
  }

  // ---------------------------------------------------------------- the queue

  /** Starts the next job if nothing is running. Waits for an old loop to end first. */
  async #pump(): Promise<void> {
    if (this.#pumping) {
      this.#again = true
      return
    }
    this.#pumping = true
    try {
      do {
        this.#again = false
        if (this.#stopped || this.#loop) break
        if (!this.deps.env.visible()) {
          this.#release()
          break
        }
        const job = nextToStart(this.#list)
        if (!job) {
          this.#release()
          this.#waitForLock()
          break
        }
        if (!this.holding) {
          if (!(await this.#tryLock())) {
            await this.#mirror()
            this.#waitForLock()
            break
          }
          await this.#takeOver("visible", false)
          this.#again = true
          continue
        }
        this.#releaseToken = undefined
        void this.#run(job)
      } while (this.#again)
    } finally {
      this.#pumping = false
    }
  }

  #stop(loop: Loop, reason: StopReason) {
    // The first reason counts: a person's pause stays a pause if the app is hidden next.
    loop.reason ??= reason
    loop.abort.abort()
  }

  /** One job, from start to its ending or until it is stopped. */
  async #run(job: MapJob): Promise<void> {
    const { env, store, work, slot } = this.deps
    const id = job.id
    const started = this.#apply(id, { type: "start" })
    if (!started || started.state !== "preparing") return
    let end!: () => void
    const loop: Loop = { id, abort: new AbortController(), hiddenDuring: !env.visible(), ended: new Promise<void>((r) => (end = r)) }
    this.#loop = loop
    const signal = loop.abort.signal
    const onProgress = (p: JobProgress) => {
      if (this.#loop !== loop) return
      if (this.#resuming.has(id)) {
        const base = this.#resuming.get(id)
        const n = p.done ?? p.stored
        if (base === undefined) this.#resuming.set(id, n)
        else if (n > base) {
          this.#resuming.delete(id)
          const now = this.#list.find((j) => j.id === id)
          if (now) this.#publish(now)
        }
      }
      setProgress(slot, id, p)
      // Other windows hear only whole percents.
      const key = `${this.#list.find((j) => j.id === id)?.state}:${percentOf(p)}`
      if (this.#lastPercent.get(id) !== key) {
        this.#lastPercent.set(id, key)
        this.deps.channel?.post({ t: "progress", id, p })
      }
    }
    try {
      if (job.kind === "trip") {
        const area = await store.area(id)
        signal.throwIfAborted()
        if (!area) throw new LastingError("The saved part of this map is gone. Choose an area again.")
        if (!area.complete) {
          this.#apply(id, { type: "prepared" })
          await work.fetchTrip({ ...area, complete: false }, signal, onProgress)
        }
        signal.throwIfAborted()
        this.#apply(id, { type: "fetched", at: env.now() })
        // Design 50, run here so leaving the screen never skips it.
        const whole = await store.area(id)
        const result = await work.check(id, (done, total) => onProgress({ stored: whole?.stored ?? 0, bytes: whole?.bytes ?? 0, done, total }), signal)
        signal.throwIfAborted()
        const bad = [...result.damaged, ...result.missing]
        if (bad.length > 0) this.#lastBad.set(id, bad)
        else this.#lastBad.delete(id)
        this.#apply(id, { type: "checked", bad: bad.length, at: env.now() })
      } else {
        if (!job.info) throw new LastingError("Choose this area again in Offline maps.")
        this.#apply(id, { type: "prepared" })
        await work.fetchFile(job.info, signal, onProgress)
        signal.throwIfAborted()
        this.#apply(id, { type: "fetched", at: env.now() })
      }
    } catch (e) {
      const name = e instanceof Error || (typeof DOMException === "function" && e instanceof DOMException) ? (e as Error).name : undefined
      const event = classify(
        {
          ...(loop.reason ? { aborted: loop.reason } : {}),
          hiddenDuring: loop.hiddenDuring || !env.visible(),
          ...(name ? { errorName: name } : {}),
          network: e instanceof TypeError || name === "NetworkError",
          online: env.online(),
          words: words(e),
          lasting: e instanceof LastingError,
        },
        env.now(),
      )
      this.#apply(id, event)
    } finally {
      this.#loop = undefined
      this.#lastPercent.delete(id)
      this.deps.areasChanged()
      end()
    }
    // Back in front before this loop had wound down: carry on now.
    const after = this.#list.find((j) => j.id === id)
    if (after?.state === "held" && after.reason === "hidden" && env.visible() && !this.#stopped) await this.#autoAll("visible", false)
    void this.#pump()
  }

  // ---------------------------------------------------------------- windows

  /** Takes the lock if no other window has it. */
  #tryLock(): Promise<boolean> {
    const { locks } = this.deps
    if (!locks || this.#holding) return Promise.resolve(true)
    if (this.#stopped) return Promise.resolve(false)
    return new Promise<boolean>((resolve) => {
      locks
        .request(slotName(LOCK, this.deps.slot), { ifAvailable: true }, (lock) => {
          if (!lock || this.#stopped) return resolve(false)
          return new Promise<void>((release) => {
            this.#holding = release
            resolve(true)
          })
        })
        .catch(() => resolve(false))
    })
  }

  /** The lock, taking over the saved jobs if this window didn't have it. */
  async #ensureLock(): Promise<boolean> {
    await this.#opened
    if (this.holding) return true
    if (!(await this.#tryLock())) return false
    await this.#takeOver("visible", false)
    return true
  }

  /** Lets the lock go once the last writes have landed, so the next window reads them. */
  #release() {
    const release = this.#holding
    if (!release) return
    const token = {}
    this.#releaseToken = token
    void this.#writes.then(() => {
      if (this.#releaseToken !== token || this.#holding !== release || this.#loop) return
      this.#holding = undefined
      release()
    })
  }

  /**
   * Waits for the lock while another window downloads something this one
   * shows, so it takes over when that window closes or goes to the
   * background. Only while in front and with something to take over.
   */
  #waitForLock() {
    const { locks, env } = this.deps
    if (!locks || this.#holding || this.#waiting || this.#stopped || !env.visible()) return
    if (!this.#list.some(wantsLock)) return
    const abort = new AbortController()
    this.#waiting = abort
    locks
      .request(slotName(LOCK, this.deps.slot), { signal: abort.signal }, (lock) => {
        if (this.#waiting === abort) this.#waiting = undefined
        if (!lock || this.#stopped) return
        return new Promise<void>((release) => {
          this.#holding = release
          void this.#takeOver("visible", false).then(() => this.#pump())
        })
      })
      .catch(() => {
        if (this.#waiting === abort) this.#waiting = undefined
      })
  }

  #ask(ask: Ask) {
    this.deps.channel?.post({ t: "ask", ask })
  }

  async #onMessage(m: Message) {
    if (this.#stopped) return
    if (m.t === "progress") {
      if (!this.holding) setProgress(this.deps.slot, m.id, m.p)
      return
    }
    if (m.t === "jobs") {
      if (this.holding) return
      await this.#mirror()
      this.#waitForLock()
      return
    }
    // Only the window that downloads answers taps from the others.
    if (!this.#holding) return
    const a = m.ask
    if (a.do === "enqueue") this.#enqueue(a.job)
    else if (a.do === "pause") await this.pause(a.id)
    else if (a.do === "carryOn") await this.carryOn(a.id)
    else if (a.do === "seen") await this.seen(a.id)
    else if (a.do === "fix") await this.fixDamaged(a.id)
    else await this.removeMap(a.id)
  }

  #onEvent(e: EnvEvent) {
    if (this.#stopped) return
    const loop = this.#loop
    switch (e) {
      case "hidden":
        // Downloads stop in the background (D13, D14): say so, don't pretend.
        // The lock goes once the loop has ended.
        this.#waiting?.abort()
        this.#waiting = undefined
        if (loop) {
          loop.hiddenDuring = true
          this.#stop(loop, "hidden")
        }
        return
      case "pageshow":
        // Back from the back-forward cache: a loop frozen with the page can't
        // be trusted. Stop it; it carries on once it has ended.
        if (loop) {
          loop.hiddenDuring = true
          this.#stop(loop, "hidden")
        } else void this.#auto("visible", true)
        return
      case "visible":
        void this.#auto("visible", true)
        return
      case "online":
        void this.#auto("online", true)
        return
      case "stretch":
        void this.#auto("stretch", true)
        return
      case "offline":
        // A fetch under way fails and says so; nothing to do here.
        return
    }
  }
}

const LOCK = "hutbook-map-download"

// ---------------------------------------------------------------- in the app

const runners = new Map<string, Runner>()

function browserEnv(): RunnerEnv {
  return {
    visible: () => document.visibilityState !== "hidden",
    online: () => navigator.onLine,
    stretch: isStretch,
    // The mobile-data hold (plan commit 10) waits for the owner's go-ahead.
    mobileData: () => false,
    now: () => new Date().toISOString(),
    listen(on) {
      const visibility = () => on(document.visibilityState === "hidden" ? "hidden" : "visible")
      const pageshow = (e: PageTransitionEvent) => e.persisted && on("pageshow")
      const online = () => on("online")
      const offline = () => on("offline")
      document.addEventListener("visibilitychange", visibility)
      addEventListener("pageshow", pageshow)
      addEventListener("online", online)
      addEventListener("offline", offline)
      const stopStretch = subscribeStretch(() => on("stretch"))
      return () => {
        document.removeEventListener("visibilitychange", visibility)
        removeEventListener("pageshow", pageshow)
        removeEventListener("online", online)
        removeEventListener("offline", offline)
        stopStretch()
      }
    },
  }
}

function broadcast(name: string): Channel {
  const channel = new BroadcastChannel(name)
  return {
    post: (m) => channel.postMessage(m),
    listen(cb) {
      const on = (e: MessageEvent) => cb(e.data as Message)
      channel.addEventListener("message", on)
      return () => {
        channel.removeEventListener("message", on)
        channel.close()
      }
    },
  }
}

/**
 * Starts the download manager for this device, once: called as soon as the
 * device opens, so it lives outside the screens. Screens get it again with
 * `mapJobs`.
 */
export function startMapJobs(device: Device): MapJobs {
  const key = device.slot ?? ""
  const running = runners.get(key)
  if (running) return running
  const store = mapStore(device)
  const nav = navigator as Navigator & { locks?: Locks }
  // Both, or this window behaves as the only one.
  const windows = nav.locks && typeof BroadcastChannel === "function" ? { locks: nav.locks, channel: broadcast(slotName(LOCK, device.slot)) } : {}
  const runner = new Runner({
    slot: device.slot,
    jobs: jobStore(device.slot),
    store,
    work: {
      prepareTrip: (tripId, name, plan) => prepareTripArea(device, `trip-${tripId}`, name, plan),
      fetchTrip: (area, signal, onProgress) => fetchTiles(device, area, signal, onProgress),
      fetchFile: (info, signal, onProgress) => fetchAreaFile(device, info, signal, onProgress),
      check: (id, onProgress, signal) => checkTripArea(device, id, onProgress, signal),
      forgetTiles: (id, tiles) => forgetTiles(device, id, tiles),
    },
    env: browserEnv(),
    ...windows,
    areasChanged: markChanged,
  })
  runners.set(key, runner)
  void runner.start()
  return runner
}

/** The download manager, for screens. */
export const mapJobs = startMapJobs

/** "Delete everything": every download stops and ends before the storage goes. */
export async function stopMapJobs(device: Device): Promise<void> {
  const key = device.slot ?? ""
  const runner = runners.get(key)
  runners.delete(key)
  await runner?.stopAll()
}
