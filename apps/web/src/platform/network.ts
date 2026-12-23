import { useEffect, useSyncExternalStore } from "react"
import { isStretch } from "./stretch.js"

// Does this phone have internet right now? One answer for the whole app,
// checked when the app opens or comes back to the front, when the phone
// reports a network change, or when someone taps: never on a timer.
//
// The browser's own flag can only say "no network" for sure; "online" may
// still mean a Wi-Fi with no internet. So when it says online, ask our own
// address for a small file, past the app's offline copy, and wait at most
// 5 seconds. A web page can't see mobile signal bars, so this is about
// internet, not whether a call would connect.

export type NetworkState =
  | { state: "checking"; last?: NetworkState }
  | { state: "online"; at: string }
  | { state: "offline"; at: string; why: "no-network" | "no-answer" }

export async function checkNetwork(): Promise<NetworkState> {
  const at = () => new Date().toISOString()
  if (!navigator.onLine) return { state: "offline", at: at(), why: "no-network" }
  try {
    // The query string keeps the offline copy from answering for the server.
    const r = await fetch(`/manifest.webmanifest?check=${Date.now()}`, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000) })
    return r.ok ? { state: "online", at: at() } : { state: "offline", at: at(), why: "no-answer" }
  } catch {
    return { state: "offline", at: at(), why: "no-answer" }
  }
}

let current: NetworkState = { state: "checking" }
let latest = 0
const listeners = new Set<() => void>()

function set(s: NetworkState) {
  current = s
  for (const l of [...listeners]) l()
}

/** Checks again now. Only the newest check counts, if two overlap. */
export function recheckNetwork() {
  const n = ++latest
  set({ state: "checking", last: current.state === "checking" ? current.last : current })
  void checkNetwork().then((r) => n === latest && set(r))
}

/** Checks the app starts by itself, which stretch mode holds back. A tap still checks. */
const autoCheck = () => !isStretch() && recheckNetwork()
const onVisible = () => document.visibilityState === "visible" && autoCheck()

function subscribe(cb: () => void) {
  if (listeners.size === 0) {
    addEventListener("online", autoCheck)
    addEventListener("offline", autoCheck)
    document.addEventListener("visibilitychange", onVisible)
  }
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0) {
      removeEventListener("online", autoCheck)
      removeEventListener("offline", autoCheck)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }
}

let started = false

/** The app-wide network state. The first screen to ask starts the first check. */
export function useNetwork(): NetworkState {
  const s = useSyncExternalStore(subscribe, () => current)
  useEffect(() => {
    if (!started) {
      started = true
      recheckNetwork()
    }
  }, [])
  return s
}

/** The last real answer, even while a new check runs. */
export function settled(s: NetworkState): Exclude<NetworkState, { state: "checking" }> | undefined {
  return s.state === "checking" ? (s.last as Exclude<NetworkState, { state: "checking" }> | undefined) : s
}
