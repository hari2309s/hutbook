import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { newJob, next, type MapJob } from "./machine.js"
import { dropJob, jobActions, jobOf, jobsOf, loadJobs, percentOf, putJob, setJobActions, setProgress, subscribeJobs, subscribeSummary, summaryOf, useJobsSummary, useMapJob, useMapJobs } from "./state.js"

const AT = "2026-12-24T10:00:00.000Z"
let n = 0
/** A slot of its own per test, so tests don't share jobs. */
const slot = () => `test-${n++}`

function job(id: string, fields: Partial<MapJob> = {}): MapJob {
  return { ...newJob({ id, kind: "trip", name: `Trip ${id}`, tripId: `t-${id}` }, `2026-12-24T09:00:0${id.charCodeAt(0) % 10}.000Z`), ...fields }
}

describe("map download state", () => {
  it("tells the frame only when a state changes or the whole percent moves", () => {
    const s = slot()
    putJob(s, job("a", { state: "running" }))
    setProgress(s, "a", { stored: 0, bytes: 0, done: 0, total: 6000 })
    let everyPart = 0
    let summaries = 0
    subscribeJobs(s, () => everyPart++)
    subscribeSummary(s, () => summaries++)

    const first = summaryOf(s)
    // 6,000 parts: 59 of them stay under 1 %.
    for (let done = 1; done < 60; done++) setProgress(s, "a", { stored: done * 30_000, bytes: 0, done, total: 6000 })
    expect(everyPart).toBe(59)
    expect(summaries).toBe(0)
    expect(summaryOf(s)).toBe(first)

    setProgress(s, "a", { stored: 1_800_000, bytes: 0, done: 60, total: 6000 })
    expect(summaries).toBe(1)
    expect(summaryOf(s).percent).toBe(1)
    // The counts shown are those at the new percent: true, never ahead.
    expect(summaryOf(s).current?.progress?.done).toBe(60)

    const atOne = summaryOf(s)
    setProgress(s, "a", { stored: 1_830_000, bytes: 0, done: 61, total: 6000 })
    expect(summaryOf(s)).toBe(atOne)

    putJob(s, next(jobOf(s, "a")!, { type: "pause" })!)
    expect(summaries).toBe(2)
    expect(summaryOf(s).current?.state).toBe("paused")
    // Progress is kept across a change of state.
    expect(summaryOf(s).current?.progress?.done).toBe(61)
  })

  it("follows the running job first, then the next one waiting", () => {
    const s = slot()
    loadJobs(s, [job("c"), job("a", { state: "paused", want: "pause" }), job("b", { state: "running" })])
    expect(summaryOf(s).current?.id).toBe("b")
    expect(summaryOf(s).next?.id).toBe("c")
    expect(jobsOf(s).map((j) => j.id)).toEqual(["a", "b", "c"])

    dropJob(s, "b")
    expect(summaryOf(s).current?.id).toBe("a")
    expect(summaryOf(s).next?.id).toBe("c")
  })

  it("lists endings not yet seen, oldest first", () => {
    const s = slot()
    loadJobs(s, [
      job("a", { state: "done", endedAt: "2026-12-24T11:00:00.000Z" }),
      job("b", { state: "failed", endedAt: "2026-12-24T10:30:00.000Z", words: "The server can’t be reached." }),
      job("c", { state: "full", endedAt: "2026-12-24T10:00:00.000Z", seen: true }),
    ])
    expect(summaryOf(s).endings.map((j) => j.id)).toEqual(["b", "a"])
    expect(summaryOf(s).current).toBeUndefined()
  })

  it("keeps each device slot apart", () => {
    const a = slot()
    const b = slot()
    putJob(a, job("x", { state: "running" }))
    expect(jobsOf(b)).toEqual([])
    expect(summaryOf(b).current).toBeUndefined()
    setProgress(b, "x", { stored: 1, bytes: 2 })
    expect(jobOf(b, "x")).toBeUndefined()
  })

  it("does nothing with a tap until the runner answers taps", () => {
    const s = slot()
    expect(() => jobActions(s).seen("a")).not.toThrow()
    const seen: string[] = []
    const stop = setJobActions(s, { seen: (id) => seen.push(id), carryOn() {} })
    jobActions(s).seen("a")
    stop()
    jobActions(s).seen("b")
    expect(seen).toEqual(["a"])
  })

  it("works out percent from parts, else bytes", () => {
    expect(percentOf(undefined)).toBeUndefined()
    expect(percentOf({ stored: 0, bytes: 0 })).toBeUndefined()
    expect(percentOf({ stored: 136e6, bytes: 340e6 })).toBe(40)
    expect(percentOf({ stored: 5, bytes: 0, done: 5999, total: 6000 })).toBe(99)
    expect(percentOf({ stored: 5, bytes: 0, done: 6000, total: 6000 })).toBe(100)
  })

  it("gives screens and the frame what they read", () => {
    const s = slot()
    putJob(s, job("a", { state: "running" }))
    setProgress(s, "a", { stored: 0, bytes: 0, done: 3000, total: 6000 })
    function Show() {
      const one = useMapJob(s, "a")
      const all = useMapJobs(s)
      const summary = useJobsSummary(s)
      return createElement("p", null, `${one?.progress?.done} ${all.length} ${summary.percent}`)
    }
    expect(renderToStaticMarkup(createElement(Show))).toBe("<p>3000 1 50</p>")
  })
})
