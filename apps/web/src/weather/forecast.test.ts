import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fetchDayForecast, fillsInFrom, ForecastUnavailable, isStale, withinReach } from "./forecast.js"

// Noon on 25 December 2026, this phone's time.
const NOW = new Date(2026, 11, 25, 12, 0)

const answer = {
  source: "MET Norway",
  points: [
    {
      lat: 46.05,
      lon: 14.51,
      updatedAt: "2026-12-25T09:00:00Z",
      series: [
        { time: "2026-12-26T09:00:00Z", hours: 1, tempC: 3.6, rainMm: 0, symbol: "cloudy" },
        { time: "2026-12-26T10:00:00Z", hours: 1, tempC: 4.4, rainMm: 0.8, symbol: "lightrain" },
      ],
    },
    {
      lat: 45.65,
      lon: 13.78,
      updatedAt: "2026-12-25T06:00:00Z",
      series: [{ time: "2026-12-26T12:00:00Z", hours: 6, tempC: -0.4, rainChance: 10, rainMm: 0, symbol: "clearsky_day" }],
    },
  ],
}

describe("the forecast for a day", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("reaches nine days ahead", () => {
    expect(withinReach("2026-12-25", "2026-12-25")).toBe(true)
    expect(withinReach("2027-01-02", "2026-12-25")).toBe(true)
    expect(withinReach("2027-01-03", "2026-12-25")).toBe(false)
    expect(withinReach("2026-12-24", "2026-12-25")).toBe(false)
    expect(fillsInFrom("2027-01-03")).toBe("2026-12-26")
    expect(withinReach("2027-01-03", fillsInFrom("2027-01-03"))).toBe(true)
  })

  it("sends only rounded positions, once each, and reads each stop at its time", async () => {
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(answer), { status: 200 }))
    vi.stubGlobal("fetch", fetch)
    const f = await fetchDayForecast("trip", "2026-12-26", [
      { itemId: "a", lat: 46.0512, lon: 14.5058, at: new Date("2026-12-26T09:10:00Z") },
      { itemId: "b", lat: 46.0549, lon: 14.5149, at: new Date("2026-12-26T10:05:00Z") },
      { itemId: "c", lat: 45.6501, lon: 13.7801, at: new Date("2026-12-26T15:00:00Z") },
      { itemId: "d", lat: 45.65, lon: 13.78, at: new Date("2026-12-26T19:00:00Z") }, // after the forecast ends
    ])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(decodeURIComponent(fetch.mock.calls[0]![0])).toBe("/api/weather?points=45.65,13.78;46.05,14.51")
    expect(f.updatedAt).toBe("2026-12-25T06:00:00Z") // the older of the two
    expect(f.checkedAt).toBe(NOW.toISOString())
    expect(f.stops).toEqual([
      { itemId: "a", at: "2026-12-26T09:10:00.000Z", time: "2026-12-26T09:00:00.000Z", tempC: 4, hours: 1, rainMm: 0, sky: "cloudy", wet: false, words: "cloudy, still dry" },
      { itemId: "b", at: "2026-12-26T10:05:00.000Z", time: "2026-12-26T10:00:00.000Z", tempC: 4, hours: 1, rainMm: 0.8, sky: "light rain", wet: true, words: "light rain" },
      { itemId: "c", at: "2026-12-26T15:00:00.000Z", time: "2026-12-26T12:00:00.000Z", tempC: 0, hours: 6, rainChance: 10, rainMm: 0, sky: "clear", wet: false, words: "dry" },
    ])
    expect(isStale(f, new Date(NOW.getTime() + 3 * 3_600_000))).toBe(false)
    expect(isStale(f, new Date(NOW.getTime() + 3 * 3_600_000 + 1))).toBe(true)
  })

  it("says plainly why there is none", async () => {
    const stop = [{ itemId: "a", lat: 46, lon: 14, at: new Date("2026-12-26T09:00:00Z") }]
    const reason = (p: Promise<unknown>) => p.then(() => "none", (e: unknown) => (e instanceof ForecastUnavailable ? e.reason : String(e)))

    expect(await reason(fetchDayForecast("t", "2026-12-24", stop))).toBe("past")
    expect(await reason(fetchDayForecast("t", "2027-01-03", stop))).toBe("too early")
    await expect(fetchDayForecast("t", "2027-01-03", stop)).rejects.toThrow("fills in from Saturday 26 December")

    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))))
    expect(await reason(fetchDayForecast("t", "2026-12-26", stop))).toBe("offline")

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ source: "MET Norway", points: [] }), { status: 502 })))
    expect(await reason(fetchDayForecast("t", "2026-12-26", stop))).toBe("server")

    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })))
    expect(await reason(fetchDayForecast("t", "2026-12-26", stop))).toBe("server")

    vi.stubGlobal("navigator", { onLine: false })
    expect(await reason(fetchDayForecast("t", "2026-12-26", stop))).toBe("offline")
  })
})
