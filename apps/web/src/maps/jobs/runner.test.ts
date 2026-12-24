import { describe, expect, it } from "vitest"
import type { SavedArea } from "../../platform/mapStore.js"
import type { AreaInfo } from "../areas.js"
import type { AreaPlan, CheckResult, Tile } from "../tripArea.js"
import { MemoryJobStore } from "./jobStore.js"
import { newJob, type MapJob } from "./machine.js"
import { Runner, type Channel, type EnvEvent, type Locks, type Message, type RunnerEnv, type RunnerWork } from "./runner.js"
import { jobOf, jobsOf } from "./state.js"

// The download manager with the phone, the network and other windows
// replaced by small fakes kept in memory: there is no IndexedDB here, and
// nothing is fetched.

let n = 0
/** A device slot of its own per test, so tests never share jobs on screen. */
const slot = () => `runner-${n++}`

const flush = () => new Promise((r) => setTimeout(r, 0))
async function until(ok: () => boolean, what = "condition") {
  for (let i = 0; i < 200; i++) {
    if (ok()) return
    await flush()
  }
  throw new Error(`Timed out waiting for ${what}`)
}

function abortError() {
  return new DOMException("Stopped", "AbortError")
}

/** A promise you settle by hand. */
function later() {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((a, b) => ((resolve = a), (reject = b)))
  return { promise, resolve, reject }
}

class FakeEnv implements RunnerEnv {
  isVisible = true
  isOnline = true
  isStretch = false
  isMobileData = false
  #on = new Set<(e: EnvEvent) => void>()
  visible = () => this.isVisible
  online = () => this.isOnline
  stretch = () => this.isStretch
  mobileData = () => this.isMobileData
  now = () => new Date().toISOString()
  listen(on: (e: EnvEvent) => void) {
    this.#on.add(on)
    return () => void this.#on.delete(on)
  }
  emit(e: EnvEvent) {
    if (e === "hidden") this.isVisible = false
    if (e === "visible") this.isVisible = true
    if (e === "online") this.isOnline = true
    if (e === "offline") this.isOnline = false
    for (const l of [...this.#on]) l(e)
  }
}

class FakeStore {
  areasById = new Map<string, SavedArea>()
  removed: string[] = []
  async areas() {
    return [...this.areasById.values()]
  }
  async area(id: string) {
    return this.areasById.get(id)
  }
  async remove(id: string) {
    this.removed.push(id)
    this.areasById.delete(id)
  }
}

function tripArea(id: string, fields: Partial<SavedArea> = {}, tiles: Partial<NonNullable<SavedArea["tiles"]>> = {}): SavedArea {
  return {
    id,
    name: `Trip ${id}`,
    about: "",
    bounds: [10, 46, 10.1, 46.1],
    bytes: 0,
    stored: 0,
    complete: false,
    builtAt: "2026-12-01",
    source: "OpenStreetMap",
    savedAt: "2026-12-01T00:00:00Z",
    tiles: { total: 10, done: 0, build: "20261201.pmtiles", maxzoom: 14, kind: "area", listed: true, ...tiles },
    ...fields,
  }
}

const info = (id: string, bytes = 8e6): AreaInfo => ({ id, name: `Area ${id}`, about: "", bounds: [10, 46, 11, 47], bytes, builtAt: "2026-12-01", source: "OpenStreetMap", file: `${id}.pmtiles` })

/**
 * Downloads that run until the test lets them end, each failing with
 * `AbortError` when stopped, as the real loops do.
 */
class FakeWork implements RunnerWork {
  started: string[] = []
  checks: string[] = []
  forgotten: [string, Tile[]][] = []
  /** Settles a running download. */
  ends = new Map<string, ReturnType<typeof later>>()
  /** Called as each starts, with its progress callback. */
  onStart?: (id: string, progress: (p: { stored: number; bytes: number; done?: number; total?: number }) => void) => void
  badParts = new Map<string, Tile[]>()
  /** Stops waiting for the test: every download ends at once. */
  instant = false
  /** A stopped download winds down only when the test settles it, as a fetch in flight does. */
  slowStop = false

  constructor(readonly store: FakeStore) {}

  async prepareTrip(tripId: string, name: string, plan: AreaPlan) {
    const area = tripArea(`trip-${tripId}`, { name }, { total: plan.tiles.length })
    this.store.areasById.set(area.id, area)
    return area
  }

  #run(id: string, signal: AbortSignal, progress: (p: { stored: number; bytes: number; done?: number; total?: number }) => void, finish: () => void) {
    this.started.push(id)
    const end = later()
    this.ends.set(id, end)
    this.onStart?.(id, progress)
    if (this.instant) end.resolve()
    return new Promise<void>((resolve, reject) => {
      signal.addEventListener("abort", () => (this.slowStop ? void end.promise.finally(() => reject(abortError())) : reject(abortError())))
      end.promise.then(
        () => {
          if (signal.aborted) return reject(abortError())
          finish()
          resolve()
        },
        reject,
      )
    })
  }

  fetchTrip(area: SavedArea, signal: AbortSignal, progress: (p: { stored: number; bytes: number }) => void) {
    return this.#run(area.id, signal, progress, () => {
      const total = area.tiles!.total
      this.store.areasById.set(area.id, { ...area, complete: true, stored: total * 100, bytes: total * 100, tiles: { ...area.tiles!, done: total } })
    })
  }

  fetchFile(i: AreaInfo, signal: AbortSignal, progress: (p: { stored: number; bytes: number }) => void) {
    if (!this.store.areasById.has(i.id)) this.store.areasById.set(i.id, { ...tripArea(i.id, { name: i.name, bytes: i.bytes }), tiles: undefined })
    return this.#run(i.id, signal, progress, () => {
      const a = this.store.areasById.get(i.id)!
      this.store.areasById.set(i.id, { ...a, stored: i.bytes, complete: true })
    })
  }

  async check(id: string): Promise<CheckResult> {
    this.checks.push(id)
    const bad = this.badParts.get(id) ?? []
    const a = this.store.areasById.get(id)
    if (a?.complete && a.tiles) this.store.areasById.set(id, { ...a, tiles: { ...a.tiles, checkedAt: bad.length ? undefined : "2026-12-24T10:00:00Z", bad: bad.length || undefined } })
    return { total: a?.tiles?.total ?? 0, missing: [], damaged: bad }
  }

  async forgetTiles(id: string, tiles: Tile[]) {
    this.forgotten.push([id, tiles])
    this.badParts.delete(id)
    const a = this.store.areasById.get(id)!
    this.store.areasById.set(id, { ...a, complete: false, tiles: { ...a.tiles!, done: a.tiles!.done - tiles.length, bad: undefined, checkedAt: undefined } })
  }
}

