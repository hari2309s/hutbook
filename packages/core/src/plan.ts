import { orderKeyBetween } from "./list.js"
import type { Cost } from "./money.js"
import type { Companion, PackItem } from "./packing.js"
import type { DriveLeg } from "./drive.js"
import type { BookPage, HutDetails } from "./hut.js"
import type { Guest } from "./wedding.js"
import type { StoryPhoto } from "./photos.js"

// The plan document: one per trip, shared with everyone planning it.
// docs/ARCHITECTURE.md, "Data and conflict rules". Rules kept here:
// - An item's day and position are one value (`slot`), replaced together.
// - Items are archived, never removed.
// - Text is kept exactly as the person wrote it.
// - Changes to this shape only add fields; `schemaVersion` says which.

export const PLAN_SCHEMA_VERSION = 1

/** Device ID of whoever made a change. */
export type PersonId = string

/** The trip kinds on design 08-New. Each switches on its own tools later. */
export const TRIP_KINDS = ["remote", "train", "car", "family", "celebration"] as const
export type TripKind = (typeof TRIP_KINDS)[number]

export const ITEM_KINDS = ["note", "place", "stay", "transit"] as const
export type ItemKind = (typeof ITEM_KINDS)[number]

/** A calendar date, "YYYY-MM-DD", with no time zone. */
export type DateString = string

/** Where an item sits: a day (or none yet) and its place in that day. Replaced as one value. */
export type Slot = { day: DateString | null; order: string }

/** A planned time, as the person typed it, in the place's own time zone. */
export type PlannedTime = { local: string; tz: string; checkedAt?: string }

/** A place someone picked from a search, with where the position came from. Never moved or rounded. */
export type Place = { name: string; lat: number; lon: number; source: string }

/**
 * A file linked from an item: a ticket PDF or a photo. The file itself stays
 * in phone storage, never in this document; this only names it. Added by D11.
 */
export type Attachment = {
  id: string
  name: string
  /** MIME type as the phone reported it. */
  type: string
  size: number
  by: PersonId
  addedAt: string
  /** Archive, never delete. */
  archived?: boolean
}

export type PlanItem = {
  id: string
  kind: ItemKind
  /** Always kept as the person wrote it. */
  text: string
  place?: Place
  slot: Slot
  time?: PlannedTime
  votes: Record<PersonId, 1 | -1>
  claims: Record<PersonId, "booking" | "booked">
  pinned?: { source: string; fetchedAt: string; value: string }
  archived?: boolean
  /** Files linked from this item, keyed by attachment id. Added by D11. */
  files?: Record<string, Attachment>
  /** Who added it, and when (their phone's clock, ISO). Added by D8. */
  by: PersonId
  addedAt: string
  /** When it ends, as typed, in the same time zone as `time` (design 15). */
  until?: PlannedTime
  /** A note for everyone on the trip (design 15), kept as written. */
  note?: string
  /**
   * Ideas to pick one from, for this time (design 13), keyed by id. Each is
   * written once and archived, never removed.
   */
  options?: Record<string, ItemOption>
  /** Which idea each person picked, keyed by person. Each writes only their own. */
  picks?: Record<PersonId, string>
  /** A part guests are invited to (design 27). */
  forGuests?: boolean
}

export type ItemOption = { id: string; text: string; by: PersonId; addedAt: string; archived?: boolean }

