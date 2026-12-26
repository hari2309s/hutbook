import { words } from "../errorWords.js"
import { ALERT, BUTTON, FIELD, FIELD_LABEL, INPUT, STACK } from "../ui/classes.js"
import { companions, dayLegs, isRemoved, tripPeople, placedStops, setDriveLeg, type Leg, type PlanDoc } from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { Overview } from "../maps/Overview.js"
import { appear, expand, stagger } from "../motion.js"
import { tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, kmWords } from "./format.js"
import { nameOf } from "./money.js"
import { Headline } from "../Headline.js"

// Designs 13 and 26: a day's drive for the passenger. The day's stops with a
// position, joined by straight lines, and who drives each leg. The app has
// no road data, so distances are straight lines and say so (rule 3), and
// there are no driving times or directions.

export function DriveView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  return <Drive device={device} tripId={tripId} day={day} plan={plan} handle={opening.value} />
}

const stopName = (i: { text: string; place?: { name: string } }) => (i.text || i.place?.name || "A stop").split(",")[0]!

function Drive({ device, tripId, day, plan, handle }: { device: Device; tripId: string; day: string; plan: PlanDoc; handle: TripHandle }) {
  const me = device.identity.deviceId
  const stops = placedStops(plan, day)
  const legs = dayLegs(plan, day)
  const total = legs.reduce((s, l) => s + l.km, 0)
  const [editing, setEditing] = useState<string>()
  const [error, setError] = useState<string>()

  const everyone = [
    ...tripPeople(plan, me).map((id) => ({ id, label: nameOf(plan, id, me) })),
    ...companions(plan).map((c) => ({ id: c.id, label: c.name })),
  ]
  const driverName = (id: string) => everyone.find((p) => p.id === id)?.label ?? "Someone"
  // People taken off the trip aren't offered as drivers.
  const people = everyone.filter((p) => p.id === me || !isRemoved(plan, p.id))

  const keep = async (leg: Leg, driver: string, note: string) => {
    setError(undefined)
    try {
      await changePlan(handle, setDriveLeg(leg.to.id, { driver, note, by: me, at: new Date().toISOString() }))
      setEditing(undefined)
    } catch (e) {
      setError(`Not kept: ${words(e)}`)
    }
  }

  return (
    <motion.section aria-label={`The drive on ${formatDay(day)}`} className="drive" {...appear}>
      <Overview
        places={stops.map((s) => ({ lat: s.place!.lat, lon: s.place!.lon, label: stopName(s) }))}
        stops={stops.map((s) => [s.place!.lon, s.place!.lat] as [number, number])}
        label={`Map of the stops on ${formatDay(day)}`}
      />
      <Headline text={stops.length ? `Drive to ${stopName(stops.at(-1)!)}` : "The drive"} />

      {legs.length === 0 ? (
        <>
          <h2 className="m-0 text-ink text-24 font-normal leading-page">Nothing to drive yet</h2>
          <p className="mt-1.5 text-muted text-15 leading-page">
            {stops.length === 1
              ? `${formatDay(day)} has one place. Add where you’re going as a place on the same day.`
              : `Add where you start and where you’re going as places on ${formatDay(day)}, in that order.`}
          </p>
          <div className={STACK}>
            <a className={BUTTON} href={tripHref(tripId, day)}>
              Open {formatDay(day)}
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1.5 text-muted text-15 leading-page">About {kmWords(total)} in straight lines. Roads are longer, and driving time needs live traffic.</p>
          <ul className="mt-3.5 mb-0 p-0 list-none">
            {legs.map((leg, n) => {
              const set = plan.drives?.[leg.to.id]
              const who = set?.driver ? (set.driver === me ? "You drive" : `${driverName(set.driver)} drives`) : "Nobody picked to drive"
              return (
                <motion.li key={leg.to.id} className="border-t border-line-soft last:border-b" {...stagger(n)}>
                  <button type="button" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 w-full min-h-touch py-[11px] px-0 border-0 bg-transparent text-ink text-17 leading-page text-left cursor-pointer" aria-expanded={editing === leg.to.id} onClick={() => setEditing(editing === leg.to.id ? undefined : leg.to.id)}>
                    <span className="font-normal">
                      {stopName(leg.from)} to {stopName(leg.to)}
                    </span>
                    {/* Design 26: each leg's distance in the serif figure, on the right. */}
                    <span className="col-[2] row-[1/span_2] self-center font-serif text-26 font-light text-figure whitespace-nowrap">{kmWords(leg.km)}</span>
                    <span className="col-[1] row-[2] text-muted text-15">
                      {who}
                      {set?.note ? `. ${set.note}` : ""}
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {editing === leg.to.id && <LegEditor key="edit" leg={leg} people={people} current={set?.driver ?? ""} note={set?.note ?? ""} onKeep={(d, t) => void keep(leg, d, t)} />}
                  </AnimatePresence>
                </motion.li>
              )
            })}
          </ul>
        </>
      )}

      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
      <p className="mt-6 text-muted text-15 leading-page">For the passenger. The app doesn’t give turn-by-turn directions.</p>
    </motion.section>
  )
}

function LegEditor({
  leg,
  people,
  current,
  note: startNote,
  onKeep,
}: {
  leg: Leg
  people: { id: string; label: string }[]
  current: string
  note: string
  onKeep: (driver: string, note: string) => void
}) {
  const [driver, setDriver] = useState(current)
  const [note, setNote] = useState(startNote)
  const ref = useRef<HTMLFormElement>(null)
  // The legs sit low on the screen: bring the choices into view once they open.
  useEffect(() => {
    const t = window.setTimeout(() => ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 250)
    return () => window.clearTimeout(t)
  }, [])
  return (
    <motion.form
      ref={ref}
      className="grid gap-3 pb-3.5"
      {...expand}
      style={{ overflow: "hidden" }}
      onSubmit={(e) => {
        e.preventDefault()
        onKeep(driver, note)
      }}
    >
      <fieldset className="mt-6 mb-0 mx-0 p-0 border-0">
        <legend className="heading p-0">Who drives to {stopName(leg.to)}?</legend>
        <div className="pick-row grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-2 mt-px">
          {[...people, { id: "", label: "Not yet" }].map((p) => (
            <button key={p.id || "nobody"} type="button" aria-pressed={driver === p.id} onClick={() => setDriver(p.id)}>
              <span className="segment-label">{p.label}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>A note, if you like</span>
        <input className={INPUT} value={note} placeholder="Lunch while it charges" maxLength={80} onChange={(e) => setNote(e.target.value)} />
      </label>
      <button className={BUTTON}>Keep</button>
    </motion.form>
  )
}
