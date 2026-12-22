import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb"
import { slotName } from "./slot.js"

/** Where documents live on this device. */
export function documentStorage(slot: string | undefined) {
  return new IndexedDBStorageAdapter({ database: slotName("hutbook-documents", slot) })
}

export type Persistence = "granted" | "not granted" | "unsupported"

/**
 * Asks the browser not to clear this site's storage when space runs low or
 * after a week without a visit (Safari). Installed apps are usually exempt
 * anyway; the answer is shown on the test page.
 */
export async function requestPersistence(): Promise<Persistence> {
  if (!navigator.storage?.persist) return "unsupported"
  try {
    if (await navigator.storage.persisted()) return "granted"
    return (await navigator.storage.persist()) ? "granted" : "not granted"
  } catch {
    return "not granted"
  }
}
