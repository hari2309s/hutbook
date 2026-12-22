import { APP_NAME, TAGLINE } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useSyncExternalStore } from "react"
import { ListView } from "./ListView.js"
import { appear } from "./motion.js"
import { NameField } from "./NameField.js"
import { PairPanel } from "./PairPanel.js"
import { TestPage } from "./testPage/TestPage.js"
import { TripFilePanel } from "./TripFilePanel.js"
import { UpdateBanner } from "./UpdateBanner.js"
import { useDevice } from "./sync/device.js"

function useHash(): string {
  return useSyncExternalStore(
    (cb) => {
      addEventListener("hashchange", cb)
      return () => removeEventListener("hashchange", cb)
    },
    () => location.hash,
  )
}

export function App() {
  const opening = useDevice()
  const onTestPage = useHash() === "#test"

  // The test page opens at its top; going back returns to the same place in the list.
  const listScroll = useRef(0)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (onTestPage) scrollTo(0, 0)
    else scrollTo(0, listScroll.current)
  }, [onTestPage])
  useEffect(() => {
    if (onTestPage) return
    const remember = () => (listScroll.current = scrollY)
    addEventListener("scroll", remember, { passive: true })
    return () => removeEventListener("scroll", remember)
  }, [onTestPage])

  return (
    <div className="app">
      <header className="app-header">
        {onTestPage && (
          <a className="icon-button" href="#" aria-label="Back to the list">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 4L7 11L14 18" />
            </svg>
          </a>
        )}
        <h1>{onTestPage ? "Sync test" : APP_NAME}</h1>
        <span className="spacer" />
        {!onTestPage && (
          <a className="icon-button text" href="#test">
            Test page
          </a>
        )}
      </header>

      <div className="page">
        <UpdateBanner />
        <AnimatePresence mode="wait">
          {opening.state === "opening" && (
            <motion.p key="opening" className="muted" {...appear}>
              Opening the list…
            </motion.p>
          )}
        </AnimatePresence>
        {opening.state === "failed" && (
          <p role="alert" className="alert">
            This phone could not open its storage: {opening.error}
          </p>
        )}
        {opening.state === "open" && (
          <>
            {/* Hidden, not unmounted: leaving would otherwise close a live connection. */}
            <div hidden={onTestPage}>
              <p className="tagline">{TAGLINE}</p>
              <ListView device={opening.value} />
              <PairPanel />
              <TripFilePanel />
              <NameField device={opening.value} />
            </div>
            <AnimatePresence>
              {onTestPage && (
                <motion.div key="test" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={appear.transition}>
                  <TestPage device={opening.value} />
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </div>
  )
}
