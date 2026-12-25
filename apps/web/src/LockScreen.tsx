import { APP_NAME } from "@hutbook/core"
import { motion } from "motion/react"
import { useState } from "react"
import { Headline } from "./Headline.js"
import { appear } from "./motion.js"
import { cardEmpty, useCard } from "./platform/card.js"
import { LockError, unlock, unlockWithRecoveryFile, useLock } from "./platform/lock.js"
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

  if (showing === "card" && device && card) {
    return (
      <motion.section aria-label="Emergency card" className="card lock-card" {...appear}>
        <Headline text="Emergency|card" className="emergency-headline" />
        <Card device={device} card={card} />
        <div className="stack">
          <button type="button" className="button secondary" onClick={() => setShowing("lock")}>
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
          <label className="file-pick mt-5">
            {busy ? "Checking…" : "My recovery file"}
            {/* No `accept` filter: iPhones grey out file types they don't know. */}
            <input type="file" aria-label="My recovery file" disabled={busy} onChange={(e) => e.target.files?.[0] && void go(() => unlockWithRecoveryFile(slot, e.target.files![0]!))} />
          </label>
          <p className="lock-note text-muted text-14 leading-[1.4]">With no recovery file, the trips on this {deviceWord()} can’t be opened here. Anything shared still lives on the other phones.</p>
        </>
      ) : (
        <p className="text-16 leading-[1.4]">Your trips are on this {deviceWord()}. The lock keeps others out of the app; it doesn’t encrypt what’s stored.</p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="grid gap-2 mt-auto pt-7">
        {showing === "lock" && (
          <button type="button" className="button" disabled={busy} onClick={() => void go(() => unlock(slot))}>
            {busy ? `Waiting for your ${deviceWord()}…` : "Unlock"}
          </button>
        )}
        {lock.showCard && device && !cardEmpty(card) && (
          <button type="button" className="button secondary lock-emergency" onClick={() => setShowing("card")}>
            Emergency card
          </button>
        )}
        <button type="button" className="text-button wide" onClick={() => (setError(undefined), setShowing(showing === "stuck" ? "lock" : "stuck"))}>
          {showing === "stuck" ? "Back" : "Can’t unlock?"}
        </button>
      </div>
    </motion.section>
  )
}
