import { useSyncExternalStore } from "react"

// Stretch mode (design 36), for making the battery last: the screens go true
// black, and the app stops checking for internet and holds syncing until it's
// turned off. Kept on this phone.

const KEY = "hutbook-stretch"
let on = read()
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "on"
  } catch {
    return false
  }
}

export function isStretch(): boolean {
  return on
}

export function setStretch(next: boolean) {
  on = next
  try {
    if (next) localStorage.setItem(KEY, "on")
    else localStorage.removeItem(KEY)
  } catch {
    // Not stored: it still applies for this visit.
  }
  for (const l of [...listeners]) l()
}

export function subscribeStretch(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function useStretch(): boolean {
  return useSyncExternalStore(subscribeStretch, () => on)
}
