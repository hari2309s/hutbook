import { AnimatePresence, motion } from "motion/react"
import { BUTTON, BUTTON_SECONDARY, NOTICE, NUMBER, NUMBERED, NUMBERED_TITLE, SEGMENT, SEGMENTED, SEGMENT_FILL, SEGMENT_LABEL } from "../ui/classes.js"
import { along, climbBetween, itemsOn, nearestPoint, straightKm, type PlanDoc } from "@hutbook/core"
import { APP_NAME } from "@hutbook/core"
import { lazy, Suspense, useMemo, useState } from "react"
import { readRecorded } from "../platform/track.js"
import { trackPieces, useTrack, type SavedTrack } from "../platform/trackStore.js"
import { kmWords } from "../trips/format.js"
import type { MapLine } from "./lines.js"
import { Headline } from "../Headline.js"
import { appear, quick } from "../motion.js"
import { checkInHref, climbHref, emergencyHref, hrefFor, weatherHref } from "../nav.js"
import { planClock } from "../trips/format.js"
import { forecastStops, lineWords, stillPlanned, stopSpots, useDayWeather } from "../weather/dayWeather.js"
import type { StopWeather } from "../weather/forecast.js"
import { useNetwork } from "../platform/network.js"
import type { Device } from "../sync/device.js"
import { useMyTrips } from "../sync/trips.js"
import { todayString } from "../trips/format.js"
import { usableAt, useSavedAreas } from "./areas.js"
import { MAP, MAP_CANVAS, MapVeil } from "./MapVeil.js"
import { ageWords, clock, lastPosition, locate, useMyPosition } from "./myPosition.js"
import { TabletMap, TripTabletMap } from "./TabletMap.js"
import { deviceWord } from "../deviceWord.js"

// Designs 38 to 40: where am I, from the GPS, asked once when tapped (rule 6).
// The position comes with its source, time and accuracy (rule 2). It is
// drawn on a map saved on this phone if one covers it, else on the online
// map when there is internet, else it is just the numbers.

const MapView = lazy(() => import("./MapView.js"))
const LiveMap = lazy(() => import("./LiveMap.js"))

/** The lines under the headline: quiet, plain, and a warning. */
const SUB = "mb-1 text-muted text-15 leading-[1.4]"
const LINE = "mb-1 text-ink text-15 leading-[1.4]"
const WARN = "mb-1 text-red text-16 leading-[1.4]"