export type PlanDoc = {
  schemaVersion: number
  name: string
  /** First and last day, replaced as one value. Null until someone picks dates. */
  dates: { start: DateString; end: DateString } | null
  /** The main place, if someone picked one. Added by D9. */
  where?: Place
  kinds: Partial<Record<TripKind, boolean>>
  /** A short title per day ("Ljubljana to Trieste"). Keyed by date, one plain value each. */
  dayTitles: Record<DateString, string>
  items: Record<string, PlanItem>
  /** Keyed by device ID. Each device writes only its own entry. */
  members: Record<PersonId, { name: string }>
  /**
   * Emergency phone numbers per country the trip visits (ISO code), looked
   * up while planning with internet. Each country is one value, replaced
   * whole. Added by D16.
   */
  emergency?: Record<string, CountryNumbers>
  /** Money: entries only ever added, keyed by id. Balances are calculated (money.ts). */
  costs?: Record<string, Cost>
  /**
   * The trip's currency, an ISO 4217 code, chosen while it has no costs
   * (D54). Absent means euros. Once there are costs, the trip's currency is
   * that of its oldest cost (tripCurrency in money.ts).
   */
  currency?: string
  /** The packing list, keyed by id. Archived, never removed (packing.ts). */
  packing?: Record<string, PackItem>
  /** People on the trip without a phone, keyed by id. */
  companions?: Record<string, Companion>
  /**
   * A line to remember each day by (design 40), keyed by day, then by who
   * wrote it. Each person writes only their own line. `outOfBook`: still
   * shared with the trip, but left out of every book and trip page (D53).
   */
  memories?: Record<DateString, Record<PersonId, DayLine>>
  /** Who drives into each stop, keyed by the stop's item id (drive.ts). */
  drives?: Record<string, DriveLeg>
  /** Hut details written by people on the trip, keyed by the stay's item id (hut.ts). */
  huts?: Record<string, HutDetails>
  /** The trip's own hut book, keyed by the stay's item id, then page id (hut.ts). */
  hutBook?: Record<string, Record<string, BookPage>>
  /**
   * People taken off the trip (design 19), keyed by person. Phones that have
   * this stop syncing the trip with them. What they added stays. Bringing
   * someone back sets `back`; the entry itself stays.
   */
  removed?: Record<PersonId, { by: PersonId; at: string; back?: string }>
  /** Guests of a celebration, keyed by id (wedding.ts, designs 27 and 28). */
  guests?: Record<string, Guest>
  /**
   * No longer written: each phone keeps its own photo book (photos.ts, D52).
   * Photos noted here from 25 to 26 December 2026 (D51) stay, never
   * removed, and are copied once onto the phone that has their pictures.
   */
  photos?: Record<string, StoryPhoto>
  /** No longer written, as `photos`. */
  coverPhoto?: string
}

export type NumberUse = "police" | "ambulance" | "fire" | "general"

export type CountryNumbers = {
  numbers: { number: string; use: NumberUse }[]
  /** Where the numbers came from, shown with them. */
  source: string
  /** When they were looked up (ISO). */
  checkedAt: string
}

export type PlanChange = (d: PlanDoc) => void

/** Longest trip the day list will show. Longer ranges are refused. */
export const MAX_TRIP_DAYS = 366

// ---------------------------------------------------------------- creating

export type NewPlan = {
  name: string
  dates: { start: DateString; end: DateString } | null
  kinds: readonly TripKind[]
  by: PersonId
  byName: string
  where?: Place
}

/** The first contents of a new plan document, for `repo.create(...)`. */
export function newPlan(p: NewPlan): PlanDoc {
  if (p.dates) checkDates(p.dates)
  const kinds: Partial<Record<TripKind, boolean>> = {}
  for (const k of p.kinds) kinds[k] = true
  const plan: PlanDoc = {
    schemaVersion: PLAN_SCHEMA_VERSION,
    name: p.name,
    dates: p.dates ? { start: p.dates.start, end: p.dates.end } : null,
    kinds,
    dayTitles: {},
    items: {},
    members: p.byName ? { [p.by]: { name: p.byName } } : {},
  }
  if (p.where) plan.where = copyPlace(p.where)
  addEmptyParts(plan)
  return plan
}

// ---------------------------------------------------------------- empty parts
// A map two phones add entries to must exist before either adds one. If each
// phone makes it while apart, they make two different maps under the same
// name, and when they sync only one survives: the other phone's entries are
// lost. So every such map is made empty up front: with the trip, with an
// item, with a day, and, for trips made before this, when a phone opens one
// (D55). Making an empty map twice while apart loses nothing.

