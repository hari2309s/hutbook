import { BODY_GAP } from "./bookHtml.js"
import { howManyFit, laterSheets, layoutPhotos, READABLE, type RowPhoto } from "./photoRows.js"

// Which blocks of a day go on which sheet (D52, from the designs' rules). No
// plan line, map or photo is split between sheets. A sheet that carries on a
// day repeats its date and title. The heights come from the real page,
// measured in the browser with the book's own fonts (makeBook.ts).

export type DayMeasures = {
  head: number
  /** Each plan line's height. */
  plan: number[]
  /** 0 when the day has none. */
  says: number
  walk: number
  map: number
}

export type Part =
  | { t: "head" }
  | { t: "plan"; from: number; to: number }
  | { t: "says" }
  | { t: "walk" }
  | { t: "map" }
  | { t: "photos"; from: number; to: number; rows: number[]; width: number }

export type DaySheet = { more: boolean; parts: Part[] }

/** The most photos on one sheet. */
const MOST_ON_SHEET = 6

/** A day's sheets, in a body `space` px high and `width` px wide. */
export function paginateDay(day: { hike: boolean; photos: RowPhoto[] }, m: DayMeasures, space: number, width: number): DaySheet[] {
  const sheets: DaySheet[] = []
  let cur!: DaySheet
  let used = 0
  const start = (more: boolean) => {
    cur = { more, parts: [{ t: "head" }] }
    sheets.push(cur)
    used = m.head
  }
  const fits = (h: number) => used + BODY_GAP + h <= space
  const put = (part: Part, h: number) => {
    if (!fits(h) && cur.parts.length > 1) start(true)
    cur.parts.push(part)
    used += BODY_GAP + h
  }
  start(false)

  let i = 0
  while (i < m.plan.length) {
    if (!fits(m.plan[i]!) && cur.parts.length > 1) start(true)
    const from = i
    let h = 0
    while (i < m.plan.length && used + BODY_GAP + h + m.plan[i]! <= space) h += m.plan[i++]!
    // A line taller than a sheet goes on one by itself.
    if (i === from) h = m.plan[i++]!
    cur.parts.push({ t: "plan", from, to: i })
    used += BODY_GAP + h
    if (i < m.plan.length) start(true)
  }
  if (m.says > 0) put({ t: "says" }, m.says)
  if (m.walk > 0) put({ t: "walk" }, m.walk)
  if (m.map > 0) put({ t: "map" }, m.map)

  const photos = day.photos
  if (photos.length === 0) return sheets
  // A hiking day: words, track and climb first, photos on the next sheet.
  if (day.hike && cur.parts.length > 1) start(true)
  let at = 0
  const room = space - used - BODY_GAP
  let first = 0
  if (!day.hike && photos.length <= 4) {
    const all = layoutPhotos(photos, width, room)
    first = all.height <= room + 0.5 && all.smallest >= READABLE ? photos.length : howManyFit(photos, width, room)
  } else first = howManyFit(photos, width, room, Math.min(MOST_ON_SHEET, photos.length))
  if (first > 0) {
    const b = layoutPhotos(photos.slice(0, first), width, room)
    cur.parts.push({ t: "photos", from: 0, to: first, rows: b.rows, width: b.width })
    at = first
  }
  const fresh = space - m.head - BODY_GAP
  while (at < photos.length) {
    start(true)
    const want = laterSheets(photos.length - at)[0]!
    const take = Math.max(1, howManyFit(photos.slice(at), width, fresh, want))
    const b = layoutPhotos(photos.slice(at, at + take), width, fresh)
    cur.parts.push({ t: "photos", from: at, to: at + take, rows: b.rows, width: b.width })
    at += take
  }
  return sheets
}

export type OverviewPart = { t: "title" } | { t: "maps" } | { t: "glance"; from: number; to: number }

/** The whole-trip sheet (design 86): the title, the maps, then the days, carried on to more sheets if there are many. */
export function paginateOverview(m: { title: number; maps: number; glance: number[] }, space: number): OverviewPart[][] {
  const sheets: OverviewPart[][] = [[{ t: "title" }]]
  let used = m.title
  if (m.maps > 0) {
    sheets[0]!.push({ t: "maps" })
    used += BODY_GAP + m.maps
  }
  let i = 0
  while (i < m.glance.length) {
    const from = i
    let h = 0
    while (i < m.glance.length && used + BODY_GAP + h + m.glance[i]! <= space) h += m.glance[i++]!
    if (i === from) {
      if (sheets.at(-1)!.length > 0) {
        sheets.push([])
        used = -BODY_GAP
        continue
      }
      h = m.glance[i++]!
    }
    sheets.at(-1)!.push({ t: "glance", from, to: i })
    used += BODY_GAP + h
    if (i < m.glance.length) {
      sheets.push([])
      used = -BODY_GAP
    }
  }
  return sheets
}
