import type { DateString } from "@hutbook/core"

// Design 14: what the app can read from a line typed any way you like.
// It only recognises things it can be sure of: a weekday or date that falls
// in the trip, a clock time, a part of the day. Places are looked up by the
// caller in the town list on this phone. The words themselves are always
// kept exactly as written.

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
const PARTS = ["morning", "afternoon", "evening", "night", "lunch", "breakfast", "dinner"] as const
export type DayPart = (typeof PARTS)[number]

export type ReadDay = { day: DateString; words: string }
export type Read = { day?: ReadDay; part?: DayPart; time?: string }

const weekdayOf = (d: DateString) => new Date(`${d}T12:00:00Z`).getUTCDay()

export function readWords(text: string, days: DateString[], today: DateString): Read {
  const lower = text.toLowerCase()
  const out: Read = {}

  // A clock time: 16:00, 9.30, 4pm, 4 pm.
  const clock = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/.exec(lower)
  const ampm = /\b(1[0-2]|0?[1-9])(?:[:.]([0-5]\d))?\s?(am|pm)\b/.exec(lower)
  if (clock) out.time = `${clock[1]!.padStart(2, "0")}:${clock[2]}`
  else if (ampm) {
    let h = Number(ampm[1]) % 12
    if (ampm[3] === "pm") h += 12
    out.time = `${String(h).padStart(2, "0")}:${ampm[2] ?? "00"}`
  }

  for (const p of PARTS) if (new RegExp(`\\b${p}\\b`).test(lower)) out.part ??= p

  // Today and tomorrow, when they fall in the trip.
  const tomorrow = new Date(`${today}T12:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const tomorrowString = tomorrow.toISOString().slice(0, 10)
  if (/\btomorrow\b/.test(lower) && days.includes(tomorrowString)) out.day = { day: tomorrowString, words: "tomorrow" }
  else if (/\btoday\b/.test(lower) && days.includes(today)) out.day = { day: today, words: "today" }

  // A date: "9 Sep", "9th September", "Sep 9".
  if (!out.day) {
    const m1 = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b/.exec(lower)
    const m2 = /\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b/.exec(lower)
    for (const [n, mon] of [m1 ? [m1[1]!, m1[2]!] : null, m2 ? [m2[2]!, m2[1]!] : null].filter(Boolean) as [string, string][]) {
      const month = MONTHS.findIndex((m) => m.startsWith(mon) && mon.length >= 3)
      if (month < 0) continue
      const hit = days.find((d) => Number(d.slice(5, 7)) === month + 1 && Number(d.slice(8, 10)) === Number(n))
      if (hit) {
        out.day = { day: hit, words: `${n} ${mon}` }
        break
      }
    }
  }

  // A weekday: the first trip day with that name, from today on if the trip has started.
  if (!out.day) {
    for (const [i, name] of WEEKDAYS.entries()) {
      const m = new RegExp(`\\b(${name}|${name.slice(0, 3)})\\b`).exec(lower)
      if (!m) continue
      const matching = days.filter((d) => weekdayOf(d) === i)
      const hit = matching.find((d) => d >= today) ?? matching[0]
      if (hit) {
        out.day = { day: hit, words: m[1]! }
        break
      }
    }
  }
  return out
}

/** Runs of words that could name a place: capitalised words, up to three together. */
export function placeGuesses(text: string): string[] {
  const skip = new Set([...WEEKDAYS, ...WEEKDAYS.map((d) => d.slice(0, 3)), ...MONTHS, ...MONTHS.map((m) => m.slice(0, 3)), ...PARTS, "today", "tomorrow", "then", "and", "the", "a", "at", "in", "on", "to"].map((w) => w.toLowerCase()))
  const words = text.split(/[\s,.;!?]+/).filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!
    if (!/^\p{Lu}/u.test(w) || skip.has(w.toLowerCase())) continue
    for (let n = Math.min(3, words.length - i); n >= 1; n--) out.push(words.slice(i, i + n).join(" "))
  }
  return [...new Set(out)]
}
