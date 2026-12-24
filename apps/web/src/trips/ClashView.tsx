import { words } from "../errorWords.js"
import { itemsOn, setItemArchived, type PlanDoc, type PlanItem } from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, quick, stagger } from "../motion.js"
import { goToTrip, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, whoAdded } from "./format.js"
import { listWords } from "./money.js"

// Design 10: two stays booked for the same day, often by people planning
// apart. Pick one to keep: the other is archived, never deleted, and whoever
// booked it still cancels it with the place. The app cancels nothing itself.

/** Stays on a day that someone has marked as booked. */
export function bookedStays(plan: PlanDoc, day: string | null): PlanItem[] {
  return itemsOn(plan, day).filter((i) => i.kind === "stay" && Object.values(i.claims).includes("booked"))
}

export function ClashView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  return <Clash device={device} tripId={tripId} day={day} plan={plan} handle={opening.value} />
}

function Clash({ device, tripId, day, plan, handle }: { device: Device; tripId: string; day: string; plan: PlanDoc; handle: DocHandle<PlanDoc, any> }) {
  const me = device.identity.deviceId
  const stays = bookedStays(plan, day === "none" ? null : day)
  const [keep, setKeep] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const when = day === "none" ? "a day not picked yet" : formatDay(day)

  if (stays.length < 2) {
    return (
      <motion.section aria-label="Two bookings" {...appear}>
        <h2 className="title large">Settled</h2>
        <p className="lead">There’s only one booked stay for {when} now.</p>
        <div className="stack">
          <a className="button" href={tripHref(tripId)}>
            Back to the trip
          </a>
        </div>
      </motion.section>
    )
  }

  const bookers = (s: PlanItem) => Object.entries(s.claims).filter(([, c]) => c === "booked").map(([p]) => name(plan, p, me))
  const allBookers = [...new Set(stays.flatMap(bookers))]
  const kept = stays.find((s) => s.id === keep)
  const others = stays.filter((s) => s.id !== keep)
  const title = (s: PlanItem) => s.text || s.place?.name || "A place to stay"

  const decide = async () => {
    if (!kept) return
    setBusy(true)
    setError(undefined)
    try {
      await changePlan(handle, (d) => {
        for (const o of others) setItemArchived(o.id, true)(d)
      })
      goToTrip(tripId)
    } catch (e) {
      setBusy(false)
      setError(`Not changed: ${words(e)}`)
    }
  }

  return (
    <motion.section aria-label="Two bookings" className="clash" {...appear}>
      <p className="clash-title">{when} is booked twice.</p>
      <p className="clash-sub">
        {allBookers.length > 1 ? `${listWords(allBookers.map(cap))} ${allBookers.length === 2 ? "both" : "all"} booked a stay for ${when}.` : `${cap(allBookers[0] ?? "someone")} booked ${stays.length} stays for ${when}.`}
      </p>

      <div className="clash-cards">
        {stays.map((s, n) => (
          <motion.button key={s.id} type="button" className="clash-card" aria-pressed={keep === s.id} onClick={() => setKeep(keep === s.id ? undefined : s.id)} {...stagger(n)}>
            <span className="clash-card-name">{title(s)}</span>
            {s.place && s.place.name !== s.text && <span className="clash-card-line">{s.place.name}</span>}
            <span className="clash-card-line strong">Booked by {listWords(bookers(s))}</span>
            <span className="clash-card-from">
              {whoAdded(plan, s, me)}, {added(s.addedAt)}
            </span>
          </motion.button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={keep ?? "none"} className="clash-explain" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={quick}>
          <h3 className="clash-next">{kept ? "What happens next" : "Which one do you keep?"}</h3>
          <p className="clash-what">
            {kept
              ? `${listWords(others.map((o) => `“${title(o)}”`))} ${others.length === 1 ? "is" : "are"} taken off ${when} and kept in the trip’s archive. ${stillCancels([...new Set(others.flatMap(bookers))])}`
              : "Tap a booking to see what choosing it means. Both stay in the trip until you decide."}
          </p>
        </motion.div>
      </AnimatePresence>
      <p className="clash-hint">The app never cancels or pays for anything itself.</p>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="stack">
        <button type="button" className="button" disabled={!kept || busy} onClick={() => void decide()}>
          {kept ? `Keep “${title(kept)}”` : "Pick the one to keep"}
        </button>
      </div>
      <a className="text-button wide clash-later" href={tripHref(tripId)}>
        Decide later
      </a>
    </motion.section>
  )
}

function name(plan: PlanDoc, id: string, me: string): string {
  return id === me ? "you" : plan.members[id]?.name || "someone"
}

/** "Jonas still needs to cancel with the place." */
function stillCancels(who: string[]): string {
  const one = who.length === 1 && who[0] !== "you"
  return `${cap(listWords(who))} still ${one ? "needs" : "need"} to cancel with the place.`
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** "today 14:12" or "21 Dec 14:12", from the clock of the phone that added it. */
function added(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "at an unknown time"
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  return d.toDateString() === new Date().toDateString() ? `today ${time}` : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${time}`
}
