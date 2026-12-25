// Makes src/demo/trails.json: the three real hiking routes in the demo's
// wedding trip (D46), from OpenStreetMap, with heights along them.
// Run with: node scripts/demo-trails.mjs
//
// Run by hand, while building the demo, never by the app: the app only reads
// the file it writes. The routes come from Overpass (OpenStreetMap, ODbL),
// the heights from Terrain Tiles on AWS, the same source and the same
// nearest-pixel reading as platform/heights.ts. Ways are joined only where
// they share a node; anything else stays its own piece, never bridged.
// Points are thinned to about 50 m exactly as `resample` in packages/core
// does for a loaded GPX file, so each one is a real node of the route.

import { chromium } from "@playwright/test"
import { writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "demo", "trails.json")
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
const AGENT = "hutbook-demo-data/1.0"

/**
 * Which routes, by relation id, and where each walk starts: the pieces are
 * put in walking order from the end nearest `from` (positions from
 * src/demo/places.json), each next piece the one whose end is nearest.
 */
const TRAILS = [
  // From the top of the cable car along the ridge to Saalbach.
  { id: "pinzgauer-spaziergang", relation: 13311756, name: "Pinzgauer Spaziergang", from: { lat: 47.3293614, lon: 12.7376171 } },
  // Up from Zell am See to the Schmittenhöhe.
  { id: "schmittenweg", relation: 2245615, name: "Schmittenweg", from: { lat: 47.3239636, lon: 12.7963165 } },
  // From the town along the lake.
  { id: "seepromenade", relation: 9906893, name: "Seepromenade", from: { lat: 47.3239636, lon: 12.7963165 } },
]

/** Overpass is often busy: try each server, a few rounds, waiting longer each time. */
async function overpass(query) {
  for (let round = 0; round < 4; round++) {
    for (const url of OVERPASS) {
      const r = await fetch(url, { method: "POST", headers: { "User-Agent": AGENT }, body: new URLSearchParams({ data: query }) })
      if (r.ok) return r.json()
      console.warn(`${url}: ${r.status}`)
    }
    await new Promise((done) => setTimeout(done, 15_000 * (round + 1)))
  }
  throw new Error("Overpass didn’t answer")
}

// ---------------------------------------------------------------- joining ways

/** Each way as a run of nodes; runs that share an end node are joined, nothing else. */
function pieces(relation, ways) {
  const byId = new Map(ways.map((w) => [w.id, w]))
  let runs = relation.members
    .filter((m) => m.type === "way" && byId.has(m.ref))
    .map((m) => {
      const w = byId.get(m.ref)
      return w.nodes.map((id, n) => ({ id, lat: w.geometry[n].lat, lon: w.geometry[n].lon }))
    })
  let joined = true
  while (joined) {
    joined = false
    outer: for (let a = 0; a < runs.length; a++) {
      for (let b = a + 1; b < runs.length; b++) {
        const A = runs[a]
        const B = runs[b]
        const [a0, a1, b0, b1] = [A[0].id, A.at(-1).id, B[0].id, B.at(-1).id]
        let run
        if (a1 === b0) run = [...A, ...B.slice(1)]
        else if (a1 === b1) run = [...A, ...B.slice(0, -1).reverse()]
        else if (a0 === b1) run = [...B, ...A.slice(1)]
        else if (a0 === b0) run = [...B.slice().reverse(), ...A.slice(1)]
        if (run) {
          runs = [...runs.slice(0, a), run, ...runs.slice(a + 1, b), ...runs.slice(b + 1)]
          joined = true
          break outer
        }
      }
    }
  }
  return runs.map((r) => r.map(({ lat, lon }) => ({ lat, lon })))
}

/**
 * The pieces in walking order: first the one with an end nearest `from`,
 * walked away from it; then each time the piece with an end nearest where
 * the last one stopped. Only order and direction change; the gaps between
 * pieces stay gaps.
 */
function walkingOrder(runs, from) {
  const left = runs.slice()
  const out = []
  let at = from
  while (left.length > 0) {
    let best = 0
    let flip = false
    let near = Infinity
    left.forEach((r, n) => {
      const a = straightKm(at, r[0])
      const b = straightKm(at, r.at(-1))
      if (a < near) [near, best, flip] = [a, n, false]
      if (b < near) [near, best, flip] = [b, n, true]
    })
    const [run] = left.splice(best, 1)
    out.push(flip ? run.slice().reverse() : run)
    at = out.at(-1).at(-1)
  }
  return out
}

// ---------------------------------------------------------------- as packages/core does

