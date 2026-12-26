import { isRemoved, type PersonId, type PlanChange, type PlanDoc } from "./plan.js"

// Money on a trip (designs 11 and 28). Rules kept here (CLAUDE.md, data rules):
// - Amounts are integer cents.
// - Entries are only ever added. A correction is a new entry that reverses
//   an old one; the old one stays, so everyone can see what changed.
// - Balances are calculated from the entries, never stored.
// Added to the plan as `costs` (schema changes only add fields).

/** One line in the money list. Never changed once added. */
export type Cost = {
  id: string
  /** What it was for, as the person wrote it. */
  what: string
  /** Integer cents. Negative only on an entry that reverses another. */
  cents: number
  /** ISO 4217 code: the trip's currency when it was added (D54). */
  currency: string
  paidBy: PersonId
  /** Who shares it, split equally. A payment back names only who received it. */
  split: PersonId[]
  /** "payment": money handed back to settle up, not something bought. */
  kind?: "payment"
  /** This entry undoes the one named. */
  reverses?: string
  /**
   * This entry replaces a cost, together with the reversal named here. It
   * counts only while that reversal counts: when two phones correct the same
   * cost while apart, one correction counts, not both.
   */
  corrects?: string
  by: PersonId
  /** Their phone's clock, ISO. */
  addedAt: string
}

export type NewCost = Omit<Cost, "reverses" | "corrects">

export const MAX_CENTS = 100_000_000_00

function checkCost(c: { cents: number; split: PersonId[]; paidBy: PersonId }) {
  if (!Number.isSafeInteger(c.cents) || c.cents <= 0 || c.cents > MAX_CENTS) throw new RangeError("The amount must be a whole number of cents above zero")
  if (c.split.length === 0) throw new RangeError("Split it between at least one person")
  if (!c.paidBy) throw new RangeError("Say who paid")
}

function copy(c: Cost): Cost {
  const out: Cost = { id: c.id, what: c.what, cents: c.cents, currency: c.currency, paidBy: c.paidBy, split: [...new Set(c.split)], by: c.by, addedAt: c.addedAt }
  if (c.kind) out.kind = c.kind
  if (c.reverses) out.reverses = c.reverses
  if (c.corrects) out.corrects = c.corrects
  return out
}

/** Adds a cost. Adding the same id twice does nothing. */
export function addCost(c: NewCost): PlanChange {
  checkCost(c)
  return (d) => {
    d.costs ??= {}
    if (d.costs[c.id]) return
    d.costs[c.id] = copy(c)
  }
}

/**
 * Adds an entry that undoes `targetId`, with the same people and the
 * opposite amount. Does nothing if it is already undone. To replace a cost
 * with a new one, use correctCost.
 */
export function reverseCost(targetId: string, r: { id: string; by: PersonId; at: string }): PlanChange {
  return (d) => {
    const t = d.costs?.[targetId]
    if (!t || t.reverses || d.costs![r.id]) return
    if (reversalOf(d, targetId) || !costCounts(d, targetId)) return
    d.costs![r.id] = copy({ ...t, id: r.id, cents: -t.cents, reverses: targetId, by: r.by, addedAt: r.at })
  }
}

/**
 * Replaces `targetId` with `c`: an entry that undoes the old one, and the
 * new one linked to it. Does nothing at all, adding neither, if the old one
 * is already undone, so a correction is never counted on top of another.
 */
export function correctCost(targetId: string, c: NewCost, r: { id: string; by: PersonId; at: string }): PlanChange {
  checkCost(c)
  return (d) => {
    const t = d.costs?.[targetId]
    if (!t || t.reverses || d.costs![r.id] || d.costs![c.id] || r.id === c.id) return
    if (reversalOf(d, targetId) || !costCounts(d, targetId)) return
    d.costs![r.id] = copy({ ...t, id: r.id, cents: -t.cents, reverses: targetId, by: r.by, addedAt: r.at })
    d.costs![c.id] = copy({ ...c, corrects: r.id })
  }
}

