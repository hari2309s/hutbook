import { encodeTripFile, readTripFile, TripFileError, type FileLock, type TripFileHeader } from "@hutbook/core"
import { PASSPHRASE_MIN } from "./passphraseRules.js"

// Locking a recovery file or the online copy with a passphrase (D40).
//
// The document inside the file is encrypted with AES-256-GCM. The key is
// made from the passphrase with PBKDF2-SHA-256, 600,000 rounds, and a random
// salt, all in the browser's own WebCrypto: no new code to trust. The
// passphrase never leaves this function, and is never stored or logged.
// A 256-bit symmetric key also holds up against quantum computers, so this
// needs no post-quantum algorithm.
//
// The file's header (who saved it, when, and how it is locked) is bound to
// the encrypted bytes, so changing any of it makes the file fail to open
// rather than open as something else.

/** OWASP's figure for PBKDF2-HMAC-SHA256 (2023). Not timed on a real phone yet: may take a second or more on an older one. */
export const LOCK_ROUNDS = 600_000
// A file asking for far more rounds than we ever use would freeze the phone.
const MOST_ROUNDS = 10_000_000

export class WrongPassphrase extends TripFileError {
  override name = "WrongPassphrase"
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("")
const bytes = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16))

/** Everything in the header, in a fixed order, so any change to it is caught. */
function bound(h: TripFileHeader & { lock: FileLock }): Uint8Array<ArrayBuffer> {
  const { lock } = h
  return new TextEncoder().encode(JSON.stringify(["hutbook-lock-1", h.documentId, h.exportedAt, h.from, h.kind ?? "", lock.kdf, lock.iterations, lock.salt, lock.iv]))
}

async function keyFor(passphrase: string, lock: FileLock): Promise<CryptoKey> {
  // The same words typed on another phone can arrive in another Unicode form.
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase.normalize("NFC")), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: bytes(lock.salt), iterations: lock.iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  )
}

/** Locks a trip file's document with `passphrase`. The rest of the file stays readable: what it is, when and who from. */
export async function lockFile(file: Uint8Array, passphrase: string, rounds = LOCK_ROUNDS): Promise<Uint8Array> {
  if (passphrase.length < PASSPHRASE_MIN) throw new RangeError(`The passphrase needs at least ${PASSPHRASE_MIN} characters.`)
  const { header, document } = readTripFile(file)
  if (header.lock) throw new TripFileError("This file is already locked.")
  const lock: FileLock = {
    kdf: "PBKDF2-SHA-256",
    iterations: rounds,
    salt: hex(crypto.getRandomValues(new Uint8Array(16))),
    iv: hex(crypto.getRandomValues(new Uint8Array(12))),
  }
  const locked = { ...header, lock }
  const key = await keyFor(passphrase, lock)
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: bytes(lock.iv), additionalData: bound(locked) }, key, new Uint8Array(document))
  return encodeTripFile(locked, new Uint8Array(sealed))
}

/** The file as it was before it was locked. A file that isn't locked comes back as it is. */
export async function unlockFile(file: Uint8Array, passphrase: string): Promise<Uint8Array> {
  const { header, document } = readTripFile(file)
  const lock = header.lock
  if (!lock) return file
  if (lock.iterations > MOST_ROUNDS) throw new TripFileError("This file is locked in a way this version of the app can’t open.")
  const key = await keyFor(passphrase, lock)
  let clear: ArrayBuffer
  try {
    clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(lock.iv), additionalData: bound({ ...header, lock }) }, key, new Uint8Array(document))
  } catch {
    // A wrong passphrase and a changed file look the same here, by design.
    throw new WrongPassphrase("That passphrase doesn’t open this file. Check it and try again.")
  }
  const plain: TripFileHeader = { documentId: header.documentId, exportedAt: header.exportedAt, from: header.from }
  if (header.kind) plain.kind = header.kind
  return encodeTripFile(plain, new Uint8Array(clear))
}
