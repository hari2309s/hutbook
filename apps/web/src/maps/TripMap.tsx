import { lazy, Suspense, useEffect, useState } from "react"
import { BUTTON, BUTTON_SECONDARY, NOTICE, ROW_NAME } from "../ui/classes.js"
import { hrefFor, saveMapHref } from "../nav.js"
import { useNetwork } from "../platform/network.js"
import type { Device } from "../sync/device.js"
import { coverage, covers, hasTileList, isUsable, useSavedAreas } from "./areas.js"
import { isActive } from "./jobs/machine.js"
import { useMapJob } from "./jobs/state.js"
import { lineWords } from "./jobs/words.js"
import { savedSquares } from "./tripArea.js"
import type { MapPoint } from "./MapView.js"
import { Overview } from "./Overview.js"
import { Squares } from "./Squares.js"
import { deviceWord } from "../deviceWord.js"

// The map on a trip: drawn from a saved area that covers the trip's places.
// Partly saved, it shows what's here and squares for the rest (design 53).
// Places outside the saved area are named, never drawn on an invented map
// (design 54). With none, offer to save the map around them (decision D14).
// The map code loads only when a map is shown.

const MapView = lazy(() => import("./MapView.js"))

/** Under a map that is loading or doesn't reach every place (designs 53, 54). "map-state" spaces its parts in styles.css. */
const STATE = "map-state mx-0 mt-6 mb-8 grid gap-3 border-b border-line-soft pb-6"
const TITLE = "m-0 text-40 leading-[1.08] font-light tracking-[-0.03em] text-ink"
/** Words in that box. "map-state" sets their margin. */
const TEXT = "text-15 leading-[1.4]"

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
  const job = useMapJob(device.slot, id)
  // Saving now, or about to: the download manager has it in hand.
  const saving = !!job && (job.state === "queued" || isActive(job.state))
  const net = useNetwork()
  const [plain, setPlain] = useState(false)
  const started = areas?.find((a) => a.id === id)
  const partial = started && !started.complete && hasTileList(started) ? started : undefined
  const squares = useSquares(device, partial ? id : undefined, job?.progress?.done)

  // `between` always sits in the same place, whatever the map above it is.
  // Moved, React would draw it again from scratch, and focus on its day
  // squares or buttons would fall to the page: a screen reader or keyboard
  // user would lose their place each time a map arrived.
  const layout = (map: React.ReactNode, after: React.ReactNode = null) => (
    <>
      {map}
      {between}
      {after}
    </>
  )

  if (!areas) return layout(null)

  // Only a map that is whole and checked is drawn as the trip's map (rule 2).
  const { area } = coverage(areas, points)
  // The saved map sits at the top like the world map: full width, under the
  // back button, fading into the page (designs 12, 26). Shorter when a
  // message follows it (designs 53, 54).
  const loading = (short: boolean) => <div className={`overview${short ? " short" : ""}`} aria-label="Opening the map" />

  // ---------------------------------------------------------------- a saved map, maybe with places outside (54)
  if (area) {
    const inside = points.filter((p) => covers(area, p.lat, p.lon))
    const outside = points.length - inside.length
    return layout(
      <>
        <Suspense fallback={loading(outside > 0)}>
          <MapView device={device} area={area} points={points} stops={stops} top short={outside > 0} />
        </Suspense>
        {outside > 0 && (
          <div className={STATE}>
            <h2 className={TITLE}>
              No map <span className="serif-half">here</span>
            </h2>
            <p className={TEXT}>
              Past the dashed line there’s no saved map{net.state === "online" ? "" : ", and no internet to load it"}. {outside === 1 ? "One place is" : `${outside} places are`} out there.
            </p>
            <div className={NOTICE}>
              <p className={ROW_NAME}>What still works</p>
              <p>Your plan, stops and notes. Roads, paths, rivers and heights are missing, so don’t find your way by that part alone.</p>
            </div>
            <a className={BUTTON_SECONDARY} href={saveMapHref(tripId)}>
              Save this part when I’m online
            </a>
          </div>
        )}
      </>,
    )
  }

  // ---------------------------------------------------------------- a map partly saved (53)
  if (partial && squares && !plain) {
    const running = saving
    // Stopped for a while (no internet, the background, another window): it carries on by itself.
    const waits = job?.state === "offline" || job?.state === "held"
    // The same shape as the saved map's above, so the map stays as it finishes.
    return layout(
      <>
        <Suspense fallback={loading(true)}>
          <MapView device={device} area={partial} points={points} stops={stops} holes={squares.holes} top short />
        </Suspense>
        <div className={STATE}>
          <h2 className={TITLE}>
            Map <span className="serif-half">{running ? "is loading" : "isn’t finished"}</span>
          </h2>
          <p className={TEXT}>
            {squares.here} of {squares.total} squares are here.{" "}
            {running ? "The rest fill in as they arrive." : waits && job ? lineWords(job) : "The rest come when you carry on saving, with internet."}
          </p>
          <div className={NOTICE}>
            <p className={ROW_NAME}>Safe to use already</p>
            <p>Your plan, stops and notes live on this {deviceWord()}, so they always show first. Only the background is still coming.</p>
          </div>
          {!running && <p className={TEXT}>The rest need internet. Once the whole area is saved, the map opens straight away, with or without signal.</p>}
          <a className={BUTTON} href={saveMapHref(tripId)}>
            {running ? "See the download" : "Save this area"}
          </a>
          <button type="button" className={BUTTON_SECONDARY} onClick={() => setPlain(true)}>
            Carry on without the background
          </button>
        </div>
      </>,
    )
  }

  // No saved map here: the world map, with the offer to save one below (designs 02, 26).
  const overview = <Overview places={points.map((p) => ({ lat: p.lat, lon: p.lon, label: p.label }))} stops={stops} label={`World map with the places in ${name}`} locate={false} />

  if (points.length === 0) {
    return layout(
      overview,
      <p className="no-map">
        Pick a place from the suggestions for Where, or add a Place to a day, and the trip can have an offline map.{" "}
        <a href={hrefFor("maps")}>Offline maps</a>
      </p>,
    )
  }

  const done = job?.progress?.done ?? started?.tiles?.done ?? 0
  const total = job?.progress?.total ?? started?.tiles?.total ?? 0

  return layout(
    overview,
    <div className="no-map map-offer grid gap-2 leading-[1.4]">
      <div className="grid gap-2">
        <p className="font-normal text-ink" role="status">
          {saving
            ? `Saving the map: ${done} of ${total} parts`
            : started && !started.complete
              ? `Map not finished: ${done} of ${total} parts saved`
              : started && isUsable(started)
                ? "The saved map doesn’t reach these places"
                : started?.tiles?.bad
                  ? `The map has ${started.tiles.bad === 1 ? "a damaged part" : `${started.tiles.bad} damaged parts`}`
                  : started?.complete
                    ? "The map is saved but not checked yet"
                    : "No offline map for this trip yet"}
        </p>
        {total > 0 && <Squares done={done} total={total} label="Map saved so far" running={saving} />}
        <p>
          {started && !started.complete
            ? "It can’t be used offline yet."
            : started?.complete && !isUsable(started)
              ? "It can’t be used offline until every part is checked."
            : "Roads, paths, water and places around this trip, from OpenStreetMap. Needs internet once."}
        </p>
        <a className={BUTTON} href={saveMapHref(tripId)}>
          {saving ? "See the download" : started ? "Carry on with the map" : "Save the map for this trip"}
        </a>
      </div>
    </div>,
  )
}

/** Which squares of a partly saved map are here, read again as parts arrive. */
function useSquares(device: Device, id: string | undefined, done: number | undefined) {
  const [squares, setSquares] = useState<{ holes: [number, number, number][]; here: number; total: number }>()
  // Read again every 25 parts, not on each one.
  const step = Math.floor((done ?? 0) / 25)
  useEffect(() => {
    if (!id) return setSquares(undefined)
    let live = true
    void savedSquares(device, id).then((s) => live && setSquares(s))
    return () => {
      live = false
    }
  }, [device, id, step])
  return squares
}
