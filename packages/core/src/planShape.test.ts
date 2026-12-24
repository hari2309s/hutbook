import * as A from "@automerge/automerge"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import { addCost, correctCost, reverseCost } from "./money.js"
import {
  addPlanItem,
  moveToSlot,
  newPlan,
  setDayTitle,
  setItemArchived,
  setItemNote,
  setItemPlace,
  setItemText,
  setItemTime,
  setItemUntil,
  setPlanDates,
  setPlanMemberName,
  setPlanName,
  setPlanWhere,
  type PlanChange,
  type PlanDoc,
} from "./plan.js"
import { checkPlanShape } from "./planShape.js"

// Trips arrive from trip files and by sync from other phones. Every trip the
// app itself can make passes the shape check; a trip with a wrong type in a
// part the screens read never does.

const DEVICES = 3
const DAYS = ["2027-06-01", "2027-06-02", "2027-06-03", "2027-06-04"]
const PLACES = [
  { name: "Ljubljana, Slovenia", lat: 46.05, lon: 14.51, source: "OpenStreetMap" },
  { name: "Null Island", lat: 0, lon: 0, source: "bundled" },
  { name: "Ushuaia", lat: -54.8, lon: -68.3, source: "OpenStreetMap" },
  { name: "Date line", lat: 90, lon: -180, source: "bundled" },
]

type Op =
  | { kind: "add"; device: number; text: string; day: number; place: number | null; time: boolean }
  | { kind: "edit"; device: number; pick: number; what: "text" | "note" | "until" | "place" | "time" | "move" | "archive"; text: string; n: number }
  | { kind: "trip"; device: number; what: "name" | "dates" | "where" | "title" | "member"; text: string; n: number }
  | { kind: "cost"; device: number; what: "add" | "correct" | "takeOut"; pick: number; cents: number }
  | { kind: "sync"; from: number; to: number }

const device = fc.integer({ min: 0, max: DEVICES - 1 })
const text = fc.string({ maxLength: 8 })
const n = fc.nat({ max: 20 })

const op: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("add" as const),
      device,
      text,
      day: fc.nat({ max: DAYS.length }),
      place: fc.option(fc.nat({ max: PLACES.length - 1 })),
      time: fc.boolean(),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("edit" as const),
      device,
      pick: n,
      what: fc.constantFrom("text", "note", "until", "place", "time", "move", "archive"),
      text,
      n,
    }),
  },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("trip" as const), device, what: fc.constantFrom("name", "dates", "where", "title", "member"), text, n }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("cost" as const), device, what: fc.constantFrom("add", "correct", "takeOut"), pick: n, cents: fc.integer({ min: 1, max: 1_000_000 }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("sync" as const), from: device, to: device }) },
)

const dayAt = (i: number) => DAYS[i] ?? null

function change(op: Exclude<Op, { kind: "sync" }>, doc: PlanDoc, id: () => string): PlanChange | undefined {
  const by = `d${op.device}`
  const at = id()
  if (op.kind === "add") {
    return addPlanItem({ id: id(), kind: "note", text: op.text, day: dayAt(op.day), by, at, place: op.place === null ? undefined : PLACES[op.place], time: op.time ? { local: "2027-06-01T09:30", tz: "Europe/Ljubljana" } : undefined })
  }
  if (op.kind === "trip") {
    if (op.what === "name") return setPlanName(op.text)
    if (op.what === "dates") return setPlanDates(op.n % 3 === 0 ? null : { start: DAYS[0]!, end: DAYS[op.n % DAYS.length]! })
    if (op.what === "where") return setPlanWhere(op.n % 3 === 0 ? null : PLACES[op.n % PLACES.length]!)
    if (op.what === "title") return setDayTitle(DAYS[op.n % DAYS.length]!, op.text)
    return setPlanMemberName(by, op.text || "Ana")
  }
  if (op.kind === "cost") {
    if (op.what === "add") return addCost({ id: id(), what: "Dinner", cents: op.cents, currency: "EUR", paidBy: by, split: ["d0", "d1", "d2"].slice(0, 1 + (op.pick % 3)), by, addedAt: at })
    const lines = Object.values(doc.costs ?? {}).filter((c) => !c.reverses)
    const target = lines[op.pick % Math.max(lines.length, 1)]
    if (!target) return undefined
    if (op.what === "takeOut") return reverseCost(target.id, { id: id(), by, at })
    return correctCost(target.id, { id: id(), what: "fixed", cents: op.cents, currency: "EUR", paidBy: target.paidBy, split: target.split, by, addedAt: at }, { id: id(), by, at })
  }
  const items = Object.values(doc.items)
  const item = items[op.pick % Math.max(items.length, 1)]
  if (!item) return undefined
  switch (op.what) {
    case "text":
      return setItemText(item.id, op.text)
    case "note":
      return setItemNote(item.id, op.text)
    case "until":
      return setItemUntil(item.id, op.n % 2 ? null : { local: "2027-06-01T18:00", tz: "Europe/Ljubljana" })
    case "place":
      return setItemPlace(item.id, op.n % 3 === 0 ? null : PLACES[op.n % PLACES.length]!)
    case "time":
      return setItemTime(item.id, op.n % 2 ? null : { local: "2027-06-02T07:00", tz: "Europe/Ljubljana" })
    case "move":
      return moveToSlot(item.id, dayAt(op.n % (DAYS.length + 1)), op.n)
    case "archive":
      return setItemArchived(item.id, op.n % 2 === 0)
  }
}

