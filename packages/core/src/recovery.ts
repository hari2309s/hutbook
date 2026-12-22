import { encodeTripFile, readTripFile, TripFileError } from "./tripFile.js"

// A recovery file (decision 10): this device's key and every document it
// holds, so a new phone can carry on as this one. Whoever holds the file can
// open the trips: the screens say so. It uses the trip file's outer layout,
// so damage is caught the same way.
//
// Payload: 4 bytes index length, the index as UTF-8 JSON, then each
// document's bytes in index order.

export const RECOVERY_FORMAT = 1

export type RecoveryContents = {
  /** The device's 32-byte key seed. Never logged. */
  seed: Uint8Array
  documents: { id: string; bytes: Uint8Array }[]
}

type Index = { format: number; seed: string; docs: { id: string; length: number }[] }

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("")

export function encodeRecoveryFile(c: RecoveryContents, meta: { exportedAt: string; from: string }): Uint8Array {
  if (c.seed.length !== 32) throw new RangeError("The key must be 32 bytes")
  const index: Index = {
    format: RECOVERY_FORMAT,
    seed: hex(c.seed),
    docs: c.documents.map((d) => ({ id: d.id, length: d.bytes.length })),
  }
  const indexBytes = new TextEncoder().encode(JSON.stringify(index))
  const total = 4 + indexBytes.length + c.documents.reduce((n, d) => n + d.bytes.length, 0)
  const payload = new Uint8Array(total)
  new DataView(payload.buffer).setUint32(0, indexBytes.length)
  payload.set(indexBytes, 4)
  let at = 4 + indexBytes.length
  for (const d of c.documents) {
    payload.set(d.bytes, at)
    at += d.bytes.length
  }
  return encodeTripFile({ documentId: "recovery", exportedAt: meta.exportedAt, from: meta.from, kind: "recovery" }, payload)
}

export function decodeRecoveryFile(file: Uint8Array): RecoveryContents & { exportedAt: string; from: string } {
  const { header, document: payload } = readTripFile(file)
  if (header.kind !== "recovery") throw new TripFileError("This isn’t a recovery file.")
  const damaged = () => new TripFileError("This recovery file is damaged.")
  if (payload.length < 4) throw damaged()
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
  const indexLength = view.getUint32(0)
  if (4 + indexLength > payload.length) throw damaged()
  let index: Index
  try {
    index = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload.subarray(4, 4 + indexLength)))
  } catch {
    throw damaged()
  }
  if (index.format > RECOVERY_FORMAT) throw new TripFileError("This recovery file needs a newer version of the app.")
  if (typeof index.seed !== "string" || !/^[0-9a-f]{64}$/.test(index.seed) || !Array.isArray(index.docs)) throw damaged()
  const seed = new Uint8Array(32)
  for (let i = 0; i < 32; i++) seed[i] = parseInt(index.seed.slice(i * 2, i * 2 + 2), 16)
  let at = 4 + indexLength
  const documents = index.docs.map((d) => {
    if (typeof d.id !== "string" || !Number.isInteger(d.length) || d.length < 0 || at + d.length > payload.length) throw damaged()
    const bytes = payload.slice(at, at + d.length)
    at += d.length
    return { id: d.id, bytes }
  })
  if (at !== payload.length) throw damaged()
  return { seed, documents, exportedAt: header.exportedAt, from: header.from }
}
