import { APP_NAME } from "@hutbook/core/brand"
import { useSyncExternalStore } from "react"
import { slotName } from "./slot.js"
import { deviceWord } from "../deviceWord.js"
import { localStore } from "./local.js"

// The app lock (designs 02, 31, 32): asks for the phone's face, fingerprint
// or code before showing trips. It uses the phone's own check through
// WebAuthn, entirely on this phone: no server, nothing sent anywhere. The
// key it makes never leaves the phone's secure hardware; we keep only its
// public half here, to check each unlock ourselves.
//
// It keeps people out of the app on a phone that is already unlocked. It
// doesn't encrypt what's stored, and the screens say so (rule 2).
//
// The app locks when it opens, and when it comes back after being hidden for
// a while, read from the time it was hidden. No timers (rule 6).

type Stored = { credentialId: string; publicKey: JsonWebKey; alg: number; showCard: boolean }

/** Hidden for at least this long, and the app asks again. */
const AWAY_MS = 60_000

const listeners = new Set<() => void>()
let locked: boolean | undefined
let hiddenAt: number | undefined
let started = false

const key = (slot: string | undefined) => slotName("hutbook-lock", slot)

function read(slot: string | undefined): Stored | null {
  try {
    const s = JSON.parse(localStore.get(key(slot)) ?? "null") as Stored | null
    return s && typeof s.credentialId === "string" && s.publicKey ? s : null
  } catch {
    return null
  }
}

function write(slot: string | undefined, s: Stored | null) {
  if (s) localStore.set(key(slot), JSON.stringify(s))
  else localStore.remove(key(slot))
  emit()
}

function emit() {
  snapshot = undefined
  for (const l of [...listeners]) l()
}

const b64 = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))

/** Whether this phone can check a face, fingerprint or code for a web app. */
export async function canLock(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
  } catch {
    return false
  }
}

export class LockError extends Error {}
/** The recovery file is locked with a passphrase (D40): ask for it, then try again. */
export class LockNeedsPassphrase extends LockError {}

/** Turns the lock on: the phone asks once now, to make the key. */
export async function turnOnLock(slot: string | undefined, name: string): Promise<void> {
  let cred: PublicKeyCredential | null
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: `${APP_NAME} lock` },
        user: { id: random(16), name: name || `This ${deviceWord()}`, displayName: name || `This ${deviceWord()}` },
        challenge: random(32),
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        attestation: "none",
        timeout: 120_000,
      },
    })) as PublicKeyCredential | null
  } catch (e) {
    throw new LockError(e instanceof DOMException && e.name === "NotAllowedError" ? "The phone didn’t confirm it was you. The lock is still off." : `This ${deviceWord()} couldn’t set up the lock.`)
  }
  const response = cred?.response as AuthenticatorAttestationResponse | undefined
  const spki = response?.getPublicKey?.()
  const alg = response?.getPublicKeyAlgorithm?.()
  if (!cred || !spki || (alg !== -7 && alg !== -257)) throw new LockError(`This ${deviceWord()}’s lock can’t be used by web apps.`)
  const k = await crypto.subtle.importKey("spki", spki, alg === -7 ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, true, ["verify"])
  const publicKey = await crypto.subtle.exportKey("jwk", k)
  write(slot, { credentialId: b64(cred.rawId), publicKey, alg, showCard: read(slot)?.showCard ?? true })
  locked = false
  emit()
}

export function turnOffLock(slot: string | undefined) {
  write(slot, null)
  locked = false
  emit()
}

/** Asks the phone to check it's you, and checks its answer here. */
export async function unlock(slot: string | undefined): Promise<void> {
  const s = read(slot)
  if (!s) {
    locked = false
    return emit()
  }
  const challenge = random(32)
  let cred: PublicKeyCredential | null
  try {
    cred = (await navigator.credentials.get({
      publicKey: { challenge, allowCredentials: [{ type: "public-key", id: unb64(s.credentialId) }], userVerification: "required", timeout: 120_000 },
    })) as PublicKeyCredential | null
  } catch (e) {
    throw new LockError(e instanceof DOMException && e.name === "NotAllowedError" ? "Not unlocked. Try again." : `This ${deviceWord()} couldn’t check it’s you.`)
  }
  const r = cred?.response as AuthenticatorAssertionResponse | undefined
  if (!cred || !r) throw new LockError("Not unlocked. Try again.")
  if (!(await verify(s, challenge, r))) throw new LockError(`That didn’t match this ${deviceWord()}’s lock.`)
  locked = false
  emit()
}

