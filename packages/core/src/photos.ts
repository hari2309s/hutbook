import { itemsOn, tripDays, type DateString, type PersonId, type PlanChange, type PlanDoc } from "./plan.js"

// Photos in a trip's story (designs 80 to 82, D51). The plan keeps only what
// each photo is and where it goes; the picture itself is a smaller copy in
// phone storage, never in this document. Photos are archived, never removed.
// Added to the plan as `photos` and `coverPhoto` (changes only add fields).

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

/** Adds a photo. Adding the same id twice does nothing. */
export function addPhoto(p: NewPhoto): PlanChange {
  return (d) => {
    d.photos ??= {}
    if (d.photos[p.id]) return
    const photo: StoryPhoto = { id: p.id, day: p.day, width: p.width, height: p.height, bytes: p.bytes, by: p.by, addedAt: p.addedAt }
    if (p.takenAt) photo.takenAt = p.takenAt
    if (p.caption) photo.caption = p.caption
    d.photos[p.id] = photo
  }
}

export function setPhotoCaption(id: string, caption: string): PlanChange {
  return (d) => {
    const p = d.photos?.[id]
    if (!p) return
    if (caption) p.caption = caption
    else delete p.caption
  }
}

/** Puts a photo on another day, or back to waiting for one (null). */
export function setPhotoDay(id: string, day: DateString | null): PlanChange {
  return (d) => {
    const p = d.photos?.[id]
    if (p) p.day = day
  }
}

/** Takes a photo out of the book, or puts it back. A photo taken out stops being the cover. */
export function setPhotoArchived(id: string, archived: boolean): PlanChange {
  return (d) => {
    const p = d.photos?.[id]
    if (!p) return
    if (archived) {
      p.archived = true
      if (d.coverPhoto === id) delete d.coverPhoto
    } else delete p.archived
  }
}

/** Makes a photo the book's cover, or none (null). */
export function setCoverPhoto(id: string | null): PlanChange {
  return (d) => {
    if (id && d.photos?.[id] && !d.photos[id]!.archived) d.coverPhoto = id
    else delete d.coverPhoto
  }
}

/** In the order they were taken; photos with no date by when they were added. */
function byTaken(a: StoryPhoto, b: StoryPhoto): number {
  const ka = a.takenAt ?? a.addedAt
  const kb = b.takenAt ?? b.addedAt
  if (ka !== kb) return ka < kb ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** The photos in the book, in the order they were taken. */
export function storyPhotos(d: PlanDoc): StoryPhoto[] {
  return Object.values(d.photos ?? {})
    .filter((p) => !p.archived)
    .sort(byTaken)
}

/** The photos in the book on one day, or waiting for a day (null). A day no longer in the trip counts as waiting. */
export function photosOn(d: PlanDoc, day: DateString | null): StoryPhoto[] {
  const days = new Set(tripDays(d))
  return storyPhotos(d).filter((p) => (day === null ? p.day === null || !days.has(p.day) : p.day === day))
}

/** Photos taken out of the book, latest added first. */
export function archivedPhotos(d: PlanDoc): StoryPhoto[] {
  return Object.values(d.photos ?? {})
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
 * may have more than its share.
 */
export function photoLimit(d: PlanDoc, hikeDays: ReadonlySet<DateString> = new Set()): number {
  const days = tripDays(d)
  const each = days.reduce((n, day) => n + 4 + (hikeDays.has(day) || isCelebrationDay(d, day) ? 4 : 0), 0)
  return Math.max(12, each)
}

/** How many more photos fit in the book. Never below zero. */
export function photoRoom(d: PlanDoc, hikeDays: ReadonlySet<DateString> = new Set()): number {
  return Math.max(0, photoLimit(d, hikeDays) - storyPhotos(d).length)
}
