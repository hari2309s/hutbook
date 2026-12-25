import { escapeHtml } from "@hutbook/core"
import type { Contour } from "./contours.js"
import { PAPER } from "./paper.js"

// The book's maps as SVG (D52). Web Mercator, drawn from real map data only
// (rule 3): Natural Earth's land, lakes and borders, water from a map saved
// on this phone, tracks exactly as they were recorded, and contours from
// Terrain Tiles. Lines between stops are straight and dashed, and the page
// says so. Points closer together than a fraction of a pixel are dropped:
// that is the paper's resolution, not smoothing.

export type LatLon = { lat: number; lon: number }
/** A ring or line as [lon, lat] pairs, as GeoJSON has them. */
export type Ring = [number, number][]

export type View = { w: number; h: number; scale: number; ox: number; oy: number }

const R = 6378137

/** Mercator, 0 to 1 across the world. */
const mx = (lon: number) => (lon + 180) / 360
const my = (lat: number) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2
}

export const project = (v: View, lat: number, lon: number): [number, number] => [mx(lon) * v.scale - v.ox, my(lat) * v.scale - v.oy]

export function unproject(v: View, x: number, y: number): LatLon {
  const lon = ((x + v.ox) / v.scale) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + v.oy)) / v.scale))) * 180) / Math.PI
  return { lat, lon }
}

/** Metres for one px, at the middle of the view. */
export function metresPerPx(v: View): number {
  const mid = unproject(v, v.w / 2, v.h / 2)
  return (2 * Math.PI * R * Math.cos((mid.lat * Math.PI) / 180)) / v.scale
}

/**
 * A view `w` by `h` px showing every point, `pad` px in from the edges, and
 * at least `minSpan` metres across so one place alone isn't a blur of
 * streets.
 */
export function fitView(points: LatLon[], w: number, h: number, pad: number, minSpan = 2000): View {
  const xs = points.map((p) => mx(p.lon))
  const ys = points.map((p) => my(p.lat))
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const y0 = Math.min(...ys)
  const y1 = Math.max(...ys)
  const midLat = points.reduce((s, p) => s + p.lat, 0) / points.length
  const worldM = 2 * Math.PI * R * Math.cos((midLat * Math.PI) / 180)
  const fit = Math.min((w - 2 * pad) / Math.max(x1 - x0, 1e-12), (h - 2 * pad) / Math.max(y1 - y0, 1e-12))
  // Never closer than `minSpan` across the width.
  const scale = Math.min(fit, (w * worldM) / minSpan)
  return { w, h, scale, ox: ((x0 + x1) / 2) * scale - w / 2, oy: ((y0 + y1) / 2) * scale - h / 2 }
}

/** The view's corners as longitude and latitude, west, south, east, north, a little past its edges. */
export function viewBounds(v: View, past = 0.05): [number, number, number, number] {
  const a = unproject(v, -v.w * past, v.h * (1 + past))
  const b = unproject(v, v.w * (1 + past), -v.h * past)
  return [a.lon, a.lat, b.lon, b.lat]
}

// ---------------------------------------------------------------- clipping

type Box = [number, number, number, number]
const EDGE = 6

/** A ring clipped to a box (Sutherland and Hodgman): what is inside stays exactly where it was. */
export function clipRing(ring: [number, number][], box: Box): [number, number][] {
  const [x0, y0, x1, y1] = box
  const edges: [(p: [number, number]) => boolean, (a: [number, number], b: [number, number]) => [number, number]][] = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ]
  let out = ring
  for (const [inside, cross] of edges) {
    const input = out
    out = []
    for (let i = 0; i < input.length; i++) {
      const cur = input[i]!
      const prev = input[(i + input.length - 1) % input.length]!
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur))
        out.push(cur)
      } else if (inside(prev)) out.push(cross(prev, cur))
    }
    if (out.length === 0) break
  }
  return out
}

/** A line clipped to a box (Liang and Barsky), as the runs of it inside. */
export function clipLine(line: [number, number][], box: Box): [number, number][][] {
  const [x0, y0, x1, y1] = box
  const runs: [number, number][][] = []
  let run: [number, number][] = []
  const end = () => {
    if (run.length > 1) runs.push(run)
    run = []
  }
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i]!
    const [bx, by] = line[i + 1]!
    const dx = bx - ax
    const dy = by - ay
    let t0 = 0
    let t1 = 1
    let ok = true
    for (const [p, q] of [
      [-dx, ax - x0],
      [dx, x1 - ax],
      [-dy, ay - y0],
      [dy, y1 - ay],
    ] as const) {
      if (p === 0) {
        if (q < 0) ok = false
      } else {
        const t = q / p
        if (p < 0) t0 = Math.max(t0, t)
        else t1 = Math.min(t1, t)
      }
    }
    if (!ok || t0 > t1) {
      end()
      continue
    }
    const a: [number, number] = [ax + t0 * dx, ay + t0 * dy]
    const b: [number, number] = [ax + t1 * dx, ay + t1 * dy]
    if (t0 > 0) end()
    if (run.length === 0) run.push(a)
    run.push(b)
    if (t1 < 1) end()
  }
  end()
  return runs
}

