import type { DocHandle, Repo } from "@automerge/automerge-repo"
import {
  APP_NAME,
  TRIP_FILE_EXTENSION,
  archivedItems,
  decodeTripFile,
  encodeTripFile,
  visibleItems,
  type ListDoc,
  type ListItem,
} from "@hutbook/core"
import { SHARED_LIST_ID } from "./sharedList.js"
import { deviceWord } from "../deviceWord.js"

type Device = { repo: Repo<any>; list: DocHandle<ListDoc, any> }

/** The whole shared list as a trip file, ready to share or save. */
export async function makeTripFile(device: Device, from: string, now = new Date()): Promise<File> {
  const document = await device.repo.export(SHARED_LIST_ID)
  if (!document) throw new Error(`The list isn't on this ${deviceWord()} yet`)
  const bytes = encodeTripFile({ documentId: SHARED_LIST_ID, exportedAt: now.toISOString(), from }, document)
  const stamp = now.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-")
  return new File([bytes as BlobPart], `${APP_NAME.toLowerCase()}-list-${stamp}${TRIP_FILE_EXTENSION}`, {
    type: "application/octet-stream",
  })
}

export type ImportResult = {
  from: string
  exportedAt: string
  newItems: number
  changedItems: number
  /** True when the file held nothing this phone didn't already have. */
  nothingNew: boolean
}

/**
 * Merges a trip file into the shared list. Every check runs before anything
 * changes, so a damaged file changes nothing. Never replaces: a merge keeps
 * this phone's edits and adds the file's.
 */
export async function importTripFile(device: Device, file: Blob): Promise<ImportResult> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { header, document } = decodeTripFile(bytes, SHARED_LIST_ID)

  const before = snapshot(device.list.doc())
  const headsBefore = [...device.list.heads()].sort().join()
  await device.repo.import(document, { docId: SHARED_LIST_ID })
  await device.repo.flush([SHARED_LIST_ID])
  const after = snapshot(device.list.doc())
  const headsAfter = [...device.list.heads()].sort().join()

  let newItems = 0
  let changedItems = 0
  for (const [id, item] of after) {
    const old = before.get(id)
    if (!old) newItems++
    else if (JSON.stringify(old) !== JSON.stringify(item)) changedItems++
  }
  return { from: header.from, exportedAt: header.exportedAt, newItems, changedItems, nothingNew: headsBefore === headsAfter }
}

function snapshot(doc: ListDoc): Map<string, ListItem> {
  return new Map([...visibleItems(doc), ...archivedItems(doc)].map((i) => [i.id, { ...i }]))
}

export type SendResult = "shared" | "cancelled" | "downloading"

/** Offers the file to the share sheet (AirDrop, Nearby Share, messages), or downloads it. */
export async function sendFile(file: File): Promise<SendResult> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `${APP_NAME} trip file` })
      return "shared"
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled"
      // Some browsers refuse files at the last moment: fall back to a download.
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement("a")
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return "downloading"
}

/** Hands text to the share sheet, or copies it where there's none. Never says it arrived. */
export async function sendText(text: string): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  if (navigator.share) {
    try {
      await navigator.share({ text })
      return "shared"
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled"
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return "copied"
  } catch {
    return "failed"
  }
}
