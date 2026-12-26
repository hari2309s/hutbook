import { words } from "../errorWords.js"
import { ALERT, BUTTON, NOTICE, STACK } from "../ui/classes.js"
import { isRemoved, type PlanDoc } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, stagger } from "../motion.js"
import type { Device } from "../sync/device.js"
import { makeLookPage } from "../sync/exportPage.js"
import { makePlanFile } from "../sync/planFile.js"
import { sendFile } from "../sync/tripFile.js"
import { useDoc, usePlan } from "../sync/trips.js"

// Design 09: invite someone, with no server (D30). "Plan with us" sends the
// trip file: they open it in the app and have their own copy. "Just look"
// sends a page file with the days and places only. Nothing claims the file
// arrived: the share sheet can't tell us.

type Mode = "plan" | "look"

const CHOICES: { mode: Mode; name: string; sub: string }[] = [
  { mode: "plan", name: "Plan with us", sub: "Can change the plan. Gets their own copy of the trip in the app." },
  { mode: "look", name: "Just look", sub: "Sees the days and places. No notes, no money." },
]

const WARN: Record<Mode, string> = {
  plan: "They keep their own copy. If you remove them later, new changes stop, but they still have what they already received.",
  look: "Anyone with this page can read it, so share it with care. It shows the trip as it is now. Send a new one after changes.",
}

export function InviteView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan) return null
  return <Invite device={device} tripId={tripId} plan={plan} />
}

function Invite({ device, tripId, plan }: { device: Device; tripId: string; plan: PlanDoc }) {
  const me = device.identity.deviceId
  const [mode, setMode] = useState<Mode>("plan")
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  // People taken off, or who left, aren't in the trip now (design 19).
  const others = Object.entries(plan.members)
    .filter(([id, m]) => id !== me && m.name && !isRemoved(plan, id))
    .map(([, m]) => m.name)

  const send = async () => {
    setMessage(undefined)
    setError(undefined)
    setBusy(true)
    try {
      const file = mode === "plan" ? await makePlanFile(device, tripId) : makeLookPage(plan)
      const result = await sendFile(file)
      setMessage(
        result === "shared"
          ? "Passed on. Check with them that it arrived."
          : result === "downloading"
            ? `Saving ${file.name}. Send it to them from your files.`
            : "Not sent.",
      )
    } catch (e) {
      setError(`Nothing made: ${words(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <motion.section aria-label="Invite someone" className="invite" {...appear}>
      <p className="mt-1 mb-3.5 text-15 leading-[1.35]" id="invite-ask">
        {plan.name || "This trip"}. What can they do?
      </p>
      <div role="group" aria-labelledby="invite-ask">
        {CHOICES.map((c) => (
          <button
            key={c.mode}
            type="button"
            className="choice"
            aria-pressed={mode === c.mode}
            onClick={() => {
              setMode(c.mode)
              setMessage(undefined)
              setError(undefined)
            }}
          >
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
              <circle className="choice-ring" cx="12" cy="12" r="10" />
              <circle className="choice-dot" cx="12" cy="12" r="5.5" />
            </svg>
            <span>
              <span className="choice-name">{c.name}</span>
              <span className="choice-sub">{c.sub}</span>
            </span>
          </button>
        ))}
      </div>

      {/* "Before you send it": a highlighted box (design 20). */}
      <div className="mt-1 -mx-2 mb-0 pt-3 px-2 pb-[10px] rounded bg-highlight">
        <h3 className="mt-0 mb-[6px] text-ink text-17 font-normal leading-page">Before you send it</h3>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={mode} className="text-ink text-15 leading-[1.35]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {WARN[mode]}
          </motion.p>
        </AnimatePresence>
      </div>

      <h3 className="mt-[18px] mb-[6px] text-ink text-17 font-normal leading-page">In the trip now</h3>
      <ul className="mt-1 mb-0 p-0 list-none">
        <motion.li className="flex justify-between gap-3 pt-3 pb-[10px] border-t border-line-soft text-ink text-17" {...stagger(0)}>
          <span className="font-normal wrap-anywhere">You</span>
          <span className="text-muted">Plans</span>
        </motion.li>
        {others.map((name, n) => (
          <motion.li key={`${name}-${n}`} className="flex justify-between gap-3 pt-3 pb-[10px] border-t border-line-soft text-ink text-17" {...stagger(n + 1)}>
            <span className="font-normal wrap-anywhere">{name}</span>
            <span className="text-muted">Plans with you</span>
          </motion.li>
        ))}
      </ul>
      {others.length === 0 && <p className="mt-3 text-muted text-15 leading-page">Nobody else has opened this trip yet.</p>}

      {message && (
        <p className={NOTICE} role="status">
          {message}
        </p>
      )}
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
      <div className={STACK}>
        <button type="button" className={BUTTON} disabled={busy} onClick={() => void send()}>
          {mode === "plan" ? "Send the trip file" : "Send a page to look at"}
        </button>
      </div>
      <p className="mt-3 text-muted text-15 leading-page">
        {mode === "plan"
          ? "Next to each other? Share it with AirDrop or Nearby Share. They open it in the app, and the trip is theirs to plan too."
          : "It opens in any browser, with no app. Changes you make later aren’t in it."}
      </p>
    </motion.section>
  )
}
