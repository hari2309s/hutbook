import * as A from "@automerge/automerge"
import type { DocumentId } from "@automerge/automerge-repo"
import { addTrip, APP_NAME, decodePlanFile, encodeTripFile, isRemoved, myTrips, setTripArchived, TRIP_FILE_EXTENSION, TripFileError, type PlanDoc } from "@hutbook/core"
import { listWords } from "../trips/money.js"
import type { Device } from "./device.js"
import { trackSave } from "./saving.js"
import { SHARED_LIST_ID } from "./sharedList.js"
import { handleOf, openPlan, PERSONAL_ID } from "./trips.js"
import { deviceWord } from "../deviceWord.js"

// One trip as a file: a backup, or a way to hand it to another phone with no
// connection. Opening one merges and never replaces, like the list's file.

export async function makePlanFile(device: Device, tripId: string, now = new Date()): Promise<File> {
  const handle = await openPlan(device, tripId)
  await device.repo.flush([tripId as DocumentId])
  const document = await device.repo.export(tripId as DocumentId)
  if (!document) throw new Error(`The trip isn’t on this ${deviceWord()}`)
  const bytes = encodeTripFile(
    { documentId: tripId, exportedAt: now.toISOString(), from: device.identity.displayName, kind: "plan" },
    document,
  )
  const stamp = now.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-")
  return new File([bytes as BlobPart], `${APP_NAME.toLowerCase()}-${slug(handle.doc().name)}-${stamp}${TRIP_FILE_EXTENSION}`, {
    type: "application/octet-stream",
  })
}

function slug(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
  return s || "trip"
}

export type PlanImport = {
  tripId: string
  name: string
  from: string
  exportedAt: string
  /** True when this phone didn't have the trip before. */
  isNew: boolean
  newItems: number
  /** True when the file held nothing this phone didn't already have. */
  nothingNew: boolean
}

/** Whether `doc` holds at least one of the first changes `file` grew from. */
function sharesHistory(doc: A.Doc<unknown>, file: A.Doc<unknown>): boolean {
  const roots = A.getChangesMetaSince(file, []).filter((c) => c.deps.length === 0)
  return roots.some((c) => A.hasHeads(doc, [c.hash]))
}

/**
 * People off the trip, in this phone's copy and in the file's, who made
 * changes in the file this phone doesn't have. Once someone is taken off,
 * their new changes stop (designs 19 and 20), by file as by sync. Someone
 * who left on their own and changed their mind (Undo) is back if the file
 * says so; someone taken off by another person can't bring themselves back.
 */
function changesFromPeopleOff(doc: A.Doc<PlanDoc>, file: A.Doc<PlanDoc>): string[] {
  const off = new Set<string>()
  for (const c of A.getChangesMetaSince(file, [])) {
    if (A.hasHeads(doc, [c.hash])) continue
    let by: unknown
    try {
      by = c.message ? (JSON.parse(c.message) as { by?: unknown }).by : undefined
    } catch {
      // Not one of ours: no name.
    }
    if (typeof by !== "string" || !isRemoved(doc, by)) continue
    if (isRemoved(file, by) || doc.removed?.[by]?.by !== by) off.add(by)
  }
  return [...off]
}

/** Checks the file, then merges the trip in and lists it in your trips. */
export async function importPlanFile(device: Device, file: Blob): Promise<PlanImport> {
  const { header, document, name } = decodePlanFile(new Uint8Array(await file.arrayBuffer()))
  const tripId = header.documentId
  // The ID comes from the file. Your trip list and the sync test list are
  // never trips, whatever a file says.
  if (tripId === PERSONAL_ID || tripId === SHARED_LIST_ID) throw new TripFileError("This file doesn’t hold a trip.")
  const known = Object.hasOwn(device.personal.doc().trips, tripId)

  let before: PlanDoc | undefined
  let headsBefore = ""
  if (known) {
    let h: ReturnType<typeof handleOf<PlanDoc>> | undefined
    try {
      h = handleOf(await openPlan(device, tripId))
    } catch {
      // Listed but not on this phone: the file brings it.
    }
    if (h) {
      // A file claiming to be this trip but with none of its history is
      // another document under the same name: merging it could overwrite it.
      const fileDoc = A.load<PlanDoc>(document)
      if (!sharesHistory(h.doc() as A.Doc<unknown>, fileDoc)) {
        // Every screen that opens a file adds "Nothing was changed."
        throw new TripFileError(`This file doesn’t match the copy of this trip on this ${deviceWord()}.`)
      }
      const off = changesFromPeopleOff(h.doc() as A.Doc<PlanDoc>, fileDoc)
      if (off.length > 0) {
        const names = listWords(off.map((p) => h.doc().members[p]?.name || "someone"))
        throw new TripFileError(`This file has new changes from ${names}, who ${off.length === 1 ? "is" : "are"} off this trip.`)
      }
      before = h.doc()
      headsBefore = [...h.heads()].sort().join()
    }
  }

  const handle = await device.repo.import<PlanDoc>(document, { docId: tripId as DocumentId })
  await device.repo.flush([tripId as DocumentId])
  const after = handle.doc() as PlanDoc
  const headsAfter = [...handle.heads()].sort().join()

  if (!known) await trackSave(device.personal.change(addTrip(tripId, new Date().toISOString())))
  else if (!myTrips(device.personal.doc()).some((t) => t.id === tripId)) {
    // Opening a file for an archived trip brings the trip back.
    await trackSave(device.personal.change(setTripArchived(tripId, false)))
  }

  const newItems = Object.keys(after.items).filter((id) => !before?.items[id]).length
  return {
    tripId,
    name: after.name || name,
    from: header.from,
    exportedAt: header.exportedAt,
    isNew: !before,
    newItems,
    nothingNew: !!before && headsBefore === headsAfter,
  }
}

export function describePlanImport(r: PlanImport): string {
  const who = r.from ? ` from ${r.from}` : ""
  if (r.nothingNew) return `Nothing new in this trip file${who}. You already have all of ${r.name}.`
  if (r.isNew) return `Added ${r.name}${who} to your trips.`
  const items = r.newItems ? `${r.newItems} new ${r.newItems === 1 ? "thing" : "things"}` : "changes merged"
  return `Updated ${r.name}${who}: ${items}. Nothing was overwritten.`
}
