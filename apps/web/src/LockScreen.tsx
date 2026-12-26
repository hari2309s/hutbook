import { APP_NAME } from "@hutbook/core"
import { ALERT, BUTTON, BUTTON_SECONDARY, FILE_PICK, STACK, TEXT_BUTTON_WIDE } from "./ui/classes.js"
import { motion } from "motion/react"
import { useState } from "react"
import { Headline } from "./Headline.js"
import { appear } from "./motion.js"
import { cardEmpty, useCard } from "./platform/card.js"
import { LockError, LockNeedsPassphrase, unlock, unlockWithRecoveryFile, useLock } from "./platform/lock.js"
import { AskPassphrase } from "./ui/Passphrase.js"
import { Card } from "./safety/CardView.js"
import type { Device } from "./sync/device.js"
import { deviceWord } from "./deviceWord.js"

// Shown instead of the app while it's locked (designs 02, 31, 32). The
// emergency card stays reachable when the person chose that.

export function LockScreen({ slot, device }: { slot: string | undefined; device?: Device }) {
  const lock = useLock(slot)
  const card = useCard(slot)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [showing, setShowing] = useState<"lock" | "card" | "stuck">("lock")
  // A recovery file locked with a passphrase (D40) waits here for it.
  const [lockedFile, setLockedFile] = useState<File>()

  const go = async (attempt: () => Promise<void>) => {
    setBusy(true)
    setError(undefined)
    try {
      await attempt()
    } catch (e) {
      setError(e instanceof LockError ? e.message : "Not unlocked. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const fromFile = (file: File, passphrase?: string) =>
    go(async () => {
      try {
        await unlockWithRecoveryFile(slot, file, passphrase)
      } catch (e) {
        if (e instanceof LockNeedsPassphrase) return setLockedFile(file)
        throw e
      }
    })

  if (showing === "card" && device && card) {
    return (
      <motion.section aria-label="Emergency card" className="card lock-card" {...appear}>
        <Headline text="Emergency|card" className="emergency-headline" />
        <Card device={device} card={card} />
        <div className={STACK}>
          <button type="button" className={BUTTON_SECONDARY} onClick={() => setShowing("lock")}>
            Back
          </button>
        </div>
      </motion.section>
    )
  }

  return (
    <motion.section aria-label="Locked" className="flex flex-col flex-1" {...appear}>
      <Headline text={`${APP_NAME}|is locked`} />
      {showing === "stuck" ? (
        <>
          <p className="text-16 leading-[1.4]">Open your recovery file. It holds this {deviceWord()}’s key, so it proves it’s you. The lock turns off, and nothing else changes.</p>
          <label className={`${FILE_PICK} mt-5`}>
            {busy ? "Checking…" : "My recovery file"}
            {/* No `accept` filter: iPhones grey out file types they don't know. */}
            <input type="file" aria-label="My recovery file" disabled={busy} onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void fromFile(f)
              }} />
          </label>
          {lockedFile && (
            <>
              <p className="mt-5 text-16 leading-[1.4]">This file is locked. Type the passphrase you chose when you saved it.</p>
              <AskPassphrase busy={busy} cta="Unlock" onOpen={(p) => void fromFile(lockedFile, p)} />
            </>
          )}
          <p className="mt-3 text-muted text-14 leading-[1.4]">With no recovery file, the trips on this {deviceWord()} can’t be opened here. Anything shared still lives on the other phones.</p>
        </>
      ) : (
        <p className="text-16 leading-[1.4]">Your trips are on this {deviceWord()}. The lock keeps others out of the app; it doesn’t encrypt what’s stored.</p>
      )}
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
      <div className="grid gap-2 mt-auto pt-7">
        {showing === "lock" && (
          <button type="button" className={BUTTON} disabled={busy} onClick={() => void go(() => unlock(slot))}>
            {busy ? `Waiting for your ${deviceWord()}…` : "Unlock"}
          </button>
        )}
        {lock.showCard && device && !cardEmpty(card) && (
          <button type="button" className={`${BUTTON_SECONDARY} lock-emergency`} onClick={() => setShowing("card")}>
            Emergency card
          </button>
        )}
        <button type="button" className={TEXT_BUTTON_WIDE} onClick={() => (setError(undefined), setShowing(showing === "stuck" ? "lock" : "stuck"))}>
          {showing === "stuck" ? "Back" : "Can’t unlock?"}
        </button>
      </div>
    </motion.section>
  )
}
