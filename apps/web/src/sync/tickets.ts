import { attachFile, type PlanDoc } from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { useEffect, useState } from "react"
import { FileStore } from "../platform/files.js"
import type { Device } from "./device.js"
import { changePlan } from "./trips.js"

// Saved tickets: the file goes to phone storage first, then the plan links
// it. If storing fails, the plan never names a file that isn't there.

export const MAX_FILE_BYTES = 20 * 1024 * 1024

const stores = new Map<string, FileStore>()
export function fileStore(device: Device): FileStore {
  const key = device.slot ?? ""
  let s = stores.get(key)
  if (!s) stores.set(key, (s = new FileStore(device.slot)))
  return s
}

export class FileTooBig extends Error {}

export async function addTicket(device: Device, handle: DocHandle<PlanDoc, any>, itemId: string, file: File): Promise<void> {
  if (file.size > MAX_FILE_BYTES) throw new FileTooBig()
  const id = crypto.randomUUID()
  await fileStore(device).put(id, file)
  await changePlan(
    handle,
    attachFile(itemId, {
      id,
      name: file.name || "Ticket",
      type: file.type || "application/octet-stream",
      size: file.size,
      by: device.identity.deviceId,
      addedAt: new Date().toISOString(),
    }),
  )
}

export type StoredFile = { state: "looking" } | { state: "here"; url: string; blob: Blob } | { state: "missing" }

/** The file from this phone's storage, as an address the page can show. */
export function useStoredFile(device: Device, fileId: string | undefined): StoredFile {
  const [result, setResult] = useState<StoredFile>({ state: "looking" })
  useEffect(() => {
    if (!fileId) return
    let url: string | undefined
    let cancelled = false
    fileStore(device)
      .get(fileId)
      .then(
        (blob) => {
          if (cancelled) return
          if (!blob) return setResult({ state: "missing" })
          url = URL.createObjectURL(blob)
          setResult({ state: "here", url, blob })
        },
        () => !cancelled && setResult({ state: "missing" }),
      )
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [device, fileId])
  return result
}