// ---------------------------------------------------------------- paths

const n1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1)

/** Points as an SVG path, skipping any closer than `fine` px to the last one kept. */
function pathOf(points: [number, number][], close: boolean, fine: number): string {
  let d = ""
  let last: [number, number] | undefined
  points.forEach((p, i) => {
    if (last && i < points.length - 1 && Math.abs(p[0] - last[0]) < fine && Math.abs(p[1] - last[1]) < fine) return
    d += `${d ? "L" : "M"}${n1(p[0])} ${n1(p[1])}`
    last = p
  })
  return close && d ? `${d}Z` : d
}

const geoToPx = (v: View, ring: Ring): [number, number][] => ring.map(([lon, lat]) => project(v, lat, lon))

/** Polygons (each a list of rings, outer first) as one even-odd path, clipped to the view. */
export function areaPath(v: View, polygons: Ring[][]): string {
  const box: Box = [-EDGE, -EDGE, v.w + EDGE, v.h + EDGE]
  let d = ""
  for (const poly of polygons) {
    for (const ring of poly) {
      const clipped = clipRing(geoToPx(v, ring), box)
      if (clipped.length >= 3) d += pathOf(clipped, true, 0.4)
    }
  }
  return d
}

/** Lines in longitude and latitude as one path, clipped to the view. */
export function linesPath(v: View, lines: Ring[], fine = 0.4): string {
  const box: Box = [-EDGE, -EDGE, v.w + EDGE, v.h + EDGE]
  let d = ""
  for (const line of lines) for (const run of clipLine(geoToPx(v, line), box)) d += pathOf(run, false, fine)
  return d
}

/** Lines already in px (contours) as one path, clipped to the view. */
function pxLinesPath(v: View, lines: [number, number][][]): string {
  const box: Box = [-EDGE, -EDGE, v.w + EDGE, v.h + EDGE]
  let d = ""
  for (const line of lines) for (const run of clipLine(line, box)) d += pathOf(run, false, 0.4)
  return d
}

// ---------------------------------------------------------------- GeoJSON

type Feature = { geometry?: { type: string; coordinates: unknown } | null }

/** The polygons in a feature list whose box meets `bounds` (west, south, east, north). */
export function polygonsIn(features: unknown[], bounds: [number, number, number, number]): Ring[][] {
  const out: Ring[][] = []
  for (const f of features as Feature[]) {
    const g = f.geometry
    if (!g) continue
    const polys = g.type === "Polygon" ? [g.coordinates as Ring[]] : g.type === "MultiPolygon" ? (g.coordinates as Ring[][]) : []
    for (const p of polys) if (p[0] && meets(p[0], bounds)) out.push(p)
  }
  return out
}

/** The lines in a feature list whose box meets `bounds`. */
export function linesIn(features: unknown[], bounds: [number, number, number, number]): Ring[] {
  const out: Ring[] = []
  for (const f of features as Feature[]) {
    const g = f.geometry
    if (!g) continue
    const lines = g.type === "LineString" ? [g.coordinates as Ring] : g.type === "MultiLineString" ? (g.coordinates as Ring[]) : []
    for (const l of lines) if (meets(l, bounds)) out.push(l)
  }
  return out
}

