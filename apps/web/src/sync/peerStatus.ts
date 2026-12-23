import type { DocHandle } from "@automerge/automerge-repo"
import type { SubductionExtensions } from "@automerge/automerge-repo-subduction"
import { versionLabel, type Identity, type ListDoc } from "@hutbook/core"
import { useSyncExternalStore } from "react"

type StatusDevice = { list: DocHandle<ListDoc, SubductionExtensions>; identity: Identity }

// So two phones can confirm they hold the same list and run the same app,
// each one tells the other (by an ephemeral message: not stored, not synced)
// its list version, app build and name. Sent when a link connects and when
// the list changes, never on a timer.

const KIND = "hutbook-status"

export type PeerStatus = {
  deviceId: string
  name: string
  listVersion: string
  build: string
  /** When this phone received it, by this phone's clock. */
  receivedAt: number
}

let peers: Readonly<Record<string, PeerStatus>> = {}
const listeners = new Set<() => void>()
let started: StatusDevice | undefined

export function startStatusExchange(device: StatusDevice) {
  if (started) return
  started = device
  const { list } = device
  list.on("change", () => announce())
  list.on("ephemeral-message", ({ senderId, message }) => {
    const m = message as Partial<PeerStatus> & { kind?: string }
    if (m?.kind !== KIND || typeof m.listVersion !== "string") return
    const previous = peers[senderId]
    peers = {
      ...peers,
      [senderId]: {
        deviceId: senderId,
        name: String(m.name ?? ""),
        listVersion: m.listVersion,
        build: String(m.build ?? ""),
        receivedAt: Date.now(),
      },
    }
    for (const l of [...listeners]) l()
    // Answer a phone we hadn't heard from yet, so both sides learn at once.
    if (!previous) announce()
  })
}

/** Tells connected phones this phone's list version, app build and name. */
export function announce() {
  if (!started) return
  const { list, identity } = started
  list.broadcast({
    kind: KIND,
    name: identity.displayName,
    listVersion: versionLabel(list.heads()),
    build: __APP_BUILD__,
  })
}

export function usePeerStatus(): Readonly<Record<string, PeerStatus>> {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => peers,
  )
}

/** The name of the phone heard from most recently, if it gave one. */
export function usePeerName(): string | undefined {
  const all = Object.values(usePeerStatus()).sort((a, b) => b.receivedAt - a.receivedAt)
  return all[0]?.name.trim() || undefined
}
