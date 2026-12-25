import type { PlanItem } from "@hutbook/core"

// Free time in a day, from the planned times (screens 57 and 59). Pure, so
// it can be tested. Times are the plan's own clock times ("14:00"), never
// moved between time zones. Only items with a time count: an item without
// one has no place in the clock, so it neither fills nor frees time.

const DAY_START = 7 * 60 // nothing is suggested before 07:00
const DAY_END = 22 * 60 // or after 22:00
const ASSUMED_MIN = 60 // an item with no end time is taken to last an hour
const BUFFER_MIN = 30 // room to get there
const NEED_MIN = 60 // a suggestion leaves at least an hour before the next thing

/** "14:30" → 870. Anything unreadable: undefined. */
export function minutesOf(local: string | undefined): number | undefined {
  const m = local ? /(\d{1,2}):(\d{2})$/.exec(local) : null
  if (!m) return undefined
  const h = Number(m[1])
  const min = Number(m[2])
  return h < 24 && min < 60 ? h * 60 + min : undefined
}

/** 870 → "14:30". */
export function localOf(minutes: number): string {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)))
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
}

export type FreeWindow = {
  from: number
  /** Minutes, or DAY_END when nothing else is planned later. */
  until: number
  /** The planned item the window ends at, if any. */
  next?: PlanItem
}

/** The day's timed items, in clock order, each with when it starts and ends. */
function busy(items: readonly PlanItem[]): { item: PlanItem; from: number; until: number }[] {
  const out: { item: PlanItem; from: number; until: number }[] = []
  for (const item of items) {
    const from = minutesOf(item.time?.local)
    if (from === undefined) continue
    const end = minutesOf(item.until?.local)
    out.push({ item, from, until: end !== undefined && end > from ? end : from + ASSUMED_MIN })
  }
  return out.sort((a, b) => a.from - b.from)
}

/** Stretches with nothing planned, between 07:00 and 22:00. */
export function freeWindows(items: readonly PlanItem[]): FreeWindow[] {
  const out: FreeWindow[] = []
  let from = DAY_START
  for (const b of busy(items)) {
    if (b.from > from) out.push({ from, until: b.from, next: b.item })
    from = Math.max(from, b.until)
  }
  if (from < DAY_END) out.push({ from, until: DAY_END })
  return out
}

/**
 * Up to `max` times worth suggesting: in each free stretch, half an hour
 * after it starts, on the half hour, if that leaves an hour before the
 * next thing. "13:30 until 16:00" suggests 14:00.
 */
export function timeOptions(items: readonly PlanItem[], max = 2): { local: string; window: FreeWindow }[] {
  const out: { local: string; window: FreeWindow }[] = []
  for (const w of freeWindows(items)) {
    // The first stretch of the day starts at 07:00 itself: no travel buffer before the first plan.
    const start = w.from === DAY_START ? DAY_START + 2 * 60 : w.from + BUFFER_MIN
    const at = Math.ceil(start / 30) * 30
    if (at + NEED_MIN <= w.until) out.push({ local: localOf(at), window: w })
    if (out.length >= max) break
  }
  return out
}

/** A time for a new line: the first good free time, else an hour after the last plan, else 09:00. */
export function suggestTime(items: readonly PlanItem[]): string {
  const first = timeOptions(items, 1)[0]
  if (first) return first.local
  const last = busy(items).at(-1)
  return last ? localOf(Math.min(DAY_END, Math.ceil((last.from + ASSUMED_MIN) / 30) * 30)) : "09:00"
}

/**
 * Where an item at `local` goes among the day's items: after every timed
 * item at or before it, before the first one after it. Items with no time
 * keep their places.
 */
export function indexForTime(items: readonly PlanItem[], local: string): number {
  const t = minutesOf(local)
  if (t === undefined) return items.length
  const later = items.findIndex((i) => {
    const m = minutesOf(i.time?.local)
    return m !== undefined && m > t
  })
  return later < 0 ? items.length : later
}

/** The free stretch a time falls in, if it falls in one. */
export function windowAt(items: readonly PlanItem[], local: string): FreeWindow | undefined {
  const t = minutesOf(local)
  if (t === undefined) return undefined
  return freeWindows(items).find((w) => w.from <= t && t < w.until)
}

/** 120 → "two hours", 90 → "an hour and a half", 30 → "half an hour". */
export function durationWords(minutes: number): string {
  const WORDS = ["no time", "an hour", "two hours", "three hours", "four hours", "five hours", "six hours"]
  if (minutes < 45) return minutes <= 0 ? WORDS[0]! : minutes >= 25 ? "half an hour" : `${minutes} minutes`
  const halves = Math.round(minutes / 30)
  const hours = Math.floor(halves / 2)
  const half = halves % 2 === 1
  const base = hours < WORDS.length ? WORDS[hours]! : `${hours} hours`
  if (!half) return base
  if (hours === 1) return "an hour and a half"
  // "three and a half hours"
  return `${base.replace(/ hours$/, "")} and a half hours`
}