const TOP_PARTS = ["emergency", "costs", "packing", "companions", "memories", "drives", "huts", "hutBook", "removed", "guests"] as const
const ITEM_PARTS = ["files", "options", "picks"] as const

function hasMap(o: object, key: string): boolean {
  const v = (o as Record<string, unknown>)[key]
  return typeof v === "object" && v !== null
}

/** Whether `addEmptyParts` would add anything. */
export function emptyPartsMissing(doc: PlanDoc): boolean {
  if (TOP_PARTS.some((k) => !hasMap(doc, k))) return true
  if (tripDays(doc).some((day) => !hasMap(doc.memories!, day))) return true
  return Object.values(doc.items).some(
    (i) => ITEM_PARTS.some((k) => !hasMap(i, k)) || (i.kind === "stay" && (!hasMap(doc.huts!, i.id) || !hasMap(doc.hutBook!, i.id))),
  )
}

/**
 * Makes every map phones add entries to that isn't there yet, empty: the
 * trip's own, one per day for day lines, and each item's, with hut details
 * and a hut book for each stay. Never changes anything already there.
 */
export function addEmptyParts(d: PlanDoc): void {
  const top = d as Record<(typeof TOP_PARTS)[number], unknown>
  for (const k of TOP_PARTS) if (!hasMap(d, k)) top[k] = {}
  for (const day of tripDays(d)) if (!hasMap(d.memories!, day)) d.memories![day] = {}
  for (const item of Object.values(d.items)) addItemParts(d, item)
}

function addItemParts(d: PlanDoc, item: PlanItem) {
  const parts = item as Record<(typeof ITEM_PARTS)[number], unknown>
  for (const k of ITEM_PARTS) if (!hasMap(item, k)) parts[k] = {}
  if (item.kind !== "stay") return
  d.huts ??= {}
  d.hutBook ??= {}
  if (!hasMap(d.huts, item.id)) d.huts[item.id] = {}
  if (!hasMap(d.hutBook, item.id)) d.hutBook[item.id] = {}
}

// ---------------------------------------------------------------- dates

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isDateString(s: string): boolean {
  const m = DATE.exec(s)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!))
  return d.toISOString().slice(0, 10) === s
}

function checkDates(dates: { start: string; end: string }) {
  if (!isDateString(dates.start) || !isDateString(dates.end)) throw new RangeError("Dates must be YYYY-MM-DD")
  if (dates.end < dates.start) throw new RangeError("The trip ends before it starts")
  if (daysBetween(dates.start, dates.end) + 1 > MAX_TRIP_DAYS) throw new RangeError("The trip is too long")
}

function daysBetween(a: DateString, b: DateString): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}

export function addDays(date: DateString, n: number): DateString {
  const t = Date.parse(`${date}T00:00:00Z`) + n * 86_400_000
  return new Date(t).toISOString().slice(0, 10)
}

/** Every day of the trip, in order. Empty until it has dates. */
export function tripDays(doc: PlanDoc): DateString[] {
  if (!doc.dates) return []
  const { start, end } = doc.dates
  const n = Math.min(daysBetween(start, end) + 1, MAX_TRIP_DAYS)
  return Array.from({ length: Math.max(n, 0) }, (_, i) => addDays(start, i))
}

// ---------------------------------------------------------------- reading

