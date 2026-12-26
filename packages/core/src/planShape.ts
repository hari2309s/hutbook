import type { PlanDoc } from "./plan.js"

// A trip reaches this phone from a trip file or by sync from another phone.
// Either way it could hold anything: a file made by hand, or a document
// written by a broken or hostile app. Before a screen shows it, the parts
// screens read are checked for shape, so a bad trip shows a plain message
// instead of crashing a screen or showing nonsense. Nothing is changed.

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const isString = (v: unknown): v is string => typeof v === "string"
const inRange = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max

/** A place's position is two real numbers on the globe, and its words are words. */
function placeLooksRight(p: unknown): boolean {
  return isObject(p) && isString(p.name) && isString(p.source) && inRange(p.lat, 90) && inRange(p.lon, 180)
}

const timeLooksRight = (t: unknown) => t === undefined || (isObject(t) && isString(t.local) && isString(t.tz))

/** A day (or none) and a position among that day's items: every screen sorts by these. */
const slotLooksRight = (s: unknown) => isObject(s) && (s.day === null || isString(s.day)) && isString(s.order)

const optionalString = (v: unknown) => v === undefined || isString(v)

/** Money adds and splits these, so cents are whole numbers and people are named by strings. */
function costLooksRight(c: unknown): boolean {
  return (
    isObject(c) &&
    Number.isSafeInteger(c.cents) &&
    isString(c.paidBy) &&
    Array.isArray(c.split) &&
    c.split.every(isString) &&
    optionalString(c.what) &&
    optionalString(c.reverses) &&
    optionalString(c.corrects)
  )
}

/** Photo screens and book pages lay out by these sizes and sort by these dates (D51). */
function photoLooksRight(p: unknown): boolean {
  const size = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 20000
  return isObject(p) && (p.day === null || isString(p.day)) && size(p.width) && size(p.height) && isString(p.by) && isString(p.addedAt) && optionalString(p.takenAt) && optionalString(p.caption)
}

/**
 * Whether a document has the shape of a trip plan, in the parts the trip
 * screens show: its name, places, the main place, times, dates, day titles,
 * members' names, items' words and days, money, and photos. Fields added later, and
 * parts no check covers, are left alone. Doesn't look at `schemaVersion`
 * beyond its type: a newer phone only ever adds fields.
 */
export function checkPlanShape(doc: unknown): doc is PlanDoc {
  if (!isObject(doc)) return false
  if (typeof doc.schemaVersion !== "number" || !isString(doc.name)) return false
  if (!isObject(doc.items) || !isObject(doc.members) || !isObject(doc.kinds)) return false
  if (doc.where !== undefined && !placeLooksRight(doc.where)) return false
  if (doc.dates !== null && doc.dates !== undefined && !(isObject(doc.dates) && isString(doc.dates.start) && isString(doc.dates.end))) return false
  if (doc.dayTitles !== undefined && !(isObject(doc.dayTitles) && Object.values(doc.dayTitles).every(isString))) return false
  if (!Object.values(doc.members).every((m) => isObject(m) && isString(m.name))) return false
  if (doc.costs !== undefined && !(isObject(doc.costs) && Object.values(doc.costs).every(costLooksRight))) return false
  if (doc.photos !== undefined && !(isObject(doc.photos) && Object.values(doc.photos).every(photoLooksRight))) return false
  if (doc.coverPhoto !== undefined && !isString(doc.coverPhoto)) return false
  if (doc.currency !== undefined && !(isString(doc.currency) && /^[A-Z]{3}$/.test(doc.currency))) return false
  return Object.values(doc.items).every(
    (i) =>
      isObject(i) &&
      isString(i.kind) &&
      isString(i.text) &&
      slotLooksRight(i.slot) &&
      (i.place === undefined || placeLooksRight(i.place)) &&
      timeLooksRight(i.time) &&
      timeLooksRight(i.until) &&
      optionalString(i.note),
  )
}
