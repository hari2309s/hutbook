import { AnimatePresence, motion } from "motion/react"
import { lazy, Suspense } from "react"
import { appear } from "../motion.js"
import { checkInHref, emergencyHref } from "../nav.js"
import { useNetwork } from "../platform/network.js"
import type { Device } from "../sync/device.js"
import { useMyTrips } from "../sync/trips.js"
import { todayString } from "../trips/format.js"
import { covers, useSavedAreas } from "./areas.js"
import { clock, lastPosition, locate, useMyPosition } from "./myPosition.js"

// Design 07-Here: where am I, from the GPS, asked once when tapped (rule 6).
// The position comes with its source, time and accuracy (rule 2). It is
// drawn on a map saved on this phone if one covers it, else on the online
// map when there is internet, else it is just the numbers.

const MapView = lazy(() => import("./MapView.js"))
const LiveMap = lazy(() => import("./LiveMap.js"))

const deg = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`

export function Here({ device }: { device: Device }) {
  const areas = useSavedAreas(device)
  const net = useNetwork()
  const me = useMyPosition()
  const p = lastPosition(me)
  const area = p ? areas?.find((a) => a.complete && covers(a, p.lat, p.lon)) : undefined
  const loading = <div className="map-canvas loading" aria-label="Opening the map" />

  return (
    <section aria-label="Here" className="here">
      <AnimatePresence mode="wait" initial={false}>
      {p ? (
        <motion.div key="found" {...appear}>
          <p className="position-big">{deg(p.lat, "North", "South")}</p>
          <p className="position-big">{deg(p.lon, "East", "West")}</p>
          <p className="subtitle" role="status" aria-label="Position">
            From {p.source} at {clock(p.at)}, accurate to about {Math.round(p.accuracy)} m.
            {me.state === "looking" ? " Looking again…" : me.state === "failed" ? ` ${me.message}` : ""}
          </p>
          {area ? (
            <Suspense fallback={loading}>
              <MapView device={device} area={area} points={[{ lat: p.lat, lon: p.lon, label: "You" }]} findMe={false} />
            </Suspense>
          ) : net.state === "online" ? (
            <Suspense fallback={loading}>
              <LiveMap p={p} />
            </Suspense>
          ) : null}
        </motion.div>
      ) : (
        <motion.div key="ask" {...appear}>
          <h2 className="title large">{me.state === "looking" ? "Looking for satellites" : "Where am I?"}</h2>
          <p className="lead" role="status" aria-label="Position">
            {me.state === "looking"
              ? "Stand in the open, away from cliffs. With no phone signal this can take a few minutes."
              : me.state === "failed"
                ? me.message
                : "Uses GPS once, only when you tap."}
          </p>
        </motion.div>
      )}
      </AnimatePresence>
      <div className="here-actions">
        <button type="button" className="button" disabled={me.state === "looking"} onClick={() => void locate()}>
          {me.state === "looking" ? "Looking…" : p ? "Update position" : "Find my position"}
        </button>
        <CheckInLink device={device} />
        {__SHOW_DRAFTS__ && (
          <a className="text-button wide underline" href={emergencyHref()}>
            Emergency
          </a>
        )}
      </div>
    </section>
  )
}

/** A trip under way today, far from roads: a way to tell someone you're OK (design 07 and 32). */
function CheckInLink({ device }: { device: Device }) {
  const trips = useMyTrips(device)
  if (trips.state !== "open") return null
  const today = todayString()
  const trip = trips.value.find((t) => !t.archived && t.plan.kinds.remote && t.plan.dates && t.plan.dates.start <= today && t.plan.dates.end >= today)
  if (!trip) return null
  return (
    <a className="button secondary" href={checkInHref(trip.id)}>
      Tell someone you’re OK
    </a>
  )
}