function bySlot(a: PlanItem, b: PlanItem): number {
  if (a.slot.order !== b.slot.order) return a.slot.order < b.slot.order ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** Items not archived, on `day` (null: not on a day yet), in order. */
export function itemsOn(doc: PlanDoc, day: DateString | null): PlanItem[] {
  return Object.values(doc.items)
    .filter((i) => !i.archived && i.slot.day === day)
    .sort(bySlot)
}

/** Stays on a day that someone has marked as booked. */
export function bookedStays(plan: PlanDoc, day: DateString | null): PlanItem[] {
  return itemsOn(plan, day).filter((i) => i.kind === "stay" && Object.values(i.claims).includes("booked"))
}

/** The day number in the trip: "Day 4". */
export function dayNumber(plan: PlanDoc, day: DateString): number {
  return tripDays(plan).indexOf(day) + 1
}

/**
 * Items on a day that is no longer part of the trip, because its dates
 * changed. They are kept, and shown so someone can move them.
 */
export function itemsOutsideDates(doc: PlanDoc): PlanItem[] {
  const days = new Set(tripDays(doc))
  return Object.values(doc.items)
    .filter((i) => !i.archived && i.slot.day !== null && !days.has(i.slot.day))
    .sort((a, b) => (a.slot.day! < b.slot.day! ? -1 : a.slot.day! > b.slot.day! ? 1 : bySlot(a, b)))
}

export function archivedPlanItems(doc: PlanDoc): PlanItem[] {
  return Object.values(doc.items)
    .filter((i) => i.archived)
    .sort((a, b) => (a.addedAt < b.addedAt ? -1 : a.addedAt > b.addedAt ? 1 : a.id < b.id ? -1 : 1))
}

export function activeKinds(doc: PlanDoc): TripKind[] {
  return TRIP_KINDS.filter((k) => doc.kinds[k])
}

// ---------------------------------------------------------------- changes
// For `handle.change(fn)` or `A.change(doc, fn)`. The caller supplies ids and
// times, so tests can be exact. A change to a missing item does nothing, so a
// stale tap never throws.

export type NewItem = {
  id: string
  kind: ItemKind
  text: string
  day: DateString | null
  by: PersonId
  at: string
  time?: PlannedTime
  place?: Place
}

/** Adds an item at the end of its day. */
export function addPlanItem(n: NewItem): PlanChange {
  return (d) => {
    if (d.items[n.id]) return
    const last = itemsOn(d, n.day).at(-1)
    const item: PlanItem = {
      id: n.id,
      kind: n.kind,
      text: n.text,
      slot: { day: n.day, order: orderKeyBetween(last?.slot.order ?? null, null, n.id) },
      votes: {},
      claims: {},
      by: n.by,
      addedAt: n.at,
    }
    if (n.time) item.time = copyTime(n.time)
    if (n.place) item.place = copyPlace(n.place)
    d.items[n.id] = item
    addItemParts(d, d.items[n.id]!)
  }
}

/** Replaces the whole text. Two people editing at once: one text wins everywhere. */
export function setItemText(id: string, text: string): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (item && item.text !== text) item.text = text
  }
}

/** Sets or clears the planned time, as one value. */
export function setItemTime(id: string, time: PlannedTime | null): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item) return
    if (time === null) {
      if (item.time) delete item.time
    } else if (!sameTime(item.time, time)) {
      item.time = copyTime(time)
    }
  }
}

/** Sets or clears when an item ends, as one value. */
export function setItemUntil(id: string, until: PlannedTime | null): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item) return
    if (until === null) {
      if (item.until) delete item.until
    } else if (!sameTime(item.until, until)) {
      item.until = copyTime(until)
    }
  }
}

/** Replaces the note for everyone. Empty text takes it away. */
export function setItemNote(id: string, note: string): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item) return
    if (!note) {
      if (item.note !== undefined) delete item.note
    } else if (item.note !== note) item.note = note
  }
}

/** Adds an idea to pick from (design 13). */
export function addItemOption(id: string, o: ItemOption): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item) return
    if (!item.options) item.options = {}
    if (!item.options[o.id]) item.options[o.id] = { id: o.id, text: o.text, by: o.by, addedAt: o.addedAt }
  }
}

export function setOptionArchived(id: string, optionId: string, archived: boolean): PlanChange {
  return (d) => {
    const o = d.items[id]?.options?.[optionId]
    if (!o) return
    if (archived) o.archived = true
    else if (o.archived) delete o.archived
  }
}

/** Your pick among an item's ideas, or null to take it back. */
export function setPick(id: string, person: PersonId, optionId: string | null): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item) return
    if (optionId === null) {
      if (item.picks && person in item.picks) delete item.picks[person]
      return
    }
    if (!item.picks) item.picks = {}
    if (item.picks[person] !== optionId) item.picks[person] = optionId
  }
}

