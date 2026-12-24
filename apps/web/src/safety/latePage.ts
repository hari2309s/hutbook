import { APP_NAME, latePage, placedStops, tripDays, type PlanDoc, type Position } from "@hutbook/core"
import { countryName } from "../places/search.js"
import { worldUrl } from "../maps/world.js"

// Design 45: the page for the person's contact, for if they're late. Made
// on this phone from the trip, the check-in time and the last position this
// visit found. The map is drawn here from the bundled Natural Earth data:
// real coastlines, with the stops joined by straight lines that say so.

type World = { layers: Record<"land" | "lakes", { features: { geometry: { type: string; coordinates: unknown } }[] }> }

const W = 390
const H = 240

export async function makeLatePage(o: {
  plan: PlanDoc
  who: string
  contact: string
  due: string
  carrying?: string
  here?: Position
  now?: Date
}): Promise<File> {
  const now = o.now ?? new Date()
  const stops = tripDays(o.plan).flatMap((d) => placedStops(o.plan, d))
  const stays = Object.values(o.plan.items).filter((i) => !i.archived && i.kind === "stay").length
  const route = [o.plan.name || o.plan.where?.name, stays ? `${stays} ${stays === 1 ? "place" : "places"} to sleep` : ""].filter(Boolean).join(", ")

  // What to do if worried is emergency advice (rule 4): the design's words,
  // shown only in drafts until a rescue organisation has reviewed them, like
  // the emergency page.
  let worried: { text: string; call?: { label: string; number: string } } | undefined
  if (__SHOW_DRAFTS__) {
    const [country, saved] = Object.entries(o.plan.emergency ?? {})[0] ?? []
    const police = saved?.numbers.find((n) => n.use === "police") ?? saved?.numbers[0]
    worried = country
      ? { text: `If you’re worried, call the police in ${countryName(country)} and read them this page.`, call: police ? { label: `Call ${police.number}`, number: police.number } : undefined }
      : { text: "If you’re worried, call the police where the trip is and read them this page." }
  }

  let map: string | undefined
  try {
    map = await drawMap(
      stops.map((s) => ({ lat: s.place!.lat, lon: s.place!.lon, label: (s.text || s.place!.name).split(",")[0]! })),
      o.here,
    )
  } catch {
    map = undefined
  }

  const html = latePage({
    who: o.who || "They",
    contact: o.contact,
    due: o.due,
    madeAt: now.toISOString(),
    route: route || undefined,
    carrying: o.carrying,
    lastKnown: o.here ? { at: o.here.at, lat: o.here.lat, lon: o.here.lon, accuracy: o.here.accuracy } : undefined,
    map,
    worried,
  })
  return new File([html], `${APP_NAME.toLowerCase()}-if-late-${now.toISOString().slice(0, 10)}.html`, { type: "text/html" })
}

type Pt = { lat: number; lon: number; label?: string }

/** Where the segment a to b crosses the line `axis = v`. */
function cut(a: number[], b: number[], axis: 0 | 1, v: number): number[] {
  const t = (v - a[axis]!) / (b[axis]! - a[axis]!)
  return [a[0]! + t * (b[0]! - a[0]!), a[1]! + t * (b[1]! - a[1]!)]
}

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360))

