// Planned times are wall-clock times where the trip is ("09:30 in Ljubljana").
// The weather is for real instants, so turn one into the other with the
// phone's own time zone data (Intl), correct across summer-time changes.

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz)
  if (!f) {
    // Throws RangeError for a zone the phone doesn't know.
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
    formatters.set(tz, f)
  }
  return f
}

/** How far the zone's wall clock is ahead of UTC at instant `t`, in ms. */
function offsetAt(tz: string, t: number): number {
  const parts: Record<string, number> = {}
  for (const p of formatter(tz).formatToParts(new Date(t))) {
    if (p.type !== "literal") parts[p.type] = Number(p.value)
  }
  const hour = parts.hour === 24 ? 0 : (parts.hour ?? 0)
  const wall = Date.UTC(parts.year ?? 0, (parts.month ?? 1) - 1, parts.day ?? 1, hour, parts.minute ?? 0, parts.second ?? 0)
  // Intl drops milliseconds: compare whole seconds.
  return wall - Math.floor(t / 1000) * 1000
}

const DAY_MS = 86_400_000

function parseDay(day: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!m) throw new RangeError(`Not a day: ${day}`)
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const check = new Date(Date.UTC(y, mo - 1, d))
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) throw new RangeError(`Not a day: ${day}`)
  return [y, mo, d]
}

/**
 * The real instant of a planned local time on a day in a time zone.
 * `local` is "HH:MM", or longer ending in "HH:MM" (only the last 5 characters count).
 * A time skipped when clocks go forward moves on by the gap (02:30 becomes 03:30);
 * a time that happens twice when clocks go back is the first one.
 * Throws RangeError for a day, time or zone it can't read.
 */
export function plannedInstant(day: string, local: string, tz: string): Date {
  const [y, mo, d] = parseDay(day)
  const m = /^(\d{2}):(\d{2})$/.exec(local.slice(-5))
  if (!m) throw new RangeError(`Not a time: ${local}`)
  const h = Number(m[1])
  const mi = Number(m[2])
  if (h > 23 || mi > 59) throw new RangeError(`Not a time: ${local}`)

  // The wall time as if it were UTC, then try each offset in force nearby.
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  const before = offsetAt(tz, wall - DAY_MS)
  const offsets = new Set([before, offsetAt(tz, wall), offsetAt(tz, wall + DAY_MS)])
  let best: number | undefined
  for (const o of offsets) {
    const t = wall - o
    if (offsetAt(tz, t) === o && (best === undefined || t < best)) best = t
  }
  // No offset fits: the time was skipped. Read it with the offset from before the change.
  return new Date(best ?? wall - before)
}

/** The day `n` days after `day` (n may be negative). Both "YYYY-MM-DD". */
export function addDaysTo(day: string, n: number): string {
  const [y, mo, d] = parseDay(day)
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10)
}
