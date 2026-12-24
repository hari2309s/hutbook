import { words } from "../errorWords.js"
import { companions, dayLegs, isRemoved, tripPeople, placedStops, setDriveLeg, type Leg, type PlanDoc } from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { Overview } from "../maps/Overview.js"
import { appear, expand, stagger } from "../motion.js"
import { tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { formatDay } from "./format.js"
import { nameOf } from "./money.js"
import { Headline } from "../Headline.js"

// Designs 13 and 26: a day's drive for the passenger. The day's stops with a
// position, joined by straight lines, and who drives each leg. The app has
// no road data, so distances are straight lines and say so (rule 3), and
// there are no driving times or directions.

export function DriveView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  return <Drive device={device} tripId={tripId} day={day} plan={plan} handle={opening.value} />
}

/** "140 km", "8.5 km", "under 1 km". Rounded, because a straight line is only a guide. */
export function kmWords(km: number): string {
  if (km < 1) return "under 1 km"
  if (km < 10) return `${km.toFixed(1).replace(/\.0$/, "")} km`
  if (km < 100) return `${Math.round(km)} km`
  return `${Math.round(km / 10) * 10} km`
}

const stopName = (i: { text: string; place?: { name: string } }) => (i.text || i.place?.name || "A stop").split(",")[0]!

function Drive({ device, tripId, day, plan, handle }: { device: Device; tripId: string; day: string; plan: PlanDoc; handle: DocHandle<PlanDoc, any> }) {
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
          <h2 className="drive-title">Nothing to drive yet</h2>
          <p className="drive-sub">
            {stops.length === 1
              ? `${formatDay(day)} has one place. Add where you’re going as a place on the same day.`
              : `Add where you start and where you’re going as places on ${formatDay(day)}, in that order.`}
          </p>
          <div className="stack">
            <a className="button" href={tripHref(tripId, day)}>
              Open {formatDay(day)}
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="drive-sub">About {kmWords(total)} in straight lines. Roads are longer, and driving time needs live traffic.</p>
          <ul className="drive-legs">
            {legs.map((leg, n) => {
              const set = plan.drives?.[leg.to.id]
              const who = set?.driver ? (set.driver === me ? "You drive" : `${driverName(set.driver)} drives`) : "Nobody picked to drive"
              return (
                <motion.li key={leg.to.id} {...stagger(n)}>
                  <button type="button" className="drive-leg" aria-expanded={editing === leg.to.id} onClick={() => setEditing(editing === leg.to.id ? undefined : leg.to.id)}>
                    <span className="drive-leg-name">
                      {stopName(leg.from)} to {stopName(leg.to)}
                    </span>
                    <span className="drive-leg-km">{kmWords(leg.km)}</span>
                    <span className="drive-leg-who">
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
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <p className="drive-hint">For the passenger. The app doesn’t give turn-by-turn directions.</p>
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
      className="drive-edit"
      {...expand}
      style={{ overflow: "hidden" }}
      onSubmit={(e) => {
        e.preventDefault()
        onKeep(driver, note)
      }}
    >
      <fieldset className="cost-people">
        <legend className="heading">Who drives to {stopName(leg.to)}?</legend>
        <div className="pick-row">
          {[...people, { id: "", label: "Not yet" }].map((p) => (
            <button key={p.id || "nobody"} type="button" aria-pressed={driver === p.id} onClick={() => setDriver(p.id)}>
              <span className="segment-label">{p.label}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span className="field-label">A note, if you like</span>
        <input className="input" value={note} placeholder="Lunch while it charges" maxLength={80} onChange={(e) => setNote(e.target.value)} />
      </label>
      <button className="button">Keep</button>
    </motion.form>
  )
}
