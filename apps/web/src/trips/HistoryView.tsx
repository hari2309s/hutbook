import { words } from "../errorWords.js"
import { ALERT, BUTTON, EMPTY, HINT, LEAD, NOTICE, PLAIN_LIST, STACK, SUBTITLE, TEXT_BUTTON_LINK, TITLE_LARGE } from "../ui/classes.js"
import { bookedStays, itemsOn, totalSpent, tripCurrency, tripDays, undoStep, type PlanDoc } from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useMemo, useState } from "react"
import { appear, stagger } from "../motion.js"
import { clashHref, historyHref, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { headsAt, planAt, planSteps, stepDiffs, type Step } from "../sync/history.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { clockTime, formatDay, formatRange, planClock } from "./format.js"
import { describe } from "./historyWords.js"
import { money, nameOf } from "./money.js"

// Design 29: what changed, newest first, and who changed it. Undoing adds a
// new change; the old one stays in the list. "Look back further" shows the
// whole trip as it was, without changing anything.

const SHOWN = 40

/** Settle, Undo and Redo: small outlined buttons beside a change. */
const SMALL = "flex items-center justify-center min-w-touch h-touch pt-nudge px-2.5 pb-0 border border-line rounded bg-page text-ink text-15 font-normal no-underline"

/** A quiet line under the list. */
const LIST_HINT = "mt-3.5 text-muted text-15 leading-page"
export type LookBack = "yesterday" | "week" | "start"

export function HistoryView({ device, tripId, when }: { device: Device; tripId: string; when?: LookBack }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  return when ? (
    <AsItWas device={device} tripId={tripId} plan={plan} handle={opening.value} when={when} />
  ) : (
    <History device={device} tripId={tripId} plan={plan} handle={opening.value} />
  )
}

type Row = { step: Step; who: string; words: string[]; undo?: () => void; redo?: () => void; undoneBy?: string; settle?: string }

function History({ device, tripId, plan, handle }: { device: Device; tripId: string; plan: PlanDoc; handle: TripHandle }) {
  const me = device.identity.deviceId
  const [error, setError] = useState<string>()
  const [more, setMore] = useState(false)
  // The plan object changes with every change, so this reruns when it should.
  const steps = useMemo(() => planSteps(handle), [handle, plan])
  const first = steps[0]?.hash

  const rows = useMemo(() => {
    const person = (id: string) => nameOf(plan, id, me)
    // An undo counts unless it was itself undone (that's a redo).
    const undoers = new Map<string, Step[]>()
    for (const s of steps) if (s.undo) undoers.set(s.undo, [...(undoers.get(s.undo) ?? []), s])
    const memo = new Map<string, Step | null>()
    const undoneBy = (hash: string): Step | undefined => {
      if (memo.has(hash)) return memo.get(hash) ?? undefined
      memo.set(hash, null)
      const u = (undoers.get(hash) ?? []).filter((x) => !undoneBy(x.hash)).sort((a, b) => b.time - a.time)[0]
      memo.set(hash, u ?? null)
      return u
    }
    // Each change is worked out once and kept (sync/history.ts), and only as
    // far back as the rows shown: a long trip has a thousand changes or more.
    const diffOf = stepDiffs(handle)
    const run = (s: Step, note: string) => () => {
      const { before, after } = diffOf(s)
      const result = undoStep(before, after, plan, { person: me, at: new Date().toISOString(), newId: () => crypto.randomUUID() })
      if (!result.ok) return setError(result.why === "changed-since" ? "Not undone: it has been changed again since." : "That can’t be undone.")
      setError(undefined)
      changePlan(handle, result.change, { undo: s.hash }).catch((e) => setError(`${note}: ${words(e)}`))
    }

    const out: Row[] = []
    // One more than shown, to know whether there are older ones.
    const enough = more ? Infinity : SHOWN + 1
    // Newest first. Changes in the same second keep the order they were made in.
    const order = new Map(steps.map((x, n) => [x.hash, n]))
    for (const s of steps.filter((x) => !x.undo).sort((a, b) => b.time - a.time || order.get(b.hash)! - order.get(a.hash)!)) {
      if (out.length >= enough) break
      const { before, after } = diffOf(s)
      const words = describe(before, after, person)
      if (words.length === 0) continue
      const who = s.by ? nameOf(plan, s.by, me) : s.hash === first ? nameOf(plan, Object.keys(after.members ?? {})[0] ?? "", me) : "Someone"
      const row: Row = { step: s, who, words }
      const u = undoneBy(s.hash)
      if (u) {
        row.undoneBy = u.by ? nameOf(plan, u.by, me).replace(/^You$/, "you") : "someone"
        const undo = diffOf(u)
        if (undoStep(undo.before, undo.after, plan, { person: me, at: "", newId: () => "" }).ok) row.redo = run(u, "Not redone")
      } else if (s.hash !== first && undoStep(before, after, plan, { person: me, at: "", newId: () => "" }).ok) {
        row.undo = run(s, "Not undone")
      }
      // A booking that now clashes with another: settle it on design 10.
      for (const [id, a] of Object.entries(after.items ?? {})) {
        const b = before.items?.[id]
        if (!Object.values(a.claims).includes("booked") || (b && Object.values(b.claims).includes("booked"))) continue
        const day = plan.items[id]?.slot.day ?? null
        if (bookedStays(plan, day).length >= 2) row.settle = clashHref(tripId, day ?? "none")
      }
      out.push(row)
    }
    return out
  }, [steps, plan, handle, me, first, tripId, more])

  const shown = more ? rows : rows.slice(0, SHOWN)
  const groups: { label: string; rows: Row[] }[] = []
  for (const r of shown) {
    const label = dayLabel(r.step.time)
    const g = groups.at(-1)
    if (g && g.label === label) g.rows.push(r)
    else groups.push({ label, rows: [r] })
  }
  const now = Date.now()
  const can = { yesterday: !!headsAt(steps, now - DAY), week: !!headsAt(steps, now - 7 * DAY), start: steps.length > 0 }
  // The choices that can't be picked yet, named on screen with the reason.
  const notYet = (
    [
      ["yesterday", "Yesterday"],
      ["week", "Last week"],
      ["start", "The start"],
    ] as const
  )
    .filter(([w]) => !can[w])
    .map(([, label]) => label)
  const notYetId = `history-not-yet-${tripId}`

  return (
    <motion.section aria-label="What changed" className="history" {...appear}>
      {groups.length === 0 && <p className={EMPTY}>Nothing has changed yet.</p>}
      {groups.map((g, gn) => (
        <div key={g.label}>
          <h2 className={`${gn > 0 ? "mt-6" : "mt-0"} mb-0 text-ink text-20 font-normal leading-page`}>{g.label}</h2>
          <ul className="mt-[7px] mb-0 p-0 list-none">
            {g.rows.map((r, n) => (
              <motion.li key={r.step.hash} className="grid grid-cols-[minmax(70px,max-content)_minmax(0,1fr)_auto] gap-x-3 items-center min-h-[70px] border-t border-line-soft text-ink leading-page" {...stagger(n)}>
                <span className="self-start pt-4.5 whitespace-nowrap font-serif text-26 font-light tracking-[-0.02em] leading-none text-figure">{clockTime(new Date(r.step.time))}</span>
                <span>
                  <span className="block text-muted text-15">
                    {r.who}
                    {r.undoneBy && <strong className="font-normal">, undone by {r.undoneBy}</strong>}
                  </span>
                  <span className="block text-17 font-normal">
                    {r.words[0]}
                    {r.words.length > 1 ? `, and ${r.words.length - 1} more` : ""}
                  </span>
                </span>
                {r.settle ? (
                  <a className={SMALL} href={r.settle}>
                    Settle
                  </a>
                ) : r.redo ? (
                  <button type="button" className={`${SMALL} cursor-pointer`} onClick={r.redo}>
                    Redo
                  </button>
                ) : r.undo ? (
                  <button type="button" className={`${SMALL} cursor-pointer`} onClick={r.undo}>
                    Undo
                  </button>
                ) : (
                  <span />
                )}
              </motion.li>
            ))}
          </ul>
        </div>
      ))}
      {!more && rows.length > SHOWN && (
        <button type="button" className={TEXT_BUTTON_LINK} onClick={() => setMore(true)}>
          Show older changes
        </button>
      )}

      <AnimatePresence>
        {error && (
          <motion.p key="error" className={ALERT} role="alert" {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <h2 className="mt-6 mb-0 text-ink text-18 font-normal leading-page">Look back further</h2>
      <p className="mt-[7px] text-ink text-16 leading-page">See the whole trip as it was, without changing anything.</p>
      <div className="grid grid-cols-3 gap-2 mt-4">
        {(
          [
            ["yesterday", "Yesterday"],
            ["week", "Last week"],
            ["start", "The start"],
          ] as const
        ).map(([w, label]) =>
          can[w] ? (
            <a key={w} className="flex items-center justify-center h-12 pt-nudge border border-unpicked rounded bg-light text-ink text-16 font-normal no-underline" href={historyHref(tripId, w)}>
              {label}
            </a>
          ) : (
            // Can't be chosen: a dashed edge and quieter text, still easy to read.
            <span key={w} className="flex items-center justify-center h-12 pt-nudge border border-dashed border-unpicked rounded bg-light text-muted text-16 font-normal" aria-disabled="true" aria-describedby={notYetId}>
              {label}
            </span>
          ),
        )}
      </div>
      {/* Why some can't be chosen, on screen: a tooltip never shows on a touch screen. */}
      {notYet.length > 0 && (
        <p className={LIST_HINT} id={notYetId}>
          {notYet.join(" and ")}: the trip didn’t exist yet.
        </p>
      )}
      <p className={LIST_HINT}>Undoing adds a new change. The old one stays in this list, so nobody’s work disappears.</p>
      <p className={LIST_HINT}>Times come from the clock of the phone that made each change.</p>
    </motion.section>
  )
}

// ---------------------------------------------------------------- the trip as it was

function AsItWas({ device, tripId, plan, handle, when }: { device: Device; tripId: string; plan: PlanDoc; handle: TripHandle; when: LookBack }) {
  const me = device.identity.deviceId
  const steps = useMemo(() => planSteps(handle), [handle, plan])
  const time = when === "start" ? steps[0]?.time : Date.now() - (when === "week" ? 7 : 1) * DAY
  const heads = when === "start" ? (steps[0] ? [steps[0].hash] : null) : headsAt(steps, time ?? 0)
  const old = heads ? (planAt(handle, heads) as PlanDoc) : undefined
  // Opened from further down the list: start at the top.
  useEffect(() => {
    scrollTo(0, 0)
  }, [])

  if (!old || !old.schemaVersion) {
    return (
      <section aria-label="The trip as it was">
        <p className={EMPTY}>The trip didn’t exist yet then.</p>
        <a className={TEXT_BUTTON_LINK} href={historyHref(tripId)}>
          Back to what changed
        </a>
      </section>
    )
  }

  const days = tripDays(old)
  const ideas = itemsOn(old, null)
  const spent = totalSpent(old)
  return (
    <motion.section aria-label="The trip as it was" className="as-it-was" {...appear}>
      <p className={NOTICE}>
        {when === "start" ? "As it was when it was started" : `As it was ${when === "week" ? "a week ago" : "a day ago"}`}
        {time ? `, ${new Date(time).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}. Nothing here can be changed.
      </p>
      <h2 className={TITLE_LARGE}>{old.name}</h2>
      <p className={SUBTITLE}>{formatRange(old.dates)}</p>
      {days.map((d) => {
        const items = itemsOn(old, d)
        return (
          <div key={d} className="mt-2">
            <h3 className="heading">
              {formatDay(d)}
              {old.dayTitles[d] ? `: ${old.dayTitles[d]}` : ""}
            </h3>
            {items.length === 0 ? (
              <p className={HINT}>Nothing planned</p>
            ) : (
              <ul className={PLAIN_LIST}>
                {items.map((i) => (
                  <li key={i.id}>
                    {i.text || i.place?.name || "(no words)"}
                    {i.time ? `, ${planClock(i.time.local)}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
      {ideas.length > 0 && (
        <div className="mt-2">
          <h3 className="heading">Ideas</h3>
          <ul className={PLAIN_LIST}>
            {ideas.map((i) => (
              <li key={i.id}>{i.text || "(no words)"}</li>
            ))}
          </ul>
        </div>
      )}
      {spent > 0 && <p className={`${LEAD} spaced-top`}>{money(spent, tripCurrency(old))} spent by then.</p>}
      <p className={HINT}>{Object.keys(old.members).length > 0 ? `People then: ${Object.keys(old.members).map((p) => nameOf(old, p, me)).join(", ")}.` : ""}</p>
      <div className={STACK}>
        <a className={BUTTON} href={tripHref(tripId)}>
          See the trip as it is now
        </a>
      </div>
      <a className={TEXT_BUTTON_LINK} href={historyHref(tripId)}>
        Back to what changed
      </a>
    </motion.section>
  )
}

const DAY = 24 * 60 * 60 * 1000

function dayLabel(ms: number): string {
  const d = new Date(ms)
  const today = new Date()
  const yesterday = new Date(today.getTime() - DAY)
  if (d.toDateString() === today.toDateString()) return "Today"
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday"
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long" })
}
