// Reading MET's forecast for one stop: which entry to use, what the sky
// looks like, and the few words for the day line. Pure, so it can be
// tested; `forecast.ts` is the only user.
//
// The words never claim more than the data says: no "dry" when MET gives a
// real chance of rain, and no chance of rain at all where MET gives none
// (outside its Nordic area it gives none, only amounts and a symbol).

export type SeriesEntry = {
  time: string
  hours: 1 | 6
  tempC: number
  rainChance?: number
  rainMm?: number
  symbol?: string
}

export type Sky =
  | "clear"
  | "sun and cloud"
  | "cloudy"
  | "fog"
  | "light showers"
  | "showers"
  | "heavy showers"
  | "light rain"
  | "rain"
  | "heavy rain"
  | "snow"
  | "sleet"
  | "thunder"

const HOUR = 3_600_000
const NEAR_MS = 90 * 60_000

/**
 * The entry for an instant: the nearest hourly entry within 90 minutes, else
 * the 6-hour period that contains it. None: undefined, rather than a guess.
 */
export function pickEntry(series: readonly SeriesEntry[], at: Date): SeriesEntry | undefined {
  const t = at.getTime()
  let hourly: SeriesEntry | undefined
  let hourlyGap = Infinity
  let six: SeriesEntry | undefined
  let sixStart = -Infinity
  for (const e of series) {
    const start = Date.parse(e.time)
    if (!Number.isFinite(start)) continue
    if (e.hours === 1) {
      const gap = Math.abs(start - t)
      if (gap <= NEAR_MS && gap < hourlyGap) {
        hourly = e
        hourlyGap = gap
      }
    } else if (start <= t && t < start + 6 * HOUR && start > sixStart) {
      six = e
      sixStart = start
    }
  }
  return hourly ?? six
}

/**
 * MET's symbol codes ("lightrainshowers_day", "heavysnowandthunder"...) as a
 * plain sky. Codes it doesn't know: undefined.
 * See https://api.met.no/weatherapi/weathericon/2.0/documentation
 */
export function skyOf(symbol: string | undefined): Sky | undefined {
  if (!symbol) return undefined
  const s = symbol.replace(/_(day|night|polartwilight)$/, "")
  if (s.includes("thunder")) return "thunder"
  if (s.includes("sleet")) return "sleet"
  if (s.includes("snow")) return "snow"
  const strength = s.startsWith("light") ? "light " : s.startsWith("heavy") ? "heavy " : ""
  if (s.endsWith("rainshowers")) return `${strength}showers` as Sky
  if (s.endsWith("rain")) return `${strength}rain` as Sky
  switch (s) {
    case "clearsky":
      return "clear"
    case "fair":
    case "partlycloudy":
      return "sun and cloud"
    case "cloudy":
      return "cloudy"
    case "fog":
      return "fog"
    default:
      return undefined
  }
}

const FALLING: ReadonlySet<Sky> = new Set<Sky>(["light showers", "showers", "heavy showers", "light rain", "rain", "heavy rain", "snow", "sleet", "thunder"])

/** Is rain or snow likely, and the short words for the day line. */
export function describe(sky: Sky, rainChance: number | undefined, rainMm: number | undefined, tempC: number): { wet: boolean; words: string } {
  const falling = FALLING.has(sky)
  const wetByNumbers = rainChance !== undefined ? rainChance >= 50 : (rainMm ?? 0) >= 0.5
  const wet = falling || wetByNumbers

  if (falling) {
    // The symbol says it falls; the chance, where MET gives one, says how sure.
    if (rainChance === undefined) return { wet, words: sky }
    return { wet, words: `${sky} ${rainChance >= 50 ? "likely" : "possible"}` }
  }

  // Near freezing, what falls may be snow.
  const what = tempC <= 1 ? "rain or snow" : "rain"
  if (wetByNumbers) return { wet, words: rainChance !== undefined ? `${what} likely` : `some ${what}` }

  const possible = rainChance !== undefined ? rainChance >= 20 : (rainMm ?? 0) > 0
  const lead = sky === "cloudy" ? "cloudy, " : sky === "fog" ? "fog, " : ""
  if (possible) return { wet, words: `${lead}${what} possible` }
  return { wet, words: lead ? `${lead}still dry` : "dry" }
}
