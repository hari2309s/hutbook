import { documentIdToBinary, type DocumentId } from "@automerge/automerge-repo"
import { syncRule, type SyncPolicy, type SyncRuleSignal } from "@automerge/automerge-repo-subduction"
import { isRemoved, type PlanDoc } from "@hutbook/core"

// Who this phone syncs each trip with (design 19). Someone taken off a trip
// gets nothing more of it from this phone, either way, from the moment this
// phone knows. A peer is a phone's key in hex, the same as its device ID.
// Trips not opened yet on this phone follow the default until they open.

const OPEN = { access: true } as const
const SHUT = { access: false, announce: false } as const

const signals = new Map<string, SyncRuleSignal & { set(rule: { access: boolean; announce?: boolean }): void }>()
const removedBy = new Map<string, Set<string>>()

const key = (doc: string, peer: string) => `${doc}:${peer}`

function signal(doc: string, peer: string) {
  const k = key(doc, peer)
  let s = signals.get(k)
  if (!s) {
    s = syncRule(removedBy.get(doc)?.has(peer) ? SHUT : OPEN)
    signals.set(k, s)
  }
  return s
}

export const tripSyncPolicy: SyncPolicy = (doc, peer) => signal(String(doc), peer)

/** The sync ID of a trip: its 16 bytes, then 16 zero bytes, in hex. */
function treeId(id: string): string {
  const bytes = documentIdToBinary(id as DocumentId)
  if (!bytes) return id
  const full = new Uint8Array(32)
  full.set(bytes.subarray(0, 32))
  return [...full].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/** Called whenever a trip opens or changes on this phone. */
export function noteTripAccess(id: string, plan: PlanDoc | undefined) {
  if (!plan) return
  const doc = treeId(id)
  const now = new Set(Object.keys(plan.removed ?? {}).filter((p) => isRemoved(plan, p)))
  const before = removedBy.get(doc) ?? new Set<string>()
  removedBy.set(doc, now)
  for (const p of new Set([...now, ...before])) {
    const s = signals.get(key(doc, p))
    if (s) s.set(now.has(p) ? SHUT : OPEN)
  }
}
