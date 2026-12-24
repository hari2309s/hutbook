import * as A from "@automerge/automerge"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import { addCost, balances, correctCost, costLines, countedCosts, reverseCost, totalSpent, type Cost } from "./money.js"
import { newPlan, type PlanChange, type PlanDoc } from "./plan.js"
import { checkPlanShape } from "./planShape.js"

// Three simulated phones keep a trip's money while offline: they add costs,
// correct them and take them out, then sync in random order. Once everyone
// has synced with everyone, all three show the same money, balances add up
// to nothing, and every cost counts at most once, however many phones
// corrected it while apart.

const DEVICES = 3
const PEOPLE = ["d0", "d1", "d2"]

type Op =
  | { kind: "add"; device: number; cents: number; split: number }
  | { kind: "correct"; device: number; pick: number; cents: number }
  | { kind: "takeOut"; device: number; pick: number }
  | { kind: "sync"; from: number; to: number }

const device = fc.integer({ min: 0, max: DEVICES - 1 })
const pick = fc.nat({ max: 50 })
const cents = fc.integer({ min: 1, max: 100_000 })
// A bit mask over PEOPLE, never empty.
const split = fc.integer({ min: 1, max: 7 })

const op: fc.Arbitrary<Op> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("add" as const), device, cents, split }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("correct" as const), device, pick, cents }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("takeOut" as const), device, pick }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("sync" as const), from: device, to: device }) },
)

function run(ops: Op[]) {
  const bytes = A.save(A.from<PlanDoc>(newPlan({ name: "Lofoten", dates: null, kinds: [], by: "d0", byName: "Ana" })))
  const docs = Array.from({ length: DEVICES }, () => A.load<PlanDoc>(bytes))
  let counter = 0
  const id = (i: number) => `c${String(counter++).padStart(4, "0")}-d${i}`
  const apply = (i: number, fn: PlanChange) => {
    docs[i] = A.change(docs[i]!, fn)
  }

  for (const o of ops) {
    if (o.kind === "sync") {
      if (o.from !== o.to) docs[o.to] = A.merge(docs[o.to]!, docs[o.from]!)
      continue
    }
    const by = PEOPLE[o.device]!
    const at = `t${String(counter).padStart(4, "0")}`
    if (o.kind === "add") {
      const people = PEOPLE.filter((_, n) => o.split & (1 << n))
      apply(o.device, addCost({ id: id(o.device), what: "x", cents: o.cents, currency: "EUR", paidBy: by, split: people, by, addedAt: at }))
      continue
    }
    // Pick among the lines this phone can see, as the screen offers them.
    const lines = costLines(docs[o.device]!).filter((c) => !c.reverses)
    const target = lines[o.pick % Math.max(lines.length, 1)]
    if (!target) continue
    if (o.kind === "takeOut") apply(o.device, reverseCost(target.id, { id: id(o.device), by, at }))
    else {
      const before = Object.keys(docs[o.device]!.costs ?? {}).length
      const cost = { id: id(o.device), what: "y", cents: o.cents, currency: "EUR", paidBy: target.paidBy, split: target.split, by, addedAt: at }
      apply(o.device, correctCost(target.id, cost, { id: id(o.device), by, at }))
      // A correction adds both lines or neither.
      expect([0, 2]).toContain(Object.keys(docs[o.device]!.costs ?? {}).length - before)
    }
  }

  for (let round = 0; round < 2; round++) {
    for (let to = 0; to < DEVICES; to++) {
      for (let from = 0; from < DEVICES; from++) {
        if (from !== to) docs[to] = A.merge(docs[to]!, docs[from]!)
      }
    }
  }
  return docs
}

/** The first cost each line descends from, through corrections. */
function rootOf(costs: Record<string, Cost>, c: Cost): string {
  let at = c
  for (let n = 0; n < 1000; n++) {
    const parent = at.reverses ? costs[at.reverses] : at.corrects ? costs[costs[at.corrects]?.reverses ?? ""] : undefined
    if (!parent) return at.id
    at = parent
  }
  throw new Error("loop")
}

describe("three phones keeping a trip's money offline", () => {
  it("agree, balance, and count each cost at most once", () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 60 }), (ops) => {
        const [first, ...rest] = run(ops)
        for (const doc of rest) {
          expect(A.toJS(doc)).toEqual(A.toJS(first!))
          expect(countedCosts(doc)).toEqual(countedCosts(first!))
        }
        const doc = first!
        // Every plan the app makes passes the check trips get when they arrive.
        expect(checkPlanShape(doc)).toBe(true)
        const costs = (doc.costs ?? {}) as Record<string, Cost>

        // Balances are money moved around the group: they add up to nothing.
        expect([...balances(doc).values()].reduce((s, n) => s + n, 0)).toBe(0)

        // Within each cost and its corrections, at most one version stands,
        // and what counts adds up to exactly that version, or to nothing.
        const counted = countedCosts(doc)
        const byRoot = new Map<string, Cost[]>()
        for (const c of counted) byRoot.set(rootOf(costs, c), [...(byRoot.get(rootOf(costs, c)) ?? []), c])
        let total = 0
        for (const group of byRoot.values()) {
          const reversed = new Set(group.filter((c) => c.reverses).map((c) => c.reverses))
          const standing = group.filter((c) => !c.reverses && !reversed.has(c.id))
          expect(standing.length).toBeLessThanOrEqual(1)
          const sum = group.reduce((s, c) => s + c.cents, 0)
          expect(sum).toBe(standing[0]?.cents ?? 0)
          total += sum
        }
        expect(totalSpent(doc)).toBe(total)
      }),
      { numRuns: 300 },
    )
  }, 30_000) // About 2 s alone; slower on a busy machine.

  it("count one correction, not both, when two phones correct the same cost apart", () => {
    const base = A.change(A.from<PlanDoc>(newPlan({ name: "Lofoten", dates: null, kinds: [], by: "d0", byName: "Ana" })), addCost({ id: "c0", what: "Hut", cents: 9000, currency: "EUR", paidBy: "d0", split: ["d0", "d1"], by: "d0", addedAt: "t0" }))
    const fix = (who: string, cents: number) =>
      A.change(A.clone(base), correctCost("c0", { id: `n-${who}`, what: "Hut", cents, currency: "EUR", paidBy: "d0", split: ["d0", "d1"], by: who, addedAt: "t1" }, { id: `r-${who}`, by: who, at: "t1" }))
    const merged = A.merge(fix("d0", 8000), fix("d1", 7000))
    expect(totalSpent(merged)).toBe(8000)
  })

  it("add nothing when correcting a cost that was already taken out", () => {
    let doc = A.change(A.from<PlanDoc>(newPlan({ name: "Lofoten", dates: null, kinds: [], by: "d0", byName: "Ana" })), addCost({ id: "c0", what: "Hut", cents: 9000, currency: "EUR", paidBy: "d0", split: ["d0"], by: "d0", addedAt: "t0" }))
    doc = A.change(doc, reverseCost("c0", { id: "r0", by: "d0", at: "t1" }))
    doc = A.change(doc, correctCost("c0", { id: "n1", what: "Hut", cents: 8000, currency: "EUR", paidBy: "d0", split: ["d0"], by: "d0", addedAt: "t2" }, { id: "r1", by: "d0", at: "t2" }))
    expect(doc.costs?.n1).toBeUndefined()
    expect(totalSpent(doc)).toBe(0)
  })
})
