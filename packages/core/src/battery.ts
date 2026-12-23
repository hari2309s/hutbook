// The battery plan (design 36): how fast this phone's battery goes down,
// measured from its own readings, and what that leaves each evening. Only
// an estimate, and the screen says so. Readings stay on the phone; they never
// go into a trip.

export type BatteryReading = {
  /** 0 to 100. */
  level: number
  charging: boolean
  at: string
  /** "phone" when the phone reported it, "you" when someone typed it. */
  source: "phone" | "you"
  /** Whether stretch mode was on. */
  stretch?: boolean
}

export type Drain = { perHour: number; hours: number }

/** Readings older than this don't describe days like today. */
const RECENT_HOURS = 72
/** A gap longer than this may hide a charge, so it isn't counted. */
const LONGEST_GAP_HOURS = 24

/**
 * Percent per hour, from pairs of readings in a row where the phone wasn't
 * charging and the level didn't rise. Null until there are at least two
 * hours and a 2% drop to go on. With `stretch`, only readings in that mode.
 */
export function drainPerHour(readings: BatteryReading[], now: Date, stretch?: boolean): Drain | null {
  const since = now.getTime() - RECENT_HOURS * 3_600_000
  const rs = readings.filter((r) => Date.parse(r.at) >= since).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  let drop = 0
  let hours = 0
  for (let n = 1; n < rs.length; n++) {
    const a = rs[n - 1]!
    const b = rs[n]!
    if (a.charging || b.charging || b.level > a.level) continue
    if (stretch !== undefined && (!!a.stretch !== stretch || !!b.stretch !== stretch)) continue
    const h = (Date.parse(b.at) - Date.parse(a.at)) / 3_600_000
    if (h <= 0 || h > LONGEST_GAP_HOURS) continue
    drop += a.level - b.level
    hours += h
  }
  if (hours < 2 || drop < 2) return null
  return { perHour: drop / hours, hours }
}

/** The hour taken as "evening". */
export const EVENING_HOUR = 21

/**
 * The battery left at 21:00 on each day, from `level` now at `perHour`.
 * Days whose evening has passed are left out. Never below zero.
 */
export function eveningLevels(level: number, perHour: number, now: Date, days: string[]): { day: string; level: number }[] {
  const out: { day: string; level: number }[] = []
  for (const day of days) {
    const [y, m, d] = day.split("-").map(Number)
    const evening = new Date(y!, m! - 1, d!, EVENING_HOUR)
    const h = (evening.getTime() - now.getTime()) / 3_600_000
    if (h < 0) continue
    out.push({ day, level: Math.max(0, Math.round(level - perHour * h)) })
  }
  return out
}
