import { words } from "../errorWords.js"
import type { PlanDoc } from "@hutbook/core"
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
  plan: "They keep their own copy. Their changes reach you when they send a trip file back.",
  look: "Anyone with this page can read it, so share it with care. It shows the trip as it is now. Send a new one after changes.",
}

export function InviteView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  if (!plan) return null
  return <Invite device={device} tripId={tripId} plan={plan} />
}

function Invite({ device, tripId, plan }: { device: Device; tripId: string; plan: PlanDoc }) {
  const me = device.identity.deviceId
  const [mode, setMode] = useState<Mode>("plan")
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const others = Object.entries(plan.members)
    .filter(([id, m]) => id !== me && m.name)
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
      <p className="invite-ask" id="invite-ask">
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

      <div className="invite-before">
        <h3 className="invite-heading">Before you send it</h3>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={mode} className="invite-warn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {WARN[mode]}
          </motion.p>
        </AnimatePresence>
      </div>

      <h3 className="invite-heading">In the trip now</h3>
      <ul className="invite-people">
        <motion.li {...stagger(0)}>
          <span className="invite-person">You</span>
          <span className="invite-role">Plans</span>
        </motion.li>
        {others.map((name, n) => (
          <motion.li key={`${name}-${n}`} {...stagger(n + 1)}>
            <span className="invite-person">{name}</span>
            <span className="invite-role">Plans with you</span>
          </motion.li>
        ))}
      </ul>
      {others.length === 0 && <p className="invite-hint">Nobody else has opened this trip yet.</p>}

      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="stack">
        <button type="button" className="button" disabled={busy} onClick={() => void send()}>
          {mode === "plan" ? "Send the trip file" : "Send a page to look at"}
        </button>
      </div>
      <p className="invite-hint">
        {mode === "plan"
          ? "Next to each other? Share it with AirDrop or Nearby Share. They open it in the app, and the trip is theirs to plan too."
          : "It opens in any browser, with no app. Changes you make later aren’t in it."}
      </p>
    </motion.section>
  )
}
