import type { PlanDoc } from "@hutbook/core"
import { useLyingDown } from "../lyingDown.js"
import { tripPoints, tripStops } from "../trips/points.js"
import { Overview } from "./Overview.js"
import type { OverviewPlace } from "./OverviewMap.js"

// The map beside the column on a tablet lying down (tablet designs 13, 14,
// 15, 35, 38 and 44). Phones never draw it, so it costs them nothing. It is
// the same world map as everywhere else: places from the trip, joined by
// straight lines in their order (rule 3).

export function TabletMap({ places, stops, label }: { places: OverviewPlace[]; stops?: [number, number][]; label: string }) {
  const wide = useLyingDown()
  if (!wide) return null
  return (
    <div className="tablet-map">
      <Overview places={places} stops={stops} label={label} locate={false} />
    </div>
  )
}

/** A trip's places, the first one named, as the trip screen draws them. */
export function TripTabletMap({ plan }: { plan: PlanDoc }) {
  const points = tripPoints(plan)
  return <TabletMap places={points.map((p, i) => ({ lat: p.lat, lon: p.lon, label: i === 0 ? p.label : undefined }))} stops={tripStops(plan)} label={`Map of ${plan.name || "this trip"}`} />
}