// ---------------------------------------------------------------- currency

/** A trip with no currency chosen is in euros. */
export const DEFAULT_CURRENCY = "EUR"

/**
 * The trip's currency (D54). Every cost is typed in it. Once there are
 * costs, it is that of the oldest one, the same on every phone, so a
 * currency chosen on another phone while apart can't relabel costs already
 * added.
 */
export function tripCurrency(d: PlanDoc): string {
  return costLines(d)[0]?.currency ?? d.currency ?? DEFAULT_CURRENCY
}

/** Whether the trip's currency can still be changed: only while it has no costs. */
export function canChangeCurrency(d: PlanDoc): boolean {
  return Object.keys(d.costs ?? {}).length === 0
}

/** Chooses the trip's currency. Refused once there are costs: changing it would relabel them. */
export function setTripCurrency(code: string): PlanChange {
  if (!/^[A-Z]{3}$/.test(code)) throw new RangeError("That isn't a currency")
  return (d) => {
    if (!canChangeCurrency(d)) throw new RangeError("The currency can’t change once there are costs")
    if (code === DEFAULT_CURRENCY && d.currency === undefined) return
    d.currency = code
  }
}

/**
 * The currencies of the costs that count, if more than one. Only when two
 * phones chose different currencies while apart: the totals then add them
 * as they are, and the screen must say so (rule 2).
 */
export function mixedCurrencies(d: PlanDoc): string[] {
  const seen = [...new Set(countedCosts(d).map((c) => c.currency))]
  return seen.length > 1 ? seen : []
}

// ---------------------------------------------------------------- reading

/**
 * Everyone on the trip, and anyone named in its money: you first, then the
 * others by name. Pass `current` when picking people for something new: it
 * leaves out people taken off the trip, except you and anyone in `keep`
 * (say, the people on a cost being corrected). Past entries still name them.
 */
export function tripPeople(plan: PlanDoc, me: PersonId, opts: { current?: boolean; keep?: readonly PersonId[] } = {}): PersonId[] {
  const ids = new Set<PersonId>([me, ...Object.keys(plan.members)])
  for (const c of Object.values(plan.costs ?? {})) {
    ids.add(c.paidBy)
    for (const p of c.split) ids.add(p)
  }
  const keep = new Set(opts.keep ?? [])
  for (const p of keep) ids.add(p)
  const name = (p: PersonId) => plan.members[p]?.name?.trim() ?? ""
  const others = [...ids]
    .filter((p) => p !== me && !(opts.current && isRemoved(plan, p) && !keep.has(p)))
    // Named people by name, then those with no name; ties by id, the same on every phone.
    .sort((a, b) => Number(!name(a)) - Number(!name(b)) || name(a).localeCompare(name(b)) || (a < b ? -1 : 1))
  return [me, ...others]
}

function all(d: PlanDoc): Cost[] {
  return Object.values(d.costs ?? {})
}

