import { words } from "../errorWords.js"
import { tripDays, type PlanDoc } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, expand, stagger } from "../motion.js"
import { CARD_FIELDS, cardEmpty, useCard, writeCard, type CardField, type EmergencyCard } from "../platform/card.js"
import type { Device } from "../sync/device.js"
import { setShowCard, useLock } from "../platform/lock.js"
import { Switch } from "../ui/Switch.js"
import { useMyTrips } from "../sync/trips.js"
import { formatDay, todayString } from "../trips/format.js"

// Design 39: the emergency card, kept on this phone only (D28). Everything on
// it is what the person typed, except "On a trip", which comes from a trip
// under way today. The app gives no advice here (rule 4).

const LABELS: Record<CardField, string> = {
  name: "Your name",
  allergy: "Allergy",
  medicine: "Medicine",
  blood: "Blood group",
  speaks: "Speaks",
  carrying: "Carrying",
  callName: "Call first: name",
  callWho: "Who they are",
  callNumber: "Their phone number",
}
const EXAMPLES: Partial<Record<CardField, string>> = {
  allergy: "None",
  medicine: "None",
  blood: "Only if you know it",
  speaks: "English, German",
  carrying: "Satellite beacon, food to 24 Aug",
  callWho: "Trusted contact",
  callNumber: "+49 30 1234 567",
}
const SHOWN: CardField[] = ["allergy", "medicine", "blood", "speaks"]

export function CardView({ device }: { device: Device }) {
  const card = useCard(device.slot)
  const lock = useLock(device.slot)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string>()
  const empty = cardEmpty(card)

  const keep = (next: EmergencyCard) => {
    setError(undefined)
    try {
      writeCard(device.slot, next)
      setEditing(false)
    } catch (e) {
      setError(`Not kept: ${words(e)}`)
    }
  }

  return (
    <motion.section aria-label="Emergency card" className="card" {...appear}>
      <AnimatePresence initial={false} mode="wait">
        {editing ? (
          <CardEditor key="edit" card={card ?? {}} error={error} onKeep={keep} onCancel={() => (setEditing(false), setError(undefined))} />
        ) : empty ? (
          <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <h2 className="card-name">No emergency card yet</h2>
            <p className="card-sub">For anyone helping you: allergies, medicine, and who to call. Fill in only what helps.</p>
            <p className="card-note">It stays on this phone. It’s never put in a trip or sent anywhere.</p>
            <div className="stack">
              <button type="button" className="button" onClick={() => setEditing(true)}>
                Fill in the card
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Card device={device} card={card!} />
            {lock.on && (
              <div className="switch-block card-unlock">
                <label className="toggle-row">
                  <span>
                    <span className="row-name">Show without unlocking</span>
                    <span className="row-sub">For the app’s own lock only</span>
                  </span>
                  <input type="checkbox" role="switch" checked={lock.showCard} onChange={(e) => setShowCard(device.slot, e.target.checked)} />
                  <Switch on={lock.showCard} />
                </label>
              </div>
            )}
            <div className="stack">
              <button type="button" className="button secondary" onClick={() => setEditing(true)}>
                Edit the card
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  )
}

export function Card({ device, card }: { device: Device; card: EmergencyCard }) {
  const trip = useTripToday(device)
  const rows: [string, string][] = [
    ...SHOWN.filter((f) => card[f]).map((f): [string, string] => [LABELS[f], card[f]!]),
    ...(trip ? [["On a trip", trip] as [string, string]] : []),
    ...(card.carrying ? [["Carrying", card.carrying] as [string, string]] : []),
  ]
  const call = card.callName || card.callNumber
  return (
    <>
      <h2 className="card-name">{card.name || "Emergency card"}</h2>
      <p className="card-sub">Shown to anyone helping you</p>
      {(rows.length > 0 || call) && (
        <dl className="card-table">
          {rows.map(([label, value], n) => (
            <motion.div key={label} className="card-row" {...stagger(n)}>
              <dt>{label}</dt>
              <dd>
                <strong>{value}</strong>
              </dd>
            </motion.div>
          ))}
          {call && (
            <motion.div className="card-row" {...stagger(rows.length)}>
              <dt>Call first</dt>
              <dd>
                <strong>{[card.callName, card.callWho].filter(Boolean).join(", ")}</strong>
                {card.callNumber && (
                  <a className="card-call-number" href={`tel:${card.callNumber.replace(/[^\d+]/g, "")}`}>
                    {card.callNumber}
                  </a>
                )}
              </dd>
            </motion.div>
          )}
        </dl>
      )}
      <p className="card-note">Anyone holding your unlocked phone can read this card. Fill in only what helps.</p>
      <p className="card-note">Kept only on this phone, never in a trip. Last changed {card.changedAt ? when(card.changedAt) : "never"}.</p>
    </>
  )
}

function CardEditor({ card, error, onKeep, onCancel }: { card: EmergencyCard; error?: string; onKeep: (c: EmergencyCard) => void; onCancel: () => void }) {
  const [texts, setTexts] = useState<EmergencyCard>(() => ({ ...card }))
  return (
    <motion.form
      className="card-edit"
      {...expand}
      style={{ overflow: "hidden" }}
      onSubmit={(e) => {
        e.preventDefault()
        onKeep(texts)
      }}
    >
      {CARD_FIELDS.map((f, n) => (
        <label key={f} className="field">
          <span className="field-label">{LABELS[f]}</span>
          <input
            className="input"
            value={texts[f] ?? ""}
            placeholder={EXAMPLES[f]}
            maxLength={f === "carrying" ? 160 : 80}
            autoFocus={n === 0}
            type={f === "callNumber" ? "tel" : "text"}
            autoComplete={f === "name" ? "name" : "off"}
            onChange={(e) => setTexts({ ...texts, [f]: e.target.value })}
          />
        </label>
      ))}
      <p className="hint">Leave out anything you don’t want a stranger to read.</p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="stack">
        <button className="button">Keep the card</button>
      </div>
      <button type="button" className="text-button wide" onClick={onCancel}>
        Cancel
      </button>
    </motion.form>
  )
}

/**
 * "Greenland, until Sun 22 Aug" for a trip under way today. Not "alone" or a
 * head count: people are counted by phone, and one person may have two.
 */
function useTripToday(device: Device): string | undefined {
  const trips = useMyTrips(device)
  if (trips.state !== "open") return undefined
  const today = todayString()
  const plan = trips.value.find((t) => !t.archived && t.plan.dates && t.plan.dates.start <= today && t.plan.dates.end >= today)?.plan
  return plan ? tripWords(plan) : undefined
}

function tripWords(plan: PlanDoc): string {
  const place = (plan.where?.name || plan.name).split(",")[0]
  const end = tripDays(plan).at(-1)
  return end ? `${place}, until ${formatDay(end)}` : place!
}

/** "today", or "Mon 9 Aug". */
function when(iso: string): string {
  const d = new Date(iso)
  return todayString(d) === todayString() ? "today" : formatDay(todayString(d))
}
