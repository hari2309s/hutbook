import type { PlanDoc } from "@hutbook/core"
import type { MapPoint } from "../maps/MapView.js"

/** The trip's places with a real position: its Where, then each place in the plan. */
export function tripPoints(plan: PlanDoc): MapPoint[] {
  const points: MapPoint[] = plan.where ? [{ lat: plan.where.lat, lon: plan.where.lon, label: plan.where.name }] : []
  for (const item of Object.values(plan.items)) {
    if (item.place && !item.archived) points.push({ lat: item.place.lat, lon: item.place.lon, label: item.text || item.place.name })
  }
  return points
}
