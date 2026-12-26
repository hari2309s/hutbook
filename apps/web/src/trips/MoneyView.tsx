import { words } from "../errorWords.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, EMPTY, FIELD, FIELD_LABEL, HINT, INPUT, LEAD, NOTICE, PICK, PICK_ROW, PLAIN_LIST, ROW_SUB, SEGMENT_LABEL, STACK, STACK_TIGHT, TEXT_BUTTON_LINK, TEXT_BUTTON_UNDERLINED, TICK_ROW_NAME, TICK_ROW_SHORT, TICK_ROW_SUB } from "../ui/classes.js"
import {
  addCost,
  canChangeCurrency,
  correctCost,
  mixedCurrencies,
  setTripCurrency,
  tripCurrency,
  costCounts,
  costLines,
  countedCosts,
  reversalOf,
  reverseCost,
  settleUp,
  shares,
  totalSpent,
  type Cost,
  type Debt,
  type PersonId,
  type PlanChange,
  type PlanDoc,
  tripPeople,
} from "@hutbook/core"
import { APP_NAME } from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useId, useRef, useState } from "react"
import { appear, stagger } from "../motion.js"
import { costHref, moneyHref, navigate } from "../nav.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { amount, currencyChoices, currencyHeading, currencyWords, listWords, money as moneyIn, nameIn, nameOf, parseAmount, ways } from "./money.js"
import { Headline } from "../Headline.js"
import { TickBox } from "../ui/Tick.js"
import { addedWhen } from "./format.js"
import { deviceWord } from "../deviceWord.js"
import { localStore } from "../platform/local.js"

// Designs 11 (Money) and 28 (Add a cost). Entries are never overwritten: a
// correction adds a line that undoes the old one. Who owes what is worked
// out from the lines each time, never stored.

function usePlanDoc(device: Device, tripId: string) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  return { opening, plan, handle: opening.state === "open" ? opening.value : undefined }
}

/** Said on the money screen once an entry is stored on this phone (rule 2). */
let justSaved: string | undefined

// ---------------------------------------------------------------- 11 Money

export function MoneyView({ device, tripId }: { device: Device; tripId: string }) {
  const { opening, plan, handle } = usePlanDoc(device, tripId)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || !handle) return null
  return <Money device={device} tripId={tripId} plan={plan} handle={handle} />
}

const SEEN = (tripId: string) => `hutbook-money-seen:${tripId}`

/** When you last opened this screen, kept on this phone only. Updated as you leave. */
function useLastLooked(tripId: string): string | null {
  const [seen] = useState(() => {
    try {
      return localStore.get(SEEN(tripId))
    } catch {
      return null
    }
  })
  useEffect(
    () => () => {
      try {
        localStore.set(SEEN(tripId), new Date().toISOString())
      } catch {
        // Private mode: the list just won't remember.
      }
    },
    [tripId],
  )
  return seen
}

