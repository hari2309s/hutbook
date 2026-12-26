import { useEffect, useState } from "react"
import type { Device, Opening } from "./sync/device.js"
import { words } from "./errorWords.js"

// The screens and this phone's storage, loaded after the first frame. They
// bring Automerge, and its WASM (about 7 MB) takes a while to compile on a
// phone: until then the app shows its frame and the opening screen, never a
// blank page. Everything comes from the phone itself (the service worker's
// copy), never the internet.

export type Loaded = { device: Device; ui: typeof import("./Screens.js") }

let loading: Promise<Loaded> | undefined
// Once open, anything shown later gets it at once and never passes through
// "Opening your trips" again.
let loaded: Opening<Loaded> | undefined

/** Starts loading, once. Called before the first frame, so it runs while React draws. */
export function load(): Promise<Loaded> {
  loading ??= import("./Screens.js").then(async (ui) => {
    // The screen at this address too, if it's one loaded later, so a refresh
    // shows it straight after the opening screen, with no stand-in first.
    const [device] = await Promise.all([ui.getDevice(), ui.preloadScreen(location.pathname)])
    const value = { device, ui }
    // Map downloads belong to the app, not a screen: they carry on across
    // screens and while the app is locked (D37).
    ui.startMapJobs(value.device)
    loaded = { state: "open", value }
    return value
  })
  return loading
}

/** The screens and the device, once open. Opening can fail (storage refused, damaged key): say so. */
export function useLoaded(): Opening<Loaded> {
  const [result, setResult] = useState<Opening<Loaded>>(() => loaded ?? { state: "opening" })
  useEffect(() => {
    if (loaded) return setResult(loaded)
    let cancelled = false
    load().then(
      (value) => !cancelled && setResult({ state: "open", value }),
      (e: unknown) => !cancelled && setResult({ state: "failed", error: words(e) }),
    )
    return () => {
      cancelled = true
    }
  }, [])
  return result
}
