import * as A from "@automerge/automerge"
import { LIST_SCHEMA_VERSION, type ListDoc } from "./list.js"
import { PLAN_SCHEMA_VERSION, type PlanDoc } from "./plan.js"

// A trip file carries a whole document from one phone to another when no
// connection can be made: shared by AirDrop, Nearby Share, a message or a
// memory card. Importing merges and never replaces.
//
// Layout (big-endian):
//   8 bytes   "HUTBOOK" + format version (1)
//   4 bytes   header length, then the header as UTF-8 JSON
//   4 bytes   document length, then the Automerge.save() bytes
//   4 bytes   CRC-32 of everything before it

const MAGIC = [0x48, 0x55, 0x54, 0x42, 0x4f, 0x4f, 0x4b] // "HUTBOOK"
const FORMAT_VERSION = 1
export const TRIP_FILE_EXTENSION = ".hutbook"

export type TripFileHeader = {
  /** Which document this is. Importing it into another document is refused. */
  documentId: string
  /** ISO time the file was made, on the sending phone's clock. */
  exportedAt: string
  /** The sender's display name, as they typed it. Empty if they had none. */
  from: string
  /** What the file holds. Absent in older files, which always hold the sync test list. */
  kind?: "plan" | "recovery"
}

export class TripFileError extends Error {
  override name = "TripFileError"
}

export function encodeTripFile(header: TripFileHeader, document: Uint8Array): Uint8Array {
  const headerBytes = new TextEncoder().encode(JSON.stringify(header))
  const size = 8 + 4 + headerBytes.length + 4 + document.length + 4
  const out = new Uint8Array(size)
  const view = new DataView(out.buffer)
  out.set(MAGIC, 0)
  out[7] = FORMAT_VERSION
  let at = 8
  view.setUint32(at, headerBytes.length)
  out.set(headerBytes, (at += 4))
  at += headerBytes.length
  view.setUint32(at, document.length)
  out.set(document, (at += 4))
  at += document.length
  view.setUint32(at, crc32(out.subarray(0, at)))
  return out
}

/**
 * Checks everything about a trip file before anything is imported: that it
 * is a trip file, undamaged, for `expectedDocumentId`, and that the document
 * inside loads and looks like a list. Throws a TripFileError in plain words.
 */
export function decodeTripFile(
  file: Uint8Array,
  expectedDocumentId: string,
): { header: TripFileHeader; document: Uint8Array } {
  const { header, document } = readTripFile(file)
  if (header.kind === "plan") throw new TripFileError("This file holds a trip. Open it from Your trips.")
  if (header.kind === "recovery") throw new TripFileError("This is a recovery file. Use it when setting up a phone.")
  if (header.documentId !== expectedDocumentId) {
    throw new TripFileError("This trip file is for a different list.")
  }

  let doc: A.Doc<ListDoc>
  try {
    doc = A.load<ListDoc>(document)
  } catch {
    throw new TripFileError("This trip file is damaged.")
  }
  if (typeof doc.schemaVersion !== "number" || typeof doc.items !== "object" || doc.items === null) {
    throw new TripFileError("This trip file doesn't hold a list.")
  }
  if (doc.schemaVersion > LIST_SCHEMA_VERSION) {
    throw new TripFileError("This trip file needs a newer version of the app.")
  }
  return { header, document }
}

/**
 * Checks a file holding one trip's plan before anything is imported. The
 * trip's ID comes from the file. Throws a TripFileError in plain words.
 */
