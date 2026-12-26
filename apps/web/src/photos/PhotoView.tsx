import { coverPhoto, photoRoom, setCoverPhoto, setPhotoArchived, setPhotoCaption, setPhotoDay, tripDays, type PhotoBook, type PhotoChange, type PlanDoc, type StoryPhoto } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { words } from "../errorWords.js"
import { Headline } from "../Headline.js"
import { appear, expand, press, settle } from "../motion.js"
import { storyHref } from "../nav.js"
import { changePhotoBook, usePhotoBook, usePhotoUrl } from "../platform/photoStore.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { formatDayNumber, formatMidDay, formatWeekday } from "../trips/format.js"
import { ALERT, BUTTON, FIELD, FIELD_LABEL, INPUT, OUTLINE_BUTTON } from "../ui/classes.js"
import { bookOrder, numberWord, personName, useHikeDays } from "./photoParts.js"

// Designs 82, 82b and 82c (D51): one photo of this phone's book (D52). Its
// caption, its day, who added it and where it is; moving it to another day,
// making it the cover, and taking it out of the book. Taken out, it's
// archived on this phone, never deleted, and can be put back while there's
// room.

export function PhotoView({ device, tripId, photoId }: { device: Device; tripId: string; photoId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  const { book, failed } = usePhotoBook(device.slot, tripId, plan)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (failed) return <p className={ALERT}>{failed}</p>
  if (!plan || !book || opening.state !== "open") return null
  const photo = book.photos[photoId]
  if (!photo) {
    return (
      <motion.section aria-label="Photo" {...appear}>
        <Headline text="No such|photo" />
        <p className="m-0 text-17 leading-[1.4]">This photo isn’t in the trip’s book.</p>
        <a className={`${BUTTON} wide mt-6`} href={storyHref(tripId)}>
          Back to the book
        </a>
      </motion.section>
    )
  }
  return <Photo device={device} tripId={tripId} plan={plan} book={book} photo={photo} />
}

function Photo({ device, tripId, plan, book, photo }: { device: Device; tripId: string; plan: PlanDoc; book: PhotoBook; photo: StoryPhoto }) {
  const url = usePhotoUrl(device.slot, photo.id, "full")
  const hikeDays = useHikeDays(device, tripId, plan)
  const days = tripDays(plan)
  // Its place in the book when the screen opened: taking it out doesn't renumber it under you.
  const [place] = useState(() => {
    const order = bookOrder(plan, book)
    const at = order.findIndex((p) => p.id === photo.id)
    return at < 0 ? null : { n: at + 1, of: order.length }
  })
  const [caption, setCaption] = useState(photo.caption ?? "")
  const [moving, setMoving] = useState(false)
  const [error, setError] = useState<string>()
  const cover = coverPhoto(book)?.id === photo.id
  const room = photoRoom(plan, book, hikeDays)
  const out = photo.archived === true
  const dayOk = photo.day !== null && days.includes(photo.day)

  const run = (fn: PhotoChange) => {
    setError(undefined)
    return changePhotoBook(device.slot, tripId, plan, fn).catch((e) => setError(`Not kept: ${words(e)}`))
  }
  const saveCaption = () => {
    const text = caption.trim()
    if (text !== (photo.caption ?? "")) void run(setPhotoCaption(photo.id, text))
  }

  const picture = (
    <motion.div
      className="relative flex items-center justify-center overflow-hidden rounded border border-line bg-highlight"
      style={{ aspectRatio: `${photo.width} / ${photo.height}`, maxHeight: "min(62vh, 640px)" }}
      animate={{ opacity: out ? 0.5 : 1 }}
      transition={{ duration: 0.25 }}
    >
      {url ? (
        <img src={url} alt={photo.caption || `Photo${dayOk ? ` from ${formatMidDay(photo.day!)}` : ""}`} className="block h-full w-full object-contain" />
      ) : (
        url === null && <p className="m-0 px-4 text-center text-15 text-muted">This photo isn’t on this phone any more, so the book leaves it out.</p>
      )}
    </motion.div>
  )

  const rows: [string, React.ReactNode][] = [
    ["Day", dayOk ? formatMidDay(photo.day!) : "Waiting for a day"],
    ["Added by", personName(plan, photo.by)],
    // A photo and its caption are never sent by themselves: they reach people
    // only inside the book you share (D52, the owner's call). Without the
    // picture here, say so (rule 2).
    ["Sharing", url === null ? "Not on this phone" : "Only inside the book you share"],
  ]

  return (
    <motion.section aria-label={place ? `Photo ${place.n} of ${place.of}` : "Photo"} {...appear}>
      {/* Beside the back button: at the top right on a phone, next to it on a tablet. */}
      <p className="m-0 -mt-[54px] mb-[10px] flex h-touch items-center justify-end pt-nudge text-16 text-ink tablet:-mt-[56px] tablet:mb-3 tablet:ml-[58px] tablet:justify-start">
        {place ? `Photo ${place.n} of ${place.of}` : out ? "Taken out" : "Photo"}
      </p>

      <div className="tablet:grid tablet:grid-cols-[minmax(0,1fr)_minmax(0,340px)] tablet:items-start tablet:gap-x-8">
        {picture}

        <div className="mt-3.5 tablet:mt-0">
          <AnimatePresence mode="wait" initial={false}>
            {out ? (
              <motion.div key="out" className="rounded bg-highlight px-3.5 pb-3.5 pt-3.5" {...appear}>
                <h2 className="m-0 pt-nudge text-19 font-normal">Taken out of the book</h2>
                <p className="m-0 mt-1.5 text-16 leading-[1.4] text-muted">
                  It isn’t deleted. It’s kept on this phone, out of the book.
                  {room > 0 ? ` There’s room for ${numberWord(room).toLowerCase()} more now.` : " The book is full, so take another out to put this one back."}
                </p>
                <motion.button type="button" className={`${OUTLINE_BUTTON} mt-3.5`} disabled={room === 0} onClick={() => void run(setPhotoArchived(photo.id, false))} {...press}>
                  Put it back
                </motion.button>
              </motion.div>
            ) : (
              <motion.div key="in" {...appear}>
                <label className={FIELD}>
                  <span className={FIELD_LABEL}>Caption</span>
                  <input
                    className={INPUT}
                    value={caption}
                    placeholder="A few words for the book"
                    maxLength={120}
                    enterKeyHint="done"
                    onChange={(e) => setCaption(e.target.value)}
                    onBlur={saveCaption}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  />
                </label>

                <dl className="m-0 mt-3.5 border-b border-line-soft">
                  {rows.map(([label, value]) => (
                    <div key={label} className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 border-t border-line-soft pb-3 pt-3.5 tablet:grid-cols-[88px_minmax(0,1fr)]">
                      <dt className="pt-nudge text-15 text-muted">{label}</dt>
                      <dd className="m-0 pt-nudge text-17 leading-[1.35]">
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span key={String(value)} className="block" {...appear}>
                            {value}
                          </motion.span>
                        </AnimatePresence>
                      </dd>
                    </div>
                  ))}
                </dl>

                <AnimatePresence initial={false}>
                  {moving && days.length > 0 && (
                    <motion.div key="days" {...expand} style={{ overflow: "hidden" }}>
                      <p id="which-day" className="m-0 mt-3.5 text-15 text-muted">
                        Which day is it for?
                      </p>
                      <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(58px,1fr))] gap-1.5" role="group" aria-labelledby="which-day">
                        {days.map((d) => {
                          const here = photo.day === d
                          return (
                            <button
                              key={d}
                              type="button"
                              className="relative isolate flex min-h-[58px] cursor-pointer flex-col items-center justify-center rounded border border-line bg-page pt-1 text-ink aria-pressed:border-ink"
                              aria-pressed={here}
                              aria-label={formatMidDay(d)}
                              onClick={() => void run(setPhotoDay(photo.id, d))}
                            >
                              {here && <motion.span className="absolute -inset-px -z-1 rounded bg-highlight" layoutId="photo-day" transition={settle} />}
                              <span className="text-15 leading-none">{formatWeekday(d)}</span>
                              <span className="font-serif text-24 font-light leading-[1.1] text-figure">{formatDayNumber(d)}</span>
                            </button>
                          )
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="mt-6 grid grid-cols-2 gap-2.5 tablet:mt-5">
                  <motion.button type="button" className={`${OUTLINE_BUTTON} col-span-2 m-0`} aria-expanded={moving} disabled={days.length === 0} onClick={() => setMoving(!moving)} {...press}>
                    Move to another day
                  </motion.button>
                  <motion.button
                    type="button"
                    className={`${OUTLINE_BUTTON} m-0 motion-safe:transition-colors`}
                    aria-pressed={cover}
                    disabled={!dayOk && !cover}
                    onClick={() => void run(setCoverPhoto(cover ? null : photo.id))}
                    {...press}
                  >
                    Cover photo
                  </motion.button>
                  <motion.button
                    type="button"
                    className={`${OUTLINE_BUTTON} m-0`}
                    onClick={() => {
                      setMoving(false)
                      void run(setPhotoArchived(photo.id, true))
                    }}
                    {...press}
                  >
                    Take it out
                  </motion.button>
                </div>
                {days.length === 0 && <p className="m-0 mt-3 text-15 text-muted">This trip has no dates, so there are no days to move it to.</p>}
              </motion.div>
            )}
          </AnimatePresence>
          {error && (
            <p className={ALERT} role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </motion.section>
  )
}