function run(ops: Op[]): PlanDoc[] {
  const bytes = A.save(A.from<PlanDoc>(newPlan({ name: "Julian Alps", dates: { start: DAYS[0]!, end: DAYS[2]! }, kinds: ["remote"], by: "d0", byName: "Ana", where: PLACES[0] })))
  const docs = Array.from({ length: DEVICES }, () => A.load<PlanDoc>(bytes))
  let counter = 0
  const id = () => `x${String(counter++).padStart(4, "0")}`
  for (const o of ops) {
    if (o.kind === "sync") {
      if (o.from !== o.to) docs[o.to] = A.merge(docs[o.to]!, docs[o.from]!)
      continue
    }
    const fn = change(o, docs[o.device]!, id)
    if (fn) docs[o.device] = A.change(docs[o.device]!, fn)
  }
  return docs
}

describe("checkPlanShape", () => {
  it("accepts every trip the app makes, on every phone, before and after syncing", () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 40 }), (ops) => {
        const docs = run(ops)
        for (const doc of docs) expect(checkPlanShape(doc)).toBe(true)
        expect(checkPlanShape(docs.reduce((a, b) => A.merge(A.clone(a), b)))).toBe(true)
      }),
      { numRuns: 150 },
    )
  }, 30_000)

  it("accepts a trip loaded from saved bytes, as a trip file or another phone sends it", () => {
    const doc = run([
      { kind: "add", device: 0, text: "Hut", day: 0, place: 0, time: true },
      { kind: "edit", device: 0, pick: 0, what: "note", text: "Cash only", n: 0 },
      { kind: "edit", device: 0, pick: 0, what: "until", text: "", n: 0 },
      { kind: "cost", device: 0, what: "add", pick: 2, cents: 4200 },
      { kind: "cost", device: 0, what: "correct", pick: 0, cents: 4000 },
      { kind: "trip", device: 0, what: "title", text: "Up", n: 0 },
    ])[0]!
    expect(checkPlanShape(A.load(A.save(doc)))).toBe(true)
  })

  it("refuses what isn't a trip at all", () => {
    for (const v of [undefined, null, 0, "trip", [], {}, { name: "x" }, { schemaVersion: 1, name: "x", items: {}, members: {} }]) {
      expect(checkPlanShape(v)).toBe(false)
    }
  })

  // A wrong value at one place the screens read, with what is allowed there.
  const isStr = (v: unknown) => typeof v === "string"
  const isObj = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v)
  const within = (max: number) => (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max
  const optional = (ok: (v: unknown) => boolean) => (v: unknown) => v === undefined || ok(v)
  const ITEM = "items.ITEM"
  const SPOTS: [string, (v: unknown) => boolean][] = [
    ["schemaVersion", (v) => typeof v === "number"],
    ["name", isStr],
    ["items", isObj],
    ["members", isObj],
    ["kinds", isObj],
    ["where", optional(isObj)], // An object here fails on its own fields, checked below.
    ["where.lat", within(90)],
    ["where.lon", within(180)],
    ["where.name", isStr],
    ["dates", (v) => v === null || v === undefined || isObj(v)],
    ["dates.start", isStr],
    ["dayTitles", optional(isObj)],
    [`dayTitles.${DAYS[0]}`, isStr],
    ["members.d0", isObj],
    ["members.d0.name", isStr],
    [ITEM, isObj],
    [`${ITEM}.kind`, isStr],
    [`${ITEM}.text`, isStr],
    [`${ITEM}.slot`, isObj],
    [`${ITEM}.slot.day`, (v) => v === null || isStr(v)],
    [`${ITEM}.slot.order`, isStr],
    [`${ITEM}.place`, optional(isObj)],
    [`${ITEM}.place.lat`, within(90)],
    [`${ITEM}.place.source`, isStr],
    [`${ITEM}.time.local`, isStr],
    [`${ITEM}.until.tz`, isStr],
    [`${ITEM}.note`, optional(isStr)],
    ["costs.COST.cents", (v) => Number.isSafeInteger(v)],
    ["costs.COST.paidBy", isStr],
    ["costs.COST.split", (v) => Array.isArray(v) && v.every(isStr)],
    ["costs.COST.reverses", optional(isStr)],
  ]
  const wrong = fc.oneof(
    fc.constant(undefined),
    fc.constant(null),
    fc.boolean(),
    fc.integer(),
    fc.double(),
    fc.string({ maxLength: 4 }),
    fc.array(fc.oneof(fc.integer(), fc.constant(null)), { minLength: 1, maxLength: 3 }),
    fc.dictionary(fc.string({ maxLength: 3 }), fc.integer(), { minKeys: 1, maxKeys: 2 }),
  )

  it("refuses a trip with a wrong type anywhere the screens read", () => {
    const base = A.toJS(
      run([
        { kind: "add", device: 0, text: "Hut", day: 0, place: 1, time: true },
        { kind: "edit", device: 0, pick: 0, what: "note", text: "Cash only", n: 0 },
        { kind: "edit", device: 0, pick: 0, what: "until", text: "", n: 0 },
        { kind: "cost", device: 0, what: "add", pick: 2, cents: 4200 },
        { kind: "trip", device: 0, what: "title", text: "Up", n: 0 },
      ])[0]!,
    ) as unknown as Record<string, any>
    const itemId = Object.keys(base.items)[0]!
    const costId = Object.keys(base.costs)[0]!
    expect(checkPlanShape(base)).toBe(true)

    fc.assert(
      fc.property(
        fc.constantFrom(...SPOTS).chain(([path, ok]) => fc.tuple(fc.constant(path), wrong.filter((v) => !ok(v)))),
        ([path, value]) => {
          const doc = JSON.parse(JSON.stringify(base))
          const keys = path.replace("ITEM", itemId).replace("COST", costId).split(".")
          const parent = keys.slice(0, -1).reduce((o, k) => o[k], doc)
          parent[keys.at(-1)!] = value
          expect(checkPlanShape(doc)).toBe(false)
        },
      ),
      { numRuns: 500 },
    )
  })
})
