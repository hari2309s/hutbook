import { describe, expect, it } from "vitest"
import { tripLine, tripWhen } from "./format.js"

// The line under each trip in Your trips (D49).

describe("a trip's line in the list", () => {
  const TODAY = "2027-06-10"

  it("says the day of a trip going on now, without saying Now twice", () => {
    const t = tripWhen({ start: "2027-06-08", end: "2027-06-12" }, TODAY)
    expect(t.when).toBe("now")
    expect(tripLine(t.when, t.label, "Carol")).toBe("Day 3 of 5, with Carol")
  })

  it("says how far off a coming trip is, and who's going", () => {
    const t = tripWhen({ start: "2027-07-22", end: "2027-07-31" }, TODAY)
    expect(tripLine(t.when, t.label, "Lena")).toBe("In 6 weeks, with Lena")
    expect(tripLine(t.when, t.label, "Just you")).toBe("In 6 weeks, just you")
  })

  it("says how long ago a finished trip ended", () => {
    const t = tripWhen({ start: "2027-04-29", end: "2027-05-02" }, TODAY)
    expect(t.when).toBe("past")
    expect(tripLine(t.when, t.label, "Anastasia and Tom")).toBe("Ended 6 weeks ago, with Anastasia and Tom")
  })

  it("says only who's going when there are no dates", () => {
    const t = tripWhen(null, TODAY)
    expect(tripLine(t.when, t.label, "Just you")).toBe("Just you")
  })
})