function Money({ device, tripId, plan, handle }: { device: Device; tripId: string; plan: PlanDoc; handle: TripHandle }) {
  const me = device.identity.deviceId
  const lastLooked = useLastLooked(tripId)
  const [saved] = useState(() => {
    const s = justSaved
    justSaved = undefined
    return s
  })
  const [error, setError] = useState<string>()
  const people = tripPeople(plan, me)
  const lines = costLines(plan)
  const counted = new Set(countedCosts(plan).map((c) => c.id))
  const spent = lines.filter((c) => c.kind !== "payment")
  const paidBack = lines.filter((c) => c.kind === "payment")
  const total = totalSpent(plan)
  const debts = settleUp(plan)
  const changed = lastLooked ? lines.filter((c) => c.by !== me && c.addedAt > lastLooked) : []
  const currency = tripCurrency(plan)
  const mixed = mixedCurrencies(plan)

  const run = (fn: PlanChange, failed: string) => {
    setError(undefined)
    changePlan(handle, fn).then(
      () => undefined,
      (e) => setError(`${failed}: ${words(e)}`),
    )
  }

  if (lines.length === 0) {
    return (
      <motion.section aria-label="Money" {...appear}>
        <Headline text="No costs|yet" />
        <p className={LEAD}>Add what you pay for on this trip. {APP_NAME} works out who owes what.</p>
        <CurrencyPick plan={plan} onPick={(code) => run(setTripCurrency(code), "Not changed")} />
        {error && (
          <p className={ALERT} role="alert">
            {error}
          </p>
        )}
        <div className={STACK}>
          <a className={BUTTON} href={costHref(tripId)}>
            Add a cost
          </a>
        </div>
      </motion.section>
    )
  }

  return (
    <motion.section aria-label="Money" className="money" {...appear}>
      <MoneyHeadline plan={plan} me={me} people={people} debts={debts} total={total} />
      {/* Two phones chose different currencies while apart (D54): never hide it (rule 2). */}
      {mixed.length > 0 && (
        <p className={ALERT} role="alert">
          Costs here are in {listWords(mixed.map(currencyWords))}, chosen on different phones. The totals add them as they are, so they’re wrong. Correct the costs that aren’t in {currencyWords(currency)}.
        </p>
      )}

      {/* Design 21: what, who paid, and the amount in the serif. */}
      <table className="w-full mt-5 border-collapse text-17">
        <thead className="sr-only">
          <tr>
            <th scope="col" className={HEAD}>
              What
            </th>
            <th scope="col" className={HEAD}>
              Paid by
            </th>
            <th scope="col" className={HEAD}>
              {currencyHeading(currency)}
            </th>
          </tr>
        </thead>
        <tbody>
          {spent.map((c, n) => (
            <CostRow key={c.id} n={n} c={c} plan={plan} me={me} tripId={tripId} counted={counted.has(c.id)} />
          ))}
        </tbody>
        {/* The total sits in a highlighted band, a little wider than the rows. */}
        <tfoot>
          <tr className="relative">
            <th scope="row" colSpan={2} className="pt-[17px] pb-3 pl-2 pr-0 text-left align-top leading-[1.35] font-normal bg-highlight rounded-l">
              Total
            </th>
            <td className={`pl-0 pr-2 bg-highlight rounded-r ${AMOUNT} text-figure`}>{amount(total)}</td>
          </tr>
        </tfoot>
      </table>

      {paidBack.length > 0 && (
        <>
          <h3 className="heading spaced-top">Paid back</h3>
          <ul className={`${PLAIN_LIST} money-paid`}>
            {paidBack.map((c) => (
              <li key={c.id} className={counted.has(c.id) ? undefined : "not-counted"}>
                {c.reverses ? "Taken back: " : ""}
                {nameOf(plan, c.paidBy, me)} paid {nameIn(plan, c.split[0]!, me)} {moneyIn(Math.abs(c.cents), c.currency)}, {addedWhen(c.addedAt)}.
                {!counted.has(c.id) && " Not counted: already taken back on another phone."}
                {counted.has(c.id) && !c.reverses && !reversalOf(plan, c.id) && (
                  <button type="button" className={TEXT_BUTTON_UNDERLINED} onClick={() => run(reverseCost(c.id, { id: crypto.randomUUID(), by: me, at: new Date().toISOString() }), "Not taken back")}>
                    Take back
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {changed.length > 0 && (
        <div className="money-changed">
          <h3 className="heading">Changed since you last looked</h3>
          {changed.slice(0, 3).map((c) => (
            <p key={c.id}>{changeWords(plan, c, me)}</p>
          ))}
          {changed.length > 3 && <p>And {changed.length - 3} more.</p>}
        </div>
      )}

      <AnimatePresence>
        {saved && (
          <motion.p key="saved" className={NOTICE} role="status" {...appear}>
            {saved}
          </motion.p>
        )}
        {error && (
          <motion.p key="error" className={ALERT} role="alert" {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <p className={`${HINT} pt-3 border-t border-line-soft text-14`}>Entries are never overwritten. A correction is added as a new line, so everyone can see what changed.</p>

      <div className={STACK}>
        <a className={BUTTON} href={costHref(tripId)}>
          Add a cost
        </a>
      </div>
      <PaidUp plan={plan} me={me} debts={debts} onMark={(fn) => run(fn, "Not marked")} />
    </motion.section>
  )
}

function MoneyHeadline({ plan, me, people, debts, total }: { plan: PlanDoc; me: PersonId; people: PersonId[]; debts: Debt[]; total: number }) {
  const money = (cents: number) => moneyIn(cents, tripCurrency(plan))
  if (people.length === 1) {
    return (
      <>
        <Headline text={`${money(total)}|spent`} />
        <p className={LEAD}>Only you on this trip so far.</p>
      </>
    )
  }
  const groups = debtors(debts, me)
  const first = groups[0]
  const split = splitLine(plan, people, total)
  if (!first) {
    return (
      <>
        <Headline text="Everyone|is even" />
        <p className={LEAD}>Nobody owes anything.{split ? ` ${split}` : ""}</p>
      </>
    )
  }
  const owes = first.from === me ? "You owe" : `${nameOf(plan, first.from, me)} owes`
  return (
    <>
      <Headline text={`${owes}|${money(first.cents)}`} />
      <p className={LEAD}>
        {first.to.length > 1 ? `${listWords(first.to.map((d) => `${money(d.cents)} to ${nameIn(plan, d.to, me)}`))}.` : `To ${nameIn(plan, first.to[0]!.to, me)}.`}
        {split ? ` ${split}` : ""}
      </p>
      {groups.slice(1).map((g) => (
        <p key={g.from} className={LEAD}>
          {g.from === me ? "You owe" : `${nameOf(plan, g.from, me)} owes`} {listWords(g.to.map((d) => `${nameIn(plan, d.to, me)} ${money(d.cents)}`))}.
        </p>
      ))}
    </>
  )
}

/** Debts grouped by who owes: you first, then the biggest. */
function debtors(debts: Debt[], me: PersonId) {
  const by = new Map<PersonId, Debt[]>()
  for (const d of debts) by.set(d.from, [...(by.get(d.from) ?? []), d])
  return [...by.entries()]
    .map(([from, to]) => ({ from, to, cents: to.reduce((s, d) => s + d.cents, 0) }))
    .sort((a, b) => (a.from === me ? -1 : b.from === me ? 1 : b.cents - a.cents || (a.from < b.from ? -1 : 1)))
}

/** "Everything is split three ways, €230 each." Only when it's true. */
function splitLine(plan: PlanDoc, people: PersonId[], total: number): string | null {
  const costs = countedCosts(plan).filter((c) => c.kind !== "payment")
  if (costs.length === 0 || total <= 0) return null
  const all = [...people].sort().join(",")
  if (!costs.every((c) => [...new Set(c.split)].sort().join(",") === all)) return null
  const each = total / people.length
  const money = (cents: number) => moneyIn(cents, tripCurrency(plan))
  return Number.isInteger(each) ? `Everything is split ${ways(people.length)}, ${money(each)} each.` : `Everything is split ${ways(people.length)}, about ${money(Math.round(each))} each.`
}

function CostRow({ c, n, plan, me, tripId, counted }: { c: Cost; n: number; plan: PlanDoc; me: PersonId; tripId: string; counted: boolean }) {
  const undone = !c.reverses && !!reversalOf(plan, c.id)
  const what = c.reverses ? `Correction: ${plan.costs?.[c.reverses]?.what || "a cost"}` : c.what || "(no words)"
  const canCorrect = counted && !c.reverses && !undone
  return (
    <motion.tr {...stagger(n)}>
      <th scope="row" className={`w-[52%] pt-[17px] pb-3 pl-0 pr-3 border-t border-line-soft text-left align-top leading-[1.35] font-normal${undone ? " text-muted" : ""}`}>
        {canCorrect ? (
          <a className="text-inherit no-underline" href={costHref(tripId, c.id)} aria-label={`${what}, correct it`}>
            {what}
          </a>
        ) : (
          what
        )}
        {!counted && <span className={ROW_SUB}>Not counted: already corrected on another phone.</span>}
        {undone && <span className={ROW_SUB}>Corrected below</span>}
      </th>
      <td className="pt-[18px] pb-3 px-0 border-t border-line-soft text-left align-top leading-[1.35] text-muted text-15">{nameOf(plan, c.paidBy, me)}</td>
      {/* Taken out on another phone: struck through. Corrected: quieter. */}
      <td className={`px-0 border-t border-line-soft ${AMOUNT} ${!counted ? "text-muted line-through" : undone ? "text-muted" : "text-figure"}`}>{amount(c.cents)}</td>
    </motion.tr>
  )
}

/** A heading cell, read by screen readers only. */
const HEAD = "pt-0 px-0 pb-2.5 border-t border-line-soft border-b-[1.5px] border-b-ink text-left align-top leading-[1.35] text-muted text-14 font-normal"

/** An amount in the serif, on the right. */
const AMOUNT = "pt-3.5 pb-3 align-top text-right font-serif text-28 font-light tracking-[-0.02em] leading-none"

function PaidUp({ plan, me, debts, onMark }: { plan: PlanDoc; me: PersonId; debts: Debt[]; onMark: (fn: PlanChange) => void }) {
  const [asking, setAsking] = useState(false)
  const first = debtors(debts, me)[0]
  if (!first) return null
  const who = first.from === me ? "me" : nameOf(plan, first.from, me)
  const currency = tripCurrency(plan)
  const what = listWords(first.to.map((d) => `${moneyIn(d.cents, currency)} to ${nameIn(plan, d.to, me)}`))
  const mark = () => {
    const at = new Date().toISOString()
    const changes = first.to.map((d) =>
      addCost({ id: crypto.randomUUID(), what: "Paid back", cents: d.cents, currency, paidBy: d.from, split: [d.to], kind: "payment", by: me, addedAt: at }),
    )
    onMark((doc) => changes.forEach((fn) => fn(doc)))
    setAsking(false)
  }
  if (!asking) {
    return (
      <button type="button" className={TEXT_BUTTON_LINK} onClick={() => setAsking(true)}>
        Mark {who} as paid up
      </button>
    )
  }
  return (
    <div className={NOTICE} role="group" aria-label="Mark as paid up">
      <p>
        {first.from === me ? "You paid" : `${nameOf(plan, first.from, me)} paid`} {what}?
      </p>
      <div className={STACK_TIGHT}>
        <button type="button" className={BUTTON} onClick={mark}>
          Yes, mark as paid
        </button>
        <button type="button" className={TEXT_BUTTON_LINK} onClick={() => setAsking(false)}>
          Not yet
        </button>
      </div>
    </div>
  )
}

/**
 * The trip's currency, picked while it has no costs (D54). Euros unless
 * changed. Once a cost is added it can't change, so costs are never
 * relabelled.
 */
function CurrencyPick({ plan, onPick }: { plan: PlanDoc; onPick: (code: string) => void }) {
  const [choices] = useState(currencyChoices)
  if (!canChangeCurrency(plan)) return null
  const current = tripCurrency(plan)
  const list = choices.some((c) => c.code === current) ? choices : [{ code: current, name: current }, ...choices]
  return (
    <label className={`${FIELD} spaced-top`}>
      <span className={FIELD_LABEL}>Costs on this trip are in</span>
      <span className="relative block">
        <select className={`${INPUT} cursor-pointer appearance-none [font-family:inherit]`} value={current} onChange={(e) => onPick(e.target.value)}>
          {list.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
        <svg aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 4.5L6 8L9.5 4.5" />
        </svg>
      </span>
      <span className="field-hint">It can’t change once a cost is added.</span>
    </label>
  )
}

function changeWords(plan: PlanDoc, c: Cost, me: PersonId): string {
  const who = nameOf(plan, c.by, me)
  if (c.kind === "payment") return `${who} marked ${nameIn(plan, c.paidBy, me)} as paying ${nameIn(plan, c.split[0]!, me)} ${moneyIn(Math.abs(c.cents), c.currency)}, ${addedWhen(c.addedAt)}.`
  if (c.reverses) return `${who} corrected “${plan.costs?.[c.reverses]?.what || "a cost"}”, ${addedWhen(c.addedAt)}.`
  return `${who} added “${c.what}”, ${moneyIn(c.cents, c.currency)}, ${addedWhen(c.addedAt)}.`
}

/** "today 14:12" or "21 Dec 14:12", from the clock of the phone that added it. */

// ---------------------------------------------------------------- 28 Add a cost

export function CostView({ device, tripId, costId }: { device: Device; tripId: string; costId?: string }) {
  const { opening, plan, handle } = usePlanDoc(device, tripId)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || !handle) return null
  const old = costId ? plan.costs?.[costId] : undefined
  if (costId && (!old || old.reverses || reversalOf(plan, costId) || !costCounts(plan, costId))) {
    return (
      <section aria-label="Correct a cost">
        <p className={EMPTY}>This cost has already been corrected, or isn’t in the trip.</p>
        <a className={TEXT_BUTTON_LINK} href={moneyHref(tripId)}>
          Back to money
        </a>
      </section>
    )
  }
  return <CostForm key={costId ?? "new"} device={device} tripId={tripId} plan={plan} handle={handle} old={old} />
}

function CostForm({ device, tripId, plan, handle, old }: { device: Device; tripId: string; plan: PlanDoc; handle: TripHandle; old?: Cost }) {
  const me = device.identity.deviceId
  // People taken off the trip aren't offered for a new cost. A correction
  // still shows the people on the old one, so they can be unticked.
  const people = tripPeople(plan, me, { current: true, keep: old ? [old.paidBy, ...old.split] : [] })
  const [what, setWhat] = useState(old?.what ?? "")
  const [typed, setTyped] = useState(old ? amount(old.cents).replace(/[^\d.,]/g, "") : "")
  const [paidBy, setPaidBy] = useState<PersonId>(old?.paidBy ?? me)
  const [split, setSplit] = useState<PersonId[]>(old ? [...old.split] : people)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  // Which field the error is about, so a screen reader reads it with that
  // field, and focus can go there.
  const [errorFor, setErrorFor] = useState<"what" | "amount" | "split">()
  const errorId = useId()
  const whatRef = useRef<HTMLInputElement>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const splitRef = useRef<HTMLFieldSetElement>(null)
  const wrong = (field: "what" | "amount" | "split", text: string) => {
    setErrorFor(field)
    setError(text)
    if (field === "what") whatRef.current?.focus()
    else if (field === "amount") amountRef.current?.focus()
    else splitRef.current?.querySelector<HTMLElement>("button")?.focus()
  }
  const wrongHere = (field: "what" | "amount" | "split") => !!error && errorFor === field
  const cents = parseAmount(typed)
  const each = cents && split.length ? shares(cents, split) : undefined
  const payment = old?.kind === "payment"
  // Every cost is typed in the trip's currency, a correction too (D54).
  const currency = tripCurrency(plan)
  const money = (c: number) => moneyIn(c, currency)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(undefined)
    setErrorFor(undefined)
    if (!payment && !what.trim()) return wrong("what", "Say what it was for.")
    if (cents === null) return wrong("amount", "Type how much it was, like 12.50.")
    if (split.length === 0) return wrong("split", "Pick at least one person to split it between.")
    const at = new Date().toISOString()
    const id = crypto.randomUUID()
    const cost = { id, what: what.trim(), cents, currency, paidBy, split, by: me, addedAt: at, ...(payment ? { kind: "payment" as const } : {}) }
    // A correction undoes the old line and adds this one, linked, in one
    // step. If the old line was undone meanwhile, neither is added.
    const fn: PlanChange = old ? correctCost(old.id, cost, { id: crypto.randomUUID(), by: me, at }) : addCost(cost)
    await store(fn, id, old ? `Correction added on this ${deviceWord()}.` : `“${what.trim()}” added on this ${deviceWord()}.`)
  }

  const takeOut = () => {
    if (!old) return
    const id = crypto.randomUUID()
    void store(reverseCost(old.id, { id, by: me, at: new Date().toISOString() }), id, `“${old.what || "The cost"}” taken out. The line stays, with its correction below it.`)
  }

  /** Stores the change, then checks the line `id` is really there. */
  const store = async (fn: PlanChange, id: string, said: string) => {
    setBusy(true)
    try {
      await changePlan(handle, fn)
      if (!handle.doc().costs?.[id]) {
        setBusy(false)
        return setError("Nothing changed: this cost was already corrected, maybe on another phone.")
      }
      // Only once this phone has stored it (rule 2).
      justSaved = `${said} Others see it after you next sync.`
      navigate(moneyHref(tripId))
    } catch (err) {
      setBusy(false)
      setError(`Not added: ${words(err)}`)
    }
  }

  const toggle = (p: PersonId) => setSplit((s) => (s.includes(p) ? s.filter((x) => x !== p) : [...s, p]))

  return (
    <motion.form aria-label={old ? "Correct a cost" : "Add a cost"} onSubmit={save} noValidate {...appear}>
      {old && (
        <p className={LEAD}>
          The old line stays. Saving adds a correction that undoes it, then this as a new line.
        </p>
      )}
      <label className={FIELD}>
        <span className={FIELD_LABEL}>What for</span>
        <input
          ref={whatRef}
          className={INPUT}
          value={what}
          placeholder="Dinner in Ljubljana"
          aria-invalid={wrongHere("what") || undefined}
          aria-describedby={wrongHere("what") ? errorId : undefined}
          onChange={(e) => setWhat(e.target.value)}
          enterKeyHint="next"
        />
      </label>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>How much, in {currencyWords(currency)}</span>
        <input
          ref={amountRef}
          className={`${INPUT} cost-amount`}
          value={typed}
          inputMode="decimal"
          placeholder="0"
          autoComplete="off"
          aria-invalid={wrongHere("amount") || undefined}
          aria-describedby={wrongHere("amount") ? errorId : undefined}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>

      <fieldset className="mt-3 mb-0 mx-0 p-0 border-0">
        <legend className={`${FIELD_LABEL} p-0`}>Who paid?</legend>
        <div className={PICK_ROW}>
          {people.map((p) => (
            <button key={p} type="button" className={PICK} aria-pressed={paidBy === p} onClick={() => setPaidBy(p)}>
              <span className={SEGMENT_LABEL}>{nameOf(plan, p, me)}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset ref={splitRef} className="mt-4.5 mb-0 mx-0 p-0 border-0" aria-describedby={wrongHere("split") ? errorId : undefined}>
        <legend className={`${FIELD_LABEL} p-0`}>Split between</legend>
        <div className="kinds-list">
          {people.map((p) => (
            <button key={p} type="button" role="checkbox" aria-checked={split.includes(p)} aria-invalid={wrongHere("split") || undefined} className={TICK_ROW_SHORT} onClick={() => toggle(p)}>
              <span>
                <span className={TICK_ROW_NAME}>{nameOf(plan, p, me)}</span>
                <span className={TICK_ROW_SUB}>{!split.includes(p) ? "Not sharing" : each ? money(each.get(p) ?? 0) : "Their share shows here"}</span>
              </span>
              <TickBox on={split.includes(p)} />
            </button>
          ))}
        </div>
      </fieldset>

      <p className="mt-3.5 text-16" aria-live="polite">
        {cents === null
          ? "Type how much it was."
          : split.length === 0
            ? "Pick who shares it."
            : split.length === 1
              ? `${money(cents)}, all for ${nameIn(plan, split[0]!, me)}.`
              : `${money(cents)}, split ${ways(split.length)}.`}
      </p>
      <p className="mt-1 text-muted text-14">Kept on this {deviceWord()} first. Others see it after you next sync.</p>

      <AnimatePresence>
        {error && (
          <motion.p key="error" className={ALERT} role="alert" id={errorId} {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <div className={STACK}>
        <button className={BUTTON} disabled={busy}>
          {busy ? "Adding…" : old ? "Save the correction" : "Add the cost"}
        </button>
        {old && (
          <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={takeOut}>
            Take this cost out
          </button>
        )}
        <a className={BUTTON_SECONDARY} href={moneyHref(tripId)}>
          Cancel
        </a>
      </div>
    </motion.form>
  )
}
