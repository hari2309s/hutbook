import { words } from "../errorWords.js"
import { addBookPage, archivedBookPages, bookPages, setBookPageArchived, type PlanDoc, type PlanItem } from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { motion } from "motion/react"
import { useState } from "react"
import { appear, stagger } from "../motion.js"
import { hutHref, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { keep } from "../sync/saving.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, formatDayNumber, formatMonthShort, formatWeekday, todayString } from "./format.js"
import { nameOf } from "./money.js"
import { deviceWord } from "../deviceWord.js"

// Design 34: the hut book, kept inside the trip. Only people on this trip
// read it. The design's other choice, a book anyone who saves the hut can
// read, is not built: it needs a shared hut document, moderation and a
// privacy decision first (design/README.md).

export function BookView({ device, tripId, itemId }: { device: Device; tripId: string; itemId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  const item = plan.items[itemId]
  if (!item) {
    return (
      <motion.section aria-label="Hut book" {...appear}>
        <p className="lead">This hut isn’t in the trip on this {deviceWord()}.</p>
        <div className="stack">
          <a className="button" href={tripHref(tripId)}>
            Back to the trip
          </a>
        </div>
      </motion.section>
    )
  }
  return <Book device={device} tripId={tripId} plan={plan} item={item} handle={opening.value} />
}

function Book({ device, tripId, plan, item, handle }: { device: Device; tripId: string; plan: PlanDoc; item: PlanItem; handle: TripHandle }) {
  const me = device.identity.deviceId
  const pages = bookPages(plan, item.id)
  const archived = archivedBookPages(plan, item.id)
  const today = todayString()
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string>()

  const add = async () => {
    if (!text.trim()) return
    setError(undefined)
    setBusy(true)
    try {
      await changePlan(handle, addBookPage(item.id, crypto.randomUUID(), { text, by: me, at: new Date().toISOString(), day: today }))
      setText("")
      setAdded(true)
    } catch (e) {
      setError(`Not added: ${words(e)}`)
    } finally {
      setBusy(false)
    }
  }

  // Archived, never deleted: a page taken back waits under Archived pages.
  const archive = (pageId: string, on: boolean) => {
    setError(undefined)
    void keep(changePlan(handle, setBookPageArchived(item.id, pageId, on)), setError)
  }

  return (
    <motion.section aria-label="Hut book" className="book" {...appear}>
      {pages.length > 0 ? (
        <ul className="book-table">
          {pages.map((p, n) => (
            <motion.li key={p.id} className="book-row" {...stagger(n)}>
              <span className="book-date">
                <span>{formatWeekday(p.day)}</span>
                <span className="book-num">{formatDayNumber(p.day)}</span>
                <span>{formatMonthShort(p.day)}</span>
              </span>
              <span className="book-text">
                <span className="book-words">{p.text}</span>
                <span className="book-who">{nameOf(plan, p.by, me)}</span>
              </span>
              <button type="button" className="outline-button book-archive" onClick={() => archive(p.id, true)}>
                Archive
              </button>
            </motion.li>
          ))}
        </ul>
      ) : (
        <p className="book-empty">Nobody on this trip has written in it yet.</p>
      )}
      {archived.length > 0 && (
        <details className="archived">
          <summary>Archived pages ({archived.length})</summary>
          <ul className="plain-list">
            {archived.map((p) => (
              <li key={p.id} className="archived-row">
                <span className="book-archived-words">
                  {formatDay(p.day)}, {nameOf(plan, p.by, me)}: {p.text}
                </span>
                <button type="button" className="outline-button" onClick={() => archive(p.id, false)}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <form
        className="book-form"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <label htmlFor="book-page" className="book-label">
          Your page, {formatDay(today)}
        </label>
        <textarea
          id="book-page"
          className="book-input"
          value={text}
          maxLength={600}
          placeholder="Water, weather, what you saw, what you left"
          onChange={(e) => {
            setText(e.target.value)
            setAdded(false)
          }}
        />

        <h2 className="book-heading">Who can read it?</h2>
        <div className="book-who-card">
          <span className="row-name">Only people on this trip</span>
          <span className="row-sub">It stays in your own trip</span>
        </div>
        <p className="book-note">It goes only to the people on this trip, when your phones next sync.</p>

        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        {added && (
          <p className="hint" role="status">
            Added to the trip on this {deviceWord()}.
          </p>
        )}
        <div className="stack">
          <button className="button" disabled={busy || !text.trim()}>
            Add it to my trip
          </button>
          <a className="button secondary" href={hutHref(tripId, item.id)}>
            {added ? "Back to the hut" : "Cancel"}
          </a>
        </div>
      </form>
    </motion.section>
  )
}
