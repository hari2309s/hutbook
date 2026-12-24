import { archivedTrips, setTripArchived, type PersonalDoc, type PlanDoc } from "@hutbook/core"
import { motion } from "motion/react"
import { useState } from "react"
import { appear, stagger } from "../motion.js"
import { goTo, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { keep, saveLine, trackSave, useSaveState } from "../sync/saving.js"
import { useSetup } from "../platform/setup.js"
import { hrefFor } from "../nav.js"
import { useDoc, useMyTrips } from "../sync/trips.js"
import { formatDay, formatDayNumber, formatMonthShort, formatRange, formatWeekday, todayString, tripWhen, type TripWhen } from "./format.js"
import { OpenTripFile, SaveAllTrips } from "./TripFiles.js"
import { Overview } from "../maps/Overview.js"
import type { OverviewPlace } from "../maps/OverviewMap.js"
import { tripPoints } from "./points.js"
import { Headline } from "../Headline.js"
import { deviceWord } from "../deviceWord.js"

// Your trips: design 09, or 08 when there are none (D31). The world map at
// the top shows every trip's places.

export function Home({ device }: { device: Device }) {
  const trips = useMyTrips(device)
  const setup = useSetup()
  const personal = useDoc<PersonalDoc>(device.personal)

  if (trips.state === "opening") return null
  if (trips.state === "failed") return <p className="alert">{trips.error}</p>

  const active = trips.value.filter((t) => !t.archived)
  const archivedCount = personal ? archivedTrips(personal).length : 0
  // Under way and coming up first, the soonest on top; then trips with no
  // dates; past trips last, the latest on top.
  const today = todayString()
  const order: Record<TripWhen, number> = { now: 0, coming: 1, undated: 2, past: 3 }
  const sorted = active
    .map((t) => ({ ...t, timing: tripWhen(t.plan.dates, today) }))
    .sort((a, b) => {
      const s = (t: typeof a) => t.plan.dates?.start ?? ""
      if (a.timing.when !== b.timing.when) return order[a.timing.when] - order[b.timing.when]
      return a.timing.when === "past" ? s(b).localeCompare(s(a)) : s(a).localeCompare(s(b))
    })
  const next = sorted.find((t) => t.timing.when === "now") ?? sorted.find((t) => t.timing.when === "coming")
  const nextId = next?.id
  const archivedList = archivedCount > 0 && <ArchivedTrips device={device} count={archivedCount} />


  if (active.length === 0) {
    return (
      <motion.section aria-label="Your trips" className="home empty-trips" {...appear}>
        <Overview places={[]} label="World map, no trips yet" locate={false} />
        <Headline plain="No" serif="trips yet" />
        <p className="home-lead">Start with a place, or just a month and an idea. You can fill in the rest later.</p>
        <div className="home-end">
          <button className="button" onClick={() => goTo("new")}>
            Plan a trip
          </button>
          <OpenTripFile device={device} label="I have an invite" />
        </div>
        {archivedList}
      </motion.section>
    )
  }

  return (
    <section aria-label="Your trips" className="home">
      <Overview places={overviewPlaces(active)} label="World map with your trips" locate={false} />
      <a className="icon-button home-search" href={hrefFor("search")} aria-label="Search">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="10" cy="10" r="6.5" />
          <path d="M15 15L19 19" />
        </svg>
      </a>
      <Headline plain="Your" serif="trips" />
      <a className="home-search-field" href={hrefFor("search")}>
        Search trips, places, bookings
      </a>
      <ul className="trip-list">
        {sorted.map(({ id, plan, timing }, n) => (
          <TripRow key={id} id={id} plan={plan} label={timing.label} when={timing.when} me={device.identity.deviceId} n={n} next={id === nextId} />
        ))}
      </ul>
      <StoredLine className="home-saved" />
      <div className="stack">
        <button className="button" onClick={() => goTo("new")}>
          Plan a trip
        </button>
        <OpenTripFile device={device} />
      </div>
      <SaveAllTrips device={device} />
      {archivedList}
      {next && <NextCard id={next.id} plan={next.plan} me={device.identity.deviceId} now={next.timing.when === "now"} />}
    </section>
  )
}

/** Archived trips: their plans open only once the list is opened, not with the app. */
function ArchivedTrips({ device, count }: { device: Device; count: number }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="archived" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Archived trips ({count})</summary>
      {open && <ArchivedList device={device} />}
    </details>
  )
}

