import { useRegisterSW } from "virtual:pwa-register/react"

// Registers the offline cache and offers updates. A new version never
// replaces the running one until the person taps Reload.

export function UpdateBanner() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true })

  // One status, always here, so a screen reader hears each notice arrive.
  return (
    <div role="status">
      {needRefresh ? (
        // Both notices float above the bottom menu (outside setup), so a map or
        // anything else at the top of a screen can't cover them.
        <p className="notice banner floating">
          <span>A new version of the app is ready.</span>
          <button className="outline-button" onClick={() => void updateServiceWorker(true)}>
            Reload
          </button>
        </p>
      ) : offlineReady ? (
        <p className="notice banner floating">
          <span>Ready to open without internet.</span>
          <button className="outline-button" onClick={() => setOfflineReady(false)}>
            OK
          </button>
        </p>
      ) : null}
    </div>
  )
}
