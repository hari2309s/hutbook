import { words } from "../errorWords.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, FIELD, FIELD_LABEL, HINT, INPUT, STACK, TEXT_BUTTON_LINK, TEXT_BUTTON_WIDE } from "../ui/classes.js"
import { tripDays, type PlanDoc } from "@hutbook/core"
import { Headline } from "../Headline.js"
import { AnimatePresence, motion } from "motion/react"
import { useId, useState } from "react"
import { clock, lastPosition, locate, useMyPosition } from "../maps/myPosition.js"
import { appear, expand } from "../motion.js"
import { useCard } from "../platform/card.js"
import { makeLatePage } from "../safety/latePage.js"
import { sendFile } from "../sync/tripFile.js"
import { useCheckIn, writeCheckIn, type CheckInSetup } from "../platform/checkin.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { clockTime, formatDay, todayString } from "./format.js"
import { TripTabletMap } from "../maps/TabletMap.js"
import { deviceWord } from "../deviceWord.js"

// Design 32: tell someone you're OK, through the phone's own messages (D29).
// The app sends nothing itself, so it never says "sent": it says the message
// was passed to the message app. Nothing watches for a missed check-in, and
// the screen says so. No emergency advice is written here (rule 4): the
// design's advice lines wait for the owner.

export function CheckInView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  const setup = useCheckIn(device.slot, tripId)
  const [editing, setEditing] = useState(false)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan) return null
  return (
    <>
      <TripTabletMap plan={plan} />
      <AnimatePresence mode="wait" initial={false}>
      {!setup || editing ? (
        <Setup key="setup" device={device} tripId={tripId} plan={plan} setup={setup} onDone={() => setEditing(false)} onCancel={setup ? () => setEditing(false) : undefined} />
      ) : (
        <CheckIn key="checkin" device={device} tripId={tripId} plan={plan} setup={setup} onEdit={() => setEditing(true)} />
      )}
      </AnimatePresence>
    </>
  )
}

/** "Sun 22 Aug, 20:00" in this phone's time. */
/** "Mon 9 Aug, 18:00", never "today": these words go into a message read later. */
function when(iso: string): string {
  const d = new Date(iso)
  return `${formatDay(todayString(d))}, ${clockTime(d)}`
}

