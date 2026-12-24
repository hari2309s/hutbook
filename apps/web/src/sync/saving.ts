import { useSyncExternalStore } from "react"
import { deviceWord } from "../deviceWord.js"

// Counts edits that are on screen but not yet written to storage. The screen
// says "Saving…" while any are pending, and never claims "saved" early.
//
// A save that fails is remembered until the app is opened again: storage
// refuses further edits to that document from then on, so the screen must
// keep saying so rather than going back to "saved".

export type SaveState = {
  /** Saves still under way. */
  pending: number
  /** When a save last failed, as an ISO time. Stays set until the app is opened again. */
  failedAt?: string
}

let state: SaveState = { pending: 0 }
const listeners = new Set<() => void>()

function set(next: SaveState) {
  state = next
  for (const l of [...listeners]) l()
}

/** Tracks a save until it settles. Returns the same promise. */
export function trackSave<T>(save: Promise<T>): Promise<T> {
  set({ ...state, pending: state.pending + 1 })
  save.then(
    () => set({ ...state, pending: state.pending - 1 }),
    () => set({ pending: state.pending - 1, failedAt: new Date().toISOString() }),
  )
  return save
}

/** The plain words for a save that failed. */
export function couldntStore(): string {
  return `This ${deviceWord()} couldn’t store that.`
}

/**
 * Waits for a save and says so in plain words if it failed. Resolves true
 * once it is stored and false if not; never rejects. Pass a save that is
 * already tracked (changePlan is), or wrap it in trackSave first.
 */
export function keep(save: Promise<unknown>, say: (words: string) => void, words: string = couldntStore()): Promise<boolean> {
  return save.then(
    () => true,
    () => {
      say(words)
      return false
    },
  )
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function useSaveState(): SaveState {
  return useSyncExternalStore(subscribe, () => state)
}

export function useSavesPending(): number {
  return useSaveState().pending
}

/**
 * One line on what is stored on this device: "Saving…" while a save is
 * under way, "Not saved…" after one failed, and "Saved…" only when neither.
 */
export function saveLine(s: SaveState): string {
  if (s.failedAt) return `Not saved: this ${deviceWord()} couldn’t store some changes. Close the app, open it again and check them.`
  if (s.pending > 0) return `Saving on this ${deviceWord()}…`
  return `Saved on this ${deviceWord()}.`
}
