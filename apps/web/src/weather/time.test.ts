import { describe, expect, it } from "vitest"
import { addDaysTo, plannedInstant } from "./time.js"

const at = (day: string, local: string, tz: string) => plannedInstant(day, local, tz).toISOString()

describe("planned times", () => {
  it("turn a local time into the real instant, either side of a clock change", () => {
    // Ljubljana: CET (+1) in winter, CEST (+2) from 29 March 2026.
    expect(at("2026-03-28", "09:30", "Europe/Ljubljana")).toBe("2026-03-28T08:30:00.000Z")
    expect(at("2026-03-29", "09:30", "Europe/Ljubljana")).toBe("2026-03-29T07:30:00.000Z")
    // Back to winter time on 25 October 2026.
    expect(at("2026-10-24", "18:00", "Europe/Ljubljana")).toBe("2026-10-24T16:00:00.000Z")
    expect(at("2026-10-25", "18:00", "Europe/Ljubljana")).toBe("2026-10-25T17:00:00.000Z")
    // New York changes on other days (8 March 2026).
    expect(at("2026-03-08", "12:00", "America/New_York")).toBe("2026-03-08T16:00:00.000Z")
    expect(at("2026-03-07", "12:00", "America/New_York")).toBe("2026-03-07T17:00:00.000Z")
    expect(at("2026-07-01", "00:15", "UTC")).toBe("2026-07-01T00:15:00.000Z")
    expect(at("2026-01-10", "07:00", "Asia/Kathmandu")).toBe("2026-01-10T01:15:00.000Z")
  })

  it("move a skipped time on by the gap, and take the first of a repeated one", () => {
    expect(at("2026-03-29", "02:30", "Europe/Ljubljana")).toBe("2026-03-29T01:30:00.000Z") // 03:30 summer time
    expect(at("2026-10-25", "02:30", "Europe/Ljubljana")).toBe("2026-10-25T00:30:00.000Z") // the first 02:30
  })

  it("read only the last five characters of a longer time", () => {
    expect(at("2026-08-01", "2026-08-01T14:05", "Europe/Oslo")).toBe("2026-08-01T12:05:00.000Z")
  })

  it("refuse what it can't read", () => {
    expect(() => plannedInstant("2026-02-30", "10:00", "UTC")).toThrow(RangeError)
    expect(() => plannedInstant("2026-02-03", "25:00", "UTC")).toThrow(RangeError)
    expect(() => plannedInstant("2026-02-03", "10:00", "Not/AZone")).toThrow(RangeError)
  })

  it("count days across months and years", () => {
    expect(addDaysTo("2026-12-25", 8)).toBe("2027-01-02")
    expect(addDaysTo("2027-03-01", -1)).toBe("2027-02-28")
    expect(addDaysTo("2026-03-28", 1)).toBe("2026-03-29")
  })
})
