import { words } from "../errorWords.js"
import {
  activeKinds,
  addCompanion,
  addPackItem,
  addPlanItem,
  archivedPhotos,
  companions,
  itemsOn,
  memoriesOn,
  packItems,
  photosOn,
  setMemory,
  tripDays,
  tripPeople,
  type DateString,
  type PhotoBook,
  type PlanChange,
  type PlanDoc,
  type StoryPhoto,
} from "@hutbook/core"
import { usePhotoBook } from "../platform/photoStore.js"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, expand, press, stagger } from "../motion.js"
import { goToTrip, storyBookHref, storyPhotoHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, createTrip, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, formatDayNumber, formatMidDay, formatWeekday } from "./format.js"
import { listWords } from "./money.js"
import { Headline } from "../Headline.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, EMPTY, FIELD, FIELD_LABEL, INPUT } from "../ui/classes.js"
import { useLyingDown } from "../lyingDown.js"
import { Overview } from "../maps/Overview.js"
import { tripPoints, tripStops } from "./points.js"
import { numberWord, personName, PhotoLink, PhotoThumb, plainRange, useHikeDays, usePickPhotos } from "../photos/photoParts.js"

// Designs 80 and 80b (D51): the finished trip, day by day, with the lines
// people wrote and the photos added on this phone, ready to read as a book.
// Each person writes their own line for a day, so lines written on different
// phones are all kept. The photos are this phone's own (D52): each phone
// makes its own book. It has room for so many photos (photos.ts in
// @hutbook/core); when it's full, "Add photos" is off and one line says why.

export function StoryView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  const { book, failed } = usePhotoBook(device.slot, tripId, plan)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (failed) return <p className={ALERT}>{failed}</p>
  if (!plan || !book || opening.state !== "open") return null
  return <Story device={device} tripId={tripId} plan={plan} book={book} handle={opening.value} />
}

/** Thumbnails shown on a day before "+N": the rest open from the photo itself. */
const SHOWN = { phone: 3, tablet: 4 }

