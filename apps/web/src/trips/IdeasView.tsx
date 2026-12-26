import { words } from "../errorWords.js"
import { ALERT, BUTTON, FIELD, FIELD_LABEL, INPUT, STACK } from "../ui/classes.js"
import { addPlanItem, itemsOn, tripPeople, moveToSlot, setVote, tripDays, type PlanChange, type PlanDoc, type PlanItem } from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, expand, quick, stagger } from "../motion.js"
import { goToTrip, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, whoAdded } from "./format.js"
import { listWords, nameOf, ways } from "./money.js"

// Design 37: ideas not on a day yet, and who is in for each. Each person's
// vote is their own key on the item, so votes made apart are all kept.
// The ones everyone wants can go onto a day in one go.

export function IdeasView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  return <Ideas device={device} tripId={tripId} plan={plan} handle={opening.value} />
}

function Ideas({ device, tripId, plan, handle }: { device: Device; tripId: string; plan: PlanDoc; handle: TripHandle }) {
  const me = device.identity.deviceId
  // People off the trip don't count towards "all of you" (D56).
  const people = tripPeople(plan, me, { current: true })
  const ideas = itemsOn(plan, null)
  const days = tripDays(plan)
  const [text, setText] = useState("")
  const [error, setError] = useState<string>()
  const [picking, setPicking] = useState(false)

  const inFor = (i: PlanItem) => people.filter((p) => i.votes[p] === 1)
  const everyone = ideas.filter((i) => inFor(i).length === people.length)

  const run = (fn: PlanChange) => {
    setError(undefined)
    return changePlan(handle, fn).catch((e) => setError(`Not changed: ${words(e)}`))
  }

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    const id = crypto.randomUUID()
    void run((d) => {
      addPlanItem({ id, kind: "note", text: t, day: null, by: me, at: new Date().toISOString() })(d)
      setVote(id, me, 1)(d)
    })
    setText("")
  }

  /** Puts every idea all of you want at the end of that day, then opens it. */
  const planOn = async (day: string) => {
    const ids = everyone.map((i) => i.id)
    await run((d) => {
      for (const id of ids) moveToSlot(id, day, Number.MAX_SAFE_INTEGER)(d)
    })
    goToTrip(tripId, day)
  }

  const cta = everyone.length ? `Plan the ${everyone.length === 1 ? "one" : everyone.length} you all want` : "Plan a day"

  return (
    <motion.section aria-label="Ideas" className="ideas" {...appear}>
      <p className="mt-1 text-muted text-15 leading-[1.35]">{people.length > 1 ? "What do we all want?" : "What do you want to do?"}</p>
      <p className="mt-1 text-muted text-15 leading-[1.35]">{ideas.length === 0 ? "No ideas yet. Add the first one below." : `${countIdeas(ideas.length)}, not on a day yet`}</p>

      <ul className="mt-[7px] mb-0 p-0 list-none">
        {ideas.map((i, n) => {
          const on = i.votes[me] === 1
          const yes = inFor(i)
          return (
            <motion.li key={i.id} className="grid grid-cols-[minmax(0,1fr)_104px] gap-2.5 items-center min-h-21 border-t border-line-soft text-ink leading-page" {...stagger(n)}>
              <span>
                <span className="block text-17 font-normal">{i.text || i.place?.name || "(no words)"}</span>
                <span className="block text-muted text-15">
                  From {fromWho(plan, i, me)}.{away(plan, i)}
                </span>
                <span className="block text-ink text-15 font-normal">{whoWords(plan, yes, people, me)}</span>
              </span>
              <button
                type="button"
                className="h-12 pt-nudge px-0 pb-0 border border-line rounded bg-light text-ink text-16 font-normal cursor-pointer [transition:background-color_0.15s,color_0.15s] aria-pressed:border-action aria-pressed:bg-action aria-pressed:text-on-action"
                aria-pressed={on}
                aria-label={`${i.text || "Idea"}: ${on ? "I’m in" : "Count me in"}`}
                onClick={() => void run(setVote(i.id, me, on ? null : 1))}
              >
                {on ? "I’m in" : "Count me in"}
              </button>
            </motion.li>
          )
        })}
      </ul>

      <form onSubmit={add} className="ideas-add mt-4.5">
        <label className={FIELD}>
          <span className={FIELD_LABEL}>Add your own idea</span>
          <input className={INPUT} value={text} placeholder="A place, a meal, anything" onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
        </label>
      </form>
      <p className="mt-3 text-muted text-15 leading-page">Works offline. Everyone’s choices are joined when you next sync, so nobody’s vote is lost.</p>

      <AnimatePresence>
        {error && (
          <motion.p key="error" className={ALERT} role="alert" {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <div className={STACK}>
        {everyone.length > 0 && days.length > 0 ? (
          <button type="button" className={BUTTON} aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
            {cta}
          </button>
        ) : (
          <a className={BUTTON} href={tripHref(tripId)}>
            {everyone.length > 0 ? "Pick the trip’s dates first" : cta}
          </a>
        )}
      </div>
      <AnimatePresence initial={false}>
        {picking && (
          <motion.div key="days" {...expand} style={{ overflow: "hidden" }}>
            <p className="heading">Which day?</p>
            <div className="pick-row grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-2 mt-px">
              {days.map((d) => (
                <motion.button key={d} type="button" onClick={() => void planOn(d)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={quick}>
                  <span className="segment-label">{formatDay(d)}</span>
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  )
}

function fromWho(plan: PlanDoc, i: PlanItem, me: string): string {
  const w = whoAdded(plan, i, me)
  return w === "You" || w === "Someone" ? w.toLowerCase() : w
}

function countIdeas(n: number): string {
  return n === 1 ? "1 idea" : `${n} ideas`
}

/** "All three of you", "You and Clara", "Nobody yet". */
function whoWords(plan: PlanDoc, yes: string[], people: string[], me: string): string {
  if (yes.length === 0) return "Nobody yet"
  if (people.length > 1 && yes.length === people.length) return people.length === 2 ? "Both of you" : `All ${ways(people.length).replace(" ways", "")} of you`
  return listWords(yes.map((p) => nameOf(plan, p, me)))
}

/** " 7 km away in a straight line", from the trip's main place, when both have a position. */
function away(plan: PlanDoc, i: PlanItem): string {
  const a = plan.where
  const b = i.place
  if (!a || !b) return ""
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2
  const km = 2 * 6371 * Math.asin(Math.sqrt(h))
  if (km < 0.5) return ` In ${a.name.split(",")[0]}.`
  return ` ${km < 10 ? km.toFixed(1).replace(/\.0$/, "") : Math.round(km)} km from ${a.name.split(",")[0]} in a straight line.`
}
