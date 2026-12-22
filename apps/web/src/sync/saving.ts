import { useSyncExternalStore } from "react"

// Counts edits that are on screen but not yet written to storage. The screen
// says "Saving…" while any are pending, and never claims "saved" early.

let pending = 0
const listeners = new Set<() => void>()

function emit() {
  for (const l of [...listeners]) l()
}

/** Tracks a save until it settles. Returns the same promise. */
export function trackSave<T>(save: Promise<T>): Promise<T> {
  pending++
  emit()
  const settle = () => {
    pending--
    emit()
  }
  save.then(settle, settle)
  return save
}

export function useSavesPending(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => pending,
  )
}
