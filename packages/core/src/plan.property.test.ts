import * as A from "@automerge/automerge"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  addPlanItem,
  archivedPlanItems,
  itemsOn,
  itemsOutsideDates,
  moveToSlot,
  newPlan,
  setDayTitle,
  setItemArchived,
  setItemText,
  setItemTime,
  setPlanDates,
  tripDays,
  type PlanChange,
  type PlanDoc,
} from "./plan.js"
import { checkPlanShape } from "./planShape.js"

// Three simulated phones edit one trip while offline, then sync in random
// order. Once everyone has synced with everyone, all three hold the same plan,
// and every item ever added is in exactly one place: on a day, off the days,
// on a day outside the trip's dates, or archived.

const DEVICES = 3
const DAYS = ["2027-09-06", "2027-09-07", "2027-09-08", "2027-09-09", "2027-09-10", "2027-09-11", "2027-09-12"]
const RANGES = [
  { start: "2027-09-06", end: "2027-09-08" },
  { start: "2027-09-07", end: "2027-09-10" },
  { start: "2027-09-09", end: "2027-09-12" },
  null,
]

type Op =
  | { kind: "add"; device: number; text: string; day: number }
  | { kind: "text"; device: number; pick: number; text: string }
  | { kind: "move"; device: number; pick: number; day: number; to: number }
  | { kind: "archive"; device: number; pick: number; archived: boolean }
  | { kind: "time"; device: number; pick: number; local: string | null }
  | { kind: "dates"; device: number; range: number }
  | { kind: "title"; device: number; day: number; text: string }
  | { kind: "sync"; from: number; to: number }

const device = fc.integer({ min: 0, max: DEVICES - 1 })
const pick = fc.nat({ max: 50 })
// Index DAYS.length means "not on a day".
const day = fc.integer({ min: 0, max: DAYS.length })
const text = fc.string({ minLength: 0, maxLength: 10 })

const op: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("add" as const), device, text, day }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("text" as const), device, pick, text }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("move" as const), device, pick, day, to: pick }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("archive" as const), device, pick, archived: fc.boolean() }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("time" as const),
      device,
      pick,
      local: fc.option(fc.constantFrom("08:10", "12:00", "19:30")),
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("dates" as const), device, range: fc.nat({ max: RANGES.length - 1 }) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("title" as const), device, day: fc.nat({ max: DAYS.length - 1 }), text }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("sync" as const), from: device, to: device }) },
)

const dayAt = (i: number) => DAYS[i] ?? null

function placed(doc: PlanDoc) {
  return [
    ...tripDays(doc).flatMap((d) => itemsOn(doc, d)),
    ...itemsOn(doc, null),
    ...itemsOutsideDates(doc),
    ...archivedPlanItems(doc),
  ]
}

function run(ops: Op[]) {
  const created = A.from<PlanDoc>(
    newPlan({ name: "Rügen", dates: RANGES[0]!, kinds: ["car"], by: "d0", byName: "Ana" }),
  )
  const bytes = A.save(created)
  const docs = Array.from({ length: DEVICES }, () => A.load<PlanDoc>(bytes))
  const added = new Set<string>()
  let counter = 0
  const apply = (i: number, fn: PlanChange) => {
    docs[i] = A.change(docs[i]!, fn)
  }

  for (const o of ops) {
    if (o.kind === "sync") {
      if (o.from !== o.to) docs[o.to] = A.merge(docs[o.to]!, docs[o.from]!)
      continue
    }
    const doc = docs[o.device]!
    if (o.kind === "add") {
      const id = `d${o.device}-${counter++}`
      added.add(id)
      apply(o.device, addPlanItem({ id, kind: "note", text: o.text, day: dayAt(o.day), by: `d${o.device}`, at: `t${counter}` }))
      continue
    }
    if (o.kind === "dates") {
      apply(o.device, setPlanDates(RANGES[o.range]!))
      continue
    }
    if (o.kind === "title") {
      apply(o.device, setDayTitle(DAYS[o.day]!, o.text))
      continue
    }
    const all = placed(doc)
    const item = all[o.pick % Math.max(all.length, 1)]
    if (!item) continue
    if (o.kind === "text") apply(o.device, setItemText(item.id, o.text))
    if (o.kind === "move") apply(o.device, moveToSlot(item.id, dayAt(o.day), o.to))
    if (o.kind === "archive") apply(o.device, setItemArchived(item.id, o.archived))
    if (o.kind === "time") apply(o.device, setItemTime(item.id, o.local ? { local: o.local, tz: "Europe/Berlin" } : null))
  }

  for (let round = 0; round < 2; round++) {
    for (let to = 0; to < DEVICES; to++) {
      for (let from = 0; from < DEVICES; from++) {
        if (from !== to) docs[to] = A.merge(docs[to]!, docs[from]!)
      }
    }
  }
  return { docs, added }
}

describe("three phones planning one trip offline", () => {
  it("always end up identical, with every item in exactly one place", () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 60 }), (ops) => {
        const { docs, added } = run(ops)
        const [first, ...rest] = docs
        const heads = A.getHeads(first!).sort()
        const view = placed(first!)

        // Every plan the app makes passes the check trips get when they arrive.
        expect(checkPlanShape(first)).toBe(true)
        for (const doc of rest) {
          expect(A.getHeads(doc).sort()).toEqual(heads)
          expect(A.toJS(doc)).toEqual(A.toJS(first!))
          expect(placed(doc)).toEqual(view)
        }

        const ids = view.map((i) => i.id)
        expect(new Set(ids).size).toBe(ids.length)
        expect(new Set(ids)).toEqual(added)

        // Within any one day, order keys are distinct, so order never rests on a tie-break.
        for (const d of [...DAYS, null]) {
          const orders = itemsOn(first!, d).map((i) => i.slot.order)
          expect(new Set(orders).size).toBe(orders.length)
        }
      }),
      { numRuns: 300 },
    )
  })
})