function straightKm(a, b) {
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

function resample(points, stepM = 50) {
  if (points.length < 2) return points.slice()
  const out = [points[0]]
  let since = 0
  for (let n = 1; n < points.length; n++) {
    since += straightKm(points[n - 1], points[n]) * 1000
    if (since >= stepM || n === points.length - 1) {
      out.push(points[n])
      since = 0
    }
  }
  return out
}

// ---------------------------------------------------------------- heights, as platform/heights.ts

const ZOOM = 12
function tileOf(p) {
  const n = 2 ** ZOOM
  const x = ((p.lon + 180) / 360) * n
  const lat = (p.lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n
  return { x: Math.floor(x), y: Math.floor(y), px: Math.min(255, Math.floor((x % 1) * 256)), py: Math.min(255, Math.floor((y % 1) * 256)) }
}

async function heightsAlong(page, points) {
  const where = points.map(tileOf)
  const tiles = new Map()
  for (const k of new Set(where.map((t) => `${t.x}/${t.y}`))) {
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${k}.png`, { headers: { "User-Agent": AGENT } })
    if (!r.ok) throw new Error(`Height tile ${k}: ${r.status}`)
    const png = Buffer.from(await r.arrayBuffer()).toString("base64")
    // The browser decodes the picture, as the app does: no image library needed.
    const data = await page.evaluate(async (b64) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())
      const c = new OffscreenCanvas(256, 256)
      const g = c.getContext("2d", { willReadFrequently: true })
      g.drawImage(bitmap, 0, 0)
      return Array.from(g.getImageData(0, 0, 256, 256).data)
    }, png)
    tiles.set(k, data)
  }
  return where.map((t) => {
    const d = tiles.get(`${t.x}/${t.y}`)
    const i = (t.py * 256 + t.px) * 4
    return Math.round(d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768)
  })
}

// ---------------------------------------------------------------- the file

const browser = await chromium.launch()
const page = await browser.newPage()
const out = []
for (const t of TRAILS) {
  const answer = await overpass(`[out:json][timeout:90];rel(${t.relation});out body;way(r);out geom;`)
  const relation = answer.elements.find((e) => e.type === "relation")
  const ways = answer.elements.filter((e) => e.type === "way")
  const ordered = walkingOrder(pieces(relation, ways), t.from)
    .map((r) => resample(r, 50))
    .filter((r) => r.length > 1)
  // A short piece more than 1 km from the walk (a spur mapped into the same
  // route) is left out, or the walk would seem to end there.
  const lengthOf = (r) => r.slice(1).reduce((s, p, n) => s + straightKm(r[n], p), 0)
  const whole = ordered.reduce((s, r) => s + lengthOf(r), 0)
  const runs = ordered.filter((r, n) => {
    const far = n > 0 && straightKm(ordered[n - 1].at(-1), r[0]) > 1
    const short = lengthOf(r) < whole / 10
    if (far && short) console.log(`  left out a ${(lengthOf(r) * 1000).toFixed(0)} m piece, ${(straightKm(ordered[n - 1].at(-1), r[0]) * 1000).toFixed(0)} m away`)
    return !(far && short)
  })
  const points = []
  const breaks = []
  for (const run of runs) {
    if (points.length > 0) breaks.push(points.length)
    points.push(...run)
  }
  const heights = await heightsAlong(page, points)
  let km = 0
  const gap = new Set(breaks)
  for (let n = 1; n < points.length; n++) if (!gap.has(n)) km += straightKm(points[n - 1], points[n])
  console.log(`${t.name}: ${runs.length} piece(s), ${points.length} points, ${km.toFixed(1)} km, ${Math.min(...heights)}–${Math.max(...heights)} m`)
  // Each piece's heights at its ends, and the gap to the next, to check the order.
  const starts = [0, ...breaks, points.length]
  for (let n = 0; n < runs.length; n++) {
    const [a, b] = [starts[n], starts[n + 1] - 1]
    const gap = n + 1 < runs.length ? ` then ${(straightKm(points[b], points[b + 1]) * 1000).toFixed(0)} m gap` : ""
    console.log(`  piece ${n + 1}: ${heights[a]} m to ${heights[b]} m${gap}`)
  }
  out.push({
    id: t.id,
    name: relation.tags.name ?? t.name,
    file: `${t.id}.gpx`,
    source: `OpenStreetMap contributors, relation ${t.relation} (ODbL)`,
    points,
    ...(breaks.length ? { breaks } : {}),
    heights,
  })
}
await browser.close()

writeFileSync(
  OUT,
  JSON.stringify({ madeAt: new Date().toISOString().slice(0, 10), heightsSource: "Terrain Tiles (Mapzen and its sources, on AWS)", trails: out }) + "\n",
)
console.log(`Wrote ${OUT}`)
