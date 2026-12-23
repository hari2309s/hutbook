import {
  activeKinds,
  addDays,
  dayLegs,
  itemsOn,
  itemsOutsideDates,
  packItems,
  setPlanDates,
  setPlanName,
  setPlanWhere,
  setTripArchived,
  setTripKind,
  TRIP_KINDS,
  tripDays,
  type PlanDoc,
  type PlanItem,
} from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { motion } from "motion/react"
import { useEffect, useState } from "react"
import { appear, expand } from "../motion.js"
import { batteryHref, climbHref, clashHref, goTo, historyHref, ideasHref, storyHref, driveHref, moneyHref, packingHref, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, noteMyName, useDoc, usePlan } from "../sync/trips.js"
import { trackSave } from "../sync/saving.js"
import { countLabel, formatDay, formatDayNumber, formatLongDay, todayString, whoAdded } from "./format.js"
import { ShareTrip } from "./TripFiles.js"
import { TripMap } from "../maps/TripMap.js"
import { kmWords } from "./DriveView.js"
import { OfflineCheck } from "./OfflineCheck.js"
import { tripPoints, tripStops } from "./points.js"
import { useEmergencyLookup } from "../safety/numbers.js"
import { checkFields, DateFields, KindChoices, NameField, tripName, WhereField, type TripFields } from "./NewTrip.js"

// Design 02-Trip: a strip of days, then a card per day. The design's map and
// distances wait for real maps (build step 3): nothing here is made up.

export function TripView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  return <TripBody device={device} tripId={tripId} handle={opening.value} />
}

function TripBody({ device, tripId, handle }: { device: Device; tripId: string; handle: DocHandle<PlanDoc, any> }) {
  const plan = useDoc<PlanDoc>(handle)
  useEffect(() => noteMyName(device, handle), [device, handle])
  if (!plan) return null
  return <TripContent device={device} tripId={tripId} handle={handle} plan={plan} />
}

