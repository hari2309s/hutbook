import { dayForPhoto, photoRoom, photosOn, type DateString, type PhotoBook, type PlanDoc, type StoryPhoto } from "@hutbook/core"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { navigate, storyPhotoHref, storyPickedHref } from "../nav.js"
import { usePhotoUrl } from "../platform/photoStore.js"
import { readTrack } from "../platform/trackStore.js"
import type { Device } from "../sync/device.js"
import { tripDays } from "@hutbook/core"
import { setPicked, type PickedPhoto } from "./picked.js"
import { preparePhoto, UnreadablePhoto } from "./prepare.js"

// Pieces the story's photo screens share (designs 80 to 82, D51).

/** "One" to "Twelve", for headlines: "Four photos, by day". */
const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"]
export const numberWord = (n: number) => NUMBERS[n] ?? String(n)

/** A person's own name, as the book prints it: "John", never "You". */
export function personName(plan: PlanDoc, id: string): string {
  return plan.members[id]?.name?.trim() || "Someone"
}

/** The book's photos in the order its pages show them: day by day, then those waiting for a day. */
export function bookOrder(plan: PlanDoc, book: PhotoBook): StoryPhoto[] {
  return [...tripDays(plan).flatMap((d) => photosOn(plan, book, d)), ...photosOn(plan, book, null)]
}

const dayMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" })
const dayAlone = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric" })
/** "12 to 16 April", "30 April to 2 May" or "12 April": the dates with no weekdays (design 80). */
export function plainRange(dates: PlanDoc["dates"]): string {
  if (!dates) return ""
  const at = (d: string) => new Date(`${d}T00:00:00Z`)
  if (dates.start === dates.end) return dayMonth.format(at(dates.start))
  const first = dates.start.slice(0, 7) === dates.end.slice(0, 7) ? dayAlone.format(at(dates.start)) : dayMonth.format(at(dates.start))
  return `${first} to ${dayMonth.format(at(dates.end))}`
}

/** The trip's days with a track loaded on this phone: each counts as a hike for the photo limit. */
export function useHikeDays(device: Device, tripId: string, plan: PlanDoc): ReadonlySet<DateString> {
  const days = tripDays(plan).join(",")
  const [hikes, setHikes] = useState<ReadonlySet<DateString>>(new Set())
  useEffect(() => {
    let live = true
    const list = days ? days.split(",") : []
    Promise.all(list.map((d) => readTrack(device.slot, `${tripId}/${d}`).then((t) => (t ? d : null)))).then(
      (found) => live && setHikes(new Set(found.filter((d): d is string => d !== null))),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [device.slot, tripId, days])
  return hikes
}

/**
 * A photo's thumbnail at the height given, in its own shape, or a quiet box
 * while it isn't on this phone. Never cropped: a very wide or tall photo
 * sits whole inside a box of a sensible shape.
 */
export function PhotoThumb({ device, photo, height, className = "" }: { device: Device; photo: StoryPhoto; height: number; className?: string }) {
  const url = usePhotoUrl(device.slot, photo.id, "thumb")
  const width = Math.round(Math.min(2, Math.max(0.6, photo.width / photo.height)) * height)
  return (
    <span className={`block flex-none overflow-hidden rounded border border-line bg-highlight ${className}`} style={{ width: width + 2, height: height + 2 }}>
      {url && <img src={url} alt="" width={width} height={height} className="block h-full w-full object-contain" />}
    </span>
  )
}

/** A thumbnail that opens its photo. */
export function PhotoLink({ device, tripId, photo, height, label }: { device: Device; tripId: string; photo: StoryPhoto; height: number; label: string }) {
  return (
    <a href={storyPhotoHref(tripId, photo.id)} aria-label={label} className="block flex-none rounded no-underline active:scale-[0.97] transition-transform duration-150 motion-reduce:transition-none">
      <PhotoThumb device={device} photo={photo} height={height} />
    </a>
  )
}

/**
 * Adding photos (design 80): the phone's own picker, several at once. Each
 * is made ready on the phone (prepare.ts), set on the day it was taken, or
 * on `day` when it was taken outside the trip, and the person sees them by
 * day before anything is kept (design 81). More than there's room for: the
 * first ones taken are kept, and one line says so.
 */
export function usePickPhotos(device: Device, tripId: string, plan: PlanDoc, book: PhotoBook, hikeDays: ReadonlySet<DateString>) {
  const input = useRef<HTMLInputElement>(null)
  const forDay = useRef<DateString | null>(null)
  const [status, setStatus] = useState<string>()
  const [error, setError] = useState<string>()
  const room = photoRoom(plan, book, hikeDays)

  const pick = (day: DateString | null = null) => {
    setError(undefined)
    forDay.current = day
    input.current?.click()
  }

  const picked = async (files: File[]) => {
    if (files.length === 0) return
    const ready: PickedPhoto[] = []
    const problems: string[] = []
    for (const [n, file] of files.entries()) {
      setStatus(`Getting ${files.length === 1 ? "the photo" : `${n + 1} of ${files.length} photos`} ready…`)
      try {
        const p = await preparePhoto(file)
        ready.push({ ...p, id: crypto.randomUUID(), name: file.name, day: dayForPhoto(plan, p.takenAt) ?? forDay.current })
      } catch (e) {
        problems.push(e instanceof UnreadablePhoto ? e.message : `“${file.name}” couldn’t be read.`)
      }
    }
    setStatus(undefined)
    // In the order they were taken, so the first ones kept are the earliest.
    // Photos that don't say when they were taken go last.
    ready.sort((a, b) => (a.takenAt === b.takenAt ? 0 : a.takenAt === undefined ? 1 : b.takenAt === undefined ? -1 : a.takenAt < b.takenAt ? -1 : 1))
    const kept = ready.slice(0, room)
    if (ready.length > room) problems.unshift(`There’s room for ${room} more, so the first ${room} taken are here.`)
    if (kept.length === 0) return setError(problems.join(" ") || "No photos were picked.")
    setPicked(tripId, kept)
    // Said on the next screen, which shows them.
    pickProblems = problems
    navigate(storyPickedHref(tripId))
  }

  const element: ReactNode = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      multiple
      hidden
      onChange={(e) => {
        const files = [...(e.target.files ?? [])]
        e.target.value = ""
        void picked(files)
      }}
    />
  )
  return { pick, input: element, status, error, room }
}

/** Words about photos that couldn't be added, from the last pick, said on the next screen; then cleared. */
let pickProblems: string[] = []
export function lastPickProblems(): string[] {
  return pickProblems
}
export function clearPickProblems() {
  pickProblems = []
}