/** Web Locks for windows sharing one browser, in memory. */
class FakeLocks implements Locks {
  #held = false
  #queue: { cb: (lock: unknown) => Promise<void> | void; done: (v: unknown) => void; signal?: AbortSignal }[] = []
  get held() {
    return this.#held
  }
  request(_name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, cb: (lock: unknown) => Promise<void> | void): Promise<unknown> {
    if (this.#held && options.ifAvailable) return Promise.resolve(cb(null))
    return new Promise((done, fail) => {
      const entry = { cb, done, signal: options.signal }
      options.signal?.addEventListener("abort", () => {
        const i = this.#queue.indexOf(entry)
        if (i >= 0) {
          this.#queue.splice(i, 1)
          fail(abortError())
        }
      })
      this.#queue.push(entry)
      this.#grant()
    })
  }
  #grant() {
    if (this.#held) return
    const entry = this.#queue.shift()
    if (!entry) return
    this.#held = true
    void Promise.resolve(entry.cb({})).then((v) => {
      this.#held = false
      entry.done(v)
      this.#grant()
    })
  }
}

/** A BroadcastChannel between windows: each hears the others, never itself. */
class FakeBus {
  #windows = new Set<(m: Message) => void>()
  channel(): Channel {
    let me: ((m: Message) => void) | undefined
    return {
      post: (m) => {
        const copy = structuredClone(m)
        for (const w of [...this.#windows]) if (w !== me) queueMicrotask(() => w(copy))
      },
      listen: (cb) => {
        me = cb
        this.#windows.add(cb)
        return () => void this.#windows.delete(cb)
      },
    }
  }
}

function setup(opts: { jobs?: MemoryJobStore; store?: FakeStore; env?: FakeEnv; locks?: FakeLocks; bus?: FakeBus; slot?: string } = {}) {
  const s = opts.slot ?? slot()
  const store = opts.store ?? new FakeStore()
  const jobs = opts.jobs ?? new MemoryJobStore()
  const env = opts.env ?? new FakeEnv()
  const work = new FakeWork(store)
  let changes = 0
  const runner = new Runner({
    slot: s,
    jobs,
    store,
    work,
    env,
    ...(opts.locks && opts.bus ? { locks: opts.locks, channel: opts.bus.channel() } : {}),
    areasChanged: () => void changes++,
  })
  return { s, store, jobs, env, work, runner, changes: () => changes }
}

const plan = (tiles = 10): AreaPlan => ({ kind: "area", bounds: [10, 46, 10.1, 46.1], tiles: Array.from({ length: tiles }, (_, i) => [14, i, 0] as Tile), about: "", estimate: tiles * 25_000 })

describe("the download manager", () => {
  it("runs one download at a time, first asked first served", async () => {
    const { runner, work } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await runner.enqueueAreaFile(info("b"))
    await until(() => work.started.length === 1)
    expect(work.started).toEqual(["a"])
    expect(runner.jobs.find((j) => j.id === "b")?.state).toBe("queued")
    work.ends.get("a")!.resolve()
    await until(() => work.started.length === 2)
    expect(work.started).toEqual(["a", "b"])
    expect(runner.jobs.find((j) => j.id === "a")?.state).toBe("done")
  })

  it("checks a trip map itself once every part has arrived, and calls it ready only after", async () => {
    const { runner, work, s } = setup()
    await runner.start()
    await runner.enqueueTripMap("t1", "Dolomites", plan())
    await until(() => work.started.includes("trip-t1"))
    expect(work.checks).toEqual([])
    work.ends.get("trip-t1")!.resolve()
    await until(() => runner.jobs[0]?.state === "done")
    expect(work.checks).toEqual(["trip-t1"])
    expect(jobOf(s, "trip-t1")?.state).toBe("done")
    expect(jobOf(s, "trip-t1")?.seen).toBe(false)
  })

  it("asking again while a map saves never starts a second download or check", async () => {
    const { runner, work } = setup()
    await runner.start()
    await runner.enqueueTripMap("t1", "Dolomites", plan())
    await until(() => work.started.length === 1)
    await runner.enqueueTripMap("t1", "Dolomites", plan())
    await runner.ensureChecked("t1", "Dolomites")
    await flush()
    expect(work.started).toEqual(["trip-t1"])
    expect(runner.jobs).toHaveLength(1)
  })

  it("says damaged when the check finds bad parts, and Fix it forgets just those and fetches them again", async () => {
    const { runner, work } = setup()
    await runner.start()
    work.badParts.set("trip-t1", [[14, 1, 0]])
    await runner.enqueueTripMap("t1", "Dolomites", plan())
    await until(() => work.started.length === 1)
    work.ends.get("trip-t1")!.resolve()
    await until(() => runner.jobs[0]?.state === "damaged")
    expect(runner.jobs[0]?.bad).toBe(1)

    await runner.fixDamaged("trip-t1")
    expect(work.forgotten).toEqual([["trip-t1", [[14, 1, 0]]]])
    await until(() => work.started.length === 2)
    work.ends.get("trip-t1")!.resolve()
    await until(() => runner.jobs[0]?.state === "done")
  })

  it("removing a map while it saves stops it, waits for it to end, then removes it for good", async () => {
    const { runner, work, store, jobs, s } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await runner.enqueueAreaFile(info("b"))
    await until(() => work.started.length === 1)
    await runner.removeMap("a")
    expect(store.removed).toEqual(["a"])
    expect(store.areasById.has("a")).toBe(false)
    expect(runner.jobs.map((j) => j.id)).toEqual(["b"])
    expect(jobOf(s, "a")).toBeUndefined()
    await until(() => work.started.length === 2)
    expect(work.started).toEqual(["a", "b"])
    await flush()
    expect((await jobs.all()).map((j) => j.id)).toEqual(["b"])
  })

  it("a full phone ends as full, and a failure as failed with plain words", async () => {
    const { runner, work } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await runner.enqueueAreaFile(info("b"))
    await until(() => work.started.length === 1)
    work.ends.get("a")!.reject(new DOMException("Quota", "QuotaExceededError"))
    await until(() => work.started.length === 2)
    work.ends.get("b")!.reject(new Error("The map file can’t be reached"))
    await until(() => runner.jobs.find((j) => j.id === "b")?.state === "failed")
    expect(runner.jobs.find((j) => j.id === "a")?.state).toBe("full")
    expect(runner.jobs.find((j) => j.id === "b")).toMatchObject({ words: "The map file can’t be reached.", retry: true })
  })

  it("waits for internet when the connection drops, and carries on by itself when it's back", async () => {
    const { runner, work, env } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await until(() => work.started.length === 1)
    env.emit("offline")
    work.ends.get("a")!.reject(new TypeError("Failed to fetch"))
    await until(() => runner.jobs[0]?.state === "offline")
    env.emit("online")
    await until(() => work.started.length === 2)
    expect(runner.jobs[0]?.state).toBe("running")
  })

  it("a failure while the phone says it's online needs a tap: no loop", async () => {
    const { runner, work, env } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await until(() => work.started.length === 1)
    work.ends.get("a")!.reject(new TypeError("Failed to fetch"))
    await until(() => runner.jobs[0]?.state === "failed")
    await flush()
    expect(work.started).toHaveLength(1)
    // One more try when the app comes back, not again and again.
    env.emit("hidden")
    env.emit("visible")
    await until(() => work.started.length === 2)
    work.ends.get("a")!.reject(new TypeError("Failed to fetch"))
    await until(() => runner.jobs[0]?.state === "failed")
    await flush()
    expect(work.started).toHaveLength(2)
    expect(await runner.carryOn("a")).toBe(true)
    await until(() => work.started.length === 3)
  })

  it("stops in the background, held not failed, and carries on when back, saying so until new progress", async () => {
    const { runner, work, env, s } = setup()
    let progress!: (p: { stored: number; bytes: number }) => void
    work.onStart = (_id, p) => (progress = p)
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await until(() => work.started.length === 1)
    env.emit("hidden")
    await until(() => runner.jobs[0]?.state === "held")
    expect(runner.jobs[0]?.reason).toBe("hidden")
    env.emit("visible")
    await until(() => work.started.length === 2)
    expect(runner.jobs[0]?.state).toBe("running")
    expect(jobOf(s, "a")).toMatchObject({ state: "held", reason: "hidden" })
    progress({ stored: 0, bytes: 8e6 })
    expect(jobOf(s, "a")?.state).toBe("held")
    progress({ stored: 4e6, bytes: 8e6 })
    expect(jobOf(s, "a")?.state).toBe("running")
  })

  it("back in front before the stopped loop wound down still carries on", async () => {
    const { runner, work, env } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await until(() => work.started.length === 1)
    env.emit("hidden")
    env.emit("visible")
    await until(() => work.started.length === 2)
    expect(runner.jobs[0]?.state).toBe("running")
  })

  it("pausing shows at once, and the next job starts only once the old loop has ended", async () => {
    const { runner, work } = setup()
    work.slowStop = true
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await runner.enqueueAreaFile(info("b"))
    await until(() => work.started.length === 1)
    await runner.pause("a")
    expect(runner.jobs.find((j) => j.id === "a")?.state).toBe("paused")
    await flush()
    await flush()
    expect(work.started).toEqual(["a"])
    work.ends.get("a")!.resolve()
    await until(() => work.started.length === 2)
    expect(runner.jobs.find((j) => j.id === "a")?.state).toBe("paused")
    // Coming back doesn't carry on a pause: only a tap does.
    work.ends.get("b")!.resolve()
    await until(() => runner.jobs.find((j) => j.id === "b")?.state === "done")
    await flush()
    expect(work.started).toEqual(["a", "b"])
  })

  it("holds automatic carry-on in Stretch mode, and a tap still works", async () => {
    const { runner, work, env } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await until(() => work.started.length === 1)
    env.emit("hidden")
    await until(() => runner.jobs[0]?.state === "held")
    env.isStretch = true
    env.emit("visible")
    await until(() => runner.jobs[0]?.reason === "stretch")
    expect(work.started).toHaveLength(1)
    await runner.carryOn("a")
    await until(() => work.started.length === 2)
    env.emit("hidden")
    await until(() => runner.jobs[0]?.reason === "hidden")
    env.emit("visible")
    await until(() => runner.jobs[0]?.reason === "stretch")
    env.isStretch = false
    env.emit("stretch")
    await until(() => work.started.length === 3)
  })

  it("on known mobile data with a lot left, waits for a tap", async () => {
    const { runner, work, env } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a", 400e6))
    await until(() => work.started.length === 1)
    env.emit("hidden")
    await until(() => runner.jobs[0]?.state === "held")
    env.isMobileData = true
    env.emit("visible")
    await until(() => runner.jobs[0]?.reason === "data")
    expect(work.started).toHaveLength(1)
  })

  it("delete everything stops the download and forgets the job", async () => {
    const { runner, work, jobs, env } = setup()
    await runner.start()
    await runner.enqueueAreaFile(info("a"))
    await until(() => work.started.length === 1)
    await runner.stopAll()
    expect(await jobs.all()).toEqual([])
    env.emit("visible")
    await flush()
    expect(work.started).toHaveLength(1)
  })
})

describe("matching saved jobs with saved maps on open", () => {
  const AT = "2026-12-24T09:00:00.000Z"
  const job = (id: string, fields: Partial<MapJob>): MapJob => ({ ...newJob({ id, kind: "trip", name: `Trip ${id}`, tripId: id.slice(5) }, AT), ...fields })

  async function open(stored: MapJob[], areas: SavedArea[], env = new FakeEnv()) {
    const jobs = new MemoryJobStore()
    for (const j of stored) await jobs.put(j)
    const store = new FakeStore()
    for (const a of areas) store.areasById.set(a.id, a)
    const t = setup({ jobs, store, env })
    t.work.instant = false
    await t.runner.start()
    await flush()
    return t
  }

  it("carries on what was under way, as if the app had been in the background", async () => {
    const t = await open([job("trip-a", { state: "running" })], [tripArea("trip-a")])
    await until(() => t.work.started.length === 1)
    expect(t.runner.jobs[0]?.state).toBe("running")
    expect(jobOf(t.s, "trip-a")).toMatchObject({ state: "held", reason: "hidden" })
  })

  it("keeps a pause paused, and an unseen ending until it is seen", async () => {
    const t = await open(
      [job("trip-a", { state: "paused", want: "pause" }), job("trip-b", { state: "done", endedAt: AT, seen: false })],
      [tripArea("trip-a"), tripArea("trip-b", { complete: true }, { checkedAt: AT })],
    )
    expect(t.work.started).toEqual([])
    expect(t.runner.jobs.map((j) => [j.id, j.state])).toEqual([
      ["trip-a", "paused"],
      ["trip-b", "done"],
    ])
    await t.runner.seen("trip-b")
    expect(jobsOf(t.s).find((j) => j.id === "trip-b")?.seen).toBe(true)
  })

  it("forgets endings already seen, and jobs whose map is gone", async () => {
    const t = await open([job("trip-a", { state: "done", endedAt: AT, seen: true }), job("trip-b", { state: "running" })], [tripArea("trip-a", { complete: true }, { checkedAt: AT })])
    expect(t.runner.jobs).toEqual([])
    await flush()
    expect(await t.jobs.all()).toEqual([])
  })

  it("calls a map ready when it was finished and checked, and damaged when its check found bad parts", async () => {
    const t = await open(
      [job("trip-a", { state: "checking" }), job("trip-b", { state: "checking" })],
      [tripArea("trip-a", { complete: true }, { checkedAt: AT }), tripArea("trip-b", { complete: true }, { bad: 3 })],
    )
    expect(t.runner.jobs.map((j) => [j.id, j.state, j.bad])).toEqual([
      ["trip-a", "done", undefined],
      ["trip-b", "damaged", 3],
    ])
  })

  it("checks a map saved in full but never checked, even with no job", async () => {
    const t = await open([], [tripArea("trip-a", { complete: true })])
    await until(() => t.work.checks.length === 1)
    await until(() => t.runner.jobs[0]?.state === "done")
  })

  it("waits for internet, or for Stretch mode to end, instead of starting", async () => {
    const env = new FakeEnv()
    env.isOnline = false
    const t = await open([job("trip-a", { state: "running" })], [tripArea("trip-a")], env)
    expect(t.runner.jobs[0]?.state).toBe("offline")
    env.isStretch = true
    env.emit("online")
    await until(() => t.runner.jobs[0]?.reason === "stretch")
    expect(t.work.started).toEqual([])
  })

  it("an area file that never stored a byte starts again from its saved list entry", async () => {
    const t = await open([{ ...newJob({ id: "alps", kind: "file", name: "Alps", info: info("alps") }, AT), state: "running" }], [])
    await until(() => t.work.started.length === 1)
    expect(t.work.started).toEqual(["alps"])
  })
})

describe("two windows of the app", () => {
  it("only one downloads; the other says so, and takes over when the first goes to the background", async () => {
    const jobs = new MemoryJobStore()
    const store = new FakeStore()
    const locks = new FakeLocks()
    const bus = new FakeBus()
    const s = slot()
    const one = setup({ jobs, store, locks, bus, slot: `${s}-one` })
    const two = setup({ jobs, store, locks, bus, slot: `${s}-two` })
    await one.runner.start()
    await two.runner.start()

    await one.runner.enqueueAreaFile(info("a"))
    await until(() => one.work.started.length === 1)
    await until(() => two.runner.jobs[0]?.reason === "elsewhere", "the second window to hear")
    expect(jobOf(two.s, "a")).toMatchObject({ state: "held", reason: "elsewhere" })
    expect(two.work.started).toEqual([])
    expect(one.runner.holding).toBe(true)
    expect(two.runner.holding).toBe(false)

    // A tap in the second window goes to the first.
    await two.runner.pause("a")
    await until(() => one.runner.jobs[0]?.state === "paused", "the pause to arrive")
    await one.runner.carryOn("a")
    await until(() => one.work.started.length === 2)

    one.env.emit("hidden")
    await until(() => two.work.started.length === 1, "the second window to take over")
    expect(two.runner.holding).toBe(true)
    two.work.ends.get("a")!.resolve()
    await until(() => two.runner.jobs[0]?.state === "done")
    expect(one.work.started).toHaveLength(2)
  })

  it("a map asked for in the second window waits its turn in the first", async () => {
    const jobs = new MemoryJobStore()
    const store = new FakeStore()
    const locks = new FakeLocks()
    const bus = new FakeBus()
    const s = slot()
    const one = setup({ jobs, store, locks, bus, slot: `${s}-one` })
    const two = setup({ jobs, store, locks, bus, slot: `${s}-two` })
    await one.runner.start()
    await two.runner.start()
    await one.runner.enqueueAreaFile(info("a"))
    await until(() => one.work.started.length === 1)
    await two.runner.enqueueAreaFile(info("b"))
    await until(() => one.runner.jobs.some((j) => j.id === "b"), "the ask to arrive")
    one.work.ends.get("a")!.resolve()
    await until(() => one.work.started.length === 2)
    expect(one.work.started).toEqual(["a", "b"])
    expect(two.work.started).toEqual([])
  })

  it("without Web Locks, behaves as the only window", async () => {
    const { runner, work } = setup()
    await runner.start()
    expect(runner.holding).toBe(true)
    await runner.enqueueAreaFile(info("a"))
    await until(() => work.started.length === 1)
  })
})
