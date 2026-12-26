import { words } from "../errorWords.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, FIELD, FIELD_LABEL, HINT, INPUT, LEAD, STACK, TEXT_BUTTON_WIDE } from "../ui/classes.js"
import { bookPages, HUT_FIELDS, hutDetails, hutLastChecked, setHutDetail, straightKm, type HutField, type PlanDoc, type PlanItem } from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { clock, lastPosition, locate, useMyPosition } from "../maps/myPosition.js"
import { appear, expand, stagger } from "../motion.js"
import { bookHref, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { dayWhen, formatDay, kmWords } from "./format.js"
import { nameOf } from "./money.js"
import { deviceWord } from "../deviceWord.js"

// Design 33: a hut on the way, as people on this trip described it. There's
// no hut database, so every detail says who wrote it and when. Distance is a
// straight line from where the phone last was, found only when tapped
// (rule 6), and says so: the app has no trail to measure along (rule 3).

export function HutView({ device, tripId, itemId }: { device: Device; tripId: string; itemId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  const item = plan.items[itemId]
  if (!item) {
    return (
      <motion.section aria-label="Hut" {...appear}>
        <p className={LEAD}>This hut isn’t in the trip on this {deviceWord()}.</p>
        <div className={STACK}>
          <a className={BUTTON} href={tripHref(tripId)}>
            Back to the trip
          </a>
        </div>
      </motion.section>
    )
  }
  return <Hut device={device} tripId={tripId} plan={plan} item={item} handle={opening.value} />
}

const LABELS: Record<HutField, string> = { sleeps: "Sleeps", water: "Water", heat: "Heat", toilet: "Toilet", signal: "Phone signal" }
const EXAMPLES: Record<HutField, string> = { sleeps: "6, first come", water: "From the lake, 40 m. Boil it", heat: "A stove, but no fuel", toilet: "Behind the hut", signal: "None" }

const TITLE = "m-0 text-ink text-24 font-normal leading-page"
const HUT_ROW = "grid grid-cols-[104px_minmax(0,1fr)] min-h-10 items-center pt-[9px] pb-[7px] border-b border-line-soft text-16 leading-page"
const KNOWN = "m-0 text-ink"
const SUB = "mt-0.5 text-muted text-16 leading-page"
/** Nobody has said yet: quieter, in italics. */
const UNKNOWN = "m-0 text-muted italic"

function Hut({ device, tripId, plan, item, handle }: { device: Device; tripId: string; plan: PlanDoc; item: PlanItem; handle: TripHandle }) {
  const me = device.identity.deviceId
  const details = hutDetails(plan, item.id)
  const last = hutLastChecked(plan, item.id)
  const latest = bookPages(plan, item.id)[0]
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string>()

  const keep = async (texts: Record<HutField, string>) => {
    setError(undefined)
    const at = new Date().toISOString()
    const changed = HUT_FIELDS.filter((f) => texts[f].trim() !== (details[f]?.text ?? ""))
    if (changed.length === 0) return setEditing(false)
    try {
      await changePlan(handle, (d) => {
        for (const f of changed) setHutDetail(item.id, f, { text: texts[f], by: me, at })(d)
      })
      setEditing(false)
    } catch (e) {
      setError(`Not kept: ${words(e)}`)
    }
  }

  return (
    <motion.section aria-label={item.text || "Hut"} className="hut" {...appear}>
      <HowFar item={item} />

      <dl className="mt-4.5 mb-0 border-t border-line-soft">
        {HUT_FIELDS.map((f, n) => (
          <motion.div key={f} className={HUT_ROW} {...stagger(n)}>
            <dt className="text-muted">{LABELS[f]}</dt>
            <dd className={details[f]?.text ? KNOWN : UNKNOWN}>{details[f]?.text || "Nobody has said"}</dd>
          </motion.div>
        ))}
        <div className={HUT_ROW}>
          <dt className="text-muted">Last changed</dt>
          <dd className={last ? KNOWN : UNKNOWN}>{last ? `By ${nameOf(plan, last.by, me) === "You" ? "you" : nameOf(plan, last.by, me)}, ${dayWhen(last.at)}` : "Never"}</dd>
        </div>
      </dl>

      <p className="mt-3.5 text-muted text-15 leading-page">Written by people on this trip, and kept on this {deviceWord()}. Things may have changed since.</p>

      {latest && (
        <>
          <h2 className="mt-5.5 mb-2.5 text-ink text-18 font-normal leading-page">Latest in the hut book</h2>
          <p className="pt-[calc(10px+var(--nudge))] px-3.5 pb-[11px] border border-line rounded bg-light text-ink text-17 leading-[1.35] wrap-anywhere whitespace-pre-line">
            {latest.text}
            <span className="block mt-1.5 text-muted text-15 whitespace-normal">
              {nameOf(plan, latest.by, me)}, {formatDay(latest.day)}
            </span>
          </p>
        </>
      )}

      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
      <AnimatePresence initial={false} mode="wait">
        {editing ? (
          <HutEditor key="edit" details={details} onKeep={(t) => void keep(t)} onCancel={() => setEditing(false)} />
        ) : (
          <motion.div key="button" className={STACK} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button type="button" className={BUTTON} onClick={() => setEditing(true)}>
              {last ? "Change the details" : "Add what you know"}
            </button>
            <a className={`${BUTTON_SECONDARY} mt-2.5`} href={bookHref(tripId, item.id)}>
              {latest ? "Read the hut book" : "Write in the hut book"}
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  )
}

/** "7.5 km ahead" in a straight line from the last position found, or the button to find it. */
function HowFar({ item }: { item: PlanItem }) {
  const pos = useMyPosition()
  const here = lastPosition(pos)
  if (!item.place) {
    return (
      <>
        <h2 className={TITLE}>How far is it?</h2>
        <p className={SUB}>This hut has no position yet. Pick its place on the day, and the app can say how far it is.</p>
      </>
    )
  }
  if (!here) {
    return (
      <>
        <h2 className={TITLE}>How far is it?</h2>
        <p className={SUB}>{pos.state === "failed" ? pos.message : "Find where you are, and the app gives the distance in a straight line."}</p>
        <div className={`${STACK} hut-locate`}>
          <button type="button" className={BUTTON_SECONDARY} disabled={pos.state === "looking"} onClick={() => void locate()}>
            {pos.state === "looking" ? "Finding where you are…" : "Find where I am"}
          </button>
        </div>
      </>
    )
  }
  const km = straightKm(here, item.place)
  return (
    <>
      <h2 className={TITLE}>{km < 0.1 ? "You’re here" : `${kmWords(km)} away`}</h2>
      <p className={SUB}>
        In a straight line, not along the trail. From where you were at {clock(here.at)}, within {Math.round(here.accuracy)} m.{" "}
        <button type="button" className="inline-link" disabled={pos.state === "looking"} onClick={() => void locate()}>
          {pos.state === "looking" ? "Finding…" : "Find again"}
        </button>
      </p>
    </>
  )
}

function HutEditor({ details, onKeep, onCancel }: { details: ReturnType<typeof hutDetails>; onKeep: (t: Record<HutField, string>) => void; onCancel: () => void }) {
  const [texts, setTexts] = useState(() => Object.fromEntries(HUT_FIELDS.map((f) => [f, details[f]?.text ?? ""])) as Record<HutField, string>)
  return (
    <motion.form
      className="grid gap-3"
      {...expand}
      style={{ overflow: "hidden" }}
      onSubmit={(e) => {
        e.preventDefault()
        onKeep(texts)
      }}
    >
      {HUT_FIELDS.map((f, n) => (
        <label key={f} className={FIELD}>
          <span className={FIELD_LABEL}>{LABELS[f]}</span>
          <input className={INPUT} value={texts[f]} placeholder={EXAMPLES[f]} maxLength={120} autoFocus={n === 0} onChange={(e) => setTexts({ ...texts, [f]: e.target.value })} />
        </label>
      ))}
      <p className={HINT}>Only what changed is kept, with your name and today’s date.</p>
      <div className={STACK}>
        <button className={BUTTON}>Keep these details</button>
      </div>
      <button type="button" className={TEXT_BUTTON_WIDE} onClick={onCancel}>
        Cancel
      </button>
    </motion.form>
  )
}
