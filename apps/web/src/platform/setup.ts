import { useSyncExternalStore } from "react"
import { KeyStore } from "./keyStore.js"
import { localStore } from "./local.js"
import { deviceSlot, slotName } from "./slot.js"

// First-run state, kept on this device only: whether setup is finished, and
// when a recovery file was last saved. "Saved" here means the file was handed
// to the share sheet or download, not that it is safe somewhere.
//
// The frame looks different during first run (no menus, another back
// button), and until this was read, after Automerge, it guessed "set up": a
// new phone's account or log in screen showed the app's menus for a moment
// on every refresh. Now it is read as the app starts (main.tsx), and a copy
// of `done` is kept in local storage, read at once, for the first frame. The
// copy is only a hint: the stored value is the truth and corrects it.

export type SetupState = { done: boolean; recoverySavedAt: string | null }

const SETUP_KEY = "setup"
const HINT_KEY = slotName("hutbook-set-up", deviceSlot())

function readHint(): boolean | undefined {
  try {
    const v = localStore.get(HINT_KEY)
    return v === "yes" ? true : v === "no" ? false : undefined
  } catch {
    return undefined
  }
}

function writeHint(done: boolean) {
  try {
    localStore.set(HINT_KEY, done ? "yes" : "no")
  } catch {
    // Storage refused: the next start waits for the stored value instead.
  }
}

const hint = readHint()
let state: SetupState = { done: hint ?? false, recoverySavedAt: null }
/** Whether `done` is known yet: from the hint at once, else once the stored value is read. */
let known = hint !== undefined
let loading: Promise<SetupState> | undefined
const listeners = new Set<() => void>()
let store: KeyStore | undefined

function emit() {
  snapshot = { ...state, known }
  for (const l of [...listeners]) l()
}

/** Reads this phone's setup state, once. Later calls get the same answer. */
export function loadSetup(slot: string | undefined): Promise<SetupState> {
  loading ??= (async () => {
    store = new KeyStore(slotName("hutbook-device", slot))
    state = (await store.get<SetupState>(SETUP_KEY)) ?? { done: false, recoverySavedAt: null }
    known = true
    writeHint(state.done)
    emit()
    return state
  })()
  return loading
}

async function save(next: SetupState) {
  if (!store) throw new Error("Setup not loaded")
  await store.set(SETUP_KEY, next)
  state = next
  writeHint(next.done)
  emit()
}

export const finishSetup = () => save({ ...state, done: true })
export const noteRecoverySaved = (at: string) => save({ ...state, recoverySavedAt: at })

/** `known` is false until `done` is known: don't draw anything that depends on it before then. `recoverySavedAt` is read only with the stored value, before the trips open. */
export type SetupSnapshot = SetupState & { known: boolean }
let snapshot: SetupSnapshot = { ...state, known }

export function useSetup(): SetupSnapshot {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => snapshot,
  )
}