/** An item's ideas still on offer, oldest first. */
export function itemOptions(item: PlanItem): ItemOption[] {
  return Object.values(item.options ?? {})
    .filter((o) => !o.archived)
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id))
}

/** Sets or clears an item's place, as one value. */
export function setItemPlace(id: string, place: Place | null): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item) return
    if (place === null) {
      if (item.place) delete item.place
    } else if (!samePlace(item.place, place)) {
      item.place = copyPlace(place)
    }
  }
}

/** Stores a country's emergency numbers, replacing what was there as one value. */
export function setEmergencyNumbers(country: string, c: CountryNumbers): PlanChange {
  return (d) => {
    if (!d.emergency) d.emergency = {}
    d.emergency[country] = {
      numbers: c.numbers.map((n) => ({ number: n.number, use: n.use })),
      source: c.source,
      checkedAt: c.checkedAt,
    }
  }
}

/** Sets or clears the trip's main place, as one value. */
export function setPlanWhere(place: Place | null): PlanChange {
  return (d) => {
    if (place === null) {
      if (d.where) delete d.where
    } else if (!samePlace(d.where, place)) {
      d.where = copyPlace(place)
    }
  }
}

/** Links a file to an item. Adding the same attachment again changes nothing. */
export function attachFile(itemId: string, a: Attachment): PlanChange {
  return (d) => {
    const item = d.items[itemId]
    if (!item) return
    if (!item.files) item.files = {}
    if (item.files[a.id]) return
    item.files[a.id] = { id: a.id, name: a.name, type: a.type, size: a.size, by: a.by, addedAt: a.addedAt }
  }
}

export function setFileArchived(itemId: string, fileId: string, archived: boolean): PlanChange {
  return (d) => {
    const f = d.items[itemId]?.files?.[fileId]
    if (f && !!f.archived !== archived) f.archived = archived
  }
}

/** Files on an item that are not archived, oldest first. */
export function itemFiles(item: PlanItem): Attachment[] {
  return Object.values(item.files ?? {})
    .filter((f) => !f.archived)
    .sort((a, b) => (a.addedAt < b.addedAt ? -1 : a.addedAt > b.addedAt ? 1 : a.id < b.id ? -1 : 1))
}

export function setItemArchived(id: string, archived: boolean): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item || !!item.archived === archived) return
    item.archived = archived
  }
}

/**
 * Moves an item to `day` (null: off the days), at `toIndex` among that day's
 * items after the move. Day and position are written as one value, so two
 * people moving the same item end up with one of their moves, everywhere.
 */
export function moveToSlot(id: string, day: DateString | null, toIndex: number): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item || item.archived) return
    const current = itemsOn(d, day)
    if (item.slot.day === day && current.findIndex((i) => i.id === id) === toIndex) return
    const others = current.filter((i) => i.id !== id)
    const index = Math.max(0, Math.min(toIndex, others.length))
    const before = others[index - 1]?.slot.order ?? null
    const after = others[index]?.slot.order ?? null
    item.slot = { day, order: orderKeyBetween(before, after, id) }
  }
}

/**
 * Your vote on an item (design 37), or null to take it back. Each person
 * writes only their own key, so votes made apart never overwrite each other.
 */
export function setVote(id: string, person: PersonId, vote: 1 | -1 | null): PlanChange {
  return (d) => {
    const item = d.items[id]
    if (!item) return
    if (vote === null) {
      if (person in item.votes) delete item.votes[person]
    } else if (item.votes[person] !== vote) item.votes[person] = vote
  }
}

/** Takes someone off the trip (design 19). */
export function removePerson(person: PersonId, by: PersonId, at: string): PlanChange {
  return (d) => {
    if (!d.removed) d.removed = {}
    d.removed[person] = { by, at }
  }
}