/** A local "YYYY-MM-DDTHH:MM" for a datetime input. */
function localInput(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

function Setup({ device, tripId, plan, setup, onDone, onCancel }: { device: Device; tripId: string; plan: PlanDoc; setup: CheckInSetup | null; onDone: () => void; onCancel?: () => void }) {
  const card = useCard(device.slot)
  const last = tripDays(plan).at(-1)
  const [name, setName] = useState(setup?.name ?? card?.callName ?? "")
  const [number, setNumber] = useState(setup?.number ?? card?.callNumber ?? "")
  const [back, setBack] = useState(setup ? localInput(setup.backBy) : last ? `${last}T20:00` : "")
  const [error, setError] = useState<string>()
  // Which field the error is about, so a screen reader reads it with that field.
  const [errorFor, setErrorFor] = useState<"name" | "back">()
  const errorId = useId()
  const keep = () => {
    setError(undefined)
    setErrorFor(undefined)
    const at = new Date(back)
    if (!name.trim()) return (setErrorFor("name"), setError("Add who should hear from you."))
    if (Number.isNaN(at.getTime())) return (setErrorFor("back"), setError("Choose when you plan to be back."))
    try {
      writeCheckIn(device.slot, tripId, { ...setup, name: name.trim(), number: number.trim() || undefined, backBy: at.toISOString() })
      onDone()
    } catch (e) {
      setError(`Not kept: ${words(e)}`)
    }
  }
  return (
    <motion.form
      className="checkin grid"
      {...appear}
      onSubmit={(e) => {
        e.preventDefault()
        keep()
      }}
    >
      <Headline text="Tell someone|you’re OK" />
      <h2 className="m-0 text-ink text-24 font-normal leading-page wrap-anywhere">Who should hear from you?</h2>
      <p className="text-muted text-16 leading-[1.4]">Your check-ins go to them from your own message app.</p>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Their name</span>
        <input className={INPUT} value={name} maxLength={60} aria-invalid={error && errorFor === "name" ? true : undefined} aria-describedby={error && errorFor === "name" ? errorId : undefined} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Their phone number</span>
        <input className={INPUT} type="tel" value={number} maxLength={30} placeholder="+49 30 1234 567" onChange={(e) => setNumber(e.target.value)} />
      </label>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>When you plan to be back</span>
        <input className={INPUT} type="datetime-local" value={back} aria-invalid={error && errorFor === "back" ? true : undefined} aria-describedby={error && errorFor === "back" ? errorId : undefined} onChange={(e) => setBack(e.target.value)} />
      </label>
      <p className="mt-3.5 text-muted text-15 leading-page">Kept on this {deviceWord()} only. The app doesn’t tell them this time, and doesn’t alert anyone if you’re late.</p>
      {error && (
        <p className={ALERT} role="alert" id={errorId}>
          {error}
        </p>
      )}
      <div className={STACK}>
        <button className={BUTTON}>Keep it</button>
      </div>
      {onCancel && (
        <button type="button" className={TEXT_BUTTON_WIDE} onClick={onCancel}>
          Cancel
        </button>
      )}
    </motion.form>
  )
}

type Back = "planned" | "later" | "other"

function CheckIn({ device, tripId, plan, setup, onEdit }: { device: Device; tripId: string; plan: PlanDoc; setup: CheckInSetup; onEdit: () => void }) {
  const pos = useMyPosition()
  const here = lastPosition(pos)
  const card = useCard(device.slot)
  const [pageNote, setPageNote] = useState<string>()

  // Design 45: a page the contact keeps for if you're late.
  const sendPage = async () => {
    setPageNote(undefined)
    try {
      const file = await makeLatePage({
        plan,
        who: device.identity.displayName,
        contact: setup.name,
        due: setup.lastHandedOver?.backBy ?? setup.backBy,
        carrying: card?.carrying,
        here,
      })
      const result = await sendFile(file)
      setPageNote(result === "shared" ? `Passed on. Check with ${setup.name} that it arrived.` : result === "downloading" ? `Saving ${file.name}. Send it to ${setup.name} from your files.` : "Not sent.")
    } catch (e) {
      setPageNote(`No page made: ${words(e)}`)
    }
  }
  const [back, setBack] = useState<Back>("planned")
  const [other, setOther] = useState(() => localInput(new Date(new Date(setup.backBy).getTime() + 2 * 86400_000).toISOString()))
  const [handed, setHanded] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string>()

  const later = new Date(new Date(setup.backBy).getTime() + 86400_000).toISOString()
  const otherAt = new Date(other)
  const backBy = back === "planned" ? setup.backBy : back === "later" ? later : Number.isNaN(otherAt.getTime()) ? undefined : otherAt.toISOString()
  const position = here ? `Position from ${clock(here.at)}, within ${Math.round(here.accuracy)} m: ${here.lat.toFixed(5)}, ${here.lon.toFixed(5)}` : undefined
  const text = [`I’m OK. Back ${backBy ? when(backBy) : "at a new time"}.`, position].filter(Boolean).join(" ")

  const send = async () => {
    setError(undefined)
    if (!backBy) return setError("Choose a day and hour.")
    try {
      if (setup.number) {
        const n = setup.number.replace(/[^\d+]/g, "")
        location.href = `sms:${n}?&body=${encodeURIComponent(text)}`
      } else if (navigator.share) {
        await navigator.share({ text })
      } else {
        await navigator.clipboard.writeText(text)
        setCopied(true)
      }
      writeCheckIn(device.slot, tripId, { ...setup, lastHandedOver: { at: new Date().toISOString(), backBy } })
      setHanded(true)
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return
      setError(`Not passed on: ${words(e)}`)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setError(`This ${deviceWord()} wouldn’t copy it. Copy the message from above by hand.`)
    }
  }

  if (handed) {
    return (
      <motion.section aria-label="Check in" className="checkin grid" {...appear}>
        <Headline text="Check that|it went" />
        <p className="text-ink text-16 leading-[1.4]">
          {setup.number
            ? "Your message app opened with the message. Send it there. It goes out when the phone has signal, and this app can’t see whether it did."
            : "The message was passed on. This app can’t see whether it was sent or arrived."}
        </p>
        <dl className="checkin-table">
          <div className="checkin-row">
            <dt>Message</dt>
            <dd>{text.split(" Position")[0]}</dd>
          </div>
          <div className="checkin-row">
            <dt>Position</dt>
            <dd>{here ? `From ${clock(here.at)}, within ${Math.round(here.accuracy)} m` : "Not included"}</dd>
          </div>
          <div className="checkin-row">
            <dt>To</dt>
            <dd>{setup.number ? `${setup.name}, ${setup.number}` : setup.name}</dd>
          </div>
        </dl>
        <h3 className="mt-6 mb-3 text-ink text-19 font-normal leading-page">{setup.name} isn’t alerted automatically</h3>
        <p className="checkin-text">The app watches nothing and tells nobody. Only the messages you send reach {setup.name}.</p>
        {error && (
          <p className={ALERT} role="alert">
            {error}
          </p>
        )}
        <div className={STACK}>
          <button type="button" className={BUTTON} onClick={() => void copy()}>
            {copied ? "Copied" : "Copy for my satellite messenger"}
          </button>
        </div>
        <button type="button" className={TEXT_BUTTON_LINK} onClick={() => (setHanded(false), setCopied(false))}>
          Change the message
        </button>
      </motion.section>
    )
  }

  const choices: { id: Back; name: string; sub: string }[] = [
    { id: "planned", name: "As planned", sub: when(setup.backBy) },
    { id: "later", name: "A day later", sub: when(later) },
    { id: "other", name: "Another time", sub: "Choose a day and hour" },
  ]

  return (
    <motion.section aria-label="Check in" className="checkin grid" {...appear}>
      <Headline text={`Tell ${setup.name}|you’re OK`} />
      <p className="text-ink text-16 leading-[1.4]">
        You planned to be back by {when(setup.backBy)}.
        {setup.lastHandedOver ? ` Last check-in passed to your messages ${when(setup.lastHandedOver.at)}.` : ""}
      </p>

      <h3 className="mt-6 mb-3 text-ink text-19 font-normal leading-page" id="checkin-back">
        When will you be back?
      </h3>
      <div role="group" aria-labelledby="checkin-back">
        {choices.map((c) => (
          <button key={c.id} type="button" className="choice" aria-pressed={back === c.id} onClick={() => setBack(c.id)}>
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
              <circle className="choice-ring" cx="12" cy="12" r="10" />
              <circle className="choice-dot" cx="12" cy="12" r="5.5" />
            </svg>
            <span>
              <span className="choice-name">{c.name}</span>
              <span className="choice-sub">{c.sub}</span>
            </span>
          </button>
        ))}
      </div>
      <AnimatePresence initial={false}>
        {back === "other" && (
          <motion.label className={FIELD} {...expand} style={{ overflow: "hidden" }}>
            <span className={FIELD_LABEL}>Back by</span>
            <input className={INPUT} type="datetime-local" value={other} onChange={(e) => setOther(e.target.value)} />
          </motion.label>
        )}
      </AnimatePresence>

      <p className="checkin-text muted">
        {here ? `Sends your position from ${clock(here.at)} and how accurate it is.` : "No position in it yet. Find it once, and it goes in the message too."}{" "}
        <button type="button" className="inline-link" disabled={pos.state === "looking"} onClick={() => void locate()}>
          {pos.state === "looking" ? "Finding…" : here ? "Find again" : "Find my position"}
        </button>
      </p>
      {pos.state === "failed" && <p className={HINT}>{pos.message}</p>}
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}

      <div className={`${STACK} checkin-end`}>
        <button type="button" className={`${BUTTON} checkin-send`} onClick={() => void send()}>
          I’m OK, send it
        </button>
      </div>
      <div className={`${STACK} checkin-page`}>
        <button type="button" className={BUTTON_SECONDARY} onClick={() => void sendPage()}>
          Send {setup.name} a page for if you’re late
        </button>
      </div>
      {pageNote && (
        <p className="checkin-text muted" role="status">
          {pageNote}
        </p>
      )}
      <p className="checkin-text muted">It shows your check-in time, route, what you carry and your last position, as they are now. It opens in any browser and never updates.</p>
      <button type="button" className={TEXT_BUTTON_WIDE} onClick={onEdit}>
        Change who or when
      </button>
    </motion.section>
  )
}
