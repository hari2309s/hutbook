import { words } from "../errorWords.js"
import {
  activeKinds,
  addCompanion,
  addPackItem,
  addPlanItem,
  companions,
  itemsOn,
  memoriesOn,
  packItems,
  setMemory,
  tripDays,
  type PlanChange,
  type PlanDoc,
  tripPeople,
} from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, expand, stagger } from "../motion.js"
import { goToTrip } from "../nav.js"
import type { Device } from "../sync/device.js"
import { makeTripPage } from "../sync/exportPage.js"
import { sendFile } from "../sync/tripFile.js"
import { changePlan, createTrip, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, formatDayNumber, formatRange, formatWeekday } from "./format.js"
import { listWords, nameOf, ways } from "./money.js"
import { Headline } from "../Headline.js"
import { useLyingDown } from "../lyingDown.js"
import { Overview } from "../maps/Overview.js"
import { tripPoints, tripStops } from "./points.js"

// Design 40: the finished trip as one page, a line to remember each day by,
// and a book to print. Each person writes their own line for a day, so
// lines written on different phones are all kept.

export function StoryView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  return <Story device={device} tripId={tripId} plan={plan} handle={opening.value} />
}

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"]

function Story({ device, tripId, plan, handle }: { device: Device; tripId: string; plan: PlanDoc; handle: TripHandle }) {
  const me = device.identity.deviceId
  const days = tripDays(plan)
  const people = tripPeople(plan, me)
  const [editing, setEditing] = useState<string>()
  const [error, setError] = useState<string>()
  const [copying, setCopying] = useState(false)
  const wide = useLyingDown()

  const [said, setSaid] = useState<string>()
  const book = async () => {
    setError(undefined)
    setSaid(undefined)
    try {
      const file = makeTripPage(device, plan)
      const result = await sendFile(file)
      setSaid(result === "shared" ? "Book passed on. Check that it arrived." : result === "downloading" ? `Saving ${file.name}. It opens in any browser, ready to print.` : "Not saved.")
    } catch (e) {
      setError(`No book made: ${words(e)}`)
    }
  }

  const run = (fn: PlanChange) => {
    setError(undefined)
    return changePlan(handle, fn).catch((e) => setError(`Not kept: ${words(e)}`))
  }

  // Who wrote this trip: anyone who added to it or wrote a line.
  const writers = new Set<string>()
  for (const i of Object.values(plan.items)) writers.add(i.by)
  for (const day of Object.values(plan.memories ?? {})) for (const p of Object.keys(day)) writers.add(p)
  const wrote = people.filter((p) => writers.has(p))
  const byLine =
    wrote.length === 0
      ? ""
      : people.length > 1 && wrote.length === people.length
        ? `Written by ${people.length === 2 ? "both" : `all ${ways(people.length).replace(" ways", "")}`} of you`
        : `Written by ${listWords(wrote.map((p) => (p === me ? "you" : nameOf(plan, p, me))))}`

  const copy = async () => {
    setCopying(true)
    setError(undefined)
    try {
      const where = plan.where
      const at = new Date().toISOString()
      // The plan's things come along as ideas (the new trip has no dates yet), and the packing list unticked.
      const items = Object.values(plan.items).filter((i) => !i.archived)
      const pack = packItems(plan)
      const others = companions(plan)
      // Filled in as it is made, in one step: no empty trip if it fails.
      const id = await createTrip(device, { name: `${plan.name} again`, dates: null, kinds: activeKinds(plan), ...(where ? { where } : {}) }, (d) => {
        for (const i of items) addPlanItem({ id: crypto.randomUUID(), kind: i.kind, text: i.text, day: null, by: me, at, ...(i.place ? { place: i.place } : {}) })(d)
        for (const c of others) addCompanion({ id: c.id, name: c.name, by: me, at })(d)
        for (const p of pack) addPackItem({ id: crypto.randomUUID(), text: p.text, note: p.note, who: p.who, by: me, at })(d)
      })
      goToTrip(id)
    } catch (e) {
      setCopying(false)
      setError(`No new trip: ${words(e)}`)
    }
  }

  return (
    <motion.section aria-label="The finished trip" className="story" {...appear}>
      {/* On a tablet lying down, an open book: the map and title on the left
          page, the days on the right (tablet design 24). On a phone the two
          pages are one column. */}
      <div className="story-page story-left">
        {wide && <Overview places={tripPoints(plan).map((p, i) => ({ ...p, label: i === 0 ? p.label : undefined }))} stops={tripStops(plan)} label={`Map of ${plan.name || "this trip"}`} locate={false} />}
        <Headline text={days.length ? `${NUMBERS[days.length] ?? days.length} ${days.length === 1 ? "day" : "days"}, one book` : "One|book"} />
        {byLine && <p className="mt-1 text-muted text-15 leading-[1.35] tablet:text-17">{byLine}</p>}
        {plan.dates && <p className="story-dates">{formatRange(plan.dates)}</p>}
      </div>
      <div className="story-page story-right">

      {days.length === 0 ? (
        <p className="empty">This trip has no dates, so there are no days to remember yet.</p>
      ) : (
        <ul className="mt-[13px] mb-0 p-0 list-none border-b border-line-soft">
          {days.map((d, n) => {
            const lines = memoriesOn(plan, d)
            const latest = lines.at(-1)
            const first = itemsOn(plan, d)[0]
            return (
              <motion.li key={d} className="border-t border-line-soft" {...stagger(n)}>
                <button type="button" className="grid grid-cols-[76px_minmax(0,1fr)] w-full min-h-[49px] p-0 border-0 bg-transparent text-ink leading-[1.2] text-left cursor-pointer" aria-expanded={editing === d} onClick={() => setEditing(editing === d ? undefined : d)}>
                  <span className="flex items-baseline justify-start gap-2.5 pt-2.5 text-muted" aria-hidden="true">
                    <span className="min-w-6 font-serif text-30 font-light tracking-[-0.02em] leading-none text-figure">{formatDayNumber(d)}</span>
                    <span className="text-14 leading-none">{formatWeekday(d)}</span>
                  </span>
                  <span className="flex flex-col justify-center gap-[3px] min-w-0 pt-nudge pr-2">
                    <span className="truncate text-17 font-normal">{plan.dayTitles[d] || first?.text || formatDay(d)}</span>
                    <span className={`truncate text-muted text-14${latest ? "" : " italic"}`}>{latest ? latest.text : "Add a line to remember"}</span>
                  </span>
                </button>
                <AnimatePresence initial={false}>
                  {editing === d && <LineEditor key="edit" day={d} plan={plan} me={me} onSave={(text) => void run(setMemory(d, me, text, new Date().toISOString())).then(() => setEditing(undefined))} />}
                </AnimatePresence>
              </motion.li>
            )
          })}
        </ul>
      )}

      <p className="mt-3.5 text-muted text-16 leading-page">Each phone it’s shared with keeps its own copy.</p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="stack story-buttons">
        <button type="button" className="button" onClick={() => void book()}>
          Make a book to print
        </button>
        <button type="button" className="button secondary" disabled={copying} onClick={() => void copy()}>
          {copying ? "Starting the new trip…" : "Start a new trip from this one"}
        </button>
      </div>
      <p className="mt-3.5 text-muted text-15 leading-page">The book is saved as a page, to print or keep.</p>
      {said && (
        <p className="mt-3.5 text-muted text-15 leading-page" role="status">
          {said}
        </p>
      )}
      </div>
    </motion.section>
  )
}

function LineEditor({ day, plan, me, onSave }: { day: string; plan: PlanDoc; me: string; onSave: (text: string) => void }) {
  const lines = memoriesOn(plan, day)
  const mine = lines.find((l) => l.person === me)
  const [text, setText] = useState(mine?.text ?? "")
  return (
    <motion.form
      className="grid gap-3 p-3 border-t border-line-soft"
      {...expand}
      style={{ overflow: "hidden" }}
      onSubmit={(e) => {
        e.preventDefault()
        onSave(text)
      }}
    >
      {lines.filter((l) => l.person !== me).map((l) => (
        <p key={l.person} className="text-muted text-15">
          “{l.text}”, {nameOf(plan, l.person, me)}
        </p>
      ))}
      <label className="field">
        <span className="field-label">Your line for {formatDay(day)}</span>
        <input className="input" value={text} placeholder="Dinner by the river, in the rain" onChange={(e) => setText(e.target.value)} autoFocus enterKeyHint="done" maxLength={140} />
      </label>
      <button className="button">{text.trim() ? "Keep this line" : mine ? "Take my line away" : "Keep this line"}</button>
    </motion.form>
  )
}
