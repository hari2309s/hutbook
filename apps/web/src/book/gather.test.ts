import { describe, expect, it } from "vitest"
import { bookRange, lasts, trackSource, walkName, walkSummary } from "./gather.js"

describe("the book's words", () => {
  it("writes the dates with the year", () => {
    expect(bookRange({ start: "2027-04-12", end: "2027-04-16" })).toBe("12 to 16 April 2027")
    expect(bookRange({ start: "2027-04-30", end: "2027-05-02" })).toBe("30 April to 2 May 2027")
    expect(bookRange({ start: "2027-12-30", end: "2028-01-02" })).toBe("30 December 2027 to 2 January 2028")
  })

  it("says how long a plan line lasts", () => {
    expect(lasts({ local: "2027-04-14T08:30", tz: "Europe/Amsterdam" }, { local: "2027-04-14T09:40", tz: "Europe/Amsterdam" })).toBe("1 h 10 min")
    expect(lasts({ local: "2027-04-12T16:45", tz: "x" }, { local: "2027-04-16T10:00", tz: "x" })).toBe("Four nights")
    expect(lasts({ local: "09:00", tz: "x" }, { local: "09:18", tz: "x" })).toBe("18 min")
    expect(lasts({ local: "09:00", tz: "x" }, undefined)).toBeUndefined()
  })

  it("names a walk after its file", () => {
    expect(walkName("Schmittenweg (OpenStreetMap contributors).gpx")).toBe("Schmittenweg")
    expect(walkName("ridge_walk.gpx")).toBe("ridge walk")
    expect(walkName("Seepromenade (OpenStreetMap contributors, relation 9906893 (ODbL))")).toBe("Seepromenade")
    expect(trackSource("Seepromenade (OpenStreetMap contributors, relation 9906893 (ODbL))")).toBe("OpenStreetMap contributors, relation 9906893 (ODbL)")
    expect(trackSource("ridge.gpx")).toBeUndefined()
  })

  it("sums a walk up", () => {
    expect(walkSummary(4.3, [1380, 1500, 1700, 1979])).toBe("4.3 km, 599 m up")
    expect(walkSummary(11, [750, 760, 755])).toBe("11 km, flat")
    expect(walkSummary(17.1, [1781, 2000, 1850, 2060, 1900, 1800])).toBe("17.1 km, 1,781 to 2,060 m")
    expect(walkSummary(5, undefined)).toBe("5 km")
  })
})
