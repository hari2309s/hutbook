import { documentIdToBinary, type DocumentId } from "@automerge/automerge-repo"
import { syncRule, type SyncPolicy, type SyncRuleSignal } from "@automerge/automerge-repo-subduction"
import { isRemoved, type PlanDoc } from "@hutbook/core"

// Who this phone syncs each document with (D36). Nothing is shared unless a
// rule below says so:
// - the sync test list: with any phone, as it always was;
// - your trip list: only with your own devices (for now, only this phone's
//   own key: a phone restored from your recovery file carries it);
// - a trip: only with phones on it (its members) or phones this phone has
//   handed it to or got it from side by side, and never with anyone taken
//   off it (design 19, D33), from the moment this phone knows.
// A peer is a phone's key in hex, the same as its device ID. Trips not
// opened yet on this phone sync only with the phones it shared them with.

type Rule = { access: boolean; announce?: boolean }
const OPEN: Rule = { access: true }
const SHUT: Rule = { access: false, announce: false }

type Signal = SyncRuleSignal & { set(rule: Rule): void }

/** Signals handed to the sync library, by document, then by peer. */
const signals = new Map<string, Map<string, Signal>>()
const removedFrom = new Map<string, Set<string>>()
const membersOf = new Map<string, Set<string>>()
const sharedWith = new Map<string, Set<string>>()

let own = new Set<string>()
let openTrees = new Set<string>()
let personalTree: string | undefined

/** The sync ID of a document: its bytes, padded with zero bytes to 32, in hex. */
export function treeId(id: string): string {
  const bytes = documentIdToBinary(id as DocumentId)
  if (!bytes) return id
  const full = new Uint8Array(32)
  full.set(bytes.subarray(0, 32))
  return [...full].map((b) => b.toString(16).padStart(2, "0")).join("")
}

function rule(doc: string, peer: string): Rule {
  if (openTrees.has(doc)) return OPEN
  if (doc === personalTree) return own.has(peer) ? OPEN : SHUT
  if (removedFrom.get(doc)?.has(peer)) return SHUT
  return membersOf.get(doc)?.has(peer) || sharedWith.get(doc)?.has(peer) ? OPEN : SHUT
}

function signal(doc: string, peer: string): Signal {
  let byPeer = signals.get(doc)
  if (!byPeer) signals.set(doc, (byPeer = new Map()))
  let s = byPeer.get(peer)
  if (!s) {
    s = syncRule(rule(doc, peer))
    byPeer.set(peer, s)
  }
  return s
}

/** Brings every signal for `doc` in line with the rules, after they changed. */
function refresh(doc: string) {
  for (const [peer, s] of signals.get(doc) ?? []) s.set(rule(doc, peer))
}

/**
 * Sets the fixed parts of the rules, before the sync backend starts: this
 * phone's own key, your trip list's ID, the documents open to every phone,
 * and the trips this phone has handed over or received (`shared`).
 */
export function startAccess(o: { self: string; personal: string; open: string[]; shared: Record<string, string[]> }) {
  own = new Set([o.self])
  personalTree = treeId(o.personal)
  openTrees = new Set(o.open.map(treeId))
  for (const [trip, peers] of Object.entries(o.shared)) sharedWith.set(treeId(trip), new Set(peers))
  for (const doc of signals.keys()) refresh(doc)
}

export const tripSyncPolicy: SyncPolicy = (doc, peer) => signal(String(doc), peer)

/** Lets `peer` sync `trip` with this phone, unless they were taken off it. */
export function allowTrip(trip: string, peer: string) {
  const doc = treeId(trip)
  let peers = sharedWith.get(doc)
  if (!peers) sharedWith.set(doc, (peers = new Set()))
  peers.add(peer)
  refresh(doc)
}

/** Whether `peer` may sync `trip` with this phone now. */
export function mayShare(trip: string, peer: string): boolean {
  return rule(treeId(trip), peer).access
}

/** Called whenever a trip opens or changes on this phone. */
export function noteTripAccess(id: string, plan: PlanDoc | undefined) {
  if (!plan) return
  const doc = treeId(id)
  removedFrom.set(doc, new Set(Object.keys(plan.removed ?? {}).filter((p) => isRemoved(plan, p))))
  membersOf.set(doc, new Set(Object.keys(plan.members ?? {})))
  refresh(doc)
}
