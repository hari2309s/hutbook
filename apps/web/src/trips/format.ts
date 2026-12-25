import type { PlanDoc, PlanItem } from "@hutbook/core"

// Dates are calendar days with no time zone, so format them as UTC: the label
// never shifts by a day on a phone set to another zone.

const at = (date: string) => new Date(`${date}T00:00:00Z`)
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o })

const dayLabel = fmt({ weekday: "short", day: "numeric", month: "short" })
const weekday = fmt({ weekday: "short" })
const dayNumber = fmt({ day: "numeric" })
const monthLong = fmt({ month: "long" })
const dayMonth = fmt({ weekday: "short", day: "numeric", month: "long" })
const dayOnly = fmt({ weekday: "short", day: "numeric" })

/** "Wed 8 Sep" */
export function formatDay(date: string): string {
  // Built from parts: some browsers write "Sept", the designs use three letters.
  const parts = Object.fromEntries(dayLabel.formatToParts(at(date)).map((p) => [p.type, p.value]))
  return `${parts.weekday} ${parts.day} ${parts.month?.slice(0, 3)}`
}

/** "Saturday 4 September", for screen readers. */
export function formatLongDay(date: string): string {
  return longDay.format(at(date))
}
const longDay = fmt({ weekday: "long", day: "numeric", month: "long" })

/** "Wed 8 September". */
export function formatMidDay(date: string): string {
  return midDay.format(at(date))
}
const midDay = fmt({ weekday: "short", day: "numeric", month: "long" })

export function formatWeekday(date: string): string {
  return weekday.format(at(date))
}

/** "May", three letters, as on the date squares in design 01. */
export function formatMonthShort(date: string): string {
  return (monthLong.format(at(date)) ?? "").slice(0, 3)
}

export function formatDayNumber(date: string): string {
  return dayNumber.format(at(date))
}

/** "Fri 15 to Sun 17 October", or "Not dated yet". */
export function formatRange(dates: PlanDoc["dates"]): string {
  if (!dates) return "No dates yet"
  const { start, end } = dates
  if (start === end) return dayMonth.format(at(start)).replace(",", "")
  const sameMonth = start.slice(0, 7) === end.slice(0, 7)
  const first = sameMonth ? dayOnly.format(at(start)) : dayMonth.format(at(start))
  return `${first} to ${dayMonth.format(at(end))}`.replaceAll(",", "")
}

export function countLabel(n: number): string {
  return n === 0 ? "Nothing planned yet" : n === 1 ? "1 thing planned" : `${n} things planned`
}

/** Who added an item, in words: "You", their name, or "Someone". */
export function whoAdded(plan: PlanDoc, item: PlanItem, me: string): string {
  if (item.by === me) return "You"
  return plan.members[item.by]?.name || "Someone"
}

export const KIND_WORDS: Record<PlanItem["kind"], string> = {
  note: "Note",
  place: "Place",
  stay: "Stay",
  transit: "Travel",
}

export type TripWhen = "now" | "coming" | "undated" | "past"

