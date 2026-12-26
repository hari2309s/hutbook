import { words } from "../errorWords.js"
import { ALERT, ARCHIVED, BUTTON, BUTTON_SECONDARY, HINT, LEAD, OUTLINE_BUTTON, PLAIN_LIST, ROW_NAME, ROW_SUB, STACK } from "../ui/classes.js"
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
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  const item = plan.items[itemId]
  if (!item) {
    return (
      <motion.section aria-label="Hut book" {...appear}>
        <p className={LEAD}>This hut isn’t in the trip on this {deviceWord()}.</p>
        <div className={STACK}>
          <a className={BUTTON} href={tripHref(tripId)}>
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
        <ul className="m-0 p-0 border border-line bg-light list-none">
          {pages.map((p, n) => (
            <motion.li key={p.id} className="grid grid-cols-[62px_minmax(0,1fr)_auto] min-h-[62px] border-line not-first:border-t text-ink leading-[1.2]" {...stagger(n)}>
              <span className="flex flex-col items-center justify-center pt-nudge border-r border-line bg-date text-ink text-14 leading-none">
                <span>{formatWeekday(p.day)}</span>
                <span className="text-20 font-normal leading-[1.05]">{formatDayNumber(p.day)}</span>
                <span>{formatMonthShort(p.day)}</span>
              </span>
              <span className="flex flex-col justify-center gap-[3px] min-w-0 pt-[calc(8px+var(--nudge))] pr-2 pb-2 pl-3">
                <span className="text-17 font-normal wrap-anywhere whitespace-pre-line">{p.text}</span>
                <span className="text-muted text-15">{nameOf(plan, p.by, me)}</span>
              </span>
              <button type="button" className={`${OUTLINE_BUTTON} self-center mt-2 mr-2 mb-2 ml-0`} onClick={() => archive(p.id, true)}>
                Archive
              </button>
            </motion.li>
          ))}
        </ul>
      ) : (
        <p className="text-muted text-16 leading-page">Nobody on this trip has written in it yet.</p>
      )}
      {archived.length > 0 && (
        <details className={ARCHIVED}>
          <summary>Archived pages ({archived.length})</summary>
          <ul className={PLAIN_LIST}>
            {archived.map((p) => (
              <li key={p.id} className="archived-row">
                <span className="min-w-0 wrap-anywhere">
                  {formatDay(p.day)}, {nameOf(plan, p.by, me)}: {p.text}
                </span>
                <button type="button" className={OUTLINE_BUTTON} onClick={() => archive(p.id, false)}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <form
        className="grid mt-5.5"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <label htmlFor="book-page" className="mb-2.5 text-ink text-18 font-normal leading-page">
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

        <h2 className="mt-4 mb-2.5 text-ink text-18 font-normal leading-page">Who can read it?</h2>
        <div className="min-h-16 pt-[calc(9px+var(--nudge))] px-3.5 pb-[9px] border border-line rounded bg-light text-ink text-17 leading-page">
          <span className={ROW_NAME}>Only people on this trip</span>
          <span className={ROW_SUB}>It stays in your own trip</span>
        </div>
        <p className="mt-3.5 mb-3 text-muted text-15 leading-page">It goes only to the people on this trip, when your phones next sync.</p>

        {error && (
          <p className={ALERT} role="alert">
            {error}
          </p>
        )}
        {added && (
          <p className={HINT} role="status">
            Added to the trip on this {deviceWord()}.
          </p>
        )}
        <div className={STACK}>
          <button className={BUTTON} disabled={busy || !text.trim()}>
            Add it to my trip
          </button>
          <a className={BUTTON_SECONDARY} href={hutHref(tripId, item.id)}>
            {added ? "Back to the hut" : "Cancel"}
          </a>
        </div>
      </form>
    </motion.section>
  )
}
