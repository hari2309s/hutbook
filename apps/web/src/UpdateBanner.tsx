import { AnimatePresence, motion } from "motion/react"
import { NOTICE, OUTLINE_BUTTON } from "./ui/classes.js"
import { useRegisterSW } from "virtual:pwa-register/react"
import { appear } from "./motion.js"
import { isActive } from "./maps/jobs/machine.js"
import { useJobsSummary } from "./maps/jobs/state.js"
import { deviceSlot } from "./platform/slot.js"

// Registers the offline cache and offers updates. A new version never
// replaces the running one until the person taps Reload. While a map
// downloads, it says what reloading does to it (D37).

export function UpdateBanner() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true })
  const current = useJobsSummary(deviceSlot()).current
  const downloading = !!current && (current.state === "queued" || isActive(current.state))

  // One status, always here, so a screen reader hears each notice arrive.
  // Outside setup, it floats in the frame's stack with the map notices
  // (`.frame-notices`), so a map at the top of a screen can't cover it.
  return (
    <div role="status">
      <AnimatePresence mode="popLayout" initial={false}>
        {needRefresh ? (
          <motion.p key="update" layout="position" className={`${NOTICE} banner floating`} {...appear}>
            <span>{downloading ? "A new version of the app is ready. Reloading pauses the map download. It carries on after." : "A new version of the app is ready."}</span>
            <button className={OUTLINE_BUTTON} onClick={() => void updateServiceWorker(true)}>
              Reload
            </button>
          </motion.p>
        ) : offlineReady ? (
          <motion.p key="offline" layout="position" className={`${NOTICE} banner floating`} {...appear}>
            <span>Ready to open without internet.</span>
            <button className={OUTLINE_BUTTON} onClick={() => setOfflineReady(false)}>
              OK
            </button>
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
