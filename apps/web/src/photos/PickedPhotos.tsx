import { addPhoto, photoRoom, tripDays, type DateString, type PhotoBook, type PlanDoc } from "@hutbook/core"
import { AnimatePresence, LayoutGroup, motion } from "motion/react"
import { useEffect, useState } from "react"
import { words } from "../errorWords.js"
import { Headline } from "../Headline.js"
import { appear, press, settle } from "../motion.js"
import { navigate, storyHref } from "../nav.js"
import { changePhotoBook, usePhotoBook } from "../platform/photoStore.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { formatDay, formatDayNumber, formatMidDay, formatWeekday } from "../trips/format.js"
import { clearPicked, pickedFor, type PickedPhoto } from "./picked.js"
import { clearPickProblems, lastPickProblems, numberWord, useHikeDays } from "./photoParts.js"
import { useLyingDown } from "../lyingDown.js"
import { ALERT, BUTTON } from "../ui/classes.js"

// Design 81 (D51): the photos just picked, by the day each was taken, before
// anything is kept. A photo taken outside the trip, or that doesn't say when,
// waits in a box at the top until someone picks its day. Nothing is stored
// until "Keep them"; going back drops them.

export function PickedPhotos({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  const { book, failed } = usePhotoBook(device.slot, tripId, plan)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (failed) return <p className={ALERT}>{failed}</p>
  if (!plan || !book || opening.state !== "open") return null
  return <Picked device={device} tripId={tripId} plan={plan} book={book} />
}

function Picked({ device, tripId, plan, book }: { device: Device; tripId: string; plan: PlanDoc; book: PhotoBook }) {
  const [photos, setPhotos] = useState<PickedPhoto[] | null>(() => pickedFor(tripId))
  // Said once: read when the screen opens, then let go.
  const [problems] = useState(lastPickProblems)
  useEffect(() => clearPickProblems(), [])
  const [keeping, setKeeping] = useState(false)
  const [error, setError] = useState<string>()
  const hikeDays = useHikeDays(device, tripId, plan)
  const wide = useLyingDown()
  const days = tripDays(plan)

  if (!photos || photos.length === 0) {
    return (
      <motion.section aria-label="New photos" {...appear}>
        <Headline text="No new|photos" />
        <p className="m-0 text-17 leading-[1.4]">The photos picked before aren’t here any more. Pick them again from the trip’s book.</p>
        <a className={`${BUTTON} wide mt-6`} href={storyHref(tripId)}>
          Back to the book
        </a>
      </motion.section>
    )
  }

  const room = Math.max(0, photoRoom(plan, book, hikeDays) - photos.length)
  const valid = new Set(days)
  const waiting = photos.filter((p) => !p.day || !valid.has(p.day))
  const byDay = days.map((d) => [d, photos.filter((p) => p.day === d)] as const).filter(([, list]) => list.length > 0)
  const move = (id: string, day: DateString | null) => setPhotos((list) => list && list.map((p) => (p.id === id ? { ...p, day } : p)))

  const keep = async () => {
    setKeeping(true)
    setError(undefined)
    try {
      // The pictures and their notes in one step, on this phone only (D52).
      const at = new Date().toISOString()
      const by = device.identity.deviceId
      await changePhotoBook(
        device.slot,
        tripId,
        plan,
        (b) => {
          for (const p of photos) addPhoto({ id: p.id, day: p.day && valid.has(p.day) ? p.day : null, width: p.width, height: p.height, bytes: p.full.size, by, addedAt: at, ...(p.takenAt ? { takenAt: p.takenAt } : {}) })(b)
        },
        photos.map((p) => ({ id: p.id, tripId, full: p.full, thumb: p.thumb })),
      )
      clearPicked()
      navigate(storyHref(tripId), { replace: true })
    } catch (e) {
      setKeeping(false)
      setError(`Not kept: ${words(e)}`)
    }
  }

  const n = photos.length
  const footer = (
    <>
      <p className="m-0 text-15 leading-[1.35] text-muted">Hutbook keeps a smaller copy of each photo. Where it was taken, and other hidden details, are left out.</p>
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
      <motion.button type="button" className={`${BUTTON} m-0`} disabled={keeping} onClick={() => void keep()} {...press}>
        {keeping ? "Keeping them…" : n === 1 ? "Keep it" : "Keep them"}
      </motion.button>
    </>
  )

  return (
    <motion.section aria-label="New photos" className="tablet:grid tablet:grid-cols-[minmax(0,400px)_minmax(0,1fr)] tablet:items-start tablet:gap-x-11" {...appear}>
      <LayoutGroup>
        <div>
          <Headline text={`${numberWord(n)} ${n === 1 ? "photo" : "photos"}, by day`} className="story-headline" />
          <p className="m-0 -mt-1 text-15 leading-[1.35] text-muted tablet:text-16">
            Each one goes on the day it was taken. {room === 0 ? "The book is full after these." : `Room for ${room} more after ${n === 1 ? "this one" : "these"}.`}
          </p>
          {problems.length > 0 && (
            <p className="m-0 mt-3 text-15 leading-[1.35]" role="status">
              {problems.join(" ")}
            </p>
          )}

          <AnimatePresence initial={false}>
            {waiting.length > 0 && (
              <motion.div key="waiting" className="mt-5 rounded bg-highlight px-3.5 pb-4 pt-3.5" layout {...appear}>
                <h2 className="m-0 pt-nudge text-17 font-normal">{waiting.length === 1 ? "One photo needs a day" : `${numberWord(waiting.length)} photos need a day`}</h2>
                <p className="m-0 mt-0.5 text-15 leading-[1.35] text-muted">
                  {waiting.length === 1 ? `${whyWaiting(waiting[0]!, days)} It waits here until you pick a day.` : "They were taken outside the trip, or don’t say when. Each waits here until you pick its day."}
                </p>
                {waiting.map((p) => (
                  <Row key={p.id} photo={p} days={days} line={p.takenAt ? `Taken ${formatMidDay(p.takenAt.slice(0, 10))}` : "No date on it"} onMove={(d) => move(p.id, d)} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
          {wide && <div className="mt-6 grid gap-3">{footer}</div>}
        </div>

        <div className="tablet:pt-1">
          {byDay.map(([d, list]) => (
            <motion.section key={d} aria-label={formatMidDay(d)} className="mt-4" layout="position" transition={settle}>
              <h2 className="m-0 flex items-baseline gap-2.5 border-b border-line-soft pb-2 font-normal" aria-hidden="true">
                <span className="font-serif text-32 font-light leading-none tracking-[-0.03em] text-figure">{formatDayNumber(d)}</span>
                <span className="text-15 text-muted">{formatWeekday(d)}</span>
              </h2>
              {list.map((p) => (
                <Row key={p.id} photo={p} days={days} line={p.takenAt ? `Taken at ${p.takenAt.slice(11, 16)}` : "No time on it"} onMove={(day) => move(p.id, day)} />
              ))}
            </motion.section>
          ))}
        </div>
      </LayoutGroup>

      {!wide && <div className="sticky bottom-[calc(var(--nav)+env(safe-area-inset-bottom))] z-1 -mx-(--gutter) mt-5 grid gap-3 border-t border-line-soft bg-page px-(--gutter) pb-3 pt-3">{footer}</div>}
    </motion.section>
  )
}

/** "It was taken on 5 May, 19 days after the trip." */
function whyWaiting(p: PickedPhoto, days: DateString[]): string {
  if (days.length === 0) return "This trip has no dates yet."
  if (!p.takenAt) return "It doesn’t say when it was taken."
  const day = p.takenAt.slice(0, 10)
  const on = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${day}T00:00:00Z`))
  const after = day > days.at(-1)!
  const gap = Math.round(Math.abs(Date.parse(`${day}T00:00:00Z`) - Date.parse(`${after ? days.at(-1) : days[0]}T00:00:00Z`)) / 86_400_000)
  return `It was taken on ${on}, ${gap === 1 ? `the day ${after ? "after" : "before"} the trip` : `${gap} days ${after ? "after" : "before"} the trip`}.`
}

/** One picked photo: its thumbnail, when it was taken, and the day it goes on. */
function Row({ photo, days, line, onMove }: { photo: PickedPhoto; days: DateString[]; line: string; onMove: (day: DateString | null) => void }) {
  const url = useBlobUrl(photo.thumb)
  const id = `day-${photo.id}`
  return (
    <motion.div layoutId={photo.id} transition={settle} className="mt-2.5 grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3">
      <span className="flex h-12 w-[72px] items-center justify-center overflow-hidden">{url && <img src={url} alt="" className="block max-h-full max-w-full object-contain" />}</span>
      <span className="min-w-0 pt-nudge leading-[1.3]">
        <span className="block text-16">{line}</span>
        <span className="block text-15 text-muted">On this phone</span>
      </span>
      <span className="relative">
        <label htmlFor={id} className="sr-only">
          Day for this photo
        </label>
        <select
          id={id}
          className="h-touch min-w-[112px] cursor-pointer appearance-none rounded border border-line bg-page pl-3 pr-8 pt-nudge text-16 text-ink [font-family:inherit]"
          value={photo.day && days.includes(photo.day) ? photo.day : ""}
          onChange={(e) => onMove(e.target.value || null)}
        >
          <option value="">Pick a day</option>
          {days.map((d) => (
            <option key={d} value={d}>
              {formatDay(d)}
            </option>
          ))}
        </select>
        <svg aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 4.5L6 8L9.5 4.5" />
        </svg>
      </span>
    </motion.div>
  )
}

/** An address for a picture in memory, let go when it's no longer shown. */
function useBlobUrl(blob: Blob): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const made = URL.createObjectURL(blob)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [blob])
  return url
}
