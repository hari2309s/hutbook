import { AnimatePresence, motion } from "motion/react"
import { lazy, Suspense, useState } from "react"
import { quick } from "../motion.js"
import { hrefFor } from "../nav.js"
import type { Device } from "../sync/device.js"
import { covers, stopDownload, useDownload, useSavedAreas } from "./areas.js"
import type { MapPoint } from "./MapView.js"
import { AreaTooBig, saveTripArea } from "./tripArea.js"
import { Overview } from "./Overview.js"
import { SaveFacts } from "./SaveFacts.js"

// The map on a trip: drawn from a saved area that covers the trip's places.
// If there is none, offer to save the map around them (decision D14). The
// map code loads only when a map is shown.

const MapView = lazy(() => import("./MapView.js"))

const day = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "long" })
const today = () => day(new Date())
const savedOn = (iso?: string) => (iso ? day(new Date(iso)) : "date unknown")

const MB = (b: number) => `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`

/** `between` sits under the map, above the map's notes and offers (design 02). */
export function TripMap({
  device,
  tripId,
  name,
  points,
  stops,
  between,
}: {
  device: Device
  tripId: string
  name: string
  points: MapPoint[]
  stops: [number, number][]
  between?: React.ReactNode
}) {
  const areas = useSavedAreas(device)
  const id = `trip-${tripId}`
  const d = useDownload(id)
  const [error, setError] = useState<string>()
  if (!areas) return <>{between}</>

  const ready = areas.filter((a) => a.complete)
  const area = ready.find((a) => points.some((p) => covers(a, p.lat, p.lon)))
  if (area) {
    const inside = points.filter((p) => covers(area, p.lat, p.lon))
    const outside = points.length - inside.length
    return (
      <>
        <Suspense fallback={<div className="map-canvas loading" aria-label="Opening the map" />}>
          <MapView device={device} area={area} points={inside} />
        </Suspense>
        {between}
        {outside > 0 && (
          <p className="hint">
            {outside} {outside === 1 ? "place is" : "places are"} outside this saved map.
          </p>
        )}
      </>
    )
  }

  // No saved map here: the world map, with the offer to save one below (designs 02, 26).
  const overview = <Overview places={points.map((p) => ({ lat: p.lat, lon: p.lon, label: p.label }))} stops={stops} label={`World map with the places in ${name}`} locate={false} />

  if (points.length === 0) {
    return (
      <>
      {overview}
      {between}
      <p className="no-map">
        Pick a place from the suggestions for Where, or add a Place to a day, and the trip can have an offline map.{" "}
        <a href={hrefFor("maps")}>Offline maps</a>
      </p>
      </>
    )
  }

  const started = areas.find((a) => a.id === id)
  const done = d?.done ?? started?.tiles?.done ?? 0
  const total = d?.total ?? started?.tiles?.total ?? 0
  const stored = d?.stored ?? started?.stored ?? 0

  const save = async () => {
    setError(undefined)
    try {
      await saveTripArea(device, id, name, points)
    } catch (e) {
      setError(e instanceof AreaTooBig ? "This trip’s places are too far apart for one map. Save an area from Offline maps instead." : e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <>
    {overview}
    {between}
    <div className="no-map map-offer">
      <AnimatePresence mode="wait" initial={false}>
      {d?.state === "running" ? (
        <motion.div key="saving" className="map-offer-part" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={quick}>
          <p className="map-offer-lead" role="status" aria-label="Map download">
            Saving the map: {done} of {total} parts, {MB(stored)}
          </p>
          <div className="bar" aria-hidden="true">
            <motion.span initial={false} animate={{ width: `${total ? (done / total) * 100 : 0}%` }} transition={quick} />
          </div>
          <p>Keep the app open. Saving stops when your phone locks.</p>
          <SaveFacts from={`OpenStreetMap, read on ${today()}`} />
          <button type="button" className="outline-button" onClick={() => stopDownload(id)}>
            Stop
          </button>
        </motion.div>
      ) : (
        <motion.div key="offer" className="map-offer-part" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={quick}>
          <p className="map-offer-lead">
            {started && !started.complete ? `Map not finished: ${done} of ${total} parts saved` : "No offline map for this trip yet"}
          </p>
          <p>
            {started && !started.complete
              ? "It can’t be used offline yet."
              : "Roads, paths, water and places around this trip, from OpenStreetMap. Needs internet once."}
          </p>
          {d?.state === "failed" && <p className="error-text">{d.error} What’s saved is kept.</p>}
          {started && !started.complete && <SaveFacts from={`OpenStreetMap, read from ${savedOn(started.savedAt)}`} />}
          {error && <p className="error-text">{error}</p>}
          <button type="button" className="button" onClick={() => void save()}>
            {started && !started.complete ? "Carry on saving the map" : "Save the map for this trip"}
          </button>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
    </>
  )
}
