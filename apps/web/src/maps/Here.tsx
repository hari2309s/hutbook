import { AnimatePresence, motion } from "motion/react"
import { lazy, Suspense, useState } from "react"
import { Headline } from "../Headline.js"
import { appear, quick } from "../motion.js"
import { checkInHref, emergencyHref, hrefFor } from "../nav.js"
import { useNetwork } from "../platform/network.js"
import type { Device } from "../sync/device.js"
import { useMyTrips } from "../sync/trips.js"
import { todayString } from "../trips/format.js"
import { covers, useSavedAreas } from "./areas.js"
import { clock, lastPosition, locate, useMyPosition } from "./myPosition.js"

// Designs 38 to 40: where am I, from the GPS, asked once when tapped (rule 6).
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
  const looking = me.state === "looking"

  // Design 40: the phone won't share its position.
  if (me.state === "failed" && me.denied) return <LocationOff device={device} last={p} />

  const minutes = p ? Math.floor((Date.now() - new Date(p.at).getTime()) / 60_000) : 0
  return (
    <section aria-label="Here" className="here">
      {p && (area || net.state === "online") && (
        <div className="here-map">
          {area ? (
            <Suspense fallback={loading}>
              <MapView device={device} area={area} points={[{ lat: p.lat, lon: p.lon, label: "You" }]} findMe={false} />
            </Suspense>
          ) : (
            <Suspense fallback={loading}>
              <LiveMap p={p} />
            </Suspense>
          )}
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
        {looking ? (
          <motion.div key="looking" {...appear}>
            <Headline text="Finding|you" />
            <p className="here-sub">Stand in the open, away from cliffs.</p>
            <p className="here-line" role="status" aria-label="Position">
              Looking for satellites, this can take minutes
            </p>
          </motion.div>
        ) : p ? (
          <motion.div key="found" {...appear}>
            <Headline text="Where|you are" />
            <p className="position-big">{deg(p.lat, "North", "South")}</p>
            <p className="position-big">{deg(p.lon, "East", "West")}</p>
            <p className="here-sub" role="status" aria-label="Position">
              From {p.source} at {clock(p.at)}, within {Math.round(p.accuracy)} m.
            </p>
            {minutes >= 10 && <p className="here-line warn">Position is {minutes} minutes old</p>}
            {me.state === "failed" && <p className="here-line warn">{me.message}</p>}
          </motion.div>
        ) : (
          <motion.div key="ask" {...appear}>
            <Headline text="Where|you are" />
            <p className="here-sub" role="status" aria-label="Position">
              {me.state === "failed" ? me.message : "Uses GPS once, only when you tap."}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
      <CheckInLink device={device} />
      <div className="here-actions">
        <button type="button" className="button here-find" disabled={looking} onClick={() => void locate()}>
          {looking ? "Looking…" : "Find me"}
        </button>
        {__SHOW_DRAFTS__ && (
          <a className="button here-emergency" href={emergencyHref()}>
            Emergency
          </a>
        )}
      </div>
    </section>
  )
}

const SETTINGS_STEPS: Record<"iphone" | "android", [string, string, string][]> = {
  iphone: [
    ["Open ", "Settings", ", then Privacy & Security"],
    ["Turn on ", "Location Services", ""],
    ["Tap ", "Safari Websites", ", choose While Using"],
  ],
  android: [
    ["Open ", "Settings", ", then Location"],
    ["Turn on ", "Use location", ""],
    ["Find your browser under ", "App location permissions", ", choose Allow only while using the app"],
  ],
}

/** Design 40: location is off, and how to turn it on. */
function LocationOff({ device, last }: { device: Device; last?: { at: string; accuracy: number } }) {
  const [phone, setPhone] = useState<"iphone" | "android">(() => (/android/i.test(navigator.userAgent) ? "android" : "iphone"))
  void device
  return (
    <motion.section aria-label="Here" className="here" {...appear}>
      <Headline text="Location|is off" />
      <p className="here-sub">Your phone isn’t letting Hutbook see where you are. The map still works, but without your position.</p>
      {last && (
        <div className="notice here-last">
          <span className="here-last-when">Last known, {clock(last.at)}</span>
          Within {Math.round(last.accuracy)} m. You may have moved since.
        </div>
      )}
      <div className="segmented" role="group" aria-label="Your phone">
        {(["iphone", "android"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={phone === k} onClick={() => setPhone(k)}>
            {phone === k && <motion.span className="segment-fill" layoutId="phone-choice" transition={quick} />}
            <span className="segment-label">{k === "iphone" ? "iPhone" : "Android"}</span>
          </button>
        ))}
      </div>
      <ol className="numbered" aria-label="Steps">
        {SETTINGS_STEPS[phone].map(([a, b, c], i) => (
          <li key={b}>
            <span className="number" aria-hidden="true">
              {i + 1}
            </span>
            <span className="numbered-title">
              {a}
              <strong>{b}</strong>
              {c}
            </span>
          </li>
        ))}
      </ol>
      <p className="here-note">Names can differ a little on your phone.</p>
      <div className="here-end">
        <button type="button" className="button" onClick={() => void locate()}>
          I’ve turned it on
        </button>
        <div className="button-pair">
          <a className="button secondary" href={hrefFor("trips")}>
            Use the map without it
          </a>
          {__SHOW_DRAFTS__ && (
            <a className="button secondary here-emergency" href={emergencyHref()}>
              Emergency
            </a>
          )}
        </div>
      </div>
    </motion.section>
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
    <p className="here-line">
      <a href={checkInHref(trip.id)}>Tell someone you’re OK</a>
    </p>
  )
}
