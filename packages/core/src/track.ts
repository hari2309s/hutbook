import { straightKm } from "./drive.js"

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

/** Kilometres from the start to each point, along the track. */
export function along(points: TrackPoint[]): number[] {
  const km = [0]
  for (let n = 1; n < points.length; n++) km.push(km[n - 1]! + straightKm(points[n - 1]!, points[n]!))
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
 * Sunset for a place and day, from the NOAA approximation (accurate to a
 * minute or two away from the poles). "none" when the sun doesn't set,
 * "never-up" when it doesn't rise.
 */
export function sunset(lat: number, lon: number, day: string): Date | "none" | "never-up" {
  const [y, m, d] = day.split("-").map(Number)
  const r = Math.PI / 180
  const start = Date.UTC(y!, 0, 1)
  const n = Math.round((Date.UTC(y!, m! - 1, d!) - start) / 86_400_000) + 1
  const g = ((2 * Math.PI) / 365) * (n - 1)
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  const cosH = Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(decl)) - Math.tan(lat * r) * Math.tan(decl)
  if (cosH < -1) return "none"
  if (cosH > 1) return "never-up"
  const ha = Math.acos(cosH) / r
  const minutesUtc = 720 - 4 * (lon - ha) - eqTime
  return new Date(Date.UTC(y!, m! - 1, d!) + minutesUtc * 60_000)
}
