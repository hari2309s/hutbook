import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  activeJob,
  classify,
  enqueue,
  isActive,
  isEnded,
  newJob,
  next,
  nextToStart,
  reconcile,
  step,
  type JobEvent,
  type JobKind,
  type JobState,
  type MapJob,
} from "./machine.js"

// The promises a download queue has to keep, over random sequences of taps,
// stops, errors, app events and finishes, applied to a few jobs at once.

const AT = "2026-12-24T10:00:00.000Z"
const IDS = ["a", "b", "c"] as const

const event: fc.Arbitrary<JobEvent> = fc.oneof(
  fc.constant<JobEvent>({ type: "start" }),
  fc.constant<JobEvent>({ type: "prepared" }),
  fc.constant<JobEvent>({ type: "fetched", at: AT }),
  fc.nat({ max: 3 }).map<JobEvent>((bad) => ({ type: "checked", bad, at: AT })),
  fc.constantFrom("hidden", "person", "cancel", "elsewhere").map<JobEvent>((reason) => ({ type: "stopped", reason })),
  fc.record({ cause: fc.constantFrom("quota", "offline", "failed"), retry: fc.boolean() }).map<JobEvent>(({ cause, retry }) => ({ type: "error", cause, retry, words: "The server can’t be reached.", at: AT })),
  fc.constant<JobEvent>({ type: "pause" }),
  fc.constant<JobEvent>({ type: "carryOn" }),
  fc.constant<JobEvent>({ type: "fix" }),
  fc
    .record({
      trigger: fc.constantFrom("open", "visible", "online", "stretch"),
      stretch: fc.boolean(),
      online: fc.boolean(),
      mobileData: fc.boolean(),
      left: fc.option(fc.nat({ max: 400e6 }), { nil: undefined }),
    })
    .map<JobEvent>((r) => ({ type: "auto", ...r })),
  fc.constant<JobEvent>({ type: "elsewhere" }),
  fc.constant<JobEvent>({ type: "lockFree" }),
  fc.constant<JobEvent>({ type: "seen" }),
)

type Command = { kind: "event"; id: string; event: JobEvent } | { kind: "remove"; id: string } | { kind: "enqueue"; id: string; job: JobKind } | { kind: "startNext" }

const command: fc.Arbitrary<Command> = fc.oneof(
  { weight: 12, arbitrary: fc.record({ id: fc.constantFrom(...IDS), event }).map<Command>(({ id, event }) => ({ kind: "event", id, event })) },
  { weight: 4, arbitrary: fc.constant<Command>({ kind: "startNext" }) },
  { weight: 2, arbitrary: fc.record({ id: fc.constantFrom(...IDS), job: fc.constantFrom<JobKind>("trip", "file") }).map<Command>((r) => ({ kind: "enqueue", ...r })) },
  { weight: 1, arbitrary: fc.constantFrom(...IDS).map<Command>((id) => ({ kind: "remove", id })) },
)

function fresh(id: string, kind: JobKind, n: number): MapJob {
  return newJob({ id, kind, name: `Trip ${id}`, ...(kind === "trip" ? { tripId: `t-${id}` } : {}) }, `2026-12-24T09:00:0${n % 10}.000Z`)
}

type Transition = { before: MapJob; event: JobEvent; after: MapJob | null }

/** Runs commands through the queue, returning every change of a single job. */
function run(commands: Command[], check: (jobs: MapJob[]) => void): Transition[] {
  let jobs: MapJob[] = []
  const transitions: Transition[] = []
  const apply = (id: string, e: JobEvent) => {
    const before = jobs.find((j) => j.id === id)
    jobs = step(jobs, id, e)
    if (before) transitions.push({ before, event: e, after: jobs.find((j) => j.id === id) ?? null })
  }
  commands.forEach((c, n) => {
    if (c.kind === "event") apply(c.id, c.event)
    else if (c.kind === "remove") apply(c.id, { type: "remove" })
    else if (c.kind === "enqueue") jobs = enqueue(jobs, fresh(c.id, c.job, n))
    else {
      const job = nextToStart(jobs)
      if (job) apply(job.id, { type: "start" })
    }
    check(jobs)
  })
  return transitions
}

