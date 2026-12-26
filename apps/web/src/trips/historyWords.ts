import type { PlanDoc, PlanItem } from "@hutbook/core"
import { formatDay, formatRange, planWhen } from "./format.js"
import { currencyWords, money } from "./money.js"

// What a change did, in plain words, found by comparing the trip just
// before and just after it. One line per thing that changed.

type Some = Partial<PlanDoc>
const json = (v: unknown) => JSON.stringify(v ?? null)
const same = (a: unknown, b: unknown) => json(a) === json(b)
const changedKeys = <T>(a: Record<string, T> | undefined, b: Record<string, T> | undefined) =>
  [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k) => !same(a?.[k], b?.[k]))

const dayWords = (day: string | null | undefined) => (day ? formatDay(day) : "ideas")
const itemName = (i: PlanItem | undefined) => (i ? i.text || i.place?.name || "something" : "something")
const HUT_WORDS: Record<string, string> = { sleeps: "beds", water: "water", heat: "heat", toilet: "the toilet", signal: "phone signal" }
const clock = (local?: string) => (local ? planWhen(local) : "no time")

export function describe(before: Some, after: Some, personName: (id: string) => string): string[] {
  const out: string[] = []
  if (!before.schemaVersion && after.schemaVersion) return ["Started the trip"]

  if (!same(before.name, after.name)) out.push(`Renamed the trip “${after.name ?? ""}”`)
  if (!same(before.dates, after.dates)) out.push(after.dates ? `Changed the dates to ${formatRange(after.dates)}` : "Took the dates off")
  if (!same(before.where, after.where)) out.push(after.where ? `Set the main place to ${after.where.name.split(",")[0]}` : "Took the main place off")
  if (!same(before.kinds, after.kinds)) out.push("Changed what kind of trip it is")
  if (!same(before.currency, after.currency)) out.push(`Set the costs to ${currencyWords(after.currency ?? "EUR")}`)

  for (const day of changedKeys(before.dayTitles, after.dayTitles)) {
    const t = after.dayTitles?.[day]
    out.push(t ? `Called ${formatDay(day)} “${t}”` : `Took the title off ${formatDay(day)}`)
  }

  for (const id of changedKeys(before.items, after.items)) {
    const b = before.items?.[id]
    const a = after.items?.[id]
    if (!a) continue
    const name = itemName(a)
    if (!b) {
      out.push(a.slot.day ? `Added ${name} on ${formatDay(a.slot.day)}` : `Added the idea ${name}`)
      continue
    }
    if (!!b.archived !== !!a.archived) out.push(a.archived ? `Took ${name} off the plan` : `Brought back ${name}`)
    if (b.slot.day !== a.slot.day) out.push(`Moved ${name} to ${dayWords(a.slot.day)}`)
    else if (b.slot.order !== a.slot.order) out.push(`Moved ${name} within ${dayWords(a.slot.day)}`)
    if (!same(b.time, a.time)) out.push(b.time && a.time ? `Moved ${name} from ${clock(b.time.local)} to ${clock(a.time.local)}` : a.time ? `Set ${name} for ${clock(a.time.local)}` : `Took the time off ${name}`)
    if (b.text !== a.text) out.push(`Renamed ${itemName(b)} to ${name}`)
    if (b.kind !== a.kind) out.push(`Made ${name} a ${a.kind === "transit" ? "travel" : a.kind}`)
    if (!same(b.place, a.place)) out.push(a.place ? `Put ${name} on the map` : `Took ${name} off the map`)
    for (const p of changedKeys(b.claims, a.claims)) {
      const c = a.claims[p]
      out.push(c === "booked" ? `Booked ${name}` : c === "booking" ? `Is booking ${name}` : `Stopped booking ${name}`)
    }
    for (const p of changedKeys(b.votes, a.votes)) out.push(a.votes[p] === 1 ? `In for ${name}` : a.votes[p] === -1 ? `Not keen on ${name}` : `Took back their vote on ${name}`)
    if (!same(b.until, a.until)) out.push(a.until ? `Set ${name} to end at ${clock(a.until.local)}` : `Took the end time off ${name}`)
    if ((b.note ?? "") !== (a.note ?? "")) out.push(a.note ? `Wrote a note on ${name}` : `Took the note off ${name}`)
    for (const o of changedKeys(b.options, a.options)) {
      const opt = a.options?.[o]
      if (!opt) continue
      out.push(!b.options?.[o] ? `Suggested ${opt.text} for ${name}` : opt.archived ? `Took ${opt.text} off ${name}` : `Brought back ${opt.text} for ${name}`)
    }
    for (const p of changedKeys(b.picks, a.picks)) {
      const pick = a.picks?.[p]
      out.push(pick ? `Picked ${a.options?.[pick]?.text ?? "an idea"} for ${name}` : `Took back their pick for ${name}`)
    }
    for (const f of changedKeys(b.files, a.files)) out.push(a.files?.[f]?.archived ? `Archived a file on ${name}` : `Added a ticket or photo to ${name}`)
  }

  for (const id of changedKeys(before.costs, after.costs)) {
    const a = after.costs?.[id]
    if (!a || before.costs?.[id]) continue
    if (a.reverses) out.push(`Corrected “${after.costs?.[a.reverses]?.what || "a cost"}”`)
    else if (a.kind === "payment") out.push(`Marked ${personName(a.paidBy)} as paying back ${money(a.cents, a.currency)}`)
    else out.push(`Added a cost: ${a.what || "something"}, ${money(a.cents, a.currency)}`)
  }

  for (const id of changedKeys(before.packing, after.packing)) {
    const b = before.packing?.[id]
    const a = after.packing?.[id]
    if (!a) continue
    if (!b) out.push(`Added ${a.text} to packing`)
    else {
      if (!!b.packed !== !!a.packed) out.push(a.packed ? `Packed ${a.text}` : `Unpacked ${a.text}`)
      if (!!b.archived !== !!a.archived) out.push(a.archived ? `Took ${a.text} off packing` : `Put ${a.text} back on packing`)
    }
  }

  for (const id of changedKeys(before.companions, after.companions)) {
    const a = after.companions?.[id]
    if (a && !before.companions?.[id]) out.push(`Added ${a.name}, who has no phone`)
  }

  for (const id of changedKeys(before.members, after.members)) {
    const a = after.members?.[id]
    if (!a) continue
    out.push(before.members?.[id] ? `Changed their name to ${a.name}` : `Joined as ${a.name}`)
  }

  for (const id of changedKeys(before.drives, after.drives)) {
    const a = after.drives?.[id]
    const to = itemName(after.items?.[id]).split(",")[0]
    const who = a?.driver ? after.companions?.[a.driver]?.name || personName(a.driver) : ""
    out.push(!a ? `Took who drives off the way to ${to}` : who ? `${who} drives to ${to}` : `Nobody picked to drive to ${to}`)
  }

  for (const id of changedKeys(before.huts, after.huts)) {
    const hut = itemName(after.items?.[id])
    for (const f of changedKeys(before.huts?.[id], after.huts?.[id])) {
      const a = after.huts?.[id]?.[f as keyof NonNullable<Some["huts"]>[string]]
      out.push(a?.text ? `Wrote about ${HUT_WORDS[f] ?? f} at ${hut}` : `Cleared ${HUT_WORDS[f] ?? f} at ${hut}`)
    }
  }

  for (const id of changedKeys(before.hutBook, after.hutBook)) {
    const hut = itemName(after.items?.[id])
    for (const page of changedKeys(before.hutBook?.[id], after.hutBook?.[id])) {
      const b = before.hutBook?.[id]?.[page]
      const a = after.hutBook?.[id]?.[page]
      out.push(!b ? `Wrote in the hut book at ${hut}` : a?.archived && !b.archived ? `Took a page out of the hut book at ${hut}` : `Put a page back in the hut book at ${hut}`)
    }
  }

  for (const id of changedKeys(before.removed, after.removed)) {
    const b = before.removed?.[id]
    const a = after.removed?.[id]
    if (!a) continue
    if (!b || (b.back && !a.back)) out.push(a.by === id ? "Left the trip" : `Took ${personName(id)} off the trip`)
    else if (a.back && !b.back) out.push(`Brought ${personName(id)} back onto the trip`)
  }

  // An empty map made up front (D55) is no change anyone made.
  if (changedKeys(before.emergency, after.emergency).length > 0) out.push("Saved emergency numbers")
  return out
}
