import {
  activeKinds,
  itemsOn,
  itemsOutsideDates,
  setPlanDates,
  setPlanName,
  setPlanWhere,
  settleUp,
  setTripArchived,
  setTripKind,
  TRIP_KINDS,
  totalSpent,
  tripDays,
  type PlanDoc,
} from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { motion } from "motion/react"
import { useEffect, useState } from "react"
import { appear, expand, stagger } from "../motion.js"
import { goTo, moneyHref, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, noteMyName, useDoc, usePlan } from "../sync/trips.js"
import { trackSave } from "../sync/saving.js"
import { countLabel, formatDay, formatDayNumber, formatRange, formatWeekday, whoAdded } from "./format.js"
import { ShareTrip } from "./TripFiles.js"
import { TripMap } from "../maps/TripMap.js"
import { OfflineCheck } from "./OfflineCheck.js"
import { money } from "./money.js"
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

  return (
    <section aria-label={plan.name}>
      <div id="trip-map">
        <TripMap device={device} tripId={tripId} name={plan.name} points={tripPoints(plan)} stops={tripStops(plan)} />
      </div>
      <p className="subtitle trip-dates">{formatRange(plan.dates)}</p>

      {days.length > 0 && (
        <nav className="day-strip" aria-label="Days">
          {days.map((d) => (
            <a key={d} className="day-chip" href={tripHref(tripId, d)} aria-label={formatDay(d)}>
              <span className="day-chip-week">{formatWeekday(d)}</span>
              <span className="day-chip-num">{formatDayNumber(d)}</span>
            </a>
          ))}
        </nav>
      )}

      <ul className="day-cards">
        {days.map((d, n) => {
          const items = itemsOn(plan, d)
          const first = items[0]
          return (
            <motion.li key={d} {...stagger(n)}>
              <a className="day-card" href={tripHref(tripId, d)}>
                {plan.dayTitles[d] && <span className="day-card-date">{formatDay(d)}</span>}
                <span className="day-card-title">{plan.dayTitles[d] || formatDay(d)}</span>
                <span className="day-card-sub">{countLabel(items.length)}</span>
                {first && (
                  <span className="day-card-note">
                    <b>{whoAdded(plan, first, me)}</b> {first.text}
                  </span>
                )}
                <span className="day-card-open">Open day</span>
              </a>
            </motion.li>
          )
        })}
        {(loose.length > 0 || days.length === 0) && (
          <li>
            <a className="day-card" href={tripHref(tripId, "none")}>
              <span className="day-card-title">Not on a day yet</span>
              <span className="day-card-sub">{countLabel(loose.length)}</span>
              <span className="day-card-open">Open</span>
            </a>
          </li>
        )}
      </ul>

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

      <MoneyLink tripId={tripId} plan={plan} me={me} />

      <OfflineCheck device={device} tripId={tripId} plan={plan} />

      <ShareTrip device={device} tripId={tripId} plan={plan} />

      <TripDetails device={device} tripId={tripId} handle={handle} plan={plan} />
    </section>
  )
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

/** Design 02's Money link, with what it would say. */
function MoneyLink({ tripId, plan, me }: { tripId: string; plan: PlanDoc; me: string }) {
  const debts = settleUp(plan)
  const spent = totalSpent(plan)
  const mine = debts.filter((d) => d.from === me).reduce((s, d) => s + d.cents, 0)
  const toMe = debts.filter((d) => d.to === me).reduce((s, d) => s + d.cents, 0)
  const sub = !plan.costs || Object.keys(plan.costs).length === 0
    ? "No costs yet. Add what you pay for."
    : `${money(spent)} spent. ${mine ? `You owe ${money(mine)}.` : toMe ? `You’re owed ${money(toMe)}.` : debts.length ? "You’re even." : "Everyone is even."}`
  return (
    <a className="day-card money-link" href={moneyHref(tripId)}>
      <span className="day-card-title">Money</span>
      <span className="day-card-sub">{sub}</span>
      <span className="day-card-open">Open</span>
    </a>
  )
}