const commands = fc.array(command, { minLength: 1, maxLength: 80 })

describe("map download jobs", () => {
  it("run one at a time", () => {
    fc.assert(
      fc.property(commands, (cs) => {
        run(cs, (jobs) => {
          expect(jobs.filter((j) => isActive(j.state)).length).toBeLessThanOrEqual(1)
          expect(new Set(jobs.map((j) => j.id)).size).toBe(jobs.length)
        })
      }),
      { numRuns: 400 },
    )
  })

  it("never call a stop the app or the person made a failure", () => {
    fc.assert(
      fc.property(commands, (cs) => {
        for (const { before, event, after } of run(cs, () => {})) {
          if (event.type !== "stopped" || event.reason === "cancel") continue
          // A stop arriving after the job already failed leaves it as it was.
          if (before.state !== "failed") expect(after?.state).not.toBe("failed")
          if (isActive(before.state)) expect(after?.state).toBe(event.reason === "person" ? "paused" : "held")
        }
      }),
      { numRuns: 400 },
    )
  })

  it("leave a failed map failed when a stop arrives late (found by CI, seed 1820116738)", () => {
    let jobs = enqueue([], fresh("b", "trip", 0))
    jobs = step(jobs, "b", { type: "start" })
    jobs = step(jobs, "b", { type: "error", cause: "failed", retry: false, words: "The server can’t be reached.", at: AT })
    expect(step(jobs, "b", { type: "stopped", reason: "hidden" }).find((j) => j.id === "b")?.state).toBe("failed")
  })

  it("sort a stop by why it was stopped before looking at the error", () => {
    fc.assert(
      fc.property(
        fc.record({
          aborted: fc.option(fc.constantFrom("hidden", "person", "elsewhere"), { nil: undefined }),
          hiddenDuring: fc.boolean(),
          errorName: fc.option(fc.constantFrom("QuotaExceededError", "TypeError", "Error", "AbortError"), { nil: undefined }),
          network: fc.boolean(),
          online: fc.boolean(),
          lasting: fc.boolean(),
        }),
        (facts) => {
          const e = classify(facts, AT)
          if (facts.aborted || facts.hiddenDuring) {
            expect(e).toEqual({ type: "stopped", reason: facts.aborted ?? "hidden" })
          } else {
            expect(e.type).toBe("error")
            // "Carries on when you're back online" only when the phone says it is offline.
            if (e.type === "error" && e.cause === "offline") expect(facts.online).toBe(false)
          }
        },
      ),
    )
  })

  it("keep an ending until a tap, or one more try when the app comes back", () => {
    fc.assert(
      fc.property(commands, (cs) => {
        for (const { before, event, after } of run(cs, () => {})) {
          if (!isEnded(before.state) || after === null || isEnded(after.state)) continue
          const allowed =
            event.type === "carryOn" ||
            (event.type === "fix" && before.state === "damaged") ||
            (event.type === "auto" && before.state === "failed" && before.retry === true)
          expect(allowed, `${before.state} left by ${event.type}`).toBe(true)
        }
      }),
      { numRuns: 400 },
    )
  })

  it("keep a finished map finished", () => {
    fc.assert(
      fc.property(commands, (cs) => {
        for (const { before, after } of run(cs, () => {})) if (before.state === "done") expect(after === null || after.state === "done").toBe(true)
      }),
      { numRuns: 300 },
    )
  })

  it("call a trip map done only after its check passed", () => {
    fc.assert(
      fc.property(commands, (cs) => {
        for (const { before, event, after } of run(cs, () => {})) {
          if (after?.state !== "done" || before.state === "done") continue
          if (before.kind === "trip") {
            expect(before.state).toBe("checking")
            expect(event).toMatchObject({ type: "checked", bad: 0 })
          } else {
            expect(event.type).toBe("fetched")
          }
          expect(after.seen).toBe(false)
        }
      }),
      { numRuns: 400 },
    )
  })

  it("never start a paused map, or one held for mobile data, without a tap", () => {
    fc.assert(
      fc.property(commands, (cs) => {
        for (const { before, event, after } of run(cs, () => {})) {
          const waitsForTap = before.state === "paused" || (before.state === "held" && before.reason === "data")
          if (!waitsForTap || after === null) continue
          if (after.state !== before.state || after.reason !== before.reason) expect(["carryOn", "pause"]).toContain(event.type)
        }
      }),
      { numRuns: 400 },
    )
  })

  it("forget a removed map: nothing brings it back but asking again", () => {
    fc.assert(
      fc.property(commands, (cs) => {
        let jobs: MapJob[] = []
        const gone = new Set<string>()
        cs.forEach((c, n) => {
          if (c.kind === "enqueue") {
            jobs = enqueue(jobs, fresh(c.id, c.job, n))
            gone.delete(c.id)
          } else if (c.kind === "remove") {
            jobs = step(jobs, c.id, { type: "remove" })
            gone.add(c.id)
          } else if (c.kind === "event") {
            jobs = step(jobs, c.id, c.event)
            if (c.event.type === "stopped" && c.event.reason === "cancel") gone.add(c.id)
          } else {
            const job = nextToStart(jobs)
            if (job) jobs = step(jobs, job.id, { type: "start" })
          }
          for (const id of gone) expect(jobs.some((j) => j.id === id)).toBe(false)
        })
      }),
      { numRuns: 300 },
    )
  })

  it("open with nothing running, and drop endings already seen", () => {
    const state = fc.constantFrom<JobState>("queued", "preparing", "running", "checking", "paused", "held", "offline", "failed", "full", "damaged", "done")
    fc.assert(
      fc.property(
        state,
        fc.constantFrom<JobKind>("trip", "file"),
        fc.boolean(),
        fc.option(fc.record({ complete: fc.boolean(), usable: fc.boolean(), bad: fc.option(fc.nat({ max: 5 }), { nil: undefined }) }), { nil: undefined }),
        (s, kind, seen, area) => {
          const job: MapJob = { ...fresh("a", kind, 0), state: s, seen, ...(s === "held" ? { reason: "elsewhere" as const } : {}) }
          const after = reconcile(job, area && { ...area, usable: area.complete && area.usable }, AT)
          if (isEnded(s) && seen) expect(after).toBeNull()
          if (after) expect(isActive(after.state)).toBe(false)
          if (!area && kind === "trip") expect(after).toBeNull()
          if (area?.complete && area.usable && after) expect(after.state).toBe("done")
        },
      ),
    )
  })

  it("start the first asked when nothing runs", () => {
    let jobs = [fresh("b", "file", 2), fresh("a", "trip", 1), fresh("c", "trip", 3)]
    expect(nextToStart(jobs)?.id).toBe("a")
    jobs = step(jobs, "a", { type: "start" })
    expect(activeJob(jobs)?.id).toBe("a")
    expect(nextToStart(jobs)).toBeUndefined()
    // Starting another while one runs is refused.
    expect(step(jobs, "b", { type: "start" }).find((j) => j.id === "b")?.state).toBe("queued")
  })

  it("carry on by itself only when it can honestly say so", () => {
    const held: MapJob = { ...fresh("a", "file", 0), state: "held", reason: "hidden" }
    const auto = { type: "auto", trigger: "visible", stretch: false, online: true, mobileData: false } as const
    expect(next(held, auto)?.state).toBe("queued")
    expect(next(held, { ...auto, stretch: true })).toMatchObject({ state: "held", reason: "stretch" })
    expect(next(held, { ...auto, online: false })?.state).toBe("offline")
    expect(next(held, { ...auto, mobileData: true, left: 150e6 })).toMatchObject({ state: "held", reason: "data" })
    expect(next(held, { ...auto, mobileData: true, left: 50e6 })?.state).toBe("queued")
    // Size unknown on mobile data: ask, rather than spend someone's data.
    expect(next(held, { ...auto, mobileData: true })).toMatchObject({ state: "held", reason: "data" })
    // Another window's download is left to that window.
    expect(next({ ...held, reason: "elsewhere" }, auto)).toMatchObject({ state: "held", reason: "elsewhere" })
  })
})
