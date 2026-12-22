import { KeyStore } from "./keyStore.js"
import { slotName } from "./slot.js"

// Attachments (ticket PDFs, photos) in phone storage, never in a document.
// Stored as bytes plus type: Safari has been unreliable with stored Blobs.

type Stored = { type: string; bytes: ArrayBuffer }

export class FileStore {
  #store: KeyStore
  constructor(slot: string | undefined) {
    this.#store = new KeyStore(slotName("hutbook-files", slot))
  }

  /** Resolves once the file is written to this phone's storage. */
  async put(id: string, file: Blob): Promise<void> {
    await this.#store.set(id, { type: file.type, bytes: await file.arrayBuffer() } satisfies Stored)
  }

  /** The file, or undefined if it isn't on this phone. */
  async get(id: string): Promise<Blob | undefined> {
    const s = await this.#store.get<Stored>(id)
    return s ? new Blob([s.bytes], { type: s.type }) : undefined
  }
}
