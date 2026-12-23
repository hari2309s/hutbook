import { useRegisterSW } from "virtual:pwa-register/react"

// Registers the offline cache and offers updates. A new version never
// replaces the running one until the person taps Reload.

export function UpdateBanner() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true })

  if (needRefresh) {
    return (
      // Both notices float above the bottom menu (outside setup), so a map or
      // anything else at the top of a screen can't cover them.
      <p role="status" aria-label="App update" className="notice banner floating">
        <span>A new version of the app is ready.</span>
        <button className="outline-button" onClick={() => void updateServiceWorker(true)}>
          Reload
        </button>
      </p>
    )
  }
  if (offlineReady) {
    return (
      <p role="status" aria-label="App update" className="notice banner floating">
        <span>Ready to open without internet.</span>
        <button className="outline-button" onClick={() => setOfflineReady(false)}>
          OK
        </button>
      </p>
    )
  }
  return null
}
