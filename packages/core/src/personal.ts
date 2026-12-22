import * as A from "@automerge/automerge"

// The personal document: your list of trips. Synced only between your own
// devices, never shared. Each trip's contents live in its own plan document;
// this only says which plans are yours.

export const PERSONAL_SCHEMA_VERSION = 1

export type TripEntry = {
  /** When this phone first added the trip (ISO, its own clock). */
  addedAt: string
  /** Archive, never delete. An archived trip stays on the phone. */
  archived?: boolean
}

export type PersonalDoc = {
  schemaVersion: number
  /** Keyed by the plan document's ID. */
  trips: Record<string, TripEntry>
}

export type PersonalChange = (d: PersonalDoc) => void

// Every device starts from this exact change, as the shared list does, so two
// of your phones that each made the document merge into one trip list.
const GENESIS_ACTOR = "00000000000000000000000000000000"

export function personalGenesis(): Uint8Array {
  const doc = A.change(
    A.init<PersonalDoc>({ actor: GENESIS_ACTOR }),
    { time: 0, message: "Start your trip list" },
    (d) => {
      d.schemaVersion = PERSONAL_SCHEMA_VERSION
      d.trips = {}
    },
  )
  return A.save(doc)
}

export type TripRef = { id: string } & TripEntry

/** Trips not archived, newest first. Ties break by id, so every device agrees. */
export function myTrips(doc: PersonalDoc): TripRef[] {
  return entries(doc).filter((t) => !t.archived)
}

export function archivedTrips(doc: PersonalDoc): TripRef[] {
  return entries(doc).filter((t) => t.archived)
}

function entries(doc: PersonalDoc): TripRef[] {
  return Object.entries(doc.trips)
    .map(([id, t]) => ({ id, ...t }))
    .sort((a, b) => (a.addedAt !== b.addedAt ? (a.addedAt < b.addedAt ? 1 : -1) : a.id < b.id ? -1 : 1))
}

/** Adds a trip. Adding one that is already listed changes nothing. */
export function addTrip(id: string, at: string): PersonalChange {
  return (d) => {
    if (!d.trips[id]) d.trips[id] = { addedAt: at }
  }
}

export function setTripArchived(id: string, archived: boolean): PersonalChange {
  return (d) => {
    const trip = d.trips[id]
    if (trip && !!trip.archived !== archived) trip.archived = archived
  }
}
