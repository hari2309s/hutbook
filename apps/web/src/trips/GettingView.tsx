import { itemFiles, type PlanDoc } from "@hutbook/core"
import { ALERT, BUTTON, BUTTON_SECONDARY, HINT, ROW_NAME, ROW_SUB, TEXT_BUTTON_UNDERLINED } from "../ui/classes.js"
import type { TripHandle } from "../sync/trips.js"
import { motion } from "motion/react"
import { useEffect, useState } from "react"
import { coverage, useSavedAreas } from "../maps/areas.js"
import { isActive } from "../maps/jobs/machine.js"
import { useMapJob } from "../maps/jobs/state.js"
import { appear } from "../motion.js"
import { goTo, saveMapHref, tripHref } from "../nav.js"
import { useNetwork } from "../platform/network.js"
import { stopArrivals, useArrivals } from "../sync/arrivals.js"
import { closeLinks, useAttempts } from "../sync/attempts.js"
import { saveNow, type Device } from "../sync/device.js"
import { usePeerName } from "../sync/peerStatus.js"
import { openPlan, planReadable, UNREADABLE_TRIP, useDoc } from "../sync/trips.js"
import { trackSave } from "../sync/saving.js"
import { formatRange } from "./format.js"
import { tripPoints } from "./points.js"
import { deviceWord } from "../deviceWord.js"

// Design 06: a trip arriving from another phone, step by step. Only what this
// phone can see is shown (rule 2):
// - the plan, with its dates, notes and bookings, comes over the link;
// - ticket files stay on the phone that added them, and the screen says so;
// - the map never comes from the other phone: it is saved from the internet;
// - the final check writes everything to storage, then checks it from there.
// Driven by the link's own events, never a timer (rule 6).

type Step = "done" | "part" | "waiting"

export function GettingView({ device, tripId }: { device: Device; tripId: string }) {
  const arrivals = useArrivals()
  const attempts = useAttempts()
  const connected = attempts.at(-1)?.status === "connected"
  const peerName = usePeerName()
  /** "Clara’s phone", or "the other phone" before its name is known. */
  const theirs = peerName ? `${peerName}’s phone` : "the other phone"
  const handle = useArrivingPlan(device, tripId, arrivals?.count ?? 0, connected)
  const arrived = useDoc<PlanDoc>(handle)
  // What arrived is kept as it is, but not shown if the app can't read it.
  const unreadable = !!arrived && !planReadable(arrived)
  const plan = unreadable ? undefined : arrived
  const areas = useSavedAreas(device)
  const download = useMapJob(device.slot, `trip-${tripId}`)
  const net = useNetwork()
  const [stopping, setStopping] = useState(false)
  const [notKept, setNotKept] = useState(false)
  const checked = useFinalCheck(device, !!plan)

  const here = !!plan
  const files = plan ? Object.values(plan.items).flatMap((i) => (i.archived ? [] : itemFiles(i).filter((f) => !f.archived))) : []
  const points = plan ? tripPoints(plan) : []
  const mapped = points.length > 0 && coverage(areas, points).covered === points.length
  // Saving now, or about to: the download manager has it in hand.
  const saving = !!download && (download.state === "queued" || isActive(download.state))

  const map: { step: Step; sub: string } = !here
    ? { step: "waiting", sub: "After the plan" }
    : points.length === 0
      ? { step: "done", sub: "No places yet, so no map to save" }
      : mapped
        ? { step: "done", sub: `Saved on this ${deviceWord()}` }
        : saving
          ? { step: "part", sub: `${download.progress?.done ?? 0} of ${download.progress?.total ?? 0} parts, from the internet` }
          : { step: "waiting", sub: net.state === "online" ? `Not from ${theirs}: it comes from the internet` : "Needs internet once, not from the other phone" }

  const steps: { name: string; step: Step; sub: string }[] = [
    {
      name: "Plan and dates",
      step: here ? "done" : "waiting",
      sub: here ? (plan.dates ? `Ready to read, ${formatRange(plan.dates)}` : "Ready to read") : unreadable ? UNREADABLE_TRIP : connected ? "On its way" : "Comes next time you sync",
    },
    {
      name: "Notes and bookings",
      step: here ? "done" : "waiting",
      sub: here ? (files.length ? `Ready to read. ${files.length === 1 ? "1 ticket file stays" : `${files.length} ticket files stay`} on ${theirs}.` : "Ready to read") : "With the plan",
    },
    { name: "Offline map", step: map.step, sub: map.sub },
    {
      name: "Final check",
      step: checked === "done" && map.step === "done" ? "done" : "waiting",
      sub:
        checked === "failed"
          ? `This ${deviceWord()} couldn’t store the trip. Keep both phones open and try again.`
          : map.step === "done"
            ? `Checked from this ${deviceWord()}’s storage only`
            : `After the map, from this ${deviceWord()}’s storage only`,
    },
  ]
  const done = steps.filter((s) => s.step === "done").length + steps.filter((s) => s.step === "part").length * 0.5

  const name = plan?.name || "The trip"
  const stop = async () => {
    setStopping(true)
    setNotKept(false)
    // What arrived is written to storage first, then the link closes.
    let kept = true
    try {
      await trackSave(saveNow(device))
    } catch {
      kept = false
    }
    closeLinks()
    stopArrivals()
    setStopping(false)
    // If it wasn't all stored, say so here rather than moving on.
    if (kept) goTo("sync")
    else setNotKept(true)
  }

  return (
    <motion.section aria-label="Getting your trip" className="flex flex-col pb-6" {...appear}>
      <p className="mb-[22px] text-17 leading-[1.4]">
        {notKept
          ? `${name}. The link to ${theirs} is closed.`
          : connected
            ? `${name}, directly from ${theirs}. Both phones need to stay open until this finishes.`
            : `${name}. The link to ${theirs} isn’t open. What arrived is kept, and the rest comes next time you sync.`}
      </p>
      {notKept && (
        <p className={ALERT} role="alert">
          This {deviceWord()} couldn’t store all of what arrived. Close the app, open it again and sync once more.
        </p>
      )}
      <div className="h-[14px] mb-[18px] border border-line rounded overflow-hidden bg-page" role="progressbar" aria-label="Steps done" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}>
        <span className="block h-full bg-action motion-safe:[transition:width_0.6s_cubic-bezier(0.3,0.7,0.2,1)]" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ul className="list-none mt-0 mb-4 p-0 border-b border-line-soft">
        {steps.map((s) => (
          <li key={s.name} className="grid grid-cols-[minmax(0,1fr)_26px] gap-3 items-center min-h-[68px] pt-[calc(10px+var(--nudge))] pb-[10px] border-t border-line-soft">
            <span>
              <span className={`${ROW_NAME} text-19`}>{s.name}</span>
              <span className={ROW_SUB}>{s.sub}</span>
            </span>
            <StepIcon step={s.step} />
          </li>
        ))}
      </ul>
      {!notKept && <p className={HINT}>You can stop at any point. What has arrived is kept, and the rest continues next time.</p>}
      {here && !mapped && points.length > 0 && !saving && net.state === "online" && (
        <a className={`${TEXT_BUTTON_UNDERLINED} self-start mb-2`} href={saveMapHref(tripId)}>
          Save the map for this trip
        </a>
      )}
      <div className="grid gap-3 mt-6">
        {here ? (
          <a className={BUTTON} href={tripHref(tripId)}>
            Open the trip now
          </a>
        ) : (
          <button type="button" className={BUTTON} disabled>
            Open the trip now
          </button>
        )}
        {connected && (
          <button type="button" className={BUTTON_SECONDARY} disabled={stopping} onClick={() => void stop()}>
            Stop for now
          </button>
        )}
      </div>
    </motion.section>
  )
}

