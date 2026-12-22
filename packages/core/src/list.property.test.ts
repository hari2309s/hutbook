import * as A from "@automerge/automerge"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  addItem,
  archivedItems,
  listGenesis,
  moveItem,
  rename,
  setArchived,
  setDone,
  visibleItems,
  type ChangeFn,
  type ListDoc,
} from "./list.js"

// Three simulated devices make random edits while offline, then sync with
// each other in random order. Whatever happens, once everyone has synced with
// everyone, all three hold the same list and no item is lost or duplicated.

const DEVICES = 3

type Op =
  | { kind: "add"; device: number; text: string }
  | { kind: "tick"; device: number; pick: number; done: boolean }
  | { kind: "rename"; device: number; pick: number; text: string }
  | { kind: "move"; device: number; pick: number; to: number }
  | { kind: "archive"; device: number; pick: number; archived: boolean }
  | { kind: "sync"; from: number; to: number }

const device = fc.integer({ min: 0, max: DEVICES - 1 })
const pick = fc.nat({ max: 50 })
const name = fc.string({ minLength: 1, maxLength: 12 })

const op: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("add" as const), device, text: name }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("tick" as const), device, pick, done: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("rename" as const), device, pick, text: name }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("move" as const), device, pick, to: pick }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("archive" as const), device, pick, archived: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("sync" as const), from: device, to: device }) },
)

function pickId(doc: ListDoc, n: number, visibleOnly = false): string | undefined {
  const items = visibleOnly ? visibleItems(doc) : [...visibleItems(doc), ...archivedItems(doc)]
  return items.length ? items[n % items.length]!.id : undefined
}

function run(ops: Op[]) {
  const docs = Array.from({ length: DEVICES }, () => A.load<ListDoc>(listGenesis()))
  const added = new Set<string>()
  let counter = 0

  const apply = (i: number, fn: ChangeFn) => {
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
      apply(o.device, addItem(o.text, id))
      continue
    }
    const id = pickId(doc, o.pick, o.kind === "move")
    if (!id) continue
    if (o.kind === "tick") apply(o.device, setDone(id, o.done))
    if (o.kind === "rename") apply(o.device, rename(id, o.text))
    if (o.kind === "move") apply(o.device, moveItem(id, o.to))
    if (o.kind === "archive") apply(o.device, setArchived(id, o.archived))
  }

  // Everyone syncs with everyone.
  for (let round = 0; round < 2; round++) {
    for (let to = 0; to < DEVICES; to++) {
      for (let from = 0; from < DEVICES; from++) {
        if (from !== to) docs[to] = A.merge(docs[to]!, docs[from]!)
      }
    }
  }
  return { docs, added }
}

describe("three devices editing offline", () => {
  it("always end up identical, with nothing lost or duplicated", () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 60 }), (ops) => {
        const { docs, added } = run(ops)
        const [first, ...rest] = docs
        const heads = A.getHeads(first!).sort()
        const visible = visibleItems(first!)
        const archived = archivedItems(first!)

        for (const doc of rest) {
          expect(A.getHeads(doc).sort()).toEqual(heads)
          expect(visibleItems(doc)).toEqual(visible)
          expect(archivedItems(doc)).toEqual(archived)
        }

        // Every item ever added is still there, exactly once.
        const ids = [...visible, ...archived].map((i) => i.id)
        expect(new Set(ids).size).toBe(ids.length)
        expect(new Set(ids)).toEqual(added)

        // Order keys are distinct, so the order never depends on a tie-break.
        const orders = visible.map((i) => i.order)
        expect(new Set(orders).size).toBe(orders.length)
      }),
      { numRuns: 300 },
    )
  })
})

describe("specific collisions", () => {
  function twoDevicesWith(items: string[]) {
    let base = A.load<ListDoc>(listGenesis())
    for (const t of items) base = A.change(base, addItem(t, t))
    const bytes = A.save(base)
    return [A.load<ListDoc>(bytes), A.load<ListDoc>(bytes)] as const
  }

  const texts = (d: ListDoc) => visibleItems(d).map((i) => i.text)

  it("two people moving the same item: it appears once, at one of their spots", () => {
    let [a, b] = twoDevicesWith(["tent", "stove", "map", "rope"])
    a = A.change(a, moveItem("rope", 0))
    b = A.change(b, moveItem("rope", 2))
    const ab = A.merge(A.clone(a), b)
    const ba = A.merge(A.clone(b), a)
    expect(texts(ab)).toEqual(texts(ba))
    expect(texts(ab).filter((t) => t === "rope")).toHaveLength(1)
    expect([texts(a), texts(b)]).toContainEqual(texts(ab))
  })

  it("one archives while another renames: archived, with the new name", () => {
    let [a, b] = twoDevicesWith(["tent"])
    a = A.change(a, setArchived("tent", true))
    b = A.change(b, rename("tent", "Two-person tent"))
    const merged = A.merge(a, b)
    expect(visibleItems(merged)).toEqual([])
    expect(archivedItems(merged)).toMatchObject([{ id: "tent", text: "Two-person tent", archived: true }])
  })

  it("two people adding at the end offline: both kept, in a stable order", () => {
    let [a, b] = twoDevicesWith(["tent"])
    a = A.change(a, addItem("stove", "a-stove"))
    b = A.change(b, addItem("map", "b-map"))
    const ab = A.merge(A.clone(a), b)
    const ba = A.merge(A.clone(b), a)
    expect(texts(ab)).toEqual(texts(ba))
    expect(texts(ab).sort()).toEqual(["map", "stove", "tent"])
    const orders = visibleItems(ab).map((i) => i.order)
    expect(new Set(orders).size).toBe(3)
  })

  it("moving an item between two that tied still keeps every item once", () => {
    let [a, b] = twoDevicesWith([])
    // Same text, different ids: same base key, different suffixes.
    a = A.change(a, addItem("x", "a-x"))
    b = A.change(b, addItem("y", "b-y"))
    let merged = A.merge(a, b)
    merged = A.change(merged, addItem("z", "z"))
    merged = A.change(merged, moveItem("z", 1))
    expect(texts(merged)).toHaveLength(3)
    expect(texts(merged)[1]).toBe("z")
  })
})
