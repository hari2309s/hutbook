import type { DocumentId } from "@automerge/automerge-repo"
import { APP_NAME, archivedTrips, type PlanDoc, decodeRecoveryFile, encodeRecoveryFile, myTrips, TRIP_FILE_EXTENSION } from "@hutbook/core"
import { readSeed, replaceSeed } from "../platform/identity.js"
import { finishSetup } from "../platform/setup.js"
import type { Device } from "./device.js"
import { SHARED_LIST_ID } from "./sharedList.js"
import { PERSONAL_ID } from "./trips.js"
import { fileStore } from "./tickets.js"

// The recovery file: this phone's key and every trip on it (decision 10).

export async function makeRecoveryFile(device: Device, now = new Date()): Promise<File> {
  const personal = device.personal.doc()
  const ids = [PERSONAL_ID, SHARED_LIST_ID, ...[...myTrips(personal), ...archivedTrips(personal)].map((t) => t.id as DocumentId)]
  await device.repo.flush(ids)
  const documents: { id: string; bytes: Uint8Array }[] = []
  for (const id of ids) {
    const bytes = await device.repo.export(id)
    if (bytes) documents.push({ id, bytes })
  }
  // Saved tickets named by any trip, if this phone has them.
  const files: { id: string; type: string; bytes: Uint8Array }[] = []
  for (const id of ids.slice(2)) {
    const plan = (await device.repo.find<PlanDoc>(id)).doc() as PlanDoc
    for (const item of Object.values(plan.items ?? {})) {
      for (const f of Object.values(item.files ?? {})) {
        const blob = await fileStore(device).get(f.id)
        if (blob) files.push({ id: f.id, type: blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) })
      }
    }
  }
  const file = encodeRecoveryFile(
    { seed: await readSeed(device.slot), documents, files },
    { exportedAt: now.toISOString(), from: device.identity.displayName },
  )
  const day = now.toISOString().slice(0, 10)
  return new File([file as BlobPart], `${APP_NAME.toLowerCase()}-recovery-${day}${TRIP_FILE_EXTENSION}`, {
    type: "application/octet-stream",
  })
}

/**
 * Brings back everything in a recovery file, then reopens the app as the
 * phone that saved it. Every check runs before anything changes.
 */
export async function restoreFromFile(device: Device, file: Blob): Promise<{ trips: number }> {
  const contents = decodeRecoveryFile(new Uint8Array(await file.arrayBuffer()))
  for (const d of contents.documents) {
    await device.repo.import(d.bytes, { docId: d.id as DocumentId })
  }
  await device.repo.flush(contents.documents.map((d) => d.id as DocumentId))
  for (const f of contents.files ?? []) await fileStore(device).put(f.id, new Blob([f.bytes as BlobPart], { type: f.type }))
  await replaceSeed(device.slot, contents.seed)
  // The name lives beside the key, not in a document: bring it back too.
  if (contents.from) await device.identity.setDisplayName(contents.from)
  await finishSetup()
  return { trips: contents.documents.filter((d) => d.id !== PERSONAL_ID && d.id !== SHARED_LIST_ID).length }
}
