import type { PersonId, PlanChange, PlanDoc } from "./plan.js"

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
  /** ISO 4217 code. Every entry is in euros for now. */
  currency: string
  paidBy: PersonId
  /** Who shares it, split equally. A payment back names only who received it. */
  split: PersonId[]
  /** "payment": money handed back to settle up, not something bought. */
  kind?: "payment"
  /** This entry undoes the one named. */
  reverses?: string
  by: PersonId
  /** Their phone's clock, ISO. */
  addedAt: string
}

export type NewCost = Omit<Cost, "reverses">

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
 * opposite amount. A correction is this followed by a new cost.
 */
export function reverseCost(targetId: string, r: { id: string; by: PersonId; at: string }): PlanChange {
  return (d) => {
    const t = d.costs?.[targetId]
    if (!t || t.reverses || d.costs![r.id]) return
    if (reversalOf(d, targetId)) return
    d.costs![r.id] = copy({ ...t, id: r.id, cents: -t.cents, reverses: targetId, by: r.by, addedAt: r.at })
  }
}

// ---------------------------------------------------------------- reading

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

/** Entries that count: everything except a second reversal of the same entry, or a reversal of a reversal. */
export function countedCosts(d: PlanDoc): Cost[] {
  const costs = d.costs ?? {}
  return costLines(d).filter((c) => {
    if (!c.reverses) return true
    const t = costs[c.reverses]
    return !!t && !t.reverses && reversalOf(d, c.reverses)?.id === c.id
  })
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
