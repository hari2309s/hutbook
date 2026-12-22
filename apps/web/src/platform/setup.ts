import { useSyncExternalStore } from "react"
import { KeyStore } from "./keyStore.js"
import { slotName } from "./slot.js"

// First-run state, kept on this device only: whether setup is finished, and
// when a recovery file was last saved. "Saved" here means the file was handed
// to the share sheet or download, not that it is safe somewhere.

export type SetupState = { done: boolean; recoverySavedAt: string | null }

const SETUP_KEY = "setup"
let state: SetupState = { done: true, recoverySavedAt: null }
const listeners = new Set<() => void>()
let store: KeyStore | undefined

export async function loadSetup(slot: string | undefined): Promise<SetupState> {
  store = new KeyStore(slotName("hutbook-device", slot))
  state = (await store.get<SetupState>(SETUP_KEY)) ?? { done: false, recoverySavedAt: null }
  return state
}

async function save(next: SetupState) {
  if (!store) throw new Error("Setup not loaded")
  await store.set(SETUP_KEY, next)
  state = next
  for (const l of [...listeners]) l()
}

export const finishSetup = () => save({ ...state, done: true })
export const noteRecoverySaved = (at: string) => save({ ...state, recoverySavedAt: at })

export function useSetup(): SetupState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}