/** Oldest first; ties by id, so every phone shows the same order. */
export function costLines(d: PlanDoc): Cost[] {
  return all(d).sort((a, b) => (a.addedAt < b.addedAt ? -1 : a.addedAt > b.addedAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/**
 * The entry that counts as undoing `targetId`. Two phones may reverse the
 * same entry while apart; only one counts (the smallest id), the same on
 * every phone, so nothing is undone twice.
 */
export function reversalOf(d: PlanDoc, targetId: string): Cost | undefined {
  let best: Cost | undefined
  for (const c of all(d)) if (c.reverses === targetId && (!best || c.id < best.id)) best = c
  return best
}

/**
 * Whether one entry counts. Everything counts except: a second reversal of
 * the same entry, a reversal of a reversal, a reversal of an entry that
 * doesn't count, and a correcting cost whose reversal doesn't count. The
 * last is how only one of two corrections made apart counts. Corrections
 * stored before `corrects` existed have no link, and count as before.
 */
function countsIn(d: PlanDoc): (id: string) => boolean {
  const costs = d.costs ?? {}
  // The reversal that counts for each entry, as reversalOf picks it.
  const first = new Map<string, string>()
  for (const c of all(d)) {
    if (!c.reverses) continue
    const best = first.get(c.reverses)
    if (best === undefined || c.id < best) first.set(c.reverses, c.id)
  }
  const known = new Map<string, boolean>()
  const counts = (id: string): boolean => {
    const seen = known.get(id)
    if (seen !== undefined) return seen
    // Guards against a loop in odd data: an entry in a loop doesn't count.
    known.set(id, false)
    const c = costs[id]
    let yes = !!c
    if (c?.reverses) {
      const t = costs[c.reverses]
      yes = !!t && !t.reverses && first.get(c.reverses) === c.id && counts(c.reverses)
    } else if (c?.corrects) {
      yes = !!costs[c.corrects]?.reverses && counts(c.corrects)
    }
    known.set(id, yes)
    return yes
  }
  return counts
}

/** Whether the entry `id` counts towards the money. See countedCosts. */
export function costCounts(d: PlanDoc, id: string): boolean {
  return countsIn(d)(id)
}

/** Entries that count, oldest first. */
export function countedCosts(d: PlanDoc): Cost[] {
  const counts = countsIn(d)
  return costLines(d).filter((c) => counts(c.id))
}

/**
 * Each person's share of `cents`, split equally. Leftover cents go one each
 * to the first people by id, so every phone gets the same answer and the
 * shares always add up to the amount. A reversal gets exactly the opposite.
 */
export function shares(cents: number, split: readonly PersonId[]): Map<PersonId, number> {
  const people = [...new Set(split)].sort()
  const out = new Map<PersonId, number>()
  if (people.length === 0) return out
  const sign = cents < 0 ? -1 : 1
  const abs = Math.abs(cents)
  const base = Math.floor(abs / people.length)
  const extra = abs - base * people.length
  people.forEach((p, n) => out.set(p, sign * (base + (n < extra ? 1 : 0))))
  return out
}

/** Paid minus share, per person, in cents. Above zero: others owe them. */
export function balances(d: PlanDoc): Map<PersonId, number> {
  const out = new Map<PersonId, number>()
  const add = (p: PersonId, n: number) => out.set(p, (out.get(p) ?? 0) + n)
  for (const c of countedCosts(d)) {
    add(c.paidBy, c.cents)
    for (const [p, s] of shares(c.cents, c.split)) add(p, -s)
  }
  return out
}

export type Debt = { from: PersonId; to: PersonId; cents: number }

/**
 * Who should pay whom to settle up: biggest debts first, few payments.
 * The same on every phone.
 */
export function settleUp(d: PlanDoc): Debt[] {
  const owe: [PersonId, number][] = []
  const owed: [PersonId, number][] = []
  for (const [p, n] of balances(d)) {
    if (n < 0) owe.push([p, -n])
    else if (n > 0) owed.push([p, n])
  }
  const order = (a: [PersonId, number], b: [PersonId, number]) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)
  owe.sort(order)
  owed.sort(order)
  const out: Debt[] = []
  let i = 0
  let j = 0
  while (i < owe.length && j < owed.length) {
    const n = Math.min(owe[i]![1], owed[j]![1])
    out.push({ from: owe[i]![0], to: owed[j]![0], cents: n })
    owe[i]![1] -= n
    owed[j]![1] -= n
    if (owe[i]![1] === 0) i++
    if (owed[j]![1] === 0) j++
  }
  return out
}

/** What was spent: every counted cost, not money handed back. */
export function totalSpent(d: PlanDoc): number {
  return countedCosts(d)
    .filter((c) => c.kind !== "payment")
    .reduce((s, c) => s + c.cents, 0)
}