/**
 * The trip's plan, once it is on this phone. A trip still on its way can't
 * be opened yet; it is tried again as changes arrive over the link.
 */
function useArrivingPlan(device: Device, id: string, arrived: number, connected: boolean): TripHandle | undefined {
  const [handle, setHandle] = useState<TripHandle>()
  useEffect(() => {
    if (handle) return
    let stale = false
    openPlan(device, id).then(
      (h) => !stale && setHandle(h),
      () => undefined,
    )
    return () => {
      stale = true
    }
  }, [device, id, arrived, connected, handle])
  return handle
}

/** Writes what arrived to this phone's storage: the check that it is really kept. */
function useFinalCheck(device: Device, here: boolean): "waiting" | "done" | "failed" {
  const [state, setState] = useState<"waiting" | "done" | "failed">("waiting")
  useEffect(() => {
    if (!here) return
    let stale = false
    saveNow(device).then(
      () => !stale && setState("done"),
      () => !stale && setState("failed"),
    )
    return () => {
      stale = true
    }
  }, [device, here])
  return state
}

/** Done: a ticked square. Part: half filled. Waiting: a dashed square. */
function StepIcon({ step }: { step: Step }) {
  const label = step === "done" ? "Done" : step === "part" ? "Under way" : "Not yet"
  return (
    <svg role="img" aria-label={label} width="26" height="26" viewBox="0 0 26 26">
      {step === "done" && (
        <>
          <rect x="1" y="1" width="24" height="24" rx="3" className="fill-action" />
          <path d="M7.5 13.5l3.5 3.5 7-8" fill="none" className="stroke-on-action" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {step === "part" && (
        <>
          <rect x="1.75" y="1.75" width="22.5" height="22.5" rx="3" fill="none" className="stroke-line" strokeWidth="1.5" />
          <path d="M1.75 13H24.25V21.25A3 3 0 0 1 21.25 24.25H4.75A3 3 0 0 1 1.75 21.25Z" className="fill-action" />
        </>
      )}
      {step === "waiting" && <rect x="1.75" y="1.75" width="22.5" height="22.5" rx="3" fill="none" className="stroke-line" strokeWidth="1.5" strokeDasharray="3 3" />}
    </svg>
  )
}
