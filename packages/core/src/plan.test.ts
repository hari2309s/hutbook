import * as A from "@automerge/automerge"
import { describe, expect, it } from "vitest"
import {
  activeKinds,
  addPlanItem,
  archivedPlanItems,
  isDateString,
  itemsOn,
  itemsOutsideDates,
  moveToSlot,
  newPlan,
  setDayTitle,
  setItemArchived,
  setItemText,
  setItemTime,
  setPlanDates,
  setTripKind,
  tripDays,
  type PlanDoc,
} from "./plan.js"

const WED = "2027-09-08"
const THU = "2027-09-09"

function plan(dates: { start: string; end: string } | null = { start: WED, end: "2027-09-10" }) {
  return A.from<PlanDoc>(newPlan({ name: "Ljubljana to Trieste", dates, kinds: ["train"], by: "me", byName: "Ana" }))
}

const add = (id: string, day: string | null, text = id) =>
  addPlanItem({ id, kind: "note", text, day, by: "me", at: "2027-01-01T10:00:00Z" })

function twoPhones(build: (d: PlanDoc) => PlanDoc) {
  const bytes = A.save(build(plan()))
  return [A.load<PlanDoc>(bytes), A.load<PlanDoc>(bytes)] as const
}

const texts = (doc: PlanDoc, day: string | null) => itemsOn(doc, day).map((i) => i.text)

describe("a new plan", () => {
  it("starts with its name, dates, kinds and creator", () => {
    const doc = plan()
    expect(doc.schemaVersion).toBe(1)
    expect(tripDays(doc)).toEqual([WED, THU, "2027-09-10"])
    expect(activeKinds(doc)).toEqual(["train"])
    expect(doc.members).toEqual({ me: { name: "Ana" } })
  })

  it("can have no dates yet", () => {
    expect(tripDays(plan(null))).toEqual([])
  })

  it("refuses impossible dates", () => {
    expect(() => plan({ start: "2027-09-10", end: WED })).toThrow(RangeError)
    expect(() => plan({ start: "2027-02-30", end: "2027-03-01" })).toThrow(RangeError)
    expect(() => plan({ start: "2027-01-01", end: "2028-12-31" })).toThrow(RangeError)
  })

  it("counts days across month ends and clock changes", () => {
    expect(tripDays(plan({ start: "2027-10-30", end: "2027-11-01" }))).toEqual(["2027-10-30", "2027-10-31", "2027-11-01"])
    expect(isDateString("2028-02-29")).toBe(true)
    expect(isDateString("2027-02-29")).toBe(false)
  })
})

describe("items", () => {
  it("are added at the end of their day, and keep the text as typed", () => {
    let doc = plan()
    doc = A.change(doc, add("a", WED, "  Train 10:28 "))
    doc = A.change(doc, add("b", WED))
    doc = A.change(doc, add("c", null))
    expect(texts(doc, WED)).toEqual(["  Train 10:28 ", "b"])
    expect(texts(doc, null)).toEqual(["c"])
  })

  it("move between days with day and place as one value", () => {
    let doc = plan()
    for (const id of ["a", "b", "c"]) doc = A.change(doc, add(id, WED))
    doc = A.change(doc, moveToSlot("c", THU, 0))
    doc = A.change(doc, moveToSlot("a", WED, 1))
    expect(texts(doc, WED)).toEqual(["b", "a"])
    expect(texts(doc, THU)).toEqual(["c"])
  })

  it("moved by two people at once: appears once, where one of them put it", () => {
    let [a, b] = twoPhones((d) => A.change(A.change(d, add("x", WED)), add("y", WED)))
    a = A.change(a, moveToSlot("x", THU, 0))
    b = A.change(b, moveToSlot("x", null, 0))
    const ab = A.merge(A.clone(a), b)
    const ba = A.merge(A.clone(b), a)
    expect(A.toJS(ab)).toEqual(A.toJS(ba))
    const where = [WED, THU, null].filter((day) => texts(ab, day).includes("x"))
    expect(where).toHaveLength(1)
    expect([THU, null]).toContain(where[0])
  })

  it("archived while someone edits it: stays archived, with the edit", () => {
    let [a, b] = twoPhones((d) => A.change(d, add("x", WED)))
    a = A.change(a, setItemArchived("x", true))
    b = A.change(b, setItemText("x", "Dinner at Gostilna"))
    const merged = A.merge(a, b)
    expect(itemsOn(merged, WED)).toEqual([])
    expect(archivedPlanItems(merged)).toMatchObject([{ id: "x", text: "Dinner at Gostilna", archived: true }])
  })

  it("come back from the archive to where they were", () => {
    let doc = A.change(plan(), add("x", THU))
    doc = A.change(doc, setItemArchived("x", true))
    doc = A.change(doc, setItemArchived("x", false))
    expect(texts(doc, THU)).toEqual(["x"])
  })

  it("keep a planned time with its time zone, and can drop it", () => {
    let doc = A.change(plan(), add("x", WED))
    doc = A.change(doc, setItemTime("x", { local: "10:28", tz: "Europe/Ljubljana" }))
    expect(doc.items.x!.time).toEqual({ local: "10:28", tz: "Europe/Ljubljana" })
    doc = A.change(doc, setItemTime("x", null))
    expect(doc.items.x!.time).toBeUndefined()
  })

  it("ignore changes to an item that isn't there", () => {
    const doc = plan()
    const after = A.change(doc, (d) => {
      setItemText("missing", "x")(d)
      moveToSlot("missing", WED, 0)(d)
      setItemArchived("missing", true)(d)
    })
    expect(A.getHeads(after)).toEqual(A.getHeads(doc))
  })
})

describe("changing the dates", () => {
  it("keeps items on days that drop out, and shows them apart", () => {
    let doc = A.change(plan(), add("x", "2027-09-10"))
    doc = A.change(doc, setPlanDates({ start: WED, end: THU }))
    expect(tripDays(doc)).toEqual([WED, THU])
    expect(itemsOutsideDates(doc).map((i) => i.id)).toEqual(["x"])
    doc = A.change(doc, setPlanDates({ start: WED, end: "2027-09-11" }))
    expect(itemsOutsideDates(doc)).toEqual([])
    expect(texts(doc, "2027-09-10")).toEqual(["x"])
  })

  it("two people changing dates at once: one pair wins, never a mix", () => {
    let [a, b] = twoPhones((d) => d)
    a = A.change(a, setPlanDates({ start: "2027-09-01", end: "2027-09-03" }))
    b = A.change(b, setPlanDates({ start: "2027-09-20", end: "2027-09-25" }))
    const merged = A.merge(a, b)
    expect([a.dates, b.dates]).toContainEqual(merged.dates)
  })
})

describe("trip kinds and day titles", () => {
  it("switch kinds on and off independently", () => {
    let [a, b] = twoPhones((d) => d)
    a = A.change(a, setTripKind("family", true))
    b = A.change(b, setTripKind("train", false))
    expect(activeKinds(A.merge(a, b))).toEqual(["family"])
  })

  it("set and clear a day's title", () => {
    let doc = A.change(plan(), setDayTitle(WED, "Ljubljana to Trieste"))
    expect(doc.dayTitles).toEqual({ [WED]: "Ljubljana to Trieste" })
    doc = A.change(doc, setDayTitle(WED, ""))
    expect(doc.dayTitles).toEqual({})
  })
})
