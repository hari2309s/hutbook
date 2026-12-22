import * as A from "@automerge/automerge"
import { describe, expect, it } from "vitest"
import { addItem, listGenesis, rename, visibleItems, type ListDoc } from "./list.js"
import { TripFileError, crc32, decodeTripFile, encodeTripFile } from "./tripFile.js"

const ID = "hutbook-test-list"
const header = { documentId: ID, exportedAt: "2026-12-22T10:00:00.000Z", from: "Asha" }

function listWith(...texts: string[]) {
  let doc = A.load<ListDoc>(listGenesis())
  for (const t of texts) doc = A.change(doc, addItem(t, t))
  return doc
}

describe("trip file", () => {
  it("round-trips a list", () => {
    const doc = listWith("Tent", "Stove")
    const file = encodeTripFile(header, A.save(doc))
    const { header: h, document } = decodeTripFile(file, ID)
    expect(h).toEqual(header)
    expect(visibleItems(A.load<ListDoc>(document)).map((i) => i.text)).toEqual(["Tent", "Stove"])
  })

  it("merges into an edited list, and importing twice changes nothing", () => {
    const shared = listWith("Tent")
    let mine = A.change(A.clone(shared), rename("Tent", "Big tent"))
    const theirs = A.change(A.clone(shared), addItem("Map", "Map"))
    const { document } = decodeTripFile(encodeTripFile(header, A.save(theirs)), ID)

    mine = A.loadIncremental(mine, document)
    const once = A.getHeads(mine)
    expect(visibleItems(mine).map((i) => i.text)).toEqual(["Big tent", "Map"])

    mine = A.loadIncremental(mine, document)
    expect(A.getHeads(mine)).toEqual(once)
  })

  describe("refuses, in plain words", () => {
    const good = encodeTripFile(header, A.save(listWith("Tent")))
    const cases: [string, Uint8Array, RegExp][] = [
      ["an empty file", new Uint8Array(), /empty/],
      ["some other file", new TextEncoder().encode("%PDF-1.7 not a trip file at all"), /isn't a trip file/],
      ["a cut-off file", good.slice(0, good.length - 10), /damaged/],
      ["one flipped byte", flip(good, 40), /damaged/],
      ["a newer format", withByte(good, 7, 2), /different version/],
      ["another list", encodeTripFile({ ...header, documentId: "other" }, A.save(listWith("x"))), /different list/],
      ["garbage inside a good envelope", encodeTripFile(header, new Uint8Array([1, 2, 3, 4, 5])), /damaged/],
    ]
    for (const [name, file, message] of cases) {
      it(name, () => {
        expect(() => decodeTripFile(file, ID)).toThrow(TripFileError)
        expect(() => decodeTripFile(file, ID)).toThrow(message)
      })
    }

    it("any single flipped byte", () => {
      for (let i = 0; i < good.length; i++) {
        expect(() => decodeTripFile(flip(good, i), ID), `byte ${i}`).toThrow(TripFileError)
      }
    })
  })

  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926)
  })
})

function flip(bytes: Uint8Array, at: number) {
  return withByte(bytes, at, bytes[at]! ^ 0xff)
}

function withByte(bytes: Uint8Array, at: number, value: number) {
  const copy = bytes.slice()
  copy[at] = value
  return copy
}
