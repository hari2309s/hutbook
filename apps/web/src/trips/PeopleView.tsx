import { balances, bringBackPerson, isRemoved, removePerson, type PlanDoc } from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { useMemo, useState } from "react"
import { Headline } from "../Headline.js"
import { inviteHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { planAt, planSteps } from "../sync/history.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { money, nameOf } from "./money.js"
import { deviceWord } from "../deviceWord.js"

// Design 19: who is on the trip, and taking someone off. Taking someone off
// stops phones that have the change from syncing the trip with them. It
// can't reach into their phone: their copy stays as it is.

export function PeopleView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  return <People device={device} tripId={tripId} handle={opening.value} />
}

function People({ device, tripId, handle }: { device: Device; tripId: string; handle: DocHandle<PlanDoc, any> }) {
  const plan = useDoc<PlanDoc>(handle)
  const me = device.identity.deviceId
  const [asking, setAsking] = useState<string>()
  const [error, setError] = useState("")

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

  const take = (person: string) =>
    changePlan(handle, removePerson(person, me, new Date().toISOString())).then(
      () => setAsking(undefined),
      () => setError(`This ${deviceWord()} couldn’t store that. Nobody was taken off.`),
    )

  return (
    <section className="people" aria-label="Your people">
      <Headline text="Your|people" />
      <ul className="people-list">
        <li>
          <span>
            <span className="row-name">You</span>
            <span className="row-sub">{starter === me ? "Started this trip" : "Can edit"}</span>
          </span>
        </li>
        {on.map((p) => {
          const name = nameOf(plan, p, me)
          const last = lastBy.get(p)
          return (
            <li key={p}>
              <span>
                <span className="row-name">{name}</span>
                <span className="row-sub">
                  {starter === p ? "Started this trip. " : "Can edit. "}
                  {last ? `Last change ${when(last)}` : "No changes yet"}
                </span>
              </span>
              <button type="button" className="outline-button" aria-expanded={asking === p} onClick={() => setAsking(asking === p ? undefined : p)}>
                Remove
              </button>
            </li>
          )
        })}
      </ul>
      {on.length === 0 && <p className="hint">Nobody else has opened this trip yet.</p>}

      {asking && (
        <div className="people-ask" role="group" aria-label={`Remove ${nameOf(plan, asking, me)}`}>
          <h2 className="people-ask-title">Remove {nameOf(plan, asking, me)} from this trip?</h2>
          <p>{nameOf(plan, asking, me)} stops getting new changes from phones that have this one.</p>
          <p>{nameOf(plan, asking, me)} keeps the copy already on their phone. Nobody can delete that from here.</p>
          <p>What {nameOf(plan, asking, me)} added stays in the trip.</p>
          {(owed.get(asking) ?? 0) < 0 && (
            <p>
              {nameOf(plan, asking, me)} still owes {money(-(owed.get(asking) ?? 0))}. That stays in Money.
            </p>
          )}
          {(owed.get(asking) ?? 0) > 0 && (
            <p>
              {nameOf(plan, asking, me)} is still owed {money(owed.get(asking) ?? 0)}. That stays in Money.
            </p>
          )}
          <div className="button-pair">
            <button type="button" className="button danger" onClick={() => void take(asking)}>
              Remove {nameOf(plan, asking, me)}
            </button>
            <button type="button" className="button secondary" onClick={() => setAsking(undefined)}>
              Keep {nameOf(plan, asking, me)}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      {off.length > 0 && (
        <>
          <h2 className="sync-heading people-off">Taken off</h2>
          <ul className="people-list">
            {off.map((p) => (
              <li key={p}>
                <span>
                  <span className="row-name">{nameOf(plan, p, me)}</span>
                  <span className="row-sub">Taken off by {nameOf(plan, plan.removed![p]!.by, me)}, {when(Date.parse(plan.removed![p]!.at))}</span>
                </span>
                <button type="button" className="outline-button" onClick={() => void changePlan(handle, bringBackPerson(p, new Date().toISOString())).catch(() => setError(`This ${deviceWord()} couldn’t store that.`))}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <a className="button secondary people-invite" href={inviteHref(tripId)}>
        Invite someone
      </a>
    </section>
  )
}

function when(ms: number) {
  const d = new Date(ms)
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
  return new Date().toDateString() === d.toDateString() ? `today ${time}` : `${d.getDate()}/${d.getMonth() + 1} ${time}`
}