const deg = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`

export function Here({ device }: { device: Device }) {
  const areas = useSavedAreas(device)
  const net = useNetwork()
  const me = useMyPosition()
  const p = lastPosition(me)
  const area = p ? usableAt(areas, p.lat, p.lon) : undefined
  // While the map's code loads: its squares already, so the box is never empty.
  const loading = (
    <figure className={MAP}>
      <div className="map-box relative">
        <div className={MAP_CANVAS} aria-label="Opening the map" />
        <MapVeil drawn={false} />
      </div>
    </figure>
  )
  const looking = me.state === "looking"
  const trips = useMyTrips(device)
  const today = todayString()
  const trip = trips.state === "open" ? tripToday(trips.value, today) : undefined
  const track = useTrack(device.slot, trip ? `${trip.id}/${today}` : "")
  const ahead = p && trip ? aheadOf(p, trip.plan, today, track ?? undefined) : undefined
  const lines = useMemo<MapLine[]>(() => {
    const out: MapLine[] = []
    if (track) for (const piece of trackPieces(track)) out.push({ kind: "route", coords: piece.map((t) => [t.lon, t.lat]) })
    const recorded = readRecorded()
    if (recorded.length > 1) out.push({ kind: "recorded", coords: recorded.map((r) => [r.lon, r.lat]) })
    return out
    // Read again with each new position.
  }, [track, p])

  // Design 40: the phone won't share its position.
  if (me.state === "failed" && me.denied) return <LocationOff device={device} last={p} />

  const minutes = p ? Math.floor((Date.now() - new Date(p.at).getTime()) / 60_000) : 0
  const drawn = p && (area || net.state === "online")
  return (
    <section aria-label="Here" className="here">
      {!drawn && (trip ? <TripTabletMap plan={trip.plan} /> : <TabletMap places={[]} label="World map" />)}
      {drawn && (
        <div className="here-map -mx-gutter mt-[calc(-74px-env(safe-area-inset-top))] mb-4">
          {area ? (
            <Suspense fallback={loading}>
              <MapView device={device} area={area} points={[{ lat: p.lat, lon: p.lon, label: "You" }]} findMe={false} lines={lines} />
            </Suspense>
          ) : (
            <Suspense fallback={loading}>
              <LiveMap p={p} lines={lines} />
            </Suspense>
          )}
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
        {looking ? (
          <motion.div key="looking" {...appear}>
            <Headline text="Finding|you" />
            <p className={SUB}>Stand in the open, away from cliffs.</p>
            <p className={LINE}>
              Looking for satellites, this can take minutes
            </p>
          </motion.div>
        ) : p ? (
          <motion.div key="found" {...appear}>
            {ahead ? (
              <>
                <Headline text={`${kmWords(ahead.km)}|to ${ahead.to}`} />
                <p className={LINE}>
                  {ahead.how}
                  {ahead.climb && (
                    <>
                      {" "}
                      <a href={climbHref(trip!.id, today)}>See the climb</a>
                    </>
                  )}
                </p>
              </>
            ) : (
              <>
                <Headline text="Where|you are" />
                <p className="position-big">{deg(p.lat, "North", "South")}</p>
                <p className="position-big">{deg(p.lon, "East", "West")}</p>
              </>
            )}
            <p className={SUB}>
              From {p.source} at {clock(p.at)}, within {Math.round(p.accuracy)} m.
            </p>
            {minutes >= 10 && <p className={WARN}>Position is {ageWords(p.at)} old</p>}
            {me.state === "failed" && <p className={WARN}>{me.message}</p>}
          </motion.div>
        ) : (
          <motion.div key="ask" {...appear}>
            <Headline text="Where|you are" />
            <p className={SUB}>
              {me.state === "failed" ? me.message : "Uses GPS once, only when you tap."}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Always here, so a screen reader hears the position change. */}
      <p className="sr-only" role="status">
        {looking ? "Looking for satellites, this can take minutes" : p ? `From ${p.source} at ${clock(p.at)}, within ${Math.round(p.accuracy)} m.` : me.state === "failed" ? me.message : ""}
      </p>
      {trip && <HereForecast device={device} trip={trip} today={today} />}
      <CheckInLink device={device} />
      <div className="mt-5 grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-2">
        <button type="button" className={`${BUTTON} here-find only:col-span-full`} aria-disabled={looking || undefined} onClick={() => !looking && void locate()}>
          {looking ? "Looking…" : "Find me"}
        </button>
        {__SHOW_DRAFTS__ && (
          <a className={`${BUTTON} here-emergency`} href={emergencyHref()}>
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
      <p className={SUB}>Your {deviceWord()} isn’t letting {APP_NAME} see where you are. The map still works, but without your position.</p>
      {last && (
        <div className={`${NOTICE} here-last`}>
          <span className="block text-14 text-muted">Last known, {clock(last.at)}</span>
          Within {Math.round(last.accuracy)} m. You may have moved since.
        </div>
      )}
      <div className={SEGMENTED} role="group" aria-label={`Your ${deviceWord()}`}>
        {(["iphone", "android"] as const).map((k) => (
          <button key={k} type="button" className={SEGMENT} aria-pressed={phone === k} onClick={() => setPhone(k)}>
            {phone === k && <motion.span className={SEGMENT_FILL} layoutId="phone-choice" transition={quick} />}
            <span className={SEGMENT_LABEL}>{k === "iphone" ? "iPhone" : "Android"}</span>
          </button>
        ))}
      </div>
      <ol className={NUMBERED} aria-label="Steps">
        {SETTINGS_STEPS[phone].map(([a, b, c], i) => (
          <li key={b}>
            <span className={NUMBER} aria-hidden="true">
              {i + 1}
            </span>
            <span className={NUMBERED_TITLE}>
              {a}
              <strong>{b}</strong>
              {c}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-muted text-14">Names can differ a little on your {deviceWord()}.</p>
      <div className="here-end mt-7 grid gap-2">
        <button type="button" className={BUTTON} onClick={() => void locate()}>
          I’ve turned it on
        </button>
        <div className="button-pair">
          <a className={BUTTON_SECONDARY} href={hrefFor("trips")}>
            Use the map without it
          </a>
          {__SHOW_DRAFTS__ && (
            <a className={`${BUTTON_SECONDARY} here-emergency`} href={emergencyHref()}>
              Emergency
            </a>
          )}
        </div>
      </div>
    </motion.section>
  )
}

type TripEntry = { id: string; archived?: boolean; plan: PlanDoc }

/** The trip under way today, far-from-roads ones first. */
function tripToday<T extends TripEntry>(trips: T[], today: string): T | undefined {
  const on = trips.filter((t) => !t.archived && t.plan.dates && t.plan.dates.start <= today && t.plan.dates.end >= today)
  return on.find((t) => t.plan.kinds.remote) ?? on[0]
}

/**
 * How far to today's last stop (design 38). Along today's track when one is
 * loaded and you're on it; otherwise in a straight line, and it says so
 * (rule 3). Nothing when there's neither.
 */
function aheadOf(p: { lat: number; lon: number }, plan: PlanDoc, day: string, track?: SavedTrack): { km: number; to: string; how: string; climb: boolean } | undefined {
  const stay = itemsOn(plan, day).filter((i) => i.kind === "stay").at(-1)
  const name = (stay?.text || stay?.place?.name || "").split(",")[0]!.trim()
  const to = name ? (/^the /i.test(name) ? `the ${name.slice(4)}` : name) : "today’s end"
  if (track && track.points.length > 1) {
    const near = nearestPoint(track.points, p)
    if (near.offKm <= 0.5) {
      const km = along(track.points, track.breaks)
      const left = km.at(-1)! - km[near.index]!
      const up = track.heights ? climbBetween(track.heights, near.index).up : undefined
      return { km: left, to: name ? to : "the end of today’s track", how: `Along today’s track${up !== undefined ? `, ${up} m of climbing` : ""}.`, climb: !!track.heights }
    }
    if (stay?.place) return { km: straightKm(p, stay.place), to, how: `In a straight line. You’re ${kmWords(near.offKm)} from today’s track.`, climb: false }
  }
  if (stay?.place) return { km: straightKm(p, stay.place), to, how: "In a straight line, not along the trail.", climb: false }
  return undefined
}

/** "under a minute", "1 minute", "5 hours", "3 days": how old a forecast is. */
function forecastAge(iso: string, now = Date.now()): string {
  const min = Math.floor((now - Date.parse(iso)) / 60_000)
  if (min < 1) return "under a minute"
  if (min < 60) return min === 1 ? "1 minute" : `${min} minutes`
  const h = Math.floor(min / 60)
  if (h < 48) return h === 1 ? "1 hour" : `${h} hours`
  return `${Math.floor(h / 24)} days`
}

/**
 * Design 38: the forecast for today's next stop, as this phone saved it when
 * the day's weather was last checked (screens 60 to 63), with its age and
 * source (rule 2). If the person chose to see the weather in today, a
 * forecast over 3 hours old is checked again once as Here opens, as the day
 * does; never on a timer (rule 6). Otherwise Here doesn't ask for one.
 */
function HereForecast({ device, trip, today }: { device: Device; trip: TripEntry; today: string }) {
  const day = useDayWeather(device, trip.id, today, trip.plan, { auto: true })
  const f = stillPlanned(day.forecast, trip.plan, today)
  const weather = weatherHref(trip.id, today)
  // Nothing to forecast: no stop today has both a time and a place to read the weather at.
  if (forecastStops(trip.plan, today).length === 0) return null
  if (!f || f.stops.length === 0) {
    return (
      <p className={SUB}>
        {day.checking ? "Checking today’s weather…" : `No forecast for today on this ${deviceWord()}.`} <a href={weather}>Check the weather</a>
      </p>
    )
  }
  const when = (s: StopWeather) => Date.parse(s.at ?? s.time)
  const stops = [...f.stops].sort((a, b) => when(a) - when(b))
  const next = stops.find((s) => when(s) >= Date.now()) ?? stops.at(-1)!
  const item = trip.plan.items[next.itemId]
  // The place the forecast is for, which may be the trip's place, not the stop's own (rule 2).
  const place = stopSpots(trip.plan, today).get(next.itemId)?.name ?? ""
  const lead = place ? `${place}${item?.time ? ` at ${planClock(item.time.local)}` : ""}: ` : ""
  return (
    <p className={SUB}>
      <span className="text-ink">
        {lead}
        {lineWords(next)}.
      </span>{" "}
      Forecast {forecastAge(f.updatedAt ?? f.checkedAt)} old, from {f.source}. <a href={weather}>Today’s weather</a>
    </p>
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
    <p className={LINE}>
      <a href={checkInHref(trip.id)}>Tell someone you’re OK</a>
    </p>
  )
}
