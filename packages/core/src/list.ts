import * as A from "@automerge/automerge"
import { generateKeyBetween } from "fractional-indexing"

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

export type ListDoc = {
  schemaVersion: number
  items: Record<string, ListItem>
}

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
    },
  )
  return A.save(doc)
}

/** Items in display order. Ties (two devices picked the same key) break by id. */
export function visibleItems(doc: ListDoc): ListItem[] {
  return Object.values(doc.items)
    .filter((item) => !item.archived)
    .sort(compareItems)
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
  let h = 0x811c9dc5
  for (const ch of [...heads].sort().join(",")) {
    h ^= ch.charCodeAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, "0")
}

/** Change functions, for `handle.change(fn)` or `A.change(doc, fn)`.
 * The caller supplies ids (crypto.randomUUID in the app, fixed ids in tests). */
export function addItem(text: string, id: string) {
  return (d: ListDoc) => {
    const last = visibleItems(d).at(-1)
    d.items[id] = {
      id,
      text,
      done: false,
      order: generateKeyBetween(last?.order ?? null, null),
      archived: false,
    }
  }
}

export function setDone(id: string, done: boolean) {
  return (d: ListDoc) => {
    const item = d.items[id]
    if (item) item.done = done
  }
}
