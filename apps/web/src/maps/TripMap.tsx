import { lazy, Suspense } from "react"
import { hrefFor } from "../nav.js"
import type { Device } from "../sync/device.js"
import { covers, useSavedAreas } from "./areas.js"
import type { MapPoint } from "./MapView.js"

// The map on a trip: drawn from a saved area that covers the trip's places,
// or a plain line saying there's none. The map code loads only when needed.

const MapView = lazy(() => import("./MapView.js"))

export function TripMap({ device, points }: { device: Device; points: MapPoint[] }) {
  const areas = useSavedAreas(device)
  if (!areas) return null
  const ready = areas.filter((a) => a.complete)
  const area = ready.find((a) => points.some((p) => covers(a, p.lat, p.lon))) ?? (points.length === 0 ? ready[0] : undefined)
  if (!area) {
    return (
      <p className="no-map">
        {points.length ? "No offline map covers this trip’s places." : "No places with positions yet, and no offline map."}{" "}
        <a href={hrefFor("maps")}>Offline maps</a>
      </p>
    )
  }
  const inside = points.filter((p) => covers(area, p.lat, p.lon))
  return (
    <Suspense fallback={<div className="map-canvas loading" aria-label="Opening the map" />}>
      <MapView device={device} area={area} points={inside} />
    </Suspense>
  )
}
