import type { DocumentId } from "@automerge/automerge-repo"
import { APP_NAME, archivedTrips, type PlanDoc, decodeRecoveryFile, encodeRecoveryFile, myTrips, recoveryFileLocked, TRIP_FILE_EXTENSION } from "@hutbook/core"
import { lockFile, unlockFile } from "./fileLock.js"
import { readSeed, replaceSeed } from "../platform/identity.js"
import { loadSharedWith, mergeSharedWith } from "../platform/sharedWith.js"
import { finishSetup } from "../platform/setup.js"
import type { Device } from "./device.js"
import { SHARED_LIST_ID } from "./sharedList.js"
import { PERSONAL_ID, planReadable } from "./trips.js"
import { fileStore } from "./tickets.js"

// The recovery file: this phone's key and every trip on it (decision 10).

export async function makeRecoveryFile(device: Device, passphrase?: string, now = new Date()): Promise<File> {
  return (await recoveryFile(device, passphrase, now)).file
}

/**
 * The recovery file, and how many trips in your list it left out because
 * they aren't on this phone (listed, but never arrived). With a passphrase,
 * the trips and the key inside are locked with it (D40).
 */
export async function recoveryFile(device: Device, passphrase?: string, now = new Date()): Promise<{ file: File; skipped: number }> {
  const personal = device.personal.doc()
  const tripIds = [...myTrips(personal), ...archivedTrips(personal)].map((t) => t.id as DocumentId)
  await device.repo.flush([PERSONAL_ID, SHARED_LIST_ID, ...tripIds])
  const documents: { id: string; bytes: Uint8Array }[] = []
  for (const id of [PERSONAL_ID, SHARED_LIST_ID]) {
    const bytes = await device.repo.export(id)
    if (bytes) documents.push({ id, bytes })
  }
  // Saved tickets named by any trip, if this phone has them.
  const files: { id: string; type: string; bytes: Uint8Array }[] = []
  let skipped = 0
  for (const id of tripIds) {
    let plan: PlanDoc
    try {
      // A trip that never arrived here can't be opened: leave it out rather
      // than fail the whole file.
      const handle = await device.repo.find<PlanDoc>(id)
      const bytes = await device.repo.export(id)
      if (!bytes) throw new Error("Not on this phone")
      documents.push({ id, bytes })
      plan = handle.doc() as PlanDoc
    } catch {
      skipped++
      continue
    }
    // A trip that fails the load check is kept as it is, but its contents
    // can't be trusted to look through for tickets.
    if (!planReadable(plan)) continue
    for (const item of Object.values(plan.items ?? {})) {
      for (const f of Object.values(item.files ?? {})) {
        const blob = await fileStore(device).get(f.id)
        if (blob) files.push({ id: f.id, type: blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) })
      }
    }
  }
  const plain = encodeRecoveryFile(
    // Who each trip was given to or came from (D36), so a restored phone
    // keeps syncing with the same people.
    { seed: await readSeed(device.slot), documents, files, sharedWith: loadSharedWith(device.slot) },
    { exportedAt: now.toISOString(), from: device.identity.displayName },
  )
  const bytes = passphrase ? await lockFile(plain, passphrase) : plain
  const day = now.toISOString().slice(0, 10)
  const file = new File([bytes as BlobPart], `${APP_NAME.toLowerCase()}-recovery-${day}${TRIP_FILE_EXTENSION}`, {
    type: "application/octet-stream",
  })
  return { file, skipped }
}

/** True when the file is locked with a passphrase (D40), so the screen can ask for it. */
export async function needsPassphrase(file: Blob): Promise<boolean> {
  return recoveryFileLocked(new Uint8Array(await file.arrayBuffer()))
}

/**
 * Brings back everything in a recovery file, then reopens the app as the
 * phone that saved it. Every check runs before anything changes. A locked
 * file needs its passphrase: without one this throws `PassphraseNeeded`.
 */
export async function restoreFromFile(device: Device, file: Blob, passphrase?: string): Promise<{ trips: number }> {
  const raw = new Uint8Array(await file.arrayBuffer())
  const contents = decodeRecoveryFile(passphrase ? await unlockFile(raw, passphrase) : raw)
  for (const d of contents.documents) {
    await device.repo.import(d.bytes, { docId: d.id as DocumentId })
  }
  await device.repo.flush(contents.documents.map((d) => d.id as DocumentId))
  for (const f of contents.files ?? []) await fileStore(device).put(f.id, new Blob([f.bytes as BlobPart], { type: f.type }))
  // Older files have none: nothing to add.
  if (contents.sharedWith) mergeSharedWith(device.slot, contents.sharedWith)
  await replaceSeed(device.slot, contents.seed)
  // The name lives beside the key, not in a document: bring it back too.
  if (contents.from) await device.identity.setDisplayName(contents.from)
  await finishSetup()
  return { trips: contents.documents.filter((d) => d.id !== PERSONAL_ID && d.id !== SHARED_LIST_ID).length }
}