function Story({ device, tripId, plan, book, handle }: { device: Device; tripId: string; plan: PlanDoc; book: PhotoBook; handle: TripHandle }) {
  const me = device.identity.deviceId
  const days = tripDays(plan)
  const [editing, setEditing] = useState<string>()
  const [error, setError] = useState<string>()
  const [copying, setCopying] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const wide = useLyingDown()
  const hikeDays = useHikeDays(device, tripId, plan)
  const photos = usePickPhotos(device, tripId, plan, book, hikeDays)
  const full = photos.room === 0
  const waiting = photosOn(plan, book, null)
  const archived = archivedPhotos(book)
  const shown = wide ? SHOWN.tablet : SHOWN.phone
  const points = wide ? tripPoints(plan) : []

  const run = (fn: PlanChange) => {
    setError(undefined)
    return changePlan(handle, fn).catch((e) => setError(`Not kept: ${words(e)}`))
  }

  // "Amsterdam, tulips and windmills, 12 to 16 April, with Anastasiia"
  const others = [...tripPeople(plan, me).filter((p) => p !== me).map((p) => personName(plan, p)), ...companions(plan).map((c) => c.name.trim() || "Someone")]
  const subLine = [plan.name, plainRange(plan.dates), others.length ? `with ${listWords(others)}` : ""].filter(Boolean).join(", ")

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

  const roomLine = full ? "This trip’s book is full. Take one out to add another." : `Room for ${photos.room} more ${photos.room === 1 ? "photo" : "photos"}`

  const buttons = (
    <div className="grid grid-cols-2 gap-2.5">
      <motion.button
        type="button"
        className={`${BUTTON_SECONDARY} m-0`}
        disabled={full || photos.status !== undefined}
        aria-describedby="story-room"
        onClick={() => photos.pick()}
        {...press}
      >
        Add photos
      </motion.button>
      <motion.a className={`${BUTTON} m-0`} href={storyBookHref(tripId)} {...press}>
        Read the book
      </motion.a>
    </div>
  )

  const footer = (
    <>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p key={full ? "full" : "room"} id="story-room" className="m-0 text-15 leading-[1.35] text-muted" {...appear}>
          {roomLine}
        </motion.p>
      </AnimatePresence>
      {buttons}
    </>
  )

  return (
    <motion.section aria-label="The finished trip" className="story tablet:grid tablet:grid-cols-[minmax(0,400px)_minmax(0,1fr)] tablet:gap-x-10 tablet:items-start" {...appear}>
      {photos.input}
      <div className="story-left tablet:sticky tablet:top-[calc(80px+env(safe-area-inset-top))]">
        <Headline text={days.length ? `${numberWord(days.length)} ${days.length === 1 ? "day" : "days"}, one book` : "One|book"} className="story-headline" />
        {subLine && <p className="m-0 -mt-1 text-15 leading-[1.35] text-muted tablet:text-16">{subLine}</p>}
        {wide && (
          <>
            {/* Only with somewhere to show: a trip with no places would be a map of the world. */}
            {points.length > 0 && (
              <>
                <div className="story-map mt-5 overflow-hidden rounded">
                  <Overview places={points} stops={tripStops(plan)} label={`Map of ${plan.name || "this trip"}`} locate={false} />
                </div>
                <p className="m-0 mt-2 text-14 leading-[1.35] text-muted">Lines between stops are straight.</p>
              </>
            )}
            <div className="mt-6 grid gap-2.5">{footer}</div>
          </>
        )}
      </div>

      <div className="story-right">
        {days.length === 0 ? (
          <p className={EMPTY}>This trip has no dates, so there are no days to remember yet.</p>
        ) : (
          <ul className="m-0 mt-3.5 list-none border-b border-line-soft p-0 tablet:mt-0">
            {days.map((d, n) => {
              const lines = memoriesOn(plan, d)
              const first = itemsOn(plan, d)[0]
              const onDay = photosOn(plan, book, d)
              return (
                <motion.li key={d} className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 border-t border-line-soft py-[11px] tablet:grid-cols-[56px_minmax(0,1fr)]" {...stagger(n)}>
                  <span aria-hidden="true">
                    <span className="block font-serif text-32 font-light leading-none tracking-[-0.03em] text-figure">{formatDayNumber(d)}</span>
                    <span className="block text-14 leading-[1.2] text-muted">{formatWeekday(d)}</span>
                  </span>
                  <div className="min-w-0">
                    <button
                      type="button"
                      className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left text-ink"
                      aria-expanded={editing === d}
                      aria-label={`${formatMidDay(d)}: ${lines.length ? "change your line" : "add a line"}`}
                      onClick={() => setEditing(editing === d ? undefined : d)}
                    >
                      <span className="block pt-nudge text-17 leading-[1.3]">{plan.dayTitles[d] || first?.text || formatDay(d)}</span>
                      {lines.length ? (
                        lines.map((l) => (
                          <span key={l.person} className="block text-15 leading-[1.35] text-muted">
                            {l.text} <span className="text-14">{personName(plan, l.person)}</span>
                            {l.outOfBook && <span className="text-14">, not in the book</span>}
                          </span>
                        ))
                      ) : (
                        <span className="inline-flex min-h-touch items-center text-15 text-muted underline underline-offset-[3px]">Add a line for this day</span>
                      )}
                    </button>
                    <AnimatePresence initial={false}>
                      {editing === d && (
                        <LineEditor key="edit" day={d} plan={plan} me={me} onSave={(text, outOfBook) => void run(setMemory(d, me, text, new Date().toISOString(), outOfBook)).then(() => setEditing(undefined))} />
                      )}
                    </AnimatePresence>
                    {(onDay.length > 0 || !full) && <Thumbs device={device} tripId={tripId} day={d} photos={onDay} shown={shown} full={full} onAdd={() => photos.pick(d)} />}
                  </div>
                </motion.li>
              )
            })}
          </ul>
        )}

        {waiting.length > 0 && (
          <section aria-labelledby="story-waiting" className="mt-6">
            <h2 id="story-waiting" className="m-0 text-17 font-normal">
              {waiting.length === 1 ? "One photo needs a day" : `${numberWord(waiting.length)} photos need a day`}
            </h2>
            <p className="m-0 mt-1 text-15 leading-[1.35] text-muted">Open one to pick its day. Until then it waits here, and the book leaves it out.</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {waiting.map((p) => (
                <PhotoLink key={p.id} device={device} tripId={tripId} photo={p} height={42} label={photoLabel(p, null)} />
              ))}
            </div>
          </section>
        )}

        {archived.length > 0 && (
          <section className="mt-5">
            <button type="button" className="inline-flex min-h-touch cursor-pointer items-center border-0 bg-transparent p-0 text-15 text-muted underline underline-offset-[3px]" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>
              {archived.length === 1 ? "One photo taken out of the book" : `${numberWord(archived.length)} photos taken out of the book`}
            </button>
            <AnimatePresence initial={false}>
              {showArchived && (
                <motion.div key="archived" {...expand} style={{ overflow: "hidden" }}>
                  <div className="flex flex-wrap gap-1.5 pb-1 pt-1">
                    {archived.map((p) => (
                      <PhotoLink key={p.id} device={device} tripId={tripId} photo={p} height={42} label={`Taken out: ${photoLabel(p, p.day)}`} />
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        )}

        {(photos.status || photos.error || error) && (
          <div className="mt-4 grid gap-2">
            {photos.status && (
              <p className="m-0 text-15 text-muted" role="status">
                {photos.status}
              </p>
            )}
            {(photos.error || error) && (
              <p className={ALERT} role="alert">
                {photos.error || error}
              </p>
            )}
          </div>
        )}

        <button type="button" className="mt-4 inline-flex min-h-touch cursor-pointer items-center border-0 bg-transparent p-0 text-15 text-muted underline underline-offset-[3px]" disabled={copying} onClick={() => void copy()}>
          {copying ? "Starting the new trip…" : "Start a new trip from this one"}
        </button>

        {/* On a phone the room line and the two buttons stay above the menu. */}
        {!wide && <div className="sticky bottom-[calc(var(--nav)+env(safe-area-inset-bottom))] z-1 -mx-(--gutter) mt-4 grid gap-[9px] border-t border-line-soft bg-page px-(--gutter) pb-3 pt-2.5">{footer}</div>}
      </div>
    </motion.section>
  )
}

const photoLabel = (p: StoryPhoto, day: DateString | null) => `Photo${p.caption ? `: ${p.caption}` : ""}${day ? `, ${formatMidDay(day)}` : ""}`

/** A day's photos (design 80): the first few, "+N" for the rest, and "+" to add more while there's room. */
function Thumbs({ device, tripId, day, photos, shown, full, onAdd }: { device: Device; tripId: string; day: DateString; photos: StoryPhoto[]; shown: number; full: boolean; onAdd: () => void }) {
  const more = photos.length - shown
  const tile = "flex h-[44px] min-w-touch flex-none items-center justify-center rounded border border-line bg-page px-2.5 pt-nudge text-15 text-ink no-underline"
  return (
    <div className="flex flex-nowrap items-stretch gap-1.5 overflow-hidden pt-[7px]">
      {photos.slice(0, shown).map((p, n) => (
        <PhotoLink key={p.id} device={device} tripId={tripId} photo={p} height={42} label={`Photo ${n + 1} of ${photos.length}, ${formatMidDay(day)}`} />
      ))}
      {more > 0 && (
        <a className={tile} href={storyPhotoHref(tripId, photos[shown]!.id)} aria-label={`${more} more ${more === 1 ? "photo" : "photos"} on ${formatMidDay(day)}`}>
          +{more}
        </a>
      )}
      {!full && (
        <motion.button type="button" className={`${tile} cursor-pointer`} aria-label={`Add photos to ${formatMidDay(day)}`} onClick={onAdd} {...press}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="M11 5V17M5 11H17" />
          </svg>
        </motion.button>
      )}
    </div>
  )
}

function LineEditor({ day, plan, me, onSave }: { day: string; plan: PlanDoc; me: string; onSave: (text: string, outOfBook: boolean) => void }) {
  const lines = memoriesOn(plan, day)
  const mine = lines.find((l) => l.person === me)
  const [text, setText] = useState(mine?.text ?? "")
  // Shared with the trip either way: this only keeps it out of the books (D53).
  const [outOfBook, setOutOfBook] = useState(mine?.outOfBook ?? false)
  return (
    <motion.form
      className="grid gap-3 pt-2"
      {...expand}
      style={{ overflow: "hidden" }}
      onSubmit={(e) => {
        e.preventDefault()
        onSave(text, outOfBook)
      }}
    >
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Your line for {formatDay(day)}</span>
        <input className={INPUT} value={text} placeholder="Dinner by the river, in the rain" onChange={(e) => setText(e.target.value)} autoFocus enterKeyHint="done" maxLength={140} />
      </label>
      <label className="flex min-h-touch w-full cursor-pointer items-center gap-3">
        <input type="checkbox" className="h-[22px] w-[22px] flex-none accent-action" checked={outOfBook} onChange={(e) => setOutOfBook(e.target.checked)} />
        <span className="leading-[1.3]">
          <span className="block text-16">Keep it out of the book</span>
          <span className="block text-15 text-muted">People on this trip still see it here.</span>
        </span>
      </label>
      <button className={BUTTON}>{text.trim() ? "Keep this line" : mine ? "Take my line away" : "Keep this line"}</button>
    </motion.form>
  )
}
