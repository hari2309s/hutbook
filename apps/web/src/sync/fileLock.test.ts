import { decodeRecoveryFile, encodeRecoveryFile, encodeTripFile, PassphraseNeeded, readTripFile, recoveryFileLocked, TripFileError } from "@hutbook/core"
import { describe, expect, it } from "vitest"
import { lockFile, unlockFile, WrongPassphrase } from "./fileLock.js"

// Few rounds keep the tests quick; the app uses LOCK_ROUNDS.
const ROUNDS = 1000
const PASS = "correct horse battery"

const recovery = () =>
  encodeRecoveryFile(
    { seed: new Uint8Array(32).fill(7), documents: [{ id: "trip", bytes: new Uint8Array([1, 2, 3, 4]) }], sharedWith: { trip: ["peer"] } },
    { exportedAt: "2026-12-25T10:00:00.000Z", from: "Mira" },
  )

describe("locking a recovery file with a passphrase", () => {
  it("opens with the same passphrase and gives back everything", async () => {
    const plain = recovery()
    const locked = await lockFile(plain, PASS, ROUNDS)
    expect(recoveryFileLocked(locked)).toBe(true)
    const opened = decodeRecoveryFile(await unlockFile(locked, PASS))
    expect(opened.seed).toEqual(new Uint8Array(32).fill(7))
    expect(opened.documents).toEqual([{ id: "trip", bytes: new Uint8Array([1, 2, 3, 4]) }])
    expect(opened.sharedWith).toEqual({ trip: ["peer"] })
    expect(opened.from).toBe("Mira")
  })

  it("holds no readable key or trip once locked", async () => {
    const locked = await lockFile(recovery(), PASS, ROUNDS)
    const text = new TextDecoder().decode(locked)
    expect(text).not.toContain("0707070707")
    expect(text).not.toContain('"docs"')
  })

  it("asks for the passphrase instead of reading a locked file", async () => {
    const locked = await lockFile(recovery(), PASS, ROUNDS)
    expect(() => decodeRecoveryFile(locked)).toThrow(PassphraseNeeded)
  })

  it("refuses a wrong passphrase", async () => {
    const locked = await lockFile(recovery(), PASS, ROUNDS)
    await expect(unlockFile(locked, "correct horse battery!")).rejects.toThrow(WrongPassphrase)
  })

  it("accepts the same words typed in another Unicode form", async () => {
    const locked = await lockFile(recovery(), "Zürich and back again", ROUNDS)
    const decomposed = "Zürich and back again"
    expect(decodeRecoveryFile(await unlockFile(locked, decomposed)).from).toBe("Mira")
  })

  it("won't open if the header was changed", async () => {
    const locked = await lockFile(recovery(), PASS, ROUNDS)
    const { header, document } = readTripFile(locked)
    const changed = encodeTripFile({ ...header, from: "Someone else" }, document)
    await expect(unlockFile(changed, PASS)).rejects.toThrow(WrongPassphrase)
  })

  it("leaves a file that isn't locked as it is, so older files still restore", async () => {
    const plain = recovery()
    expect(recoveryFileLocked(plain)).toBe(false)
    expect(await unlockFile(plain, PASS)).toBe(plain)
    expect(decodeRecoveryFile(plain).from).toBe("Mira")
  })

  it("uses a new salt each time", async () => {
    const a = readTripFile(await lockFile(recovery(), PASS, ROUNDS)).header.lock
    const b = readTripFile(await lockFile(recovery(), PASS, ROUNDS)).header.lock
    expect(a?.salt).not.toBe(b?.salt)
    expect(a?.iv).not.toBe(b?.iv)
  })

  it("refuses a passphrase that is too short", async () => {
    await expect(lockFile(recovery(), "short", ROUNDS)).rejects.toThrow(RangeError)
  })

  it("refuses a file whose lock it can't read", async () => {
    const locked = await lockFile(recovery(), PASS, ROUNDS)
    const { header, document } = readTripFile(locked)
    const odd = encodeTripFile({ ...header, lock: { ...header.lock!, kdf: "something-new" as "PBKDF2-SHA-256" } }, document)
    expect(() => readTripFile(odd)).toThrow(TripFileError)
  })
})
