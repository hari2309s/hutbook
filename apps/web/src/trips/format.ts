import type { PlanDoc, PlanItem } from "@hutbook/core"

// Dates are calendar days with no time zone, so format them as UTC: the label
// never shifts by a day on a phone set to another zone.

const at = (date: string) => new Date(`${date}T00:00:00Z`)
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o })

const dayLabel = fmt({ weekday: "short", day: "numeric", month: "short" })
const weekday = fmt({ weekday: "short" })
const dayNumber = fmt({ day: "numeric" })
const dayMonth = fmt({ weekday: "short", day: "numeric", month: "long" })
const dayOnly = fmt({ weekday: "short", day: "numeric" })

/** "Wed 8 Sep" */
export function formatDay(date: string): string {
  // Built from parts: some browsers write "Sept", the designs use three letters.
  const parts = Object.fromEntries(dayLabel.formatToParts(at(date)).map((p) => [p.type, p.value]))
  return `${parts.weekday} ${parts.day} ${parts.month?.slice(0, 3)}`
}

export function formatWeekday(date: string): string {
  return weekday.format(at(date))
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
