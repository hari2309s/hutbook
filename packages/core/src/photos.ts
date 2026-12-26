import { itemsOn, tripDays, type DateString, type PersonId, type PlanDoc } from "./plan.js"

// Photos in a trip's story (designs 80 to 82, D51). Each phone makes its own
// book (D52, the owner's call): its photos, their captions, days and cover
// are kept on that phone beside the pictures, never in the trip, and reach
// other people only inside a book someone shares. Photos are archived, never
// removed.
//
// Before 26 December 2026 the notes were kept in the trip (`photos` and
// `coverPhoto`). Those fields stay, unread except to copy a phone's own
// photos across once (`fromTrip`).

export type StoryPhoto = {
  id: string
  /** The trip day it goes on, or null while it waits for someone to pick one. */
  day: DateString | null
  /** When it was taken, as the camera wrote it ("2027-04-14T14:12"), with no time zone. Absent if the photo didn't say. */
  takenAt?: string
  /** A short line under it, as written. */
  caption?: string
  /** The kept copy's size in pixels, for laying out pages without opening it. */
  width: number
  height: number
  /** The kept copy's size in bytes. */
  bytes: number
  by: PersonId
  /** Their phone's clock, ISO. */
  addedAt: string
  /** Taken out of the book. It stays with the trip, and can be put back. */
  archived?: boolean
}

export type NewPhoto = Omit<StoryPhoto, "archived">

/** One phone's photos for one trip's book, kept on that phone (D52). */
export type PhotoBook = {
  photos: Record<string, StoryPhoto>
  /** The cover photo's id. */
  cover?: string
}

/** A change to a phone's photo book, made in place. */
export type PhotoChange = (b: PhotoBook) => void

export const emptyPhotoBook = (): PhotoBook => ({ photos: {} })

/**
 * The photos this phone noted in the trip before they moved to the phone,
 * for copying across once: only those `here` says this phone has.
 */
export function fromTrip(d: PlanDoc, here: (id: string) => boolean): PhotoBook {
  const book = emptyPhotoBook()
  for (const [id, p] of Object.entries(d.photos ?? {})) if (here(id)) book.photos[id] = { ...p }
  if (d.coverPhoto && book.photos[d.coverPhoto] && !book.photos[d.coverPhoto]!.archived) book.cover = d.coverPhoto
  return book
}

/** Adds a photo. Adding the same id twice does nothing. */
export function addPhoto(p: NewPhoto): PhotoChange {
  return (b) => {
    if (b.photos[p.id]) return
    const photo: StoryPhoto = { id: p.id, day: p.day, width: p.width, height: p.height, bytes: p.bytes, by: p.by, addedAt: p.addedAt }
    if (p.takenAt) photo.takenAt = p.takenAt
    if (p.caption) photo.caption = p.caption
    b.photos[p.id] = photo
  }
}

export function setPhotoCaption(id: string, caption: string): PhotoChange {
  return (b) => {
    const p = b.photos[id]
    if (!p) return
    if (caption) p.caption = caption
    else delete p.caption
  }
}

/** Puts a photo on another day, or back to waiting for one (null). */
export function setPhotoDay(id: string, day: DateString | null): PhotoChange {
  return (b) => {
    const p = b.photos[id]
    if (p) p.day = day
  }
}

/** Takes a photo out of the book, or puts it back. A photo taken out stops being the cover. */
export function setPhotoArchived(id: string, archived: boolean): PhotoChange {
  return (b) => {
    const p = b.photos[id]
    if (!p) return
    if (archived) {
      p.archived = true
      if (b.cover === id) delete b.cover
    } else delete p.archived
  }
}

/** Makes a photo the book's cover, or none (null). */
export function setCoverPhoto(id: string | null): PhotoChange {
  return (b) => {
    if (id && b.photos[id] && !b.photos[id]!.archived) b.cover = id
    else delete b.cover
  }
}

/** The cover photo, if it is still in the book. */
export function coverPhoto(b: PhotoBook): StoryPhoto | undefined {
  const p = b.cover ? b.photos[b.cover] : undefined
  return p && !p.archived ? p : undefined
}

/** In the order they were taken; photos with no date by when they were added. */
function byTaken(a: StoryPhoto, b: StoryPhoto): number {
  const ka = a.takenAt ?? a.addedAt
  const kb = b.takenAt ?? b.addedAt
  if (ka !== kb) return ka < kb ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** The photos in the book, in the order they were taken. */
export function storyPhotos(b: PhotoBook): StoryPhoto[] {
  return Object.values(b.photos)
    .filter((p) => !p.archived)
    .sort(byTaken)
}

/** The photos in the book on one day of trip `d`, or waiting for a day (null). A day no longer in the trip counts as waiting. */
export function photosOn(d: PlanDoc, b: PhotoBook, day: DateString | null): StoryPhoto[] {
  const days = new Set(tripDays(d))
  return storyPhotos(b).filter((p) => (day === null ? p.day === null || !days.has(p.day) : p.day === day))
}

/** Photos taken out of the book, latest added first. */
export function archivedPhotos(b: PhotoBook): StoryPhoto[] {
  return Object.values(b.photos)
    .filter((p) => p.archived)
    .sort((a, b) => (a.addedAt > b.addedAt ? -1 : a.addedAt < b.addedAt ? 1 : 0))
}

/** The trip day a photo goes on, from when it was taken, or null if that is outside the trip or unknown. */
export function dayForPhoto(d: PlanDoc, takenAt: string | undefined): DateString | null {
  const day = takenAt?.slice(0, 10)
  return day && tripDays(d).includes(day) ? day : null
}

/** A day with a part for guests counts as a celebration. */
export function isCelebrationDay(d: PlanDoc, day: DateString): boolean {
  return itemsOn(d, day).some((i) => i.forGuests)
}

/**
 * How many photos the trip's book can have (D51): 4 for each day, 4 more on
 * a day with a hike (a loaded track, which each phone keeps for itself) or a
 * celebration, and at least 12. The limit is for the whole trip: one day
 * may have more than its share. Each phone's book has its own (D52).
 */
export function photoLimit(d: PlanDoc, hikeDays: ReadonlySet<DateString> = new Set()): number {
  const days = tripDays(d)
  const each = days.reduce((n, day) => n + 4 + (hikeDays.has(day) || isCelebrationDay(d, day) ? 4 : 0), 0)
  return Math.max(12, each)
}

/** How many more photos fit in this phone's book. Never below zero. */
export function photoRoom(d: PlanDoc, b: PhotoBook, hikeDays: ReadonlySet<DateString> = new Set()): number {
  return Math.max(0, photoLimit(d, hikeDays) - storyPhotos(b).length)
}
