import { setTripArchived, TRIP_KINDS, tripDays, type PlanDoc } from "@hutbook/core"
import { motion } from "motion/react"
import { appear, stagger } from "../motion.js"
import { goTo, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { trackSave } from "../sync/saving.js"
import { useSetup } from "../platform/setup.js"
import { hrefFor } from "../nav.js"
import { useMyTrips } from "../sync/trips.js"
import { formatDayNumber, formatMonthShort, formatRange, formatWeekday, todayString, tripWhen, type TripWhen } from "./format.js"
import { KIND_TAGS } from "./NewTrip.js"
import { OpenTripFile, SaveAllTrips } from "./TripFiles.js"
import { Overview } from "../maps/Overview.js"
import type { OverviewPlace } from "../maps/OverviewMap.js"
import { tripPoints } from "./points.js"
import { Headline } from "../Headline.js"

// Your trips: design 01-Home, or 21-Empty when there are none. The designs'
// map areas wait for real maps (build step 3).

export function Home({ device }: { device: Device }) {
  const trips = useMyTrips(device)
  const setup = useSetup()

  if (trips.state === "opening") return null
  if (trips.state === "failed") return <p className="alert">{trips.error}</p>

  const active = trips.value.filter((t) => !t.archived)
  const archived = trips.value.filter((t) => t.archived)
  // Now and coming up first, the soonest on top; past trips last, the latest on top.
  const today = todayString()
  const grouped = active
    .map((t) => ({ ...t, timing: tripWhen(t.plan.dates, today) }))
    .sort((a, b) => {
      const s = (t: typeof a) => t.plan.dates?.start ?? ""
      return a.timing.when === "past" ? s(b).localeCompare(s(a)) : s(a).localeCompare(s(b))
    })
  // The trip under way, else the next one, gets the clay date (design 01).
  const nextId = (grouped.find((t) => t.timing.when === "now") ?? grouped.find((t) => t.timing.when === "coming"))?.id
  const restore = (id: string) => void trackSave(device.personal.change(setTripArchived(id, false)))
  const archivedList = archived.length > 0 && (
    <details className="archived">
      <summary>Archived trips ({archived.length})</summary>
      <ul className="plain-list">
        {archived.map(({ id, plan }) => (
          <li key={id} className="archived-row">
            <span>{plan.name}</span>
            <button type="button" className="outline-button" onClick={() => restore(id)}>
              Bring back
            </button>
          </li>
        ))}
      </ul>
    </details>
  )

  if (active.length === 0) {
    return (
      <motion.section aria-label="Your trips" className="empty-trips" {...appear}>
        <Overview places={[]} label="World map, no trips yet" />
        <Headline plain="No" serif="trips yet" />
        <p className="lead">Start with a place, or just a month and an idea. You can fill in the rest later.</p>
        <div className="stack">
          <button className="button" onClick={() => goTo("new")}>
            Plan a trip
          </button>
          <OpenTripFile device={device} />
        </div>
        {archivedList}
      </motion.section>
    )
  }

  return (
    <section aria-label="Your trips">
      <Overview places={overviewPlaces(active)} label="World map with your trips" />
      <Headline plain="Your" serif="trips" />
      {GROUPS.map(({ when, title }) => {
        const rows = grouped.filter((t) => t.timing.when === when)
        if (!rows.length) return null
        return (
          <div key={when} className="trip-group">
            <h2 className="trip-group-title">{title}</h2>
            <ul className="trip-rows trip-table">
              {rows.map(({ id, plan, timing }, n) => (
                <TripRow key={id} id={id} plan={plan} label={timing.label} when={when} me={device.identity.deviceId} n={n} next={id === nextId} />
              ))}
            </ul>
          </div>
        )
      })}
      {!setup.recoverySavedAt && (
        <p className="notice warning-notice" role="note">
          If you lose this phone, these trips are gone. <a href={hrefFor("recovery")}>Save a recovery file</a>
        </p>
      )}
      <p className="hint">Trips are kept on this phone. Save a trip file from a trip to keep a copy elsewhere.</p>
      <div className="stack">
        <button className="button" onClick={() => goTo("new")}>
          Plan a trip
        </button>
        <OpenTripFile device={device} />
      </div>
      <SaveAllTrips device={device} />
      {archivedList}
    </section>
  )
}

const GROUPS: { when: TripWhen; title: string }[] = [
  { when: "now", title: "On the way" },
  { when: "coming", title: "Coming up" },
  { when: "undated", title: "No dates yet" },
  { when: "past", title: "Past trips" },
]

function TripRow({ id, plan, label, when, me, n, next }: { id: string; plan: PlanDoc; label: string; when: TripWhen; me: string; n: number; next: boolean }) {
  const others = Object.entries(plan.members)
    .filter(([person]) => person !== me)
    .map(([, m]) => m.name)
    .filter(Boolean)
  const days = tripDays(plan).length
  const kinds = TRIP_KINDS.filter((k) => plan.kinds[k])
  const people = others.length ? `with ${others.join(", ")}` : "just you"
  return (
    <motion.li layout {...stagger(n)}>
      <a className={`trip-row ${when}`} href={tripHref(id)}>
        {/* Design 01: a date square, clay for the trip under way or next. */}
        <span className={`trip-date${next ? " next" : ""}`} aria-label={formatRange(plan.dates)}>
          {plan.dates ? (
            <>
              <span>{formatWeekday(plan.dates.start)}</span>
              <span className="trip-date-day">{formatDayNumber(plan.dates.start)}</span>
              <span>{formatMonthShort(plan.dates.start)}</span>
            </>
          ) : (
            <span>No dates</span>
          )}
        </span>
        <span className="trip-info">
          <span className="trip-name">{plan.name}</span>
          <span className="trip-who">
            {next && when === "coming" ? `Next trip, ${people}` : people.charAt(0).toUpperCase() + people.slice(1)}
            {days ? ` · ${days} ${days === 1 ? "day" : "days"}` : ""}
          </span>
          {(when !== "undated" || kinds.length > 0) && (
            <span className="trip-tags">
              {when !== "undated" && <span className={`trip-tag when ${when}`}>{label}</span>}
              {kinds.map((k) => (
                <span key={k} className="trip-tag">
                  {KIND_TAGS[k]}
                </span>
              ))}
            </span>
          )}
        </span>
      </a>
    </motion.li>
  )
}

/** Every trip's places, the first one named after the trip. Tapping opens it. */
function overviewPlaces(trips: { id: string; plan: PlanDoc }[]): OverviewPlace[] {
  return trips.flatMap(({ id, plan }) => tripPoints(plan).map((p, i) => ({ lat: p.lat, lon: p.lon, label: i === 0 ? plan.name : undefined, tripId: id })))
}
