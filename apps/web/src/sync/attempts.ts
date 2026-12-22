import type { DataChannelNetworkAdapter, PeerLink } from "@hutbook/webrtc"
import { useSyncExternalStore } from "react"

// Every pairing attempt in this session, newest last, for the Sync panel and
// the test page. Kept in memory only: nothing about connections is stored.

export type SyncStatus = "pairing" | "linked" | "connected" | "closed" | "failed"

export type Attempt = {
  id: number
  role: "start" | "join"
  /** Was the camera on while this device found its network addresses? */
  cameraFirst: boolean
  link: PeerLink
  adapter?: DataChannelNetworkAdapter
  status: SyncStatus
  /** When the sync backend confirmed the other device. */
  connectedAt?: number
  error?: string
}

let attempts: readonly Attempt[] = []
const listeners = new Set<() => void>()
let nextId = 1

function emit() {
  for (const l of [...listeners]) l()
}

export function addAttempt(fields: Omit<Attempt, "id" | "status">): Attempt {
  const attempt: Attempt = { ...fields, id: nextId++, status: "pairing" }
  attempts = [...attempts, attempt]
  // Re-render on every connection step, so the steps show as they happen.
  fields.link.onEvent(() => updateAttempt(attempt.id, {}))
  emit()
  return attempt
}

export function updateAttempt(id: number, patch: Partial<Attempt>) {
  attempts = attempts.map((a) => (a.id === id ? { ...a, ...patch } : a))
  emit()
}

export function useAttempts(): readonly Attempt[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => attempts,
  )
}
