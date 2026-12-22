import { APP_NAME } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useLayoutEffect, useRef } from "react"
import { BottomNav } from "./BottomNav.js"
import { ListView } from "./ListView.js"
import { appear } from "./motion.js"
import { Install } from "./Install.js"
import { hrefFor, useScreen, type Screen } from "./nav.js"
import { Opening } from "./Opening.js"
import { PairPanel } from "./PairPanel.js"
import { Settings } from "./Settings.js"
import { TestPage } from "./testPage/TestPage.js"
import { TripFilePanel } from "./TripFilePanel.js"
import { UpdateBanner } from "./UpdateBanner.js"
import { useDevice } from "./sync/device.js"

const TITLES: Record<Screen, string> = {
  list: APP_NAME,
  sync: "Sync",
  file: "Trip file",
  settings: "Settings",
  test: "Sync test",
  install: "Install",
}

/** Each screen keeps its own place when you come back to it. */
function useScrollPerScreen(screen: Screen) {
  const positions = useRef(new Map<Screen, number>())
  const shown = useRef(screen)
  useLayoutEffect(() => {
    if (shown.current === screen) return
    positions.current.set(shown.current, scrollY)
    shown.current = screen
    scrollTo(0, positions.current.get(screen) ?? 0)
  }, [screen])
}

export function App() {
  const opening = useDevice()
  const screen = useScreen()
  useScrollPerScreen(screen)

  return (
    <div className="app">
      <header className="app-header">
        {(screen === "test" || screen === "install") && (
          <a className="icon-button" href={hrefFor("settings")} aria-label="Back to settings">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 4L7 11L14 18" />
            </svg>
          </a>
        )}
        <h1>{TITLES[screen]}</h1>
      </header>

      <main className="page">
        <UpdateBanner />
        <AnimatePresence mode="wait" initial={false}>
          {opening.state === "opening" && <Opening key="opening" />}
        </AnimatePresence>
        {opening.state === "failed" && (
          <p role="alert" className="alert">
            This phone could not open its storage: {opening.error}
          </p>
        )}
        {opening.state === "open" && (
          <>
            {/* Hidden, not unmounted: leaving a screen must not drop a live connection. */}
            <Shown when={screen === "list"}>
              <ListView device={opening.value} />
            </Shown>
            <Shown when={screen === "sync"}>
              <PairPanel />
            </Shown>
            <Shown when={screen === "file"}>
              <TripFilePanel />
            </Shown>
            <Shown when={screen === "settings"}>
              <Settings device={opening.value} visible={screen === "settings"} />
            </Shown>
            {screen === "install" && (
              <motion.div key="install" {...appear}>
                <Install />
              </motion.div>
            )}
            {screen === "test" && (
              <motion.div key="test" {...appear}>
                <TestPage device={opening.value} />
              </motion.div>
            )}
          </>
        )}
      </main>

      <BottomNav current={screen} />
    </div>
  )
}

function Shown({ when, children }: { when: boolean; children: React.ReactNode }) {
  return (
    <motion.div hidden={!when} initial={false} animate={when ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }} transition={appear.transition}>
      {children}
    </motion.div>
  )
}