function meets(ring: Ring, [w, s, e, n]: [number, number, number, number]): boolean {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (const [x, y] of ring) {
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  return x1 >= w && x0 <= e && y1 >= s && y0 <= n
}

// ---------------------------------------------------------------- labels

type Rect = [number, number, number, number]
const overlaps = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
/** Overpass at 15 px is about this wide per letter. */
const LETTER = 7.7

function textTag(x: number, y: number, anchor: string, size: number, text: string, halo: string): string {
  return `<text x="${n1(x)}" y="${n1(y)}" text-anchor="${anchor}" font-family="Overpass, sans-serif" font-size="${size}" fill="${PAPER.ink}" stroke="${halo}" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${escapeHtml(text)}</text>`
}

/** A scale bar, bottom left: a round length near a sixth of the width. */
function scaleBar(v: View, halo: string): { svg: string; box: Rect } {
  const mpp = metresPerPx(v)
  const target = (v.w / 6) * mpp
  const steps = [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000]
  const m = steps.reduce((best, s) => (Math.abs(Math.log(s / target)) < Math.abs(Math.log(best / target)) ? s : best), steps[0]!)
  const len = m / mpp
  const label = m >= 500 ? `${m / 1000} km` : `${m} m`
  const y = v.h - 14
  const svg = `<path d="M14 ${y - 6}V${y}H${n1(14 + len)}V${y - 6}" fill="none" stroke="${PAPER.ink}" stroke-width="1.6"/>` + textTag(14 + len + 8, y + 1, "start", 14, label, halo)
  return { svg, box: [8, y - 12, 14 + len + 8 + label.length * 7.2 + 4, v.h] }
}

export type MapPlace = LatLon & { label?: string; filled?: boolean }

export type MapParts = {
  view: View
  label: string
  /** True: the sea is the background and land is drawn on it. False: land is the background. */
  sea: boolean
  land?: Ring[][]
  /** Natural Earth's lakes, drawn over the land. */
  lakes?: Ring[][]
  /**
   * A saved map's water, drawn over the land. Its tiles overlap at their
   * edges, so it is filled by winding, where the overlaps add up, not cancel.
   */
  water?: Ring[][]
  borders?: Ring[]
  contours?: Contour[]
  tracks?: LatLon[][]
  /** Straight lines between stops, dashed. */
  straight?: LatLon[][]
  places: MapPlace[]
}

/** One map as an SVG element. */
export function mapSvg(p: MapParts): string {
  const v = p.view
  const halo = PAPER.land
  let s = `<svg class="map" viewBox="0 0 ${v.w} ${v.h}" width="${v.w}" height="${v.h}" role="img" aria-label="${escapeHtml(p.label)}">`
  s += `<rect width="${v.w}" height="${v.h}" fill="${p.sea ? PAPER.water : PAPER.land}"/>`
  if (p.sea && p.land?.length) {
    const d = areaPath(v, p.land)
    if (d) s += `<path d="${d}" fill="${PAPER.land}" fill-rule="evenodd" stroke="${PAPER.landEdge}" stroke-width=".8"/>`
  }
  for (const c of p.contours?.filter((c) => !c.major) ?? []) {
    const d = pxLinesPath(v, c.lines)
    if (d) s += `<path d="${d}" fill="none" stroke="${PAPER.contour}" stroke-width=".8"/>`
  }
  for (const c of p.contours?.filter((c) => c.major) ?? []) {
    const d = pxLinesPath(v, c.lines)
    if (d) s += `<path d="${d}" fill="none" stroke="${PAPER.landEdge}" stroke-width="1.1"/>`
  }
  if (p.lakes?.length) {
    const d = areaPath(v, p.lakes)
    if (d) s += `<path d="${d}" fill="${PAPER.water}" fill-rule="evenodd"/>`
  }
  if (p.water?.length) {
    const d = areaPath(v, p.water)
    if (d) s += `<path d="${d}" fill="${PAPER.water}" fill-rule="nonzero"/>`
  }
  if (p.borders?.length) {
    const d = linesPath(v, p.borders)
    if (d) s += `<path d="${d}" fill="none" stroke="${PAPER.borderLine}" stroke-width="1" stroke-dasharray="5 3"/>`
  }
  for (const line of p.straight ?? []) {
    const d = linesPath(
      v,
      [line.map((q) => [q.lon, q.lat])],
      0,
    )
    if (d) s += `<path d="${d}" fill="none" stroke="${PAPER.ink}" stroke-width="2" stroke-dasharray="7 5"/>`
  }
  for (const t of p.tracks ?? []) {
    const d = linesPath(
      v,
      [t.map((q) => [q.lon, q.lat])],
      0.2,
    )
    if (!d) continue
    s += `<path d="${d}" fill="none" stroke="${PAPER.page}" stroke-width="6.9" stroke-linejoin="round" stroke-linecap="round"/>`
    s += `<path d="${d}" fill="none" stroke="${PAPER.ink}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>`
  }
  // Places: one circle where several are on top of each other, then labels where they fit.
  const bar = scaleBar(v, halo)
  const taken: Rect[] = [bar.box]
  const dots: { x: number; y: number; place: MapPlace }[] = []
  for (const place of p.places) {
    const [x, y] = project(v, place.lat, place.lon)
    if (x < 0 || y < 0 || x > v.w || y > v.h) continue
    const same = dots.find((d) => Math.hypot(d.x - x, d.y - y) < 5)
    if (same) {
      if (place.filled) same.place = { ...same.place, filled: true }
      continue
    }
    dots.push({ x, y, place })
  }
  for (const d of dots) {
    s += `<circle cx="${n1(d.x)}" cy="${n1(d.y)}" r="5" fill="${d.place.filled ? PAPER.ink : PAPER.page}" stroke="${PAPER.ink}" stroke-width="2"/>`
    taken.push([d.x - 7, d.y - 7, d.x + 7, d.y + 7])
  }
  for (const d of dots) {
    const text = d.place.label?.trim()
    if (!text) continue
    const tw = text.length * LETTER
    const tries: [number, number, string, Rect][] = [
      [d.x + 11, d.y + 5, "start", [d.x + 9, d.y - 8, d.x + 13 + tw, d.y + 8]],
      [d.x - 11, d.y + 5, "end", [d.x - 13 - tw, d.y - 8, d.x - 9, d.y + 8]],
      [d.x, d.y + 21, "middle", [d.x - tw / 2 - 2, d.y + 8, d.x + tw / 2 + 2, d.y + 25]],
      [d.x, d.y - 11, "middle", [d.x - tw / 2 - 2, d.y - 24, d.x + tw / 2 + 2, d.y - 7]],
    ]
    const own: Rect = [d.x - 7, d.y - 7, d.x + 7, d.y + 7]
    const fit = tries.find(([, , , box]) => box[0] >= 2 && box[2] <= v.w - 2 && box[1] >= 2 && box[3] <= v.h - 2 && !taken.some((t) => t !== own && overlaps(t, box) && !(t[0] === own[0] && t[1] === own[1])))
    if (!fit) continue
    s += textTag(fit[0], fit[1], fit[2], 15, text, halo)
    taken.push(fit[3])
  }
  s += bar.svg
  return `${s}</svg>`
}

// ---------------------------------------------------------------- climb profile

const thousands = new Intl.NumberFormat("en-GB")

/** A walk's climb profile (design 88): heights against distance, in the serif. */
export function profileSvg(km: number[], heights: number[], w: number, h: number, label: string): string {
  const left = 68
  const right = w - 8
  const top = 12
  const bottom = h - 26
  const low = Math.min(...heights)
  const high = Math.max(...heights)
  const step = [20, 50, 100, 200, 250, 500, 1000].find((s) => (high - low) / s <= 4) ?? 1000
  let y0 = Math.floor(low / step) * step
  let y1 = Math.ceil(high / step) * step
  if (y1 - y0 < 2 * step) y1 = y0 + 2 * step
  if (y0 < 0 && low >= 0) y0 = 0
  const total = km[km.length - 1] || 1
  const X = (k: number) => left + ((right - left) * k) / total
  const Y = (m: number) => bottom - ((bottom - top) * (m - y0)) / (y1 - y0)
  const serif = (x: number, y: number, anchor: string, text: string) =>
    `<text x="${n1(x)}" y="${n1(y)}" text-anchor="${anchor}" font-family="Newsreader, serif" font-weight="300" font-size="16" fill="${PAPER.figure}">${escapeHtml(text)}</text>`
  let s = `<svg class="prof" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${escapeHtml(label)}">`
  for (let m = y0; m <= y1; m += step) {
    s += `<path d="M${left} ${n1(Y(m))}H${right}" stroke="${PAPER.divider}" stroke-width="1"/>`
    s += serif(60, Y(m) + 5, "end", `${thousands.format(m)} m`)
  }
  // Every point is kept, except where several fall in one column of the paper: there its lowest and highest stay.
  const pts: [number, number][] = []
  let col = -1
  let bucket: [number, number][] = []
  const flush = () => {
    if (!bucket.length) return
    const lo = bucket.reduce((a, b) => (b[1] > a[1] ? b : a))
    const hi = bucket.reduce((a, b) => (b[1] < a[1] ? b : a))
    const keep = [bucket[0]!, lo, hi, bucket[bucket.length - 1]!]
    for (const p of keep.filter((p, i) => keep.indexOf(p) === i).sort((a, b) => a[0] - b[0])) pts.push(p)
    bucket = []
  }
  km.forEach((k, i) => {
    const x = X(k)
    const c = Math.floor(x * 2)
    if (c !== col) flush()
    col = c
    bucket.push([x, Y(heights[i]!)])
  })
  flush()
  const line = pts.map((p) => `${n1(p[0])},${n1(p[1])}`).join(" ")
  s += `<polygon points="${n1(left)},${bottom} ${line} ${n1(X(total))},${bottom}" fill="${PAPER.highlight}"/>`
  s += `<polyline points="${line}" fill="none" stroke="${PAPER.ink}" stroke-width="2" stroke-linejoin="round"/>`
  const kmStep = [0.5, 1, 2, 5, 10, 20, 50].find((k) => total / k <= 6) ?? 100
  s += serif(left, h - 6, "start", "0")
  const endText = `${kmWords1(total)} km`
  for (let k = kmStep; k < total; k += kmStep) {
    if (X(total) - X(k) < 48) break
    s += serif(X(k), h - 6, "middle", kmWords1(k))
  }
  s += serif(right, h - 6, "end", endText)
  return `${s}</svg>`
}

/** "4.3", "17.1" or "11": a distance to one decimal, without ".0". */
export function kmWords1(km: number): string {
  const r = Math.round(km * 10) / 10
  return Number.isInteger(r) ? String(r) : r.toFixed(1)
}