/** Today on this phone, as a calendar day ("2026-12-23"). */
export function todayString(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

const daysBetween = (a: string, b: string) => Math.round((at(b).getTime() - at(a).getTime()) / 86_400_000)

/** Where a trip sits against today, with words for its label. */
export function tripWhen(dates: PlanDoc["dates"], today: string): { when: TripWhen; label: string } {
  if (!dates) return { when: "undated", label: "No dates yet" }
  if (dates.end < today) {
    const ago = daysBetween(dates.end, today)
    const label =
      ago === 1 ? "Ended yesterday" : ago < 14 ? `Ended ${ago} days ago` : ago < 60 ? `Ended ${Math.round(ago / 7)} weeks ago` : ago < 365 ? `Ended ${Math.round(ago / 30)} months ago` : "Ended over a year ago"
    return { when: "past", label }
  }
  if (dates.start <= today) {
    const day = daysBetween(dates.start, today) + 1
    const total = daysBetween(dates.start, dates.end) + 1
    return { when: "now", label: total === 1 ? "Today" : `Now, day ${day} of ${total}` }
  }
  const away = daysBetween(today, dates.start)
  const label = away === 1 ? "Tomorrow" : away < 14 ? `In ${away} days` : away < 60 ? `In ${Math.round(away / 7)} weeks` : away < 365 ? `In ${Math.round(away / 30)} months` : "In over a year"
  return { when: "coming", label }
}

/**
 * The line under a trip's name in Your trips (D49): when it is, then who's
 * going. "Day 3 of 5, with Carol", "In 6 weeks, with Lena", "Ended 6 weeks
 * ago, just you". `people` is "Just you" or the others' names.
 */
export function tripLine(when: TripWhen, label: string, people: string): string {
  if (when === "undated") return people
  const who = people === "Just you" ? "just you" : `with ${people}`
  // Under the "Now" heading, "Now," would be said twice.
  const time = when === "now" ? label.replace(/^Now, d/, "D") : label
  return `${time}, ${who}`
}

// Moments (an ISO time or milliseconds), in this phone's time zone. Each
// line below has its own shape on screen; they share these pieces.

/** "08:10", or "8:10 AM", as this phone shows times. */
export function clockTime(d: Date): string {
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
}

/**
 * A planned time ("2026-08-09T08:10" or "08:10"), as this phone shows times:
 * "08:10", or "8:10" with "AM". Never moved to another time zone: it is the
 * time on the clock where the plan happens.
 */
export function planClockParts(local: string): { time: string; period: string } {
  const m = /(\d{1,2}):(\d{2})$/.exec(local)
  if (!m) return { time: local, period: "" }
  const parts = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).formatToParts(new Date(Date.UTC(2000, 0, 1, Number(m[1]), Number(m[2]))))
  return {
    time: parts.filter((p) => p.type !== "dayPeriod").map((p) => p.value).join("").trim(),
    period: parts.filter((p) => p.type === "dayPeriod").map((p) => p.value).join(""),
  }
}

/** A planned time on one line: "08:10" or "8:10 AM". */
export function planClock(local: string): string {
  const { time, period } = planClockParts(local)
  return period ? `${time} ${period}` : time
}

/** A planned day and time: "Mon 9 Aug, 08:10", or just the time if it has no day. */
export function planWhen(local: string): string {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(local)?.[0]
  return day ? `${formatDay(day)}, ${planClock(local)}` : planClock(local)
}

/** "today", or the day in one of four shapes: "9/8", "9 Aug", "9 August" or "Mon 9 Aug". */
function dayWords(d: Date, shape: "numeric" | "short" | "long" | "day"): string {
  const day = todayString(d)
  if (day === todayString()) return "today"
  if (shape === "numeric") return `${d.getDate()}/${d.getMonth() + 1}`
  if (shape === "day") return formatDay(day)
  return d.toLocaleDateString(undefined, { day: "numeric", month: shape })
}

/** "today", or "Mon 9 Aug". */
export function dayWhen(iso: string): string {
  return dayWords(new Date(iso), "day")
}

/** "today, 08:10", or "Mon 9 Aug, 08:10". */
export function backupWhen(iso: string): string {
  const d = new Date(iso)
  return `${dayWords(d, "day")}, ${clockTime(d)}`
}

/** "today 14:12", or "21 Dec 14:12": when a cost or a clashing stay was
 *  added, by the clock of the phone that added it. */
export function addedWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "at an unknown time"
  return `${dayWords(d, "short")} ${clockTime(d)}`
}

/** "today 14:12", or "21 Dec 2:12 PM": when changes arrived from another phone. */
export function arrivedWhen(ms: number): string {
  const d = new Date(ms)
  return `${dayWords(d, "short")} ${clockTime(d)}`
}

/** "today 08:10", or "9/8 8:10 AM": short enough for a list
 *  row. `join` goes between the day and the time. */
export function rowWhen(at: number | string, join = " "): string {
  const d = new Date(at)
  return `${dayWords(d, "numeric")}${join}${clockTime(d)}`
}

/** "today at 08:10", or "9 August at 08:10"; "earlier" if unreadable. */
export function savedWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "earlier"
  return `${dayWords(d, "long")} at ${clockTime(d)}`
}

/** "140 km", "8.5 km", "under 1 km". Rounded, because a straight line is only a guide. */
export function kmWords(km: number): string {
  if (km < 1) return "under 1 km"
  if (km < 10) return `${km.toFixed(1).replace(/\.0$/, "")} km`
  if (km < 100) return `${Math.round(km)} km`
  return `${Math.round(km / 10) * 10} km`
}