/** Brings someone back onto the trip. */
export function bringBackPerson(person: PersonId, at: string): PlanChange {
  return (d) => {
    const r = d.removed?.[person]
    if (r && !r.back) r.back = at
  }
}

/** Whether someone is off the trip now. */
export function isRemoved(doc: PlanDoc, person: PersonId): boolean {
  const r = doc.removed?.[person]
  return !!r && !r.back
}

/** One person's line for a day. */
export type DayLine = {
  text: string
  at: string
  /** Shared with the trip, but kept out of every book and trip page (D53). */
  outOfBook?: true
}

/**
 * Your line for a day, replaced whole with whether it stays out of the book.
 * Empty text takes it away.
 */
export function setMemory(day: DateString, person: PersonId, text: string, at: string, outOfBook = false): PlanChange {
  return (d) => {
    const t = text.trim()
    if (!t) {
      if (d.memories?.[day]?.[person]) delete d.memories[day]![person]
      return
    }
    d.memories ??= {}
    d.memories[day] ??= {}
    const was = d.memories[day]![person]
    if (was?.text === t && !!was.outOfBook === outOfBook) return
    d.memories[day]![person] = { text: t, at, ...(outOfBook ? { outOfBook: true as const } : {}) }
  }
}

/** A day's lines to remember, oldest first, as the trip shows them. */
export function memoriesOn(doc: PlanDoc, day: DateString): { person: PersonId; text: string; at: string; outOfBook: boolean }[] {
  return Object.entries(doc.memories?.[day] ?? {})
    .map(([person, m]) => ({ person, text: m.text, at: m.at, outOfBook: m.outOfBook === true }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.person < b.person ? -1 : 1))
}

/** A day's lines for a book or trip page: those kept out of the book are left out (D53). */
export function bookMemoriesOn(doc: PlanDoc, day: DateString): { person: PersonId; text: string; at: string }[] {
  return memoriesOn(doc, day).filter((m) => !m.outOfBook)
}

export function setPlanName(name: string): PlanChange {
  return (d) => {
    if (d.name !== name) d.name = name
  }
}

/** Replaces both dates at once. Items on days that drop out are kept. */
export function setPlanDates(dates: { start: DateString; end: DateString } | null): PlanChange {
  if (dates) checkDates(dates)
  return (d) => {
    if (d.dates?.start === dates?.start && d.dates?.end === dates?.end) return
    d.dates = dates ? { start: dates.start, end: dates.end } : null
    // Day lines for the new days, before anyone writes one (D55).
    d.memories ??= {}
    for (const day of tripDays(d)) if (!hasMap(d.memories, day)) d.memories[day] = {}
  }
}

export function setTripKind(kind: TripKind, on: boolean): PlanChange {
  return (d) => {
    if (!!d.kinds[kind] !== on) d.kinds[kind] = on
  }
}

/** An empty title removes it. */
export function setDayTitle(day: DateString, title: string): PlanChange {
  return (d) => {
    if (title === "") {
      if (day in d.dayTitles) delete d.dayTitles[day]
    } else if (d.dayTitles[day] !== title) {
      d.dayTitles[day] = title
    }
  }
}

export function setPlanMemberName(person: PersonId, name: string): PlanChange {
  return (d) => {
    const member = d.members[person]
    if (!member) d.members[person] = { name }
    else if (member.name !== name) member.name = name
  }
}

function copyTime(t: PlannedTime): PlannedTime {
  const out: PlannedTime = { local: t.local, tz: t.tz }
  if (t.checkedAt) out.checkedAt = t.checkedAt
  return out
}

function sameTime(a: PlannedTime | undefined, b: PlannedTime): boolean {
  return !!a && a.local === b.local && a.tz === b.tz && a.checkedAt === b.checkedAt
}

function copyPlace(p: Place): Place {
  return { name: p.name, lat: p.lat, lon: p.lon, source: p.source }
}

function samePlace(a: Place | undefined, b: Place): boolean {
  return !!a && a.name === b.name && a.lat === b.lat && a.lon === b.lon && a.source === b.source
}
