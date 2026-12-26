import { describe, expect, it } from "vitest"
import { exportPage } from "./exportPage.js"
import { bookMemoriesOn, memoriesOn, newPlan, setMemory } from "./plan.js"

// A day's lines (design 40). A line kept out of the book is still shared
// with the trip, but never printed in a book or a trip page (D53).

const AT = "2027-04-20T10:00:00.000Z"
const plan = () => newPlan({ name: "Amsterdam", dates: { start: "2027-04-12", end: "2027-04-13" }, kinds: [], by: "me", byName: "John" })

describe("a day's lines", () => {
  it("can be kept out of the book and still be shown on the trip", () => {
    const p = plan()
    setMemory("2027-04-12", "me", "Rain all day", AT, true)(p)
    setMemory("2027-04-12", "ana", "Bitterballen", AT)(p)
    expect(memoriesOn(p, "2027-04-12").map((m) => [m.person, m.outOfBook])).toEqual([
      ["ana", false],
      ["me", true],
    ])
    expect(bookMemoriesOn(p, "2027-04-12").map((m) => m.person)).toEqual(["ana"])
  })

  it("change whether they're in the book, and are replaced whole", () => {
    const p = plan()
    setMemory("2027-04-12", "me", "Rain all day", AT, true)(p)
    setMemory("2027-04-12", "me", "Rain all day", AT, false)(p)
    expect(p.memories?.["2027-04-12"]?.me).toEqual({ text: "Rain all day", at: AT })
    setMemory("2027-04-12", "me", "", AT, true)(p)
    expect(memoriesOn(p, "2027-04-12")).toEqual([])
  })

  it("kept out of the book stay off the trip page too", () => {
    const p = plan()
    setMemory("2027-04-12", "me", "Only for us", AT, true)(p)
    setMemory("2027-04-13", "me", "For the book", AT)(p)
    const html = exportPage([{ plan: p }], { exportedAt: AT, me: "me" })
    expect(html).not.toContain("Only for us")
    expect(html).toContain("For the book")
  })
})