function TripContent({ device, tripId, handle, plan }: { device: Device; tripId: string; handle: DocHandle<PlanDoc, any>; plan: PlanDoc }) {
  useEmergencyLookup(tripId, handle, plan)

  const days = tripDays(plan)
  const loose = itemsOn(plan, null)
  const outside = itemsOutsideDates(plan)
  const me = device.identity.deviceId
  const [picked, pick] = usePickedDay(tripId, days)

  const toPeople = () => document.getElementById("trip-people")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })

  const between = (
    <>
      {days.length > 0 ? <MonthGrid days={days} picked={picked} onPick={pick} /> : <p className="subtitle trip-dates">No dates yet</p>}
      <DayPanel tripId={tripId} plan={plan} me={me} day={days.length > 0 ? picked : null} onPeople={toPeople} />
      {plan.kinds.remote && days.length > 0 && (
        <a className="day-loose" href={climbHref(tripId, picked)}>
          The climb on this day: heights along your track
        </a>
      )}
      {plan.kinds.car && days.length > 0 && dayLegs(plan, picked).length > 0 && (
        <a className="day-loose" href={driveHref(tripId, picked)}>
          The drive: about {kmWords(dayLegs(plan, picked).reduce((s, l) => s + l.km, 0))} in straight lines
        </a>
      )}
      {(plan.kinds.family || packItems(plan).length > 0) && (
        <a className="day-loose" href={packingHref(tripId)}>
          {packItems(plan).length === 0
            ? "Packing list: nothing on it yet"
            : `Packing list: ${packItems(plan).filter((i) => i.packed).length} of ${packItems(plan).length} packed`}
        </a>
      )}
      {plan.dates && plan.dates.end <= todayString() && (
        <a className="day-loose" href={storyHref(tripId)}>
          The finished trip, and a book to print
        </a>
      )}
      {plan.kinds.remote && (
        <a className="day-loose" href={batteryHref(tripId)}>
          Battery plan: will this phone last the trip?
        </a>
      )}
      <a className="day-loose" href={historyHref(tripId)}>
        What changed, and who changed it
      </a>
      <a className="day-loose" href={ideasHref(tripId)}>
        {loose.length === 0 ? "Ideas: none yet. Add one and see who’s in" : `Ideas: ${loose.length} not on a day yet. See who’s in`}
      </a>
    </>
  )

  return (
    <section aria-label={plan.name} className="trip-view">
      <div id="trip-map">
        <TripMap device={device} tripId={tripId} name={plan.name} points={tripPoints(plan)} stops={tripStops(plan)} between={between} />
      </div>

      {outside.length > 0 && (
        <div className="notice" role="note">
          <p className="row-name">Outside the trip dates</p>
          <p>
            {outside.length === 1 ? "1 thing is" : `${outside.length} things are`} on days no longer in this trip. They’re kept. Open one to move it.
          </p>
          <ul className="plain-list">
            {outside.map((i) => (
              <li key={i.id}>
                <a href={tripHref(tripId, i.slot.day!)}>
                  {formatDay(i.slot.day!)}: {i.text || "(no words)"}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <OfflineCheck device={device} tripId={tripId} plan={plan} />

      <div id="trip-people">
        <ShareTrip device={device} tripId={tripId} plan={plan} />
      </div>

      <TripDetails device={device} tripId={tripId} handle={handle} plan={plan} />
    </section>
  )
}

// ---------------------------------------------------------------- design 02: the month and the picked day

/** The picked day, kept while you open a day and come back. Today if it's a trip day, else the first. */
const pickedDays = new Map<string, string>()
function usePickedDay(tripId: string, days: string[]): [string, (d: string) => void] {
  const [, rerender] = useState(0)
  const kept = pickedDays.get(tripId)
  const today = todayString()
  const day = kept && days.includes(kept) ? kept : days.includes(today) ? today : days[0] ?? ""
  return [
    day,
    (d) => {
      pickedDays.set(tripId, d)
      rerender((n) => n + 1)
    },
  ]
}

/** Monday to Sunday, every week the trip touches. Trip days are buttons. */
function MonthGrid({ days, picked, onPick }: { days: string[]; picked: string; onPick: (d: string) => void }) {
  const inTrip = new Set(days)
  const first = addDays(days[0]!, -weekdayIndex(days[0]!))
  const last = addDays(days.at(-1)!, 6 - weekdayIndex(days.at(-1)!))
  const cells: string[] = []
  for (let d = first; d <= last; d = addDays(d, 1)) cells.push(d)
  return (
    <div className="month">
      <div className="month-week" aria-hidden="true">
        {WEEK.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="month-grid" role="group" aria-label="Days of the trip">
        {cells.map((d) =>
          inTrip.has(d) ? (
            <button key={d} type="button" className="month-day" aria-pressed={d === picked} aria-label={formatLongDay(d)} onClick={() => onPick(d)}>
              {formatDayNumber(d)}
            </button>
          ) : (
            <span key={d} className="month-cell" aria-label={formatLongDay(d)}>
              {formatDayNumber(d)}
            </span>
          ),
        )}
      </div>
    </div>
  )
}

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

/** 0 for Monday … 6 for Sunday. */
function weekdayIndex(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
}

/** The picked day: its title, what's planned, the stay, and where to go next. */
function DayPanel({ tripId, plan, me, day, onPeople }: { tripId: string; plan: PlanDoc; me: string; day: string | null; onPeople: () => void }) {
  const items = itemsOn(plan, day)
  const stays = items.filter((i) => i.kind === "stay")
  // One line, as in the design: the last idea or note of the day. The day has the rest.
  const notes = items.filter((i) => i.kind !== "stay").slice(-1)
  const title = day ? plan.dayTitles[day] || formatDay(day) : "Not on a day yet"
  const sub = day && plan.dayTitles[day] ? `${formatDay(day)}. ${countLabel(items.length)}` : countLabel(items.length)

  return (
    <div className="day-panel">
      <motion.div key={day ?? "none"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
        <h2 className="day-panel-title">{title}</h2>
        <p className="day-panel-sub">{sub}</p>
        {notes.map((i) => (
          <p key={i.id} className="day-line">
            <span className="day-line-label">{whoAdded(plan, i, me)}</span>
            <span>{i.text || i.place?.name || "(no words)"}</span>
          </p>
        ))}
        {stays.length > 0 && (
          <p className="day-line">
            <span className="day-line-label">Stay</span>
            <span>{stayWords(plan, stays, me, tripId, day)}</span>
          </p>
        )}
      </motion.div>
      <nav className="day-links" aria-label="This day and trip">
        <a href={tripHref(tripId, day ?? "none")}>Open day</a>
        <a href={moneyHref(tripId)}>Money</a>
        <button type="button" onClick={onPeople}>
          People
        </button>
      </nav>
    </div>
  )
}

/** "Rooms in Vienna, booked by Jonas", or a warning when two are booked. */
function stayWords(plan: PlanDoc, stays: PlanItem[], me: string, tripId: string, day: string | null): React.ReactNode {
  const name = (id: string) => (id === me ? "you" : plan.members[id]?.name || "someone")
  const booked = stays.filter((s) => Object.values(s.claims).includes("booked"))
  if (booked.length >= 2) {
    return (
      <a className="day-clash" href={clashHref(tripId, day ?? "none")}>
        Two bookings, pick one
      </a>
    )
  }
  if (stays.length >= 2 && booked.length === 0) return `${stays.length} ideas, none booked yet`
  const s = booked[0] ?? stays[0]!
  const what = s.text || s.place?.name || "A place to stay"
  const bookedBy = Object.entries(s.claims).find(([, c]) => c === "booked")?.[0]
  const booking = Object.entries(s.claims).find(([, c]) => c === "booking")?.[0]
  if (bookedBy) return `${what}, booked by ${name(bookedBy)}`
  if (booking) return `${what}, ${name(booking)} ${booking === me ? "are" : "is"} booking it`
  return `${what}, not booked yet`
}

function TripDetails({ device, tripId, handle, plan }: { device: Device; tripId: string; handle: DocHandle<PlanDoc, any>; plan: PlanDoc }) {
  const [open, setOpen] = useState(false)
  const [f, set] = useState<TripFields>(() => fromPlan(plan))
  const [error, setError] = useState("")

  useEffect(() => {
    if (open) set(fromPlan(plan))
    // Fill the form when it opens, not on every remote change while typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const checked = checkFields(f)
    if ("error" in checked) return setError(checked.error)
    setError("")
    void changePlan(handle, (d) => {
      setPlanName(tripName(f))(d)
      setPlanDates(checked.dates)(d)
      setPlanWhere(f.where)(d)
      for (const k of TRIP_KINDS) setTripKind(k, f.kinds.includes(k))(d)
    })
    setOpen(false)
  }

  return (
    <details className="trip-details" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="outline-button">Change trip details</summary>
      {open && (
        <motion.form onSubmit={save} noValidate {...expand} style={{ overflow: "hidden" }}>
          <NameField f={f} set={set} />
          <WhereField f={f} set={set} />
          <p className="group-label spaced-top">When</p>
          <DateFields f={f} set={set} />
          <KindChoices f={f} set={set} />
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <div className="stack">
            <button className="button">Save changes</button>
          </div>
          <button
            type="button"
            className="text-button wide underline"
            onClick={async () => {
              await trackSave(device.personal.change(setTripArchived(tripId, true)))
              goTo("trips")
            }}
          >
            Archive this trip
          </button>
          <p className="hint">Archiving hides it from your trips. Nothing is deleted.</p>
        </motion.form>
      )}
    </details>
  )
}

/** A trip named after its place starts with an empty name, so it follows a new place. */
function fromPlan(plan: PlanDoc): TripFields {
  return { name: plan.name === plan.where?.name ? "" : plan.name, place: plan.where?.name ?? "", start: plan.dates?.start ?? "", end: plan.dates?.end ?? "", kinds: activeKinds(plan), where: plan.where ?? null }
}

/** The trip's place and every item's place, exactly as picked. */