export async function drawMap(stops: Pt[], here?: Position, note = "Straight lines between stops, not the trail"): Promise<string | undefined> {
  const pts: Pt[] = [...stops, ...(here ? [{ lat: here.lat, lon: here.lon }] : [])]
  if (pts.length === 0) return undefined
  const [land, lakes] = await Promise.all([fetch(worldUrl("land")), fetch(worldUrl("lakes"))])
  if (!land.ok || !lakes.ok) return undefined
  const world: World = { layers: { land: await land.json(), lakes: await lakes.json() } }

  // The view: around every point, padded, and widened to the picture's shape.
  let w = Math.min(...pts.map((p) => p.lon))
  let e = Math.max(...pts.map((p) => p.lon))
  let s = mercY(Math.min(...pts.map((p) => p.lat)))
  let n = mercY(Math.max(...pts.map((p) => p.lat)))
  const minSpan = 0.04
  let dx = Math.max((e - w) * (Math.PI / 180), minSpan)
  let dy = Math.max(n - s, minSpan)
  const cx = ((w + e) / 2) * (Math.PI / 180)
  const cy = (s + n) / 2
  dx *= 1.5
  dy *= 1.5
  if (dx / dy > W / H) dy = (dx * H) / W
  else dx = (dy * W) / H
  w = cx - dx / 2
  e = cx + dx / 2
  s = cy - dy / 2
  n = cy + dy / 2
  const x = (lon: number) => (((lon * Math.PI) / 180 - w) / (e - w)) * W
  const y = (lat: number) => ((n - mercY(lat)) / (n - s)) * H
  // Each ring is projected, then clipped exactly to a box a little larger
  // than the picture (Sutherland-Hodgman). Clipping cuts at the box edge,
  // outside the picture, so nothing visible is bent or moved (rule 3).
  const M = 8
  const box: [(p: number[]) => boolean, (a: number[], b: number[]) => number[]][] = [
    [(p) => p[0]! >= -M, (a, b) => cut(a, b, 0, -M)],
    [(p) => p[0]! <= W + M, (a, b) => cut(a, b, 0, W + M)],
    [(p) => p[1]! >= -M, (a, b) => cut(a, b, 1, -M)],
    [(p) => p[1]! <= H + M, (a, b) => cut(a, b, 1, H + M)],
  ]
  const path = (rings: number[][][]) =>
    rings
      .map((ring) => {
        let pts = ring.map(([lon, lat]) => [x(lon!), y(lat!)])
        for (const [inside, at] of box) {
          const out: number[][] = []
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i]!
            const b = pts[(i + 1) % pts.length]!
            if (inside(a)) {
              out.push(a)
              if (!inside(b)) out.push(at(a, b))
            } else if (inside(b)) out.push(at(a, b))
          }
          pts = out
          if (pts.length === 0) break
        }
        let last = ""
        const parts: string[] = []
        for (const p of pts) {
          const t = `${p[0]!.toFixed(1)},${p[1]!.toFixed(1)}`
          if (t !== last) parts.push(t)
          last = t
        }
        return parts.length > 2 ? `M${parts.join("L")}Z` : ""
      })
      .join("")
  const shapes = (layer: World["layers"]["land"]) =>
    layer.features
      .flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates as number[][][]] : f.geometry.type === "MultiPolygon" ? (f.geometry.coordinates as number[][][][]) : []))
      .map(path)
      .join("")

  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
  const line = stops.length > 1 ? `<polyline points="${stops.map((p) => `${x(p.lon).toFixed(1)},${y(p.lat).toFixed(1)}`).join(" ")}" fill="none" stroke="#24282D" stroke-width="1.6" stroke-dasharray="3 4"/>` : ""
  // A name goes above its dot, or below if that space is taken, or is left
  // out: stops close together would otherwise print over each other.
  const taken: number[][] = []
  const free = (b: number[]) => taken.every((t) => b[0]! >= t[2]! || b[2]! <= t[0]! || b[1]! >= t[3]! || b[3]! <= t[1]!)
  const dots = stops
    .map((p) => {
      const px = x(p.lon)
      const py = y(p.lat)
      const dot = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="#FCFAF7" stroke="#24282D" stroke-width="2"/>`
      if (!p.label) return dot
      const half = (p.label.length * 7) / 2 + 2
      for (const base of [py - 10, py + 22]) {
        const b = [px - half, base - 12, px + half, base + 3]
        if (free(b)) {
          taken.push(b)
          return `${dot}<text x="${px.toFixed(1)}" y="${base.toFixed(1)}" text-anchor="middle">${esc(p.label)}</text>`
        }
      }
      return dot
    })
    .join("")
  const me = here
    ? `<circle cx="${x(here.lon).toFixed(1)}" cy="${y(here.lat).toFixed(1)}" r="7" fill="#24282D" stroke="#FCFAF7" stroke-width="2"/><text x="${x(here.lon).toFixed(1)}" y="${(y(here.lat) + 22).toFixed(1)}" text-anchor="middle">Last known, ${esc(new Date(here.at).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }).replace(",", ""))}</text>`
    : ""
  const notice = stops.length > 1 ? `<text x="12" y="${H - 10}" text-anchor="start">${esc(note)}</text>` : ""
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the trip${here ? " with the last known position" : ""}" font-family="-apple-system, Segoe UI, Roboto, sans-serif" font-size="13" fill="#24282D"><rect width="${W}" height="${H}" fill="#DCBBA9"/><path d="${shapes(world.layers.land)}" fill="#EED9CD" fill-rule="evenodd"/><path d="${shapes(world.layers.lakes)}" fill="#DCBBA9"/>${line}${dots}${me}${notice}</svg>`
}
