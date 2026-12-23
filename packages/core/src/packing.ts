import type { PersonId, PlanChange, PlanDoc } from "./plan.js"

// The packing list (design 12). Each thing has someone who brings it: a
// phone on the trip, or a person without one (a child, say), whose things
// anyone can tick. Things are archived, never removed. A tick is one value,
// replaced whole, so two people ticking at once agree on one answer.
// Added to the plan as `packing` and `companions` (changes only add fields).

export type PackItem = {
  id: string
  /** As the person wrote it. */
  text: string
  /** A short note under it ("Spare batteries too"). */
  note?: string
  /** A device ID, a companion's id, or "" when nobody is picked yet. */
  who: string
  /** Who ticked it and when. Null when not packed. */
  packed: { by: PersonId; at: string } | null
  archived?: boolean
  by: PersonId
  addedAt: string
}

/** Someone on the trip without a phone. Their things are ticked by others. */
export type Companion = {
  id: string
  name: string
  by: PersonId
  addedAt: string
  archived?: boolean
}

export type NewPackItem = { id: string; text: string; note?: string; who: string; by: PersonId; at: string }

export function addPackItem(n: NewPackItem): PlanChange {
  return (d) => {
    d.packing ??= {}
    if (d.packing[n.id]) return
    const item: PackItem = { id: n.id, text: n.text, who: n.who, packed: null, by: n.by, addedAt: n.at }
    if (n.note) item.note = n.note
    d.packing[n.id] = item
  }
}

export function setPacked(id: string, packed: { by: PersonId; at: string } | null): PlanChange {
  return (d) => {
    const item = d.packing?.[id]
    if (!item) return
    item.packed = packed ? { by: packed.by, at: packed.at } : null
  }
}

export function setPackArchived(id: string, archived: boolean): PlanChange {
  return (d) => {
    const item = d.packing?.[id]
    if (!item || !!item.archived === archived) return
    item.archived = archived
  }
}

export function addCompanion(c: { id: string; name: string; by: PersonId; at: string }): PlanChange {
  return (d) => {
    d.companions ??= {}
    if (d.companions[c.id]) return
    d.companions[c.id] = { id: c.id, name: c.name, by: c.by, addedAt: c.at }
  }
}

/** Things still on the list, oldest first; ties by id so every phone agrees. */
export function packItems(d: PlanDoc, archived = false): PackItem[] {
  return Object.values(d.packing ?? {})
    .filter((i) => !!i.archived === archived)
    .sort((a, b) => (a.addedAt < b.addedAt ? -1 : a.addedAt > b.addedAt ? 1 : a.id < b.id ? -1 : 1))
}

export function companions(d: PlanDoc): Companion[] {
  return Object.values(d.companions ?? {})
    .filter((c) => !c.archived)
    .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
}
