import * as A from "@automerge/automerge"
import { describe, expect, it } from "vitest"
import { addItem, listGenesis, visibleItems, type ListDoc } from "./list.js"

describe("shared list genesis", () => {
  it("is byte-identical on every device", () => {
    expect(listGenesis()).toEqual(listGenesis())
  })

  it("lets two devices that never met merge without losing items", () => {
    let a = A.load<ListDoc>(listGenesis())
    let b = A.load<ListDoc>(listGenesis())
    expect(A.getActorId(a)).not.toBe(A.getActorId(b))

    a = A.change(a, addItem("Tent", "a1"))
    b = A.change(b, addItem("Stove", "b1"))

    const ab = A.merge(A.clone(a), b)
    const ba = A.merge(A.clone(b), a)
    expect(visibleItems(ab).map((i) => i.text).sort()).toEqual(["Stove", "Tent"])
    expect(A.getHeads(ab).sort()).toEqual(A.getHeads(ba).sort())
  })
})