/** The checks a server would do, done here: the right challenge, the person verified, a valid signature. */
async function verify(s: Stored, challenge: Uint8Array, r: AuthenticatorAssertionResponse): Promise<boolean> {
  try {
    const client = JSON.parse(new TextDecoder().decode(r.clientDataJSON)) as { type?: string; challenge?: string }
    if (client.type !== "webauthn.get" || client.challenge !== b64(challenge)) return false
    const auth = new Uint8Array(r.authenticatorData)
    // Flags byte: bit 0 user present, bit 2 user verified.
    if ((auth[32]! & 0x05) !== 0x05) return false
    const hash = await crypto.subtle.digest("SHA-256", r.clientDataJSON)
    const signed = new Uint8Array(auth.length + 32)
    signed.set(auth)
    signed.set(new Uint8Array(hash), auth.length)
    const ec = s.alg === -7
    const k = await crypto.subtle.importKey("jwk", s.publicKey, ec ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"])
    const sig: Uint8Array<ArrayBuffer> = ec ? derToRaw(new Uint8Array(r.signature)) : new Uint8Array(r.signature)
    return await crypto.subtle.verify(ec ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" }, k, sig, signed)
  } catch {
    return false
  }
}

/** WebAuthn gives ECDSA signatures in DER; WebCrypto wants r and s, 32 bytes each. */
function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> {
  let i = 2
  const part = () => {
    if (der[i] !== 0x02) throw new Error("bad signature")
    const len = der[i + 1]!
    let v = der.slice(i + 2, i + 2 + len)
    i += 2 + len
    while (v.length > 32 && v[0] === 0) v = v.slice(1)
    const out = new Uint8Array(32)
    out.set(v.slice(-32), 32 - Math.min(32, v.length))
    return out
  }
  const r = part()
  const s = part()
  const raw = new Uint8Array(64)
  raw.set(r)
  raw.set(s, 32)
  return raw
}

/**
 * For when the phone's check no longer works (a new fingerprint, a reset
 * passkey): the recovery file holds this phone's key, so it proves it's you.
 * It unlocks and turns the lock off; nothing is restored or changed.
 */
export async function unlockWithRecoveryFile(slot: string | undefined, file: Blob, passphrase?: string): Promise<void> {
  // Loaded only here: they bring Automerge, which the app must not wait
  // for before it first draws.
  const [{ decodeRecoveryFile, PassphraseNeeded }, { WrongPassphrase, unlockFile }, { readSeed }] = await Promise.all([
    import("@hutbook/core"),
    import("../sync/fileLock.js"),
    import("./identity.js"),
  ])
  let seed: Uint8Array
  try {
    const raw = new Uint8Array(await file.arrayBuffer())
    seed = decodeRecoveryFile(passphrase ? await unlockFile(raw, passphrase) : raw).seed
  } catch (e) {
    // A locked file (D40): the screen asks for its passphrase and tries again.
    if (e instanceof PassphraseNeeded) throw new LockNeedsPassphrase(e.message)
    if (e instanceof WrongPassphrase) throw new LockError(e.message)
    throw new LockError("That isn’t a recovery file.")
  }
  const mine = await readSeed(slot)
  if (seed.length !== mine.length || seed.some((b, i) => b !== mine[i])) throw new LockError("That recovery file is from another phone.")
  turnOffLock(slot)
}

export function setShowCard(slot: string | undefined, on: boolean) {
  const s = read(slot)
  if (s) write(slot, { ...s, showCard: on })
}

/** Locks on open, and again after the app was hidden for a minute or more. */
export function startLock(slot: string | undefined) {
  if (started) return
  started = true
  locked = !!read(slot)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") hiddenAt = Date.now()
    else if (hiddenAt !== undefined && Date.now() - hiddenAt >= AWAY_MS && read(slot)) {
      locked = true
      emit()
    }
  })
  emit()
}

export type LockState = { on: boolean; locked: boolean; showCard: boolean }
let snapshot: LockState | undefined

export function useLock(slot: string | undefined): LockState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => {
      if (!snapshot) {
        const s = read(slot)
        snapshot = { on: !!s, locked: !!s && locked !== false, showCard: s?.showCard ?? true }
      }
      return snapshot
    },
  )
}
