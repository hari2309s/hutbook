import { straightKm } from "./drive.js"
import { sunTimes } from "./sun.js"

// A day's track and its heights (design 35). The track is a GPX file
// someone loaded, kept on the phone and never in a trip (data rule). Heights
// come from saved elevation data. Everything here is plain arithmetic on
// those: nothing is smoothed into a shape the data doesn't have.

export type TrackPoint = { lat: number; lon: number }

/** Points about `stepM` metres apart along the track, keeping its shape: each is a real point of the line. */
export function resample(points: TrackPoint[], stepM = 50): TrackPoint[] {
  if (points.length < 2) return points.slice()
  const out: TrackPoint[] = [points[0]!]
  let since = 0
  for (let n = 1; n < points.length; n++) {
    since += straightKm(points[n - 1]!, points[n]!) * 1000
    if (since >= stepM || n === points.length - 1) {
      out.push(points[n]!)
      since = 0
    }
  }
  return out
}

/**
 * Kilometres from the start to each point, along the track. `breaks` are the
 * points where a new piece of the track starts: the gap before one isn't
 * walked, so it adds nothing.
 */
export function along(points: TrackPoint[], breaks: readonly number[] = []): number[] {
  const gap = new Set(breaks)
  const km = [0]
  for (let n = 1; n < points.length; n++) km.push(km[n - 1]! + (gap.has(n) ? 0 : straightKm(points[n - 1]!, points[n]!)))
  return km
}

/** The track point nearest to a position, and how far off the track that is (km). */
export function nearestPoint(points: TrackPoint[], at: TrackPoint): { index: number; offKm: number } {
  let index = 0
  let best = Infinity
  points.forEach((p, n) => {
    const d = straightKm(p, at)
    if (d < best) {
      best = d
      index = n
    }
  })
  return { index, offKm: best }
}

/** Ignores ups and downs smaller than this, so noise in the height data doesn't add up to a climb. */
const STEP_M = 5

/** Metres up and down between two points of the track. */
export function climbBetween(heights: number[], from = 0, to = heights.length - 1): { up: number; down: number } {
  let up = 0
  let down = 0
  let ref = heights[from]
  if (ref === undefined) return { up, down }
  for (let n = from + 1; n <= to; n++) {
    const h = heights[n]!
    if (h - ref >= STEP_M) {
      up += h - ref
      ref = h
    } else if (ref - h >= STEP_M) {
      down += ref - h
      ref = h
    }
  }
  return { up: Math.round(up), down: Math.round(down) }
}

/** Where the steepest descent ahead starts: the 500 m stretch that drops most. Null if nothing drops. */
export function steepestDown(heights: number[], km: number[], from = 0): { atKm: number; dropM: number } | null {
  let best: { atKm: number; dropM: number } | null = null
  let end = from
  for (let n = from; n < heights.length; n++) {
    while (end < heights.length - 1 && km[end]! - km[n]! < 0.5) end++
    if (km[end]! - km[n]! < 0.25) break
    const drop = heights[n]! - heights[end]!
    if (drop > 0 && (!best || drop > best.dropM)) best = { atKm: km[n]!, dropM: Math.round(drop) }
  }
  return best
}

/**
 * A walking time by Naismith's rule: 5 km an hour, plus an hour for each
 * 600 m of climbing, with no stops (D58). An estimate, said as one: people,
 * loads and ground differ. In whole minutes.
 */
export function naismithMinutes(km: number, upM: number): number {
  return Math.round((km / 5 + upM / 600) * 60)
}

/** A waterway line from map data: positions as [lon, lat], exactly as the map has them. */
export type Waterway = { coords: [number, number][]; kind: string; name?: string }

/** Where the track crosses a waterway, in km from the start. */
export type Crossing = { atKm: number; kind: string; name?: string }

/** Crossings this close together are one: a stream that winds back and forth, or the same line in two tiles. */
const SAME_CROSSING_KM = 0.1

/** Where segment p1-p2 meets q1-q2, as a share of the way from p1 to p2, or undefined. Flat lon/lat: the segments are tens of metres. */
function meet(p1: [number, number], p2: [number, number], q1: [number, number], q2: [number, number]): number | undefined {
  const r = [p2[0] - p1[0], p2[1] - p1[1]]
  const s = [q2[0] - q1[0], q2[1] - q1[1]]
  const d = r[0]! * s[1]! - r[1]! * s[0]!
  if (d === 0) return undefined
  const qp = [q1[0] - p1[0], q1[1] - p1[1]]
  const t = (qp[0]! * s[1]! - qp[1]! * s[0]!) / d
  const u = (qp[0]! * r[1]! - qp[1]! * r[0]!) / d
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : undefined
}

/**
 * Where the track crosses the waterways, nearest the start first. Only real
 * meetings of the track's own segments with the map's lines: nothing is
 * guessed between pieces of the track, and a gap between pieces is never a
 * segment (rule 3). `covered(n)` says whether the segment from point n to
 * n + 1 is on the map the waterways came from.
 */
export function crossingsAlong(points: TrackPoint[], breaks: readonly number[], waterways: readonly Waterway[], covered: (n: number) => boolean = () => true): Crossing[] {
  const km = along(points, breaks)
  const gap = new Set(breaks)
  const found: Crossing[] = []
  // Each waterway's box, so most segments are skipped at once.
  const boxes = waterways.map((w) => {
    let [w0, s0, e0, n0] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [x, y] of w.coords) {
      w0 = Math.min(w0, x)
      e0 = Math.max(e0, x)
      s0 = Math.min(s0, y)
      n0 = Math.max(n0, y)
    }
    return [w0, s0, e0, n0] as const
  })
  for (let n = 0; n + 1 < points.length; n++) {
    if (gap.has(n + 1) || !covered(n)) continue
    const a: [number, number] = [points[n]!.lon, points[n]!.lat]
    const b: [number, number] = [points[n + 1]!.lon, points[n + 1]!.lat]
    const [minX, maxX, minY, maxY] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]
    waterways.forEach((w, i) => {
      const [bw, bs, be, bn] = boxes[i]!
      if (be < minX || bw > maxX || bn < minY || bs > maxY) return
      for (let j = 0; j + 1 < w.coords.length; j++) {
        const t = meet(a, b, w.coords[j]!, w.coords[j + 1]!)
        if (t === undefined) continue
        found.push({ atKm: km[n]! + t * (km[n + 1]! - km[n]!), kind: w.kind, ...(w.name ? { name: w.name } : {}) })
      }
    })
  }
  found.sort((x, y) => x.atKm - y.atKm)
  const out: Crossing[] = []
  for (const c of found) {
    const last = out.at(-1)
    if (last && c.atKm - last.atKm < SAME_CROSSING_KM && (last.name ?? "") === (c.name ?? "")) continue
    out.push(c)
  }
  return out
}

/** Sunset for a place and day (sun.ts). "none" when the sun doesn't set, "never-up" when it doesn't rise. */
export function sunset(lat: number, lon: number, day: string): Date | "none" | "never-up" {
  const t = sunTimes(lat, lon, day)
  return t === "midnight-sun" ? "none" : t === "polar-night" ? "never-up" : t.set
}