function ArchivedList({ device }: { device: Device }) {
  const [error, setError] = useState("")
  const trips = useMyTrips(device, { archived: true })
  const personal = useDoc<PersonalDoc>(device.personal)
  if (trips.state !== "open" || !personal) return null
  const plans = new Map(trips.value.map((t) => [t.id, t.plan]))
  const restore = (id: string) => {
    setError("")
    void keep(trackSave(device.personal.change(setTripArchived(id, false))), setError)
  }
  return (
    <>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <ul className="plain-list">
        {archivedTrips(personal).map(({ id }) => (
          <li key={id} className="archived-row">
            <span>{plans.get(id)?.name ?? `A trip not on this ${deviceWord()}`}</span>
            <button type="button" className="outline-button" onClick={() => restore(id)}>
              Bring back
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The next trip, on a card over the map. Shown only on a tablet lying down (tablet design 09). */
function NextCard({ id, plan, me, now }: { id: string; plan: PlanDoc; me: string; now: boolean }) {
  const others = Object.entries(plan.members)
    .filter(([person]) => person !== me)
    .map(([, m]) => m.name)
    .filter(Boolean)
  const range = formatRange(plan.dates)
  return (
    <motion.aside className="home-next" aria-label={now ? "Under way" : "Next trip"} {...appear}>
      <div className="home-next-words">
        <h2 className="home-next-name">{plan.name || "This trip"}</h2>
        <p className="home-next-line">
          {range}
          {others.length > 0 ? `, with ${peopleWords(others)}` : ""}
        </p>
      </div>
      <a className="button home-next-open" href={tripHref(id)}>
        Open
      </a>
    </motion.aside>
  )
}

/**
 * What is stored where, under the trips and in the tablet's side menu: how
 * saving on this device really stands, then the last recovery file. The app
 * only knows that file was passed on, not where it ended up.
 */
export function StoredLine({ className }: { className: string }) {
  const saving = useSaveState()
  const setup = useSetup()
  return (
    <p className={saving.failedAt ? `${className} error-text` : className} role="status">
      {saveLine(saving)}{" "}
      {setup.recoverySavedAt ? (
        `Last recovery file passed on ${backupWhen(setup.recoverySavedAt)}.`
      ) : (
        <>
          No backup yet. <a href={hrefFor("recovery")}>Save a recovery file</a>
        </>
      )}
    </p>
  )
}

/** "today, 08:10", or "Mon 9 Aug, 08:10". */
export function backupWhen(iso: string): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  const day = todayString(d)
  return `${day === todayString() ? "today" : formatDay(day)}, ${time}`
}

/** "Clara and Jonas", "Clara, Jonas and Mia". */
export function peopleWords(names: string[]): string {
  if (names.length === 0) return "Just you"
  if (names.length === 1) return names[0]!
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

function TripRow({ id, plan, label, when, me, n, next }: { id: string; plan: PlanDoc; label: string; when: TripWhen; me: string; n: number; next: boolean }) {
  const others = Object.entries(plan.members)
    .filter(([person]) => person !== me)
    .map(([, m]) => m.name)
    .filter(Boolean)
  const people = peopleWords(others)
  const sub = when === "past" ? label : next ? `${when === "now" ? "Under way" : "Next"}, ${people}` : people
  const places = placeTags(plan)
  return (
    <motion.li layout {...stagger(n)}>
      <a className="trip-line" href={tripHref(id)} aria-label={`${plan.name}, ${formatRange(plan.dates)}.${places.length ? ` ${places.join(", ")}.` : ""} ${sub}`}>
        <span className="trip-line-day figure" aria-hidden="true">
          {plan.dates ? formatDayNumber(plan.dates.start) : "–"}
        </span>
        <span className="trip-line-when" aria-hidden="true">
          {plan.dates ? (
            <>
              <span>{formatWeekday(plan.dates.start)}</span>
              <span>{formatMonthShort(plan.dates.start)}</span>
            </>
          ) : (
            <span>No dates</span>
          )}
        </span>
        <span className="trip-line-name">{plan.name}</span>
        {places.length > 0 && (
          <span className="trip-line-tags" aria-hidden="true">
            {places.map((p) => (
              <span key={p} className="place-tag">
                {p}
              </span>
            ))}
          </span>
        )}
        <span className="trip-line-sub">{sub}</span>
      </a>
    </motion.li>
  )
}

/**
 * The towns a trip goes to, as tags under its name: its Where, then each
 * place in the plan in day order, once each. Three at most, then "+ 2 more".
 * A place already in the trip's name isn't repeated.
 */
function placeTags(plan: PlanDoc): string[] {
  const items = Object.values(plan.items)
    .filter((i) => !i.archived && i.place)
    .sort((a, b) => (a.slot.day ?? "~").localeCompare(b.slot.day ?? "~") || a.slot.order.localeCompare(b.slot.order))
  const title = plan.name.toLocaleLowerCase()
  const seen = new Set<string>()
  const names: string[] = []
  for (const full of [plan.where?.name, ...items.map((i) => i.place!.name)]) {
    const name = full?.split(",")[0]?.trim()
    const k = name?.toLocaleLowerCase()
    if (!name || !k || seen.has(k)) continue
    seen.add(k)
    if (!title.includes(k)) names.push(name)
  }
  return names.length > 3 ? [...names.slice(0, 3), `+ ${names.length - 3} more`] : names
}

/** Every trip's places, the first one named after the trip. Tapping opens it. */
function overviewPlaces(trips: { id: string; plan: PlanDoc }[]): OverviewPlace[] {
  return trips.flatMap(({ id, plan }) => tripPoints(plan).map((p, i) => ({ lat: p.lat, lon: p.lon, label: i === 0 ? plan.name : undefined, tripId: id })))
}
