import { binaryToDocumentId, type DocumentId, type Repo } from "@automerge/automerge-repo"
import { listGenesis, type ListDoc } from "@hutbook/core"

// The sync test has exactly one shared checklist, so its ID is fixed and never
// travels in a QR code. 32 bytes: "hutbook-synctest" then 16 zero bytes.
const SHARED_LIST_BYTES = new Uint8Array(32)
SHARED_LIST_BYTES.set(new TextEncoder().encode("hutbook-synctest"))

type BinaryDocumentId = Parameters<typeof binaryToDocumentId>[0]
export const SHARED_LIST_ID: DocumentId = binaryToDocumentId(SHARED_LIST_BYTES as BinaryDocumentId)

/**
 * Opens the shared list, creating it from the common genesis if this device
 * has never seen it. Importing merges, so running this on a device that
 * already holds the list changes nothing.
 */
export function openSharedList<R extends Repo<any>>(repo: R) {
  return repo.import<ListDoc>(listGenesis(), { docId: SHARED_LIST_ID })
}
