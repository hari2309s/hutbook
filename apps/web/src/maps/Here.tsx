import type { Position } from "@hutbook/core"
import { lazy, Suspense, useState } from "react"
import { emergencyHref } from "../nav.js"
import { LocationError, phoneLocation } from "../platform/location.js"
import type { Device } from "../sync/device.js"
import { covers, useSavedAreas } from "./areas.js"

// Design 07-Here: where am I, from the GPS, asked once when tapped (rule 6).
// The position is shown with its source, time and accuracy (rule 2), on a
// saved map if one covers it. Nothing is drawn where no map is saved.

const MapView = lazy(() => import("./MapView.js"))

const deg = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

type State = { state: "idle" } | { state: "looking" } | { state: "found"; p: Position } | { state: "failed"; message: string }

export function Here({ device }: { device: Device }) {
  const areas = useSavedAreas(device)
  const [s, set] = useState<State>({ state: "idle" })

  const find = async () => {
    set({ state: "looking" })
    try {
      set({ state: "found", p: await phoneLocation.current() })
    } catch (e) {
      set({ state: "failed", message: e instanceof LocationError ? e.message : "The phone couldn’t find its position." })
    }
  }

  const area = s.state === "found" ? areas?.find((a) => a.complete && covers(a, s.p.lat, s.p.lon)) : undefined

  return (
    <section aria-label="Here" className="here">
      {s.state === "found" ? (
        <>
          <p className="position-big">{deg(s.p.lat, "North", "South")}</p>
          <p className="position-big">{deg(s.p.lon, "East", "West")}</p>
          <p className="subtitle" role="status" aria-label="Position">
            From {s.p.source} at {time(s.p.at)}, accurate to about {Math.round(s.p.accuracy)} m.
          </p>
          {area ? (
            <Suspense fallback={<div className="map-canvas loading" aria-label="Opening the map" />}>
              <MapView device={device} area={area} points={[{ lat: s.p.lat, lon: s.p.lon, label: "You" }]} findMe={false} />
            </Suspense>
          ) : (
            <p className="no-map">No map saved on this phone covers this place.</p>
          )}
        </>
      ) : (
        <>
          <h2 className="title large">{s.state === "looking" ? "Looking for satellites" : "Where am I?"}</h2>
          <p className="lead" role="status" aria-label="Position">
            {s.state === "looking"
              ? "Stand in the open, away from cliffs. With no phone signal this can take a few minutes."
              : s.state === "failed"
                ? s.message
                : "Uses GPS once, only when you tap."}
          </p>
        </>
      )}
      <div className="here-actions">
        <button type="button" className="button" disabled={s.state === "looking"} onClick={() => void find()}>
          {s.state === "found" ? "Update position" : s.state === "looking" ? "Looking…" : "Find my position"}
        </button>
        {__SHOW_DRAFTS__ && (
          <a className="text-button wide underline" href={emergencyHref()}>
            Emergency
          </a>
        )}
      </div>
    </section>
  )
}
