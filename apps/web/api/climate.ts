// "Usual weather" for a month, for days too far ahead for a forecast
// (agreed 25 December 2026). The phone asks us, we ask NASA POWER's
// climatology, so NASA never sees the phone's address. Only a position,
// rounded on the phone to 2 decimals, and a month arrive here. Stateless:
// nothing is stored, and positions are never logged.
//
// POWER's T2M_MAX and T2M_MIN climatologies are the hottest and coldest
// readings of the month, and its T2M_MAX_AVG / T2M_MIN_AVG behave the same way
// in practice, so neither is a usual day or night. A usual day and night come
// from the monthly mean temperature (T2M) and the mean daily range
// (T2M_RANGE): mean plus or minus half the range. PRECTOTCORR is in mm/day.
// POWER works on squares of about 50 km, so these are rough figures for the area.

export const config = { runtime: "edge" }

const SOURCE = "NASA POWER"
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"] as const
const NUMBER = /^-?\d{1,3}(\.\d{1,2})?$/
const MONTH = /^(1[0-2]|[1-9])$/

export type ClimateAnswer = { source: string; month: number; dayC: number; nightC: number; rainMmPerDay: number; years?: string }

type PowerBody = {
  properties?: { parameter?: Record<string, Record<string, unknown> | undefined> }
  header?: { fill_value?: unknown; range?: unknown }
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const lat = url.searchParams.get("lat") ?? ""
  const lon = url.searchParams.get("lon") ?? ""
  const m = url.searchParams.get("month") ?? ""
  if (!NUMBER.test(lat) || !NUMBER.test(lon) || !MONTH.test(m) || Math.abs(Number(lat)) > 90 || Math.abs(Number(lon)) > 180) {
    return json({}, 400)
  }
  const month = Number(m)
  const key = MONTHS[month - 1]!

  const upstream = new URL("https://power.larc.nasa.gov/api/temporal/climatology/point")
  upstream.searchParams.set("parameters", "T2M,T2M_RANGE,PRECTOTCORR")
  upstream.searchParams.set("community", "AG")
  upstream.searchParams.set("latitude", String(Number(lat)))
  upstream.searchParams.set("longitude", String(Number(lon)))
  upstream.searchParams.set("format", "JSON")

  try {
    const r = await fetch(upstream, { headers: { "User-Agent": `Hutbook ${url.origin}` }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) return json({}, 502)
    const body = (await r.json()) as PowerBody
    const fill = typeof body.header?.fill_value === "number" ? body.header.fill_value : -999
    const value = (name: string): number | undefined => {
      const v = body.properties?.parameter?.[name]?.[key]
      return typeof v === "number" && Number.isFinite(v) && v !== fill && v > -900 ? v : undefined
    }
    const mean = value("T2M")
    const range = value("T2M_RANGE")
    const rain = value("PRECTOTCORR")
    if (mean === undefined || range === undefined || rain === undefined || range < 0 || rain < 0) return json({}, 502)

    const answer: ClimateAnswer = {
      source: SOURCE,
      month,
      dayC: round1(mean + range / 2),
      nightC: round1(mean - range / 2),
      rainMmPerDay: round1(rain),
    }
    // "25-year ... Climatologies (January 2001 - December 2025)" gives "2001–2025".
    const years = typeof body.header?.range === "string" ? /(\d{4})\D+(\d{4})\)?\s*$/.exec(body.header.range) : null
    if (years) answer.years = `${years[1]}–${years[2]}`
    // A climatology changes once a year at most.
    return json(answer, 200, "public, max-age=86400, s-maxage=2592000")
  } catch {
    return json({}, 502)
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10

function json(body: unknown, status: number, cache = "no-store"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  })
}
