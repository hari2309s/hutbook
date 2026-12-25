import type { TripSummary } from "../sync/trips.js"

// The calendar's sums (designs 74 to 78, D45). A day is a whole number: days
// since 1 January 1970, as calendar days with no time zone, so adding one is
// always the next day and nothing shifts on a phone set to another zone.

export type Day = number

export const dayAt = (y: number, m: number, d: number): Day => Date.UTC(y, m, d) / 864e5

export const dayOf = (iso: string): Day => dayAt(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))

export const isoOf = (n: Day): string => new Date(n * 864e5).toISOString().slice(0, 10)

/** Year, month (0 to 11), day of the month, and weekday with Monday as 0. */
export function parts(n: Day): { y: number; m: number; d: number; w: number } {
  const x = new Date(n * 864e5)
  return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), w: (x.getUTCDay() + 6) % 7 }
}

/** Today on this phone. */
export function today(now = new Date()): Day {
  return dayAt(now.getFullYear(), now.getMonth(), now.getDate())
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
export const WEEKDAY_HEADS = WEEKDAYS

/** "Fri 17 Sep", with the year when it isn't `year`: "Fri 17 Sep 2028". */
export function short(n: Day, year: number): string {
  const p = parts(n)
  return `${WEEKDAYS[p.w]} ${p.d} ${MONTHS[p.m]!.slice(0, 3)}${p.y === year ? "" : ` ${p.y}`}`
}

/** "6 to 12 Sep", "30 Sep to 2 Oct", or "6 Sep" for one day. */
export function span(a: Day, b: Day): string {
  const p = parts(a)
  const q = parts(b)
  const s = (x: typeof p) => `${x.d} ${MONTHS[x.m]!.slice(0, 3)}`
  return a === b ? s(p) : p.m === q.m && p.y === q.y ? `${p.d} to ${s(q)}` : `${s(p)} to ${s(q)}`
}

/** A trip on the calendar: its first and last day. */
export type CalTrip = { id: string; name: string; a: Day; b: Day }

/** Trips with dates, first first. Archived trips are left off (the list has none). */
export function calendarTrips(trips: readonly TripSummary[]): CalTrip[] {
  const out: CalTrip[] = []
  for (const t of trips) {
    if (t.archived || !t.plan.dates) continue
    const a = dayOf(t.plan.dates.start)
    const b = dayOf(t.plan.dates.end)
    out.push({ id: t.id, name: t.plan.name || "A trip", a: Math.min(a, b), b: Math.max(a, b) })
  }
  return out.sort((x, y) => x.a - y.a || x.b - y.b)
}

export const tripOn = (trips: readonly CalTrip[], n: Day) => trips.find((t) => n >= t.a && n <= t.b)

/**
 * The last day a trip starting on `a` can have, and why: a trip lasts up to
 * a year, and a day belongs to one trip only (D44), so it ends before the
 * next trip starts.
 */
export function limitFor(a: Day, trips: readonly CalTrip[], year: number): { end: Day; why: string } {
  const p = parts(a)
  const yearOn = dayAt(p.y + 1, p.m, p.d) - 1
  const next = trips.find((t) => t.a > a)
  if (next && next.a - 1 <= yearOn) {
    const end = next.a - 1
    return { end, why: `${next.name} starts on ${short(next.a, year)}, so this trip ends ${end === a ? "on" : "by"} ${short(end, year)}.` }
  }
  return { end: yearOn, why: `A trip can last up to one year, so this one ends by ${short(yearOn, year)}.` }
}

/** Months are counted from year 0: `y * 12 + m`, so the next is one more. */
export type MonthKey = number
export const monthKey = (n: Day): MonthKey => {
  const p = parts(n)
  return p.y * 12 + p.m
}
export const monthName = (k: MonthKey) => `${MONTHS[k % 12]} ${Math.floor(k / 12)}`

/** Where a taken day's number goes, if the trip's name leaves room for it. */
export type Seen = "top" | "left" | "right" | "mid" | ""

/** One trip's bar across one week. */
export type Band = {
  id: string
  name: string
  /** Columns 1 to 7, the end not included, as CSS grid lines. */
  from: number
  to: number
  /** Whether the trip starts and ends in this week: only then has the bar its side. */
  start: boolean
  end: boolean
  /** The name fits on one line in 16 px. */
  oneLine: boolean
  days: number
}

export type Week = {
  /** The Monday, which may be in the month before. */
  mon: Day
  /** The first and last day of this month in the week. */
  a: Day
  b: Day
  bands: Band[]
  seen: Map<Day, Seen>
}

/** The weeks of a month, with the trips' bars and where their day numbers show. `cell` is a column's width. */
export function monthWeeks(k: MonthKey, trips: readonly CalTrip[], cell: number): Week[] {
  const y = Math.floor(k / 12)
  const m = k % 12
  const first = dayAt(y, m, 1)
  const last = dayAt(y, m + 1, 1) - 1
  const weeks: Week[] = []
  for (let mon = first - parts(first).w; mon <= last; mon += 7) {
    const a = Math.max(mon, first)
    const b = Math.min(mon + 6, last)
    const week: Week = { mon, a, b, bands: [], seen: new Map() }
    for (const t of trips) {
      if (t.a > b || t.b < a) continue
      const p = Math.max(t.a, a)
      const q = Math.min(t.b, b)
      const n = q - p + 1
      // Measured on the designs: about 7.7 px a letter at 16 px.
      const wide = t.name.length * 7.7
      const oneLine = n > 3 && wide <= (n - 2) * cell
      const mid = (p + q) / 2
      for (let x = p; x <= q; x += 1) {
        const edge = x === p || x === q
        week.seen.set(
          x,
          n === 1 ? "top" : n === 2 ? "" : n === 3 ? (x === p ? "left" : x === q ? "right" : "") : oneLine ? (Math.abs(x - mid) * cell - 12 > wide / 2 ? "mid" : "") : edge ? "mid" : "",
        )
      }
      week.bands.push({ id: t.id, name: t.name, from: p - mon + 1, to: q - mon + 2, start: p === t.a, end: q === t.b, oneLine, days: n })
    }
    weeks.push(week)
  }
  return weeks
}

/** Room around the name inside a bar, from the designs, so the day numbers beside it stay clear. */
export function bandPadding(b: Band): string {
  return b.days === 1 ? "19px 2px 0" : b.oneLine ? "3px 0 0" : b.days === 2 ? "3px 4px 0" : b.days === 3 ? "3px 24px 0" : "3px 46px 0"
}

/** "Next: Berlin to Trieste, in 5 days", or the trip on now, for the tablet's footer. */
export function soonWords(trips: readonly CalTrip[], now: Day): string {
  const on = tripOn(trips, now)
  if (on) {
    const left = on.b - now
    return `Now: ${on.name}, ${left === 0 ? "its last day" : left === 1 ? "until tomorrow" : `${left + 1} days left`}`
  }
  const next = trips.find((t) => t.a > now)
  if (!next) return "No trips coming up."
  const away = next.a - now
  return `Next: ${next.name}, ${away === 1 ? "tomorrow" : `in ${away} days`}`
}

/** The picked days in words, in three parts: plain, serif, plain. */
export function pickedWords(a: Day | null, b: Day | null, year: number): [string, string, string] {
  if (a === null) return ["No days picked yet", "", ""]
  if (b === null) return ["", short(a, year), ", or tap a last day"]
  const len = b - a + 1
  return ["", len === 1 ? short(a, year) : `${short(a, year)} to ${short(b, year)}`, `, ${len} ${len === 1 ? "day" : "days"}`]
}
