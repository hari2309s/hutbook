import type { DocumentId } from "@automerge/automerge-repo"
import { addTrip, APP_NAME, decodePlanFile, encodeTripFile, myTrips, setTripArchived, TRIP_FILE_EXTENSION, type PlanDoc } from "@hutbook/core"
import type { Device } from "./device.js"
import { trackSave } from "./saving.js"
import { openPlan } from "./trips.js"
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

/** Checks the file, then merges the trip in and lists it in your trips. */
export async function importPlanFile(device: Device, file: Blob): Promise<PlanImport> {
  const { header, document, name } = decodePlanFile(new Uint8Array(await file.arrayBuffer()))
  const tripId = header.documentId
  const known = Object.hasOwn(device.personal.doc().trips, tripId)

  let before: PlanDoc | undefined
  let headsBefore = ""
  if (known) {
    try {
      const h = await openPlan(device, tripId)
      before = h.doc()
      headsBefore = [...h.heads()].sort().join()
    } catch {
      // Listed but not on this phone: the file brings it.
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