export function decodePlanFile(file: Uint8Array): { header: TripFileHeader; document: Uint8Array; name: string } {
  const { header, document } = readTripFile(file)
  if (header.kind === "recovery") throw new TripFileError("This is a recovery file, not a trip. Use it when setting up a phone.")
  if (header.kind !== "plan") throw new TripFileError("This file holds the sync test list, not a trip. Open it from Sync, then Trip file.")
  let doc: A.Doc<PlanDoc>
  try {
    doc = A.load<PlanDoc>(document)
  } catch {
    throw new TripFileError("This trip file is damaged.")
  }
  if (typeof doc.schemaVersion !== "number" || typeof doc.name !== "string" || typeof doc.items !== "object" || doc.items === null) {
    throw new TripFileError("This file doesn't hold a trip.")
  }
  if (doc.schemaVersion > PLAN_SCHEMA_VERSION) {
    throw new TripFileError("This trip file needs a newer version of the app.")
  }
  if (!planLooksRight(doc as unknown as Record<string, unknown>)) throw new TripFileError("This trip file has something in it the app can't read.")
  return { header, document, name: doc.name }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const isString = (v: unknown): v is string => typeof v === "string"
const inRange = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max

/** A place's position is two real numbers on the globe, and its words are words. */
function placeLooksRight(p: unknown): boolean {
  return isObject(p) && isString(p.name) && isString(p.source) && inRange(p.lat, 90) && inRange(p.lon, 180)
}

const timeLooksRight = (t: unknown) => t === undefined || (isObject(t) && isString(t.local) && isString(t.tz))

/**
 * The shape of the parts a trip page or screen shows: a file made by hand
 * could put anything in them. Fields added later are left alone.
 */
function planLooksRight(doc: Record<string, unknown>): boolean {
  if (doc.where !== undefined && !placeLooksRight(doc.where)) return false
  if (doc.dates !== null && doc.dates !== undefined && !(isObject(doc.dates) && isString(doc.dates.start) && isString(doc.dates.end))) return false
  if (doc.dayTitles !== undefined && !(isObject(doc.dayTitles) && Object.values(doc.dayTitles).every(isString))) return false
  if (doc.members !== undefined && !(isObject(doc.members) && Object.values(doc.members).every((m) => isObject(m) && isString(m.name)))) return false
  if (!isObject(doc.items)) return false
  return Object.values(doc.items).every(
    (i) =>
      isObject(i) &&
      isString(i.kind) &&
      isString(i.text) &&
      (i.place === undefined || placeLooksRight(i.place)) &&
      timeLooksRight(i.time) &&
      timeLooksRight(i.until) &&
      (i.note === undefined || isString(i.note)),
  )
}

/** The checks every trip file gets: format, damage, header. */
export function readTripFile(file: Uint8Array): { header: TripFileHeader; document: Uint8Array } {
  if (file.length === 0) throw new TripFileError("This file is empty.")
  if (file.length < 8 + 4 + 4 + 4 || MAGIC.some((b, i) => file[i] !== b)) {
    throw new TripFileError("This isn't a trip file.")
  }
  if (file[7] !== FORMAT_VERSION) {
    throw new TripFileError("This trip file comes from a different version of the app.")
  }
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const end = file.length - 4
  if (crc32(file.subarray(0, end)) !== view.getUint32(end)) {
    throw new TripFileError("This trip file is damaged. Ask for it to be sent again.")
  }

  let at = 8
  const headerLength = view.getUint32(at)
  at += 4
  if (at + headerLength + 4 > end) throw new TripFileError("This trip file is damaged.")
  let header: TripFileHeader
  try {
    header = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(file.subarray(at, at + headerLength)))
  } catch {
    throw new TripFileError("This trip file is damaged.")
  }
  at += headerLength
  const documentLength = view.getUint32(at)
  at += 4
  if (at + documentLength !== end) throw new TripFileError("This trip file is damaged.")
  const document = file.slice(at, end)

  if (typeof header?.documentId !== "string" || typeof header.exportedAt !== "string") {
    throw new TripFileError("This trip file is damaged.")
  }
  const clean: TripFileHeader = { documentId: header.documentId, exportedAt: header.exportedAt, from: String(header.from ?? "") }
  if (header.kind === "plan" || header.kind === "recovery") clean.kind = header.kind
  return { header: clean, document }
}

// CRC-32 (IEEE), table-driven.
const TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
