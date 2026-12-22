import * as A from "@automerge/automerge"
import { BASE_62_DIGITS, generateKeyBetween } from "fractional-indexing"

export const LIST_SCHEMA_VERSION = 1

export type ListItem = {
  id: string
  text: string
  done: boolean
  /** Fractional index. Replaced as one value, so concurrent moves pick one winner. */
  order: string
  /** Archive, never delete. */
  archived: boolean
}

export type Member = {
  /** The name this person chose for themselves, as they typed it. */
  name: string
}

export type ListDoc = {
  schemaVersion: number
  items: Record<string, ListItem>
  /** Keyed by device ID. Each device writes only its own entry. */
  members: Record<string, Member>
}

export type ChangeFn = (d: ListDoc) => void

// Every device starts from this exact change: same author, same time, same
// contents, so it has the same hash everywhere and merges as one change.
// Without it, two devices would each create their own `items` map, and one
// map (with everything in it) would lose the merge.
const GENESIS_ACTOR = "00000000000000000000000000000000"

export function listGenesis(): Uint8Array {
  const doc = A.change(
    A.init<ListDoc>({ actor: GENESIS_ACTOR }),
    { time: 0, message: "Start the shared list" },
    (d) => {
      d.schemaVersion = LIST_SCHEMA_VERSION
      d.items = {}
      d.members = {}
    },
  )
  return A.save(doc)
}

// ---------------------------------------------------------------- reading

/** Items in display order. Ties break by id, so every device agrees. */
export function visibleItems(doc: ListDoc): ListItem[] {
  return allItems(doc).filter((item) => !item.archived)
}

export function archivedItems(doc: ListDoc): ListItem[] {
  return allItems(doc).filter((item) => item.archived)
}

function allItems(doc: ListDoc): ListItem[] {
  return Object.values(doc.items).sort(compareItems)
}

function compareItems(a: ListItem, b: ListItem): number {
  if (a.order !== b.order) return a.order < b.order ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * A short label for a document version (its heads), so two devices can check
 * they hold the same thing. Not a security check: FNV-1a over the sorted heads.
 */
export function versionLabel(heads: readonly string[]): string {
  return fnv1a([...heads].sort().join(",")).toString(16).padStart(8, "0")
}

// ---------------------------------------------------------------- ordering

/**
 * An order key between `before` and `after` (null for the ends), made unique
 * per item. Two phones adding at the end offline would otherwise pick the same
 * key; a suffix from the item's own random id keeps them apart, with no
 * randomness needed here.
 */
export function orderKeyBetween(before: string | null, after: string | null, itemId: string): string {
  // Equal neighbours (a rare tie) have no key between them: place after both.
  if (before !== null && after !== null && before >= after) after = null
  const base = generateKeyBetween(before, after)
  const withSuffix = base + idSuffix(itemId)
  return after === null || withSuffix < after ? withSuffix : base
}

function idSuffix(id: string): string {
  let h = fnv1a(id)
  let out = ""
  for (let i = 0; i < 3; i++) {
    out += BASE_62_DIGITS[h % 62]
    h = Math.floor(h / 62)
  }
  // A key's fraction may not end in the smallest digit.
  return out.endsWith("0") ? out.slice(0, -1) + "1" : out
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

// ---------------------------------------------------------------- changes
// Change functions, for `handle.change(fn)` or `A.change(doc, fn)`. The caller
// supplies ids (crypto.randomUUID in the app, fixed ids in tests). Each one
// does nothing if its item is missing, so a stale tap can never throw.

export function addItem(text: string, id: string): ChangeFn {
  return (d) => {
    if (d.items[id]) return
    const last = visibleItems(d).at(-1)
    d.items[id] = {
      id,
      text,
      done: false,
      order: orderKeyBetween(last?.order ?? null, null, id),
      archived: false,
    }
  }
}

export function setDone(id: string, done: boolean): ChangeFn {
  return (d) => {
    const item = d.items[id]
    if (item && item.done !== done) item.done = done
  }
}

/** Replaces the whole name. Two people renaming at once: one name wins everywhere. */
export function rename(id: string, text: string): ChangeFn {
  return (d) => {
    const item = d.items[id]
    if (item && item.text !== text) item.text = text
  }
}

/** Records this device's display name in the shared list, if it changed. */
export function setMemberName(deviceId: string, name: string): ChangeFn {
  return (d) => {
    const member = d.members[deviceId]
    if (!member) d.members[deviceId] = { name }
    else if (member.name !== name) member.name = name
  }
}

export function setArchived(id: string, archived: boolean): ChangeFn {
  return (d) => {
    const item = d.items[id]
    if (item && item.archived !== archived) item.archived = archived
  }
}

/**
 * Moves an item to sit at `toIndex` among the visible items (after the move).
 * The new position is one value, so two people moving the same item end up
 * with one of their moves, and the item appears exactly once.
 */
export function moveItem(id: string, toIndex: number): ChangeFn {
  return (d) => {
    const item = d.items[id]
    if (!item || item.archived) return
    const others = visibleItems(d).filter((i) => i.id !== id)
    const index = Math.max(0, Math.min(toIndex, others.length))
    const before = others[index - 1]?.order ?? null
    const after = others[index]?.order ?? null
    if (visibleItems(d).findIndex((i) => i.id === id) === index) return
    item.order = orderKeyBetween(before, after, id)
  }
}
