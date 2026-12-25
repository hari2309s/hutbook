import { describe as group, expect, it } from "vitest"
import { describe, pickEntry, skyOf, type SeriesEntry } from "./reading.js"

const hourly = (time: string, f: Partial<SeriesEntry> = {}): SeriesEntry => ({ time, hours: 1, tempC: 10, ...f })
const sixHourly = (time: string, f: Partial<SeriesEntry> = {}): SeriesEntry => ({ time, hours: 6, tempC: 10, ...f })

group("picking the forecast for a stop", () => {
  const series = [
    hourly("2026-12-25T10:00:00Z"),
    hourly("2026-12-25T11:00:00Z"),
    hourly("2026-12-25T12:00:00Z"),
    sixHourly("2026-12-27T00:00:00Z"),
    sixHourly("2026-12-27T06:00:00Z"),
    sixHourly("2026-12-27T12:00:00Z"),
  ]

  it("takes the nearest hour within 90 minutes", () => {
    expect(pickEntry(series, new Date("2026-12-25T11:20:00Z"))?.time).toBe("2026-12-25T11:00:00Z")
    expect(pickEntry(series, new Date("2026-12-25T11:40:00Z"))?.time).toBe("2026-12-25T12:00:00Z")
    expect(pickEntry(series, new Date("2026-12-25T13:30:00Z"))?.time).toBe("2026-12-25T12:00:00Z")
  })

  it("else the six-hour period that holds the time", () => {
    expect(pickEntry(series, new Date("2026-12-27T08:59:00Z"))?.time).toBe("2026-12-27T06:00:00Z")
    expect(pickEntry(series, new Date("2026-12-27T12:00:00Z"))?.time).toBe("2026-12-27T12:00:00Z")
    expect(pickEntry(series, new Date("2026-12-27T17:59:00Z"))?.time).toBe("2026-12-27T12:00:00Z")
  })

  it("leaves the stop out rather than guess", () => {
    expect(pickEntry(series, new Date("2026-12-25T13:31:00Z"))).toBeUndefined() // between the hours and the six-hour part
    expect(pickEntry(series, new Date("2026-12-27T18:00:00Z"))).toBeUndefined() // after the end
    expect(pickEntry(series, new Date("2026-12-25T08:00:00Z"))).toBeUndefined() // before the start
    expect(pickEntry([], new Date("2026-12-25T10:00:00Z"))).toBeUndefined()
  })
})

group("MET symbols", () => {
  it("become a plain sky", () => {
    expect(skyOf("clearsky_day")).toBe("clear")
    expect(skyOf("fair_night")).toBe("sun and cloud")
    expect(skyOf("partlycloudy_polartwilight")).toBe("sun and cloud")
    expect(skyOf("cloudy")).toBe("cloudy")
    expect(skyOf("fog")).toBe("fog")
    expect(skyOf("lightrainshowers_day")).toBe("light showers")
    expect(skyOf("rainshowers_night")).toBe("showers")
    expect(skyOf("heavyrainshowers_day")).toBe("heavy showers")
    expect(skyOf("lightrain")).toBe("light rain")
    expect(skyOf("rain")).toBe("rain")
    expect(skyOf("heavyrain")).toBe("heavy rain")
    expect(skyOf("lightsnowshowers_day")).toBe("snow")
    expect(skyOf("heavysnow")).toBe("snow")
    expect(skyOf("sleetshowers_night")).toBe("sleet")
    expect(skyOf("rainandthunder")).toBe("thunder")
    expect(skyOf("lightssleetshowersandthunder_day")).toBe("thunder") // MET's own spelling
    expect(skyOf("heavysnowshowersandthunder_night")).toBe("thunder")
  })

  it("that aren't known give no sky", () => {
    expect(skyOf(undefined)).toBeUndefined()
    expect(skyOf("sandstorm")).toBeUndefined()
  })
})

group("wet and the words for the day", () => {
  it("follow MET's chance of rain where it gives one", () => {
    expect(describe("cloudy", 60, 0.2, 8)).toEqual({ wet: true, words: "rain likely" })
    expect(describe("cloudy", 50, 0, 8)).toEqual({ wet: true, words: "rain likely" })
    expect(describe("cloudy", 49, 3, 8)).toEqual({ wet: false, words: "cloudy, rain possible" })
    expect(describe("sun and cloud", 20, 0, 8)).toEqual({ wet: false, words: "rain possible" })
    expect(describe("cloudy", 10, 0.4, 8)).toEqual({ wet: false, words: "cloudy, still dry" })
    expect(describe("clear", 0, 0, 8)).toEqual({ wet: false, words: "dry" })
  })

  it("fall back on the amount where there is no chance", () => {
    expect(describe("cloudy", undefined, 0.5, 8)).toEqual({ wet: true, words: "some rain" })
    expect(describe("cloudy", undefined, 0.3, 8)).toEqual({ wet: false, words: "cloudy, rain possible" })
    expect(describe("fog", undefined, 0, 8)).toEqual({ wet: false, words: "fog, still dry" })
    expect(describe("clear", undefined, undefined, 8)).toEqual({ wet: false, words: "dry" })
  })

  it("say snow may fall near freezing", () => {
    expect(describe("cloudy", 70, 1, 0)).toEqual({ wet: true, words: "rain or snow likely" })
  })

  it("trust a falling sky, and say how sure where MET says", () => {
    expect(describe("light showers", undefined, 0.1, 8)).toEqual({ wet: true, words: "light showers" })
    expect(describe("rain", 80, 4, 8)).toEqual({ wet: true, words: "rain likely" })
    expect(describe("heavy rain", 30, 6, 8)).toEqual({ wet: true, words: "heavy rain possible" })
    expect(describe("snow", undefined, 2, -3)).toEqual({ wet: true, words: "snow" })
    expect(describe("thunder", undefined, 2, 20)).toEqual({ wet: true, words: "thunder" })
  })
})
