import { balances, bringBackPerson, isRemoved, removePerson, tripCurrency, type PlanDoc } from "@hutbook/core"
import { ALERT, BUTTON, BUTTON_SECONDARY, ERROR_TEXT, HINT, NOTICE, OUTLINE_BUTTON, ROW_NAME, ROW_SUB } from "../ui/classes.js"
import type { TripHandle } from "../sync/trips.js"
import { useMemo, useState } from "react"
import { Headline } from "../Headline.js"
import { inviteHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { planAt, planSteps } from "../sync/history.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { listWords, money, nameOf } from "./money.js"
import { deviceWord } from "../deviceWord.js"
import { rowWhen } from "./format.js"

// Design 19: who is on the trip, taking someone off, and leaving. Taking
// someone off stops phones that have the change from syncing the trip with
// them. It can't reach into their phone: their copy stays as it is. Leaving
// is taking yourself off; trips are never deleted, so your copy stays.

export function PeopleView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  return <People device={device} tripId={tripId} handle={opening.value} />
}

function People({ device, tripId, handle }: { device: Device; tripId: string; handle: TripHandle }) {
  const plan = useDoc<PlanDoc>(handle)
  const me = device.identity.deviceId
  const [asking, setAsking] = useState<string>()
  const [error, setError] = useState("")
  // People taken off on this screen just now, for the line saying so.
  const [takenOff, setTakenOff] = useState<string[]>([])

  // Who started the trip, and when each person last changed it.
  const { starter, lastBy } = useMemo(() => {
    const steps = planSteps(handle)
    const lastBy = new Map<string, number>()
    for (const s of steps) if (s.by) lastBy.set(s.by, Math.max(lastBy.get(s.by) ?? 0, s.time))
    // The first change made the trip; its first member is whoever started it.
    // Only the first change: if it names nobody, nobody is credited.
    const first = steps[0]
    const starter = first ? (first.by ?? Object.keys(planAt(handle, [first.hash]).members ?? {})[0]) : undefined
    return { starter, lastBy }
  }, [handle, plan])

  if (!plan) return null
  const everyone = Object.keys(plan.members).filter((p) => p !== me && plan.members[p]?.name)
  const on = everyone.filter((p) => !isRemoved(plan, p))
  const off = everyone.filter((p) => isRemoved(plan, p))
  const owed = balances(plan)
  const iLeft = isRemoved(plan, me)
  const tripName = plan.name || "this trip"

  const take = (person: string) =>
    changePlan(handle, removePerson(person, me, new Date().toISOString())).then(
      () => {
        setAsking(undefined)
        setTakenOff((t) => [...t.filter((p) => p !== person), person])
      },
      () => setError(`This ${deviceWord()} couldn’t store that. Nobody was taken off.`),
    )

  // Leaving is taking yourself off (design 19): the others stop syncing the
  // trip with you once they have the change, so it goes out at your next sync.
  const leave = (going: boolean) => {
    setError("")
    const at = new Date().toISOString()
    changePlan(handle, going ? removePerson(me, me, at) : bringBackPerson(me, at)).catch(() =>
      setError(`This ${deviceWord()} couldn’t store that. ${going ? "You’re still on the trip." : "You’re still off the trip."}`),
    )
  }
  const shownOff = takenOff.filter((p) => isRemoved(plan, p))

  return (
    <section className="people" aria-label="Your people">
      <Headline text="Your|people" />
      <ul className="list-none m-0 p-0">
        <li className="flex items-center justify-between gap-3 min-h-16 py-2 border-t border-line-soft">
          <span>
            <span className={ROW_NAME}>You</span>
            <span className={ROW_SUB}>{iLeft ? "Left this trip" : starter === me ? "Started this trip" : "Can edit"}</span>
          </span>
        </li>
        {on.map((p) => {
          const name = nameOf(plan, p, me)
          const last = lastBy.get(p)
          return (
            <li key={p} className="flex items-center justify-between gap-3 min-h-16 py-2 border-t border-line-soft">
              <span>
                <span className={ROW_NAME}>{name}</span>
                <span className={ROW_SUB}>
                  {starter === p ? "Started this trip. " : "Can edit. "}
                  {last ? `Last change ${rowWhen(last)}` : "No changes yet"}
                </span>
              </span>
              {/* Someone who left can't take others off: their changes no longer reach anyone. */}
              {!iLeft && (
                <button type="button" className={OUTLINE_BUTTON} aria-expanded={asking === p} onClick={() => setAsking(asking === p ? undefined : p)}>
                  Remove
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {on.length === 0 && <p className={HINT}>{off.length > 0 ? "Nobody else is on this trip now." : "Nobody else has opened this trip yet."}</p>}
      {shownOff.length > 0 && !asking && (
        <p className={NOTICE} role="status">
          {listWords(shownOff.map((p) => nameOf(plan, p, me)))} removed. The others see this when you next sync.
        </p>
      )}

      {asking && (
        <div className="people-ask mt-4 pt-4 px-[14px] pb-[14px] rounded bg-highlight" role="group" aria-label={`Remove ${nameOf(plan, asking, me)}`}>
          <h2 className="m-0 mb-[10px] text-20 font-normal">Remove {nameOf(plan, asking, me)} from this trip?</h2>
          <p>{nameOf(plan, asking, me)} stops getting new changes from phones that have this one.</p>
          <p>{nameOf(plan, asking, me)} keeps the copy already on their phone. Nobody can delete that from here.</p>
          <p>What {nameOf(plan, asking, me)} added stays in the trip.</p>
          {(owed.get(asking) ?? 0) < 0 && (
            <p>
              {nameOf(plan, asking, me)} still owes {money(-(owed.get(asking) ?? 0), tripCurrency(plan))}. That stays in Money.
            </p>
          )}
          {(owed.get(asking) ?? 0) > 0 && (
            <p>
              {nameOf(plan, asking, me)} is still owed {money(owed.get(asking) ?? 0, tripCurrency(plan))}. That stays in Money.
            </p>
          )}
          <div className="button-pair">
            <button type="button" className={`${BUTTON} danger`} onClick={() => void take(asking)}>
              Remove {nameOf(plan, asking, me)}
            </button>
            <button type="button" className={BUTTON_SECONDARY} onClick={() => setAsking(undefined)}>
              Keep {nameOf(plan, asking, me)}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}

      {off.length > 0 && (
        <>
          <h2 className="sync-heading people-off">Taken off</h2>
          <ul className="list-none m-0 p-0">
            {off.map((p) => (
              <li key={p} className="flex items-center justify-between gap-3 min-h-16 py-2 border-t border-line-soft">
                <span>
                  <span className={ROW_NAME}>{nameOf(plan, p, me)}</span>
                  <span className={ROW_SUB}>
                    {plan.removed![p]!.by === p ? "Left the trip" : `Taken off by ${nameOf(plan, plan.removed![p]!.by, me)}`}, {rowWhen(plan.removed![p]!.at)}
                  </span>
                </span>
                {!iLeft && (
                  <button type="button" className={OUTLINE_BUTTON} onClick={() => void changePlan(handle, bringBackPerson(p, new Date().toISOString())).catch(() => setError(`This ${deviceWord()} couldn’t store that.`))}>
                    Bring back
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {iLeft ? (
        <div className="mt-6 pt-[18px] border-t border-line-soft" role="group" aria-label="You left this trip">
          <h2 className="m-0 mb-[10px] text-24 font-light">You left this trip</h2>
          <p className="mt-0 mb-2">
            {on.length > 0 ? `${listWords(on.map((p) => nameOf(plan, p, me)))} ${on.length === 1 ? "sees" : "see"} this` : "The others see this"} when you next sync. After that, changes stop coming to you and going from you. Your copy stays on
            this {deviceWord()}.
          </p>
          <p className="mt-0 mb-2">To join again, someone on the trip brings you back on their People screen.</p>
          <button type="button" className={`${BUTTON_SECONDARY} mt-[10px]`} onClick={() => leave(false)}>
            Undo
          </button>
        </div>
      ) : (
        <>
          <a className={`${BUTTON_SECONDARY} mt-6`} href={inviteHref(tripId)}>
            Invite someone
          </a>
          {/* Leaving a trip nobody else has joined would change nothing for anyone. */}
          {everyone.length > 0 && (
            <>
              <p className={HINT}>If you leave, you stop getting changes. Your copy stays on this {deviceWord()}, and the others carry on without you.</p>
              <button type="button" className={`${BUTTON_SECONDARY} mt-[6px]`} onClick={() => leave(true)}>
                Leave {tripName}
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}

