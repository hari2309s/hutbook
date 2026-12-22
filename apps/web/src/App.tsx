import { APP_NAME, myTrips, type PlanDoc } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useLayoutEffect, useRef } from "react"
import { BottomNav } from "./BottomNav.js"
import { ListView } from "./ListView.js"
import { appear, screen as screenMotion } from "./motion.js"
import { Install } from "./Install.js"
import { hrefFor, tripHref, useRoute, type Screen } from "./nav.js"
import { Opening } from "./Opening.js"
import { PairPanel } from "./PairPanel.js"
import { Settings } from "./Settings.js"
import { TestPage } from "./testPage/TestPage.js"
import { TripFilePanel } from "./TripFilePanel.js"
import { UpdateBanner } from "./UpdateBanner.js"
import { useDevice, type Device } from "./sync/device.js"
import { useDoc, usePlan } from "./sync/trips.js"
import { DayView } from "./trips/DayView.js"
import { formatDay } from "./trips/format.js"
import { Home } from "./trips/Home.js"
import { NameStep, Recovery, Restore, Welcome } from "./setup/Setup.js"
import { useSetup } from "./platform/setup.js"
import { goTo } from "./nav.js"
import { NewTrip } from "./trips/NewTrip.js"
import { TripView } from "./trips/TripView.js"
import { TicketView } from "./trips/TicketView.js"
import { Areas } from "./maps/AreasScreen.js"
import { Emergency } from "./safety/Emergency.js"
import { NetworkBadge } from "./NetworkBadge.js"
import { Here } from "./maps/Here.js"

const TITLES: Record<Screen, string> = {
  welcome: APP_NAME,
  name: "Your name",
  recovery: "Way back in",
  restore: "Get your trips back",
  trips: "Your trips",
  new: "Plan a trip",
  trip: "Trip",
  day: "Day",
  ticket: "Ticket",
  maps: "Offline maps",
  emergency: "Emergency",
  here: "Here",
  list: "Sync test list",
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
  const route = useRoute()
  const { screen } = route
  useScrollPerScreen(screen)
  const setup = useSetup()
  const back = backFor(route, setup.done)

  // First open: welcome, unless this phone already has trips.
  useEffect(() => {
    if (opening.state !== "open" || setup.done || screen !== "trips") return
    if (myTrips(opening.value.personal.doc()).length === 0) goTo("welcome")
  }, [opening, setup.done, screen])
  const firstRun = !setup.done && (screen === "welcome" || screen === "name" || screen === "recovery" || screen === "restore")

  return (
    <div className="app">
      <header className="app-header">
        {back && (
          <a className="icon-button" href={back.href} aria-label={back.label}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 4L7 11L14 18" />
            </svg>
          </a>
        )}
        <h1>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={location.hash || "#"} className="title-text" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}>
          {route.tripId && route.screen !== "ticket" && route.screen !== "emergency" && opening.state === "open" ? (
            <TripTitle device={opening.value} tripId={route.tripId} day={route.day} />
          ) : (
            TITLES[screen]
          )}
            </motion.span>
          </AnimatePresence>
        </h1>
        <NetworkBadge />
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
            <AnimatePresence mode="wait" initial={false}>
            {screen === "welcome" && (
              <motion.div key="welcome" {...screenMotion}>
                <Welcome />
              </motion.div>
            )}
            {screen === "name" && (
              <motion.div key="name" {...screenMotion}>
                <NameStep device={opening.value} />
              </motion.div>
            )}
            {screen === "recovery" && (
              <motion.div key="recovery" {...screenMotion}>
                <Recovery device={opening.value} />
              </motion.div>
            )}
            {screen === "restore" && (
              <motion.div key="restore" {...screenMotion}>
                <Restore device={opening.value} />
              </motion.div>
            )}
            {screen === "trips" && (
              <motion.div key="trips" {...screenMotion}>
                <Home device={opening.value} />
              </motion.div>
            )}
            {screen === "new" && (
              <motion.div key="new" {...screenMotion}>
                <NewTrip device={opening.value} />
              </motion.div>
            )}
            {screen === "trip" && route.tripId && (
              <motion.div key={`trip-${route.tripId}`} {...screenMotion}>
                <TripView device={opening.value} tripId={route.tripId} />
              </motion.div>
            )}
            {screen === "day" && route.tripId && route.day && (
              <motion.div key={`day-${route.tripId}-${route.day}`} {...screenMotion}>
                <DayView device={opening.value} tripId={route.tripId} day={route.day} />
              </motion.div>
            )}
            {screen === "ticket" && route.tripId && route.itemId && (
              <motion.div key={`ticket-${route.itemId}`} {...screenMotion}>
                <TicketView device={opening.value} tripId={route.tripId} itemId={route.itemId} />
              </motion.div>
            )}
            {screen === "maps" && (
              <motion.div key="maps" {...screenMotion}>
                <Areas device={opening.value} />
              </motion.div>
            )}
            {screen === "here" && (
              <motion.div key="here" {...screenMotion}>
                <Here device={opening.value} />
              </motion.div>
            )}
            {screen === "emergency" && (
              <motion.div key="emergency" {...screenMotion}>
                {__SHOW_DRAFTS__ ? <Emergency device={opening.value} tripId={route.tripId} /> : <p className="empty">This page isn’t ready yet.</p>}
              </motion.div>
            )}
            {screen === "install" && (
              <motion.div key="install" {...screenMotion}>
                <Install />
              </motion.div>
            )}
            {screen === "test" && (
              <motion.div key="test" {...screenMotion}>
                <TestPage device={opening.value} />
              </motion.div>
            )}
            </AnimatePresence>
          </>
        )}
      </main>

      {!firstRun && <BottomNav current={screen} />}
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

function backFor(route: ReturnType<typeof useRoute>, setupDone: boolean): { href: string; label: string } | null {
  if (route.screen === "test" || route.screen === "install" || route.screen === "list") return { href: hrefFor("settings"), label: "Back to settings" }
  if (route.screen === "new" || route.screen === "trip") return { href: hrefFor("trips"), label: "Back to your trips" }
  if (route.screen === "ticket" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "day" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "name" || route.screen === "restore") return { href: hrefFor("welcome"), label: "Back" }
  if (route.screen === "recovery") return setupDone ? { href: hrefFor("settings"), label: "Back to settings" } : { href: hrefFor("name"), label: "Back" }
  if (route.screen === "emergency") return route.tripId ? { href: tripHref(route.tripId), label: "Back to the trip" } : { href: hrefFor("trips"), label: "Back to your trips" }
  if (route.screen === "maps") return { href: hrefFor("settings"), label: "Back to settings" }
  if (route.screen === "file") return { href: hrefFor("sync"), label: "Back to sync" }
  return null
}

/** The trip's name, or the day, as the header title. */
function TripTitle({ device, tripId, day }: { device: Device; tripId: string; day?: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (day) return <>{day === "none" ? "Not on a day yet" : formatDay(day)}</>
  return <>{plan?.name ?? "Trip"}</>
}
