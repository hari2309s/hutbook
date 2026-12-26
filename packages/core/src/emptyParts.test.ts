import * as A from "@automerge/automerge"
import { describe, expect, it } from "vitest"
import { addBookPage, setHutDetail } from "./hut.js"
import { addCost } from "./money.js"
import { addPackItem } from "./packing.js"
import { addEmptyParts, addPlanItem, emptyPartsMissing, newPlan, setMemory, setPick, setPlanDates, type PlanDoc } from "./plan.js"

// D55: maps that phones add entries to are made empty up front, so entries
// two phones add while apart are both kept when they sync.

const plan = () => newPlan({ name: "Kungsleden", dates: { start: "2027-07-01", end: "2027-07-03" }, kinds: ["remote"], by: "a", byName: "Ana" })
const cost = (id: string, by: string) => addCost({ id, what: "Bread", cents: 500, currency: "EUR", paidBy: by, split: [by], by, addedAt: `t-${id}` })
const stay = addPlanItem({ id: "hut", kind: "stay", text: "Alesjaure", day: "2027-07-01", by: "a", at: "t0" })

/** Both phones start from `base`, change it apart, then sync. */
function apart(base: A.Doc<PlanDoc>, one: (d: PlanDoc) => void, two: (d: PlanDoc) => void): PlanDoc {
  return A.merge(A.change(A.clone(base), one), A.change(A.clone(base), two))
}

describe("first entries added on two phones while apart", () => {
  it("keeps both phones' first costs, packing and day lines on a new trip", () => {
    const merged = apart(
      A.from<PlanDoc>(plan()),
      (d) => {
        cost("x", "a")(d)
        addPackItem({ id: "p1", text: "Map", who: "a", by: "a", at: "t1" })(d)
        setMemory("2027-07-02", "a", "Reindeer at the hut", "t1")(d)
      },
      (d) => {
        cost("y", "b")(d)
        addPackItem({ id: "p2", text: "Stove", who: "b", by: "b", at: "t2" })(d)
        setMemory("2027-07-02", "b", "Snow on the pass", "t2")(d)
      },
    )
    expect(Object.keys(merged.costs!).sort()).toEqual(["x", "y"])
    expect(Object.keys(merged.packing!).sort()).toEqual(["p1", "p2"])
    expect(Object.keys(merged.memories!["2027-07-02"]!).sort()).toEqual(["a", "b"])
  })

  it("keeps both phones' first hut details, hut book pages and picks for a new stay", () => {
    const base = A.change(A.from<PlanDoc>(plan()), stay)
    const merged = apart(
      base,
      (d) => {
        setHutDetail("hut", "water", { text: "Stream", by: "a", at: "t1" })(d)
        addBookPage("hut", "pa", { text: "Warm stove", by: "a", at: "t1", day: "2027-07-01" })(d)
        setPick("hut", "a", "o1")(d)
      },
      (d) => {
        setHutDetail("hut", "sleeps", { text: "30", by: "b", at: "t2" })(d)
        addBookPage("hut", "pb", { text: "Lost a glove", by: "b", at: "t2", day: "2027-07-01" })(d)
        setPick("hut", "b", "o1")(d)
      },
    )
    expect(Object.keys(merged.huts!.hut!).sort()).toEqual(["sleeps", "water"])
    expect(Object.keys(merged.hutBook!.hut!).sort()).toEqual(["pa", "pb"])
    expect(Object.keys(merged.items.hut!.picks!).sort()).toEqual(["a", "b"])
  })

  it("keeps both phones' lines on a day added by changing the dates", () => {
    const base = A.change(A.from<PlanDoc>(plan()), setPlanDates({ start: "2027-07-01", end: "2027-07-04" }))
    const merged = apart(
      base,
      (d) => setMemory("2027-07-04", "a", "Abisko", "t1")(d),
      (d) => setMemory("2027-07-04", "b", "Train home", "t2")(d),
    )
    expect(Object.keys(merged.memories!["2027-07-04"]!).sort()).toEqual(["a", "b"])
  })

  it("fills in a trip made before this once, then keeps both phones' first costs", () => {
    // A trip as an older version made it: no maps until first used.
    const old = plan() as Partial<PlanDoc>
    for (const k of ["emergency", "costs", "packing", "companions", "memories", "drives", "huts", "hutBook", "removed", "guests"] as const) delete old[k]
    const base = A.from<PlanDoc>(old as PlanDoc)
    expect(emptyPartsMissing(base)).toBe(true)
    const filled = A.change(base, addEmptyParts)
    expect(emptyPartsMissing(filled)).toBe(false)
    const merged = apart(filled, cost("x", "a"), cost("y", "b"))
    expect(Object.keys(merged.costs!).sort()).toEqual(["x", "y"])
  })

  it("never changes what is already there", () => {
    const p = plan()
    stay(p)
    cost("x", "a")(p)
    setHutDetail("hut", "water", { text: "Stream", by: "a", at: "t1" })(p)
    const before = JSON.stringify(p)
    addEmptyParts(p)
    expect(JSON.stringify(p)).toBe(before)
  })
})
