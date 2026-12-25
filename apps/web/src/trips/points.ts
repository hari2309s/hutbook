import { itemsOn, tripDays, type DateString, type PlanDoc, type PlanItem } from "@hutbook/core"
import type { MapPoint } from "../maps/MapView.js"

// Which places a saved trip map covers (D47). Every place in the trip can be
// on it; journeys are left off unless someone ticks them, so a flight from
// Berlin to Cairo saves Cairo's map, not Berlin's and everything between.

/**
 * A journey: a "Travel" line, such as a train or a flight. Its place is a
 * station or an airport on the way, often at home, not somewhere the trip
 * goes to.
 */
const journey = (item: PlanItem) => item.kind === "transit"

/** The trip's Where, in the list of places. */
export const WHERE_KEY = "where"

/** A place in the trip, for the list of places on its map. */
export type MapPlace = MapPoint & {
  /** The item's id, or WHERE_KEY. */
  key: string
  /** A journey (train, flight): off the map unless ticked. */
  journey: boolean
  /** Its day, or null for Where and places not on a day. */
  day: DateString | null
  /** The place's own name, as picked ("Zell am See station"). */
  name: string
}

const placeOf = (item: PlanItem): MapPlace => ({
  key: item.id,
  lat: item.place!.lat,
  lon: item.place!.lon,
  label: item.text || item.place!.name,
  journey: journey(item),
  day: item.slot.day,
  name: item.place!.name,
})

/** Every place in the trip in the order people see them: Where, the days in order, then places not on a day of the trip. */
export function tripMapPlaces(plan: PlanDoc): MapPlace[] {
  const out: MapPlace[] = plan.where ? [{ key: WHERE_KEY, lat: plan.where.lat, lon: plan.where.lon, label: plan.where.name, journey: false, day: null, name: plan.where.name }] : []
  const days = tripDays(plan)
  for (const day of days) for (const item of itemsOn(plan, day)) if (item.place) out.push(placeOf(item))
  const onDays = new Set(days)
  const rest = Object.values(plan.items).filter((i) => i.place && !i.archived && (i.slot.day === null || !onDays.has(i.slot.day)))
  for (const item of rest.sort((a, b) => (a.addedAt < b.addedAt ? -1 : a.addedAt > b.addedAt ? 1 : a.id < b.id ? -1 : 1))) out.push({ ...placeOf(item), day: null })
  return out
}

/** The places on the map unless someone changes it: all but journeys. */
export function defaultMapKeys(plan: PlanDoc): Set<string> {
  return new Set(tripMapPlaces(plan).filter((p) => !p.journey).map((p) => p.key))
}

const point = ({ lat, lon, label }: MapPlace): MapPoint => ({ lat, lon, label })

/** The places a saved trip map covers: those in `keys`, or all but journeys. */
export function mapPlaces(plan: PlanDoc, keys: ReadonlySet<string> = defaultMapKeys(plan)): MapPoint[] {
  return tripMapPlaces(plan)
    .filter((p) => keys.has(p.key))
    .map(point)
}

/**
 * The same places as runs to join with straight lines, for the strip along
 * the route: in day order, starting a new run at each journey, since nobody
 * walks a train ride. A journey's own place, if ticked, is a run of one, as
 * are Where and places not on a day, so each still gets the strip round it.
 */
export function mapLegs(plan: PlanDoc, keys: ReadonlySet<string> = defaultMapKeys(plan)): MapPoint[][] {
  const legs: MapPoint[][] = []
  let run: MapPoint[] = []
  const end = () => {
    if (run.length > 0) legs.push(run)
    run = []
  }
  if (plan.where && keys.has(WHERE_KEY)) legs.push([{ lat: plan.where.lat, lon: plan.where.lon, label: plan.where.name }])
  const days = tripDays(plan)
  for (const day of days) {
    for (const item of itemsOn(plan, day)) {
      if (journey(item)) {
        end()
        if (item.place && keys.has(item.id)) legs.push([point(placeOf(item))])
      } else if (item.place && keys.has(item.id)) run.push(point(placeOf(item)))
    }
  }
  end()
  const onDays = new Set(days)
  for (const item of Object.values(plan.items)) {
    if (item.place && !item.archived && keys.has(item.id) && (item.slot.day === null || !onDays.has(item.slot.day))) legs.push([point(placeOf(item))])
  }
  return legs
}

/** The trip's places with a real position: its Where, then each place in the plan. */
export function tripPoints(plan: PlanDoc): MapPoint[] {
  const points: MapPoint[] = plan.where ? [{ lat: plan.where.lat, lon: plan.where.lon, label: plan.where.name }] : []
  for (const item of Object.values(plan.items)) {
    if (item.place && !item.archived) points.push({ lat: item.place.lat, lon: item.place.lon, label: item.text || item.place.name })
  }
  return points
}

/** The trip's stops with a position, in day order, for straight lines between them. */
export function tripStops(plan: PlanDoc): [number, number][] {
  const stops: [number, number][] = []
  for (const day of tripDays(plan)) {
    for (const item of itemsOn(plan, day)) if (item.place) stops.push([item.place.lon, item.place.lat])
  }
  return stops
}
