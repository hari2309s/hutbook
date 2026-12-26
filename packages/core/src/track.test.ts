import { describe, expect, it } from "vitest"
import { crossingsAlong, naismithMinutes, type TrackPoint, type Waterway } from "./track.js"

// The climb's extras (D58): where the track crosses waterways on the map,
// and a walking time that says what it is.

/** A track going east along 68° N, a point every 0.001° of longitude (about 42 m). */
const east = (from: number, n: number): TrackPoint[] => Array.from({ length: n }, (_, i) => ({ lat: 68, lon: from + i * 0.001 }))
/** A waterway running north to south across longitude `lon`. */
const across = (lon: number, kind = "stream", name?: string): Waterway => ({ coords: [[lon, 68.01], [lon, 67.99]], kind, ...(name ? { name } : {}) })

describe("crossings along a track", () => {
  it("finds where the track meets a waterway, in km from the start", () => {
    const points = east(18, 41) // 18.000 to 18.040
    const c = crossingsAlong(points, [], [across(18.0205, "river", "Abiskojåkka")])
    expect(c).toHaveLength(1)
    expect(c[0]!.name).toBe("Abiskojåkka")
    expect(c[0]!.kind).toBe("river")
    // 0.0205° of longitude at 68° N is about 0.855 km.
    expect(c[0]!.atKm).toBeCloseTo(0.855, 2)
  })

  it("never finds one in the gap between two pieces of the track", () => {
    const points = [...east(18, 5), ...east(18.01, 5)] // a gap from 18.004 to 18.010
    expect(crossingsAlong(points, [5], [across(18.007)])).toEqual([])
    expect(crossingsAlong(points, [], [across(18.007)])).toHaveLength(1)
  })

  it("counts a stream that winds across the track twice within 100 m once", () => {
    const winding: Waterway = { coords: [[18.0101, 68.01], [18.0101, 67.999], [18.0109, 67.999], [18.0109, 68.01]], kind: "stream" }
    expect(crossingsAlong(east(18, 30), [], [winding])).toHaveLength(1)
    expect(crossingsAlong(east(18, 30), [], [across(18.005), across(18.015)])).toHaveLength(2)
  })

  it("leaves out stretches the map doesn't cover", () => {
    const points = east(18, 41)
    expect(crossingsAlong(points, [], [across(18.0205)], (n) => n < 10)).toEqual([])
  })

  it("misses a waterway that stops short of the track", () => {
    const short: Waterway = { coords: [[18.02, 68.01], [18.02, 68.005]], kind: "stream" }
    expect(crossingsAlong(east(18, 41), [], [short])).toEqual([])
  })
})

describe("a walking time by Naismith's rule", () => {
  it("is 5 km an hour plus an hour for each 600 m up", () => {
    expect(naismithMinutes(10, 0)).toBe(120)
    expect(naismithMinutes(10, 600)).toBe(180)
    expect(naismithMinutes(7.5, 60)).toBe(96)
  })
})
