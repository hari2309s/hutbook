import { itemsOn, type PersonId, type PlanChange, type PlanDoc, type PlanItem } from "./plan.js"

// A day's drive (design 13): the day's stops with a position, in order, and
// who drives each leg. Distances are straight lines between stops: the app
// has no road data, so it never claims a road distance or a route (rule 3).
// Added to the plan as `drives` (changes only add fields).

/** Who drives into a stop, and a short note. One value, replaced whole. */
export type DriveLeg = {
  /** A device ID, a companion's id, or "" when nobody is picked yet. */
  driver: string
  note?: string
  by: PersonId
  at: string
}

export type Leg = { from: PlanItem; to: PlanItem; km: number }

/** Set who drives the leg that ends at this stop. */
export function setDriveLeg(toItemId: string, leg: DriveLeg): PlanChange {
  return (d) => {
    d.drives ??= {}
    const value: DriveLeg = { driver: leg.driver, by: leg.by, at: leg.at }
    const note = leg.note?.trim()
    if (note) value.note = note
    d.drives[toItemId] = value
  }
}

/** The day's stops that have a position, in the day's order. */
export function placedStops(doc: PlanDoc, day: string): PlanItem[] {
  return itemsOn(doc, day).filter((i) => i.place)
}

/** Legs between the day's placed stops, each with its straight-line distance. */
export function dayLegs(doc: PlanDoc, day: string): Leg[] {
  const stops = placedStops(doc, day)
  const legs: Leg[] = []
  for (let n = 1; n < stops.length; n++) legs.push({ from: stops[n - 1]!, to: stops[n]!, km: straightKm(stops[n - 1]!.place!, stops[n]!.place!) })
  return legs
}

/** Great-circle distance in kilometres. */
export function straightKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}
