// Forecasts for the one-day screens (agreed 25 December 2026). The phone asks
// us, we ask MET Norway's Locationforecast 2.0, so MET never sees the phone's
// address. Only positions arrive here, rounded on the phone to 2 decimals
// (about 1 km). Stateless: nothing is stored, and positions are never logged.
//
// "complete" rather than "compact", because only it carries a chance of rain.
// MET gives that chance only inside its Nordic area; elsewhere the field is
// absent and we pass on none.

export const config = { runtime: "edge" }

const SOURCE = "MET Norway"
const MAX_POINTS = 12
const KEEP_MS = 10.5 * 86_400_000
const NUMBER = /^-?\d{1,3}(\.\d{1,2})?$/

export type SeriesEntry = {
  time: string
  hours: 1 | 6
  tempC: number
  rainChance?: number
  rainMm?: number
  symbol?: string
}

export type WeatherPoint = { lat: number; lon: number; updatedAt: string; series: SeriesEntry[] }

type MetPeriod = {
  summary?: { symbol_code?: unknown }
  details?: { precipitation_amount?: unknown; probability_of_precipitation?: unknown }
}
type MetEntry = {
  time?: unknown
  data?: { instant?: { details?: { air_temperature?: unknown } }; next_1_hours?: MetPeriod; next_6_hours?: MetPeriod }
}
type MetBody = { properties?: { meta?: { updated_at?: unknown }; timeseries?: MetEntry[] } }

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const points = parsePoints(url.searchParams.get("points"))
  if (!points) return json({ source: SOURCE, points: [] }, 400)

  // MET's terms: name the app and a web address to reach its makers.
  const userAgent = `Hutbook ${url.origin}`
  const signal = AbortSignal.timeout(6000)
  try {
    const answers = await Promise.all(points.map((p) => forecastFor(p, userAgent, signal)))
    // MET's minimum outside the Nordics is 3 hours between identical requests:
    // Vercel's edge answers repeats for that long, the phone for half an hour.
    return json({ source: SOURCE, points: answers }, 200, "public, max-age=1800, s-maxage=10800")
  } catch {
    return json({ source: SOURCE, points: [] }, 502)
  }
}

/** Unique points from "lat,lon;lat,lon", or undefined if anything is off. */
function parsePoints(raw: string | null): { lat: string; lon: string }[] | undefined {
  if (!raw) return undefined
  const parts = raw.split(";")
  if (parts.length < 1 || parts.length > MAX_POINTS) return undefined
  const seen = new Map<string, { lat: string; lon: string }>()
  for (const part of parts) {
    const [lat, lon, extra] = part.split(",")
    if (lat === undefined || lon === undefined || extra !== undefined) return undefined
    if (!NUMBER.test(lat) || !NUMBER.test(lon)) return undefined
    const la = Number(lat)
    const lo = Number(lon)
    if (Math.abs(la) > 90 || Math.abs(lo) > 180) return undefined
    const p = { lat: String(la), lon: String(lo) }
    seen.set(`${p.lat},${p.lon}`, p)
  }
  return [...seen.values()]
}

async function forecastFor(p: { lat: string; lon: string }, userAgent: string, signal: AbortSignal): Promise<WeatherPoint> {
  const upstream = new URL("https://api.met.no/weatherapi/locationforecast/2.0/complete")
  upstream.searchParams.set("lat", p.lat)
  upstream.searchParams.set("lon", p.lon)
  const r = await fetch(upstream, { headers: { "User-Agent": userAgent, Accept: "application/json" }, signal })
  if (!r.ok) throw new Error("MET refused")
  const body = (await r.json()) as MetBody
  const updatedAt = body.properties?.meta?.updated_at
  const timeseries = body.properties?.timeseries
  if (typeof updatedAt !== "string" || !Array.isArray(timeseries)) throw new Error("MET answered oddly")

  const until = Date.now() + KEEP_MS
  const series: SeriesEntry[] = []
  for (const e of timeseries) {
    if (typeof e.time !== "string") continue
    const t = Date.parse(e.time)
    if (!Number.isFinite(t) || t > until) continue
    const temp = e.data?.instant?.details?.air_temperature
    if (!isNum(temp)) continue
    const one = e.data?.next_1_hours
    const six = e.data?.next_6_hours
    const period = one ?? six
    if (!period) continue
    const entry: SeriesEntry = { time: new Date(t).toISOString(), hours: one ? 1 : 6, tempC: Math.round(temp * 10) / 10 }
    const chance = period.details?.probability_of_precipitation
    if (isNum(chance)) entry.rainChance = Math.min(100, Math.max(0, Math.round(chance)))
    const mm = period.details?.precipitation_amount
    if (isNum(mm) && mm >= 0) entry.rainMm = Math.round(mm * 10) / 10
    const symbol = period.summary?.symbol_code
    if (typeof symbol === "string" && symbol.length <= 60) entry.symbol = symbol
    series.push(entry)
  }
  return { lat: Number(p.lat), lon: Number(p.lon), updatedAt, series }
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

function json(body: unknown, status: number, cache = "no-store"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  })
}
