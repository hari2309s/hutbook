import { APP_NAME, myTrips, type PlanDoc } from "@hutbook/core"
import { motion } from "motion/react"
import { useEffect, useLayoutEffect, useRef } from "react"
import { AccountScreen } from "./AccountScreen.js"
import { openAccount } from "./platform/account.js"
import { BottomNav } from "./BottomNav.js"
import { SideMenu } from "./SideMenu.js"
import { Headline } from "./Headline.js"
import { NightColours } from "./NightColours.js"
import { ListView } from "./ListView.js"
import { appear, screen as screenMotion } from "./motion.js"
import { Install } from "./Install.js"
import { historyHref, hrefFor, hutHref, moneyHref, peopleHref, tripHref, useRoute, type Screen, navigate } from "./nav.js"
import { Opening } from "./Opening.js"
import { PairPanel } from "./PairPanel.js"
import { Settings } from "./Settings.js"
import { TestPage } from "./testPage/TestPage.js"
import { TripFilePanel } from "./TripFilePanel.js"
import { UpdateBanner } from "./UpdateBanner.js"
import { useArrivals } from "./sync/arrivals.js"
import { useDevice, type Device } from "./sync/device.js"
import { usePeerName } from "./sync/peerStatus.js"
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
import { StopView } from "./trips/StopView.js"
import { PeopleView } from "./trips/PeopleView.js"
import { GuestsView } from "./trips/GuestsView.js"
import { AddView } from "./trips/AddView.js"
import { CostView, MoneyView } from "./trips/MoneyView.js"
import { PackingView } from "./trips/PackingView.js"
import { IdeasView } from "./trips/IdeasView.js"
import { ClashView } from "./trips/ClashView.js"
import { GettingView } from "./trips/GettingView.js"
import { DriveView } from "./trips/DriveView.js"
import { BookView } from "./trips/BookView.js"
import { HutView } from "./trips/HutView.js"
import { InviteView } from "./trips/InviteView.js"
import { CheckInView } from "./trips/CheckInView.js"
import { BatteryView } from "./trips/BatteryView.js"
import { ClimbView, dayNumber } from "./trips/ClimbView.js"
import { HistoryView } from "./trips/HistoryView.js"
import { StoryView } from "./trips/StoryView.js"
import { Areas } from "./maps/AreasScreen.js"
import { CardView } from "./safety/CardView.js"
import { LockScreen } from "./LockScreen.js"
import { useLock } from "./platform/lock.js"
import { deviceSlot } from "./platform/slot.js"
import { SaveTripMap } from "./maps/SaveTripMap.js"
import { Emergency } from "./safety/Emergency.js"
import { Here } from "./maps/Here.js"
import { SearchView } from "./trips/SearchView.js"
import { deviceWord } from "./deviceWord.js"

/** Screens that draw their own headline, under a map or in their own words. */
const OWN_HEADLINE = new Set<Screen>(["guests", "people", "stop", "add", "savemap", "welcome", "trips", "trip", "day", "drive", "ticket", "money", "story", "packing", "battery", "here", "checkin", "climb", ...(__SHOW_DRAFTS__ ? (["emergency"] as const) : [])])
/** Screens whose headline is the trip's name, the hut's, or the day's. */
const TRIP_TITLED = new Set<Screen>(["ideas", "hut"])

/** Each screen's headline. "|" splits it by hand into plain words and the serif half; a line break also starts a new line. */
const TITLES: Record<Screen, string> = {
  account: "Account",
  login: "Log in",
  welcome: APP_NAME,
  name: "What do friends\ncall you?",
  recovery: `If you lose\nthis ${deviceWord()}`,
  restore: "Get your\ntrips back",
  trips: "Your trips",
  new: "Plan a trip",
  trip: "Trip",
  day: "Day",
  ticket: "Your ticket",
  money: "Money for the trip",
  cost: "Add a cost",
  packing: "Packing list",
  ideas: "Ideas for the trip",
  clash: "Booked twice",
  history: "What changed",
  drive: "The drive",
  hut: "The hut ahead",
  book: "The hut book",
  invite: "Invite someone",
  checkin: "Tell someone you’re OK",
  battery: "Battery plan",
  climb: "The climb",
  savemap: "Offline map",
  stop: "Change|this stop",
  people: "Your|people",
  guests: "Wedding|replies",
  add: "Add|to the trip",
  getting: "Getting|your trip",
  story: "The finished trip",
  maps: "Offline maps",
  emergency: "Emergency",
  card: "Emergency card",
  here: "Where you are",
  list: "Sync test list",
  sync: "No internet|needed",
  file: "Send a trip file",
  settings: "Your settings",
  test: "Sync test",
  install: "Put it on your\nhome screen",
  search: "Search|your trips",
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

/**
 * One screen. The next one replaces it in the same frame: nothing waits for
 * the old one to fade out, so moving between screens never shows a blank
 * page (see `screen` in motion.ts).
 */
function Screen({ children }: { children: React.ReactNode }) {
  return <motion.div {...screenMotion}>{children}</motion.div>
}

export function App() {
  const opening = useDevice()
  const syncing = useArrivals()
  const peerName = usePeerName()
  const route = useRoute()
  const { screen } = route
  useScrollPerScreen(screen)
  const setup = useSetup()
  const lock = useLock(deviceSlot())
  const back = backFor(route, setup.done)

  // First open: welcome, unless this phone already has trips.
  useEffect(() => {
    if (opening.state !== "open" || setup.done || screen !== "trips") return
    if (myTrips(opening.value.personal.doc()).length === 0) goTo("welcome")
  }, [opening, setup.done, screen])
  // An account, only if someone is signed in or just came back from signing
  // in (D21). Then go where the sign-in started.
  useEffect(() => {
    void openAccount().then((after) => {
      if (after) navigate(after, { replace: true })
    })
  }, [])
  // Designs 41 to 43: the trail screens are true black in the dark theme (D31).
  useEffect(() => {
    const trail = screen === "climb" || screen === "hut" || screen === "book"
    if (trail) document.documentElement.dataset.trail = "on"
    else delete document.documentElement.dataset.trail
  }, [screen])
  const firstRun = !setup.done && (screen === "welcome" || screen === "name" || screen === "recovery" || screen === "restore" || screen === "account" || screen === "login")

  if (lock.locked) {
    return (
      <div className="app first-run">
        <div className="top-fade" aria-hidden="true" />
        <div className="top-bar">
          <span className="wordmark">{APP_NAME}</span>
        </div>
        <main className="page">
          <LockScreen slot={deviceSlot()} device={opening.state === "open" ? opening.value : undefined} />
        </main>
      </div>
    )
  }

  return (
    // The screen's name lets the tablet layouts pick a shape per screen.
    <div className={`app${firstRun ? " first-run" : ""}`} data-screen={screen}>
      <div className="top-fade" aria-hidden="true" />
      <div className="top-bar">
        {back ? (
          <a className="icon-button" href={back.href} aria-label={back.label}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 4L7 11L14 18" />
            </svg>
          </a>
        ) : (
          <a className="wordmark" href={firstRun ? undefined : hrefFor("trips")}>
            {APP_NAME}
          </a>
        )}
      </div>

      <main className="page">
        <UpdateBanner />
        {!OWN_HEADLINE.has(screen) && opening.state === "open" && (
          <motion.div key={location.pathname} {...screenMotion}>
            {route.tripId && TRIP_TITLED.has(screen) ? (
              <TripTitle device={opening.value} tripId={route.tripId} day={route.day} ideas={screen === "ideas"} hut={screen === "hut" ? route.itemId : undefined} climb={screen === "climb"} />
            ) : (
              <Headline text={screen === "sync" && syncing ? `Syncing|with ${peerName ?? "the other phone"}` : screen === "history" && route.when ? "The trip as it was" : screen === "cost" && route.itemId ? "Correct a cost" : TITLES[screen]} />
            )}
          </motion.div>
        )}
        {/* Only while this phone's storage opens, and gone the moment it has:
            fading out, it sat over the first screen and pushed it down. */}
        {opening.state === "opening" && <Opening />}
        {opening.state === "failed" && (
          <p role="alert" className="alert">
            This {deviceWord()} could not open its storage: {opening.error}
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
            {screen === "welcome" && (
              <Screen key="welcome">
                <Welcome device={opening.value} />
              </Screen>
            )}
            {screen === "name" && (
              <Screen key="name">
                <NameStep device={opening.value} />
              </Screen>
            )}
            {screen === "recovery" && (
              <Screen key="recovery">
                <Recovery device={opening.value} />
              </Screen>
            )}
            {(screen === "account" || screen === "login") && (
              <Screen key="account">
                <AccountScreen device={opening.value} mode={screen === "login" ? "login" : "signup"} />
              </Screen>
            )}
            {screen === "restore" && (
              <Screen key="restore">
                <Restore device={opening.value} />
              </Screen>
            )}
            {screen === "trips" && (
              <Screen key="trips">
                <Home device={opening.value} />
              </Screen>
            )}
            {screen === "new" && (
              <Screen key="new">
                <NewTrip device={opening.value} />
              </Screen>
            )}
            {screen === "trip" && route.tripId && (
              <Screen key={`trip-${route.tripId}`}>
                <TripView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "day" && route.tripId && route.day && (
              <Screen key={`day-${route.tripId}-${route.day}`}>
                <DayView device={opening.value} tripId={route.tripId} day={route.day} />
              </Screen>
            )}
            {screen === "guests" && route.tripId && (
              <Screen key={`guests-${route.tripId}`}>
                <GuestsView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "people" && route.tripId && (
              <Screen key={`people-${route.tripId}`}>
                <PeopleView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "stop" && route.tripId && route.itemId && route.day && (
              <Screen key={`stop-${route.itemId}`}>
                <StopView device={opening.value} tripId={route.tripId} day={route.day} itemId={route.itemId} />
              </Screen>
            )}
            {screen === "add" && route.tripId && (
              <Screen key={`add-${route.tripId}-${route.day ?? ""}`}>
                <AddView device={opening.value} tripId={route.tripId} day={route.day} />
              </Screen>
            )}
            {screen === "ticket" && route.tripId && route.itemId && (
              <Screen key={`ticket-${route.itemId}`}>
                <TicketView device={opening.value} tripId={route.tripId} itemId={route.itemId} />
              </Screen>
            )}
            {screen === "money" && route.tripId && (
              <Screen key={`money-${route.tripId}`}>
                <MoneyView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "cost" && route.tripId && (
              <Screen key={`cost-${route.tripId}-${route.itemId ?? "new"}`}>
                <CostView device={opening.value} tripId={route.tripId} costId={route.itemId} />
              </Screen>
            )}
            {screen === "packing" && route.tripId && (
              <Screen key={`packing-${route.tripId}`}>
                <PackingView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "ideas" && route.tripId && (
              <Screen key={`ideas-${route.tripId}`}>
                <IdeasView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "clash" && route.tripId && route.day && (
              <Screen key={`clash-${route.tripId}-${route.day}`}>
                <ClashView device={opening.value} tripId={route.tripId} day={route.day} />
              </Screen>
            )}
            {screen === "history" && route.tripId && (
              <Screen key={`history-${route.tripId}-${route.when ?? "now"}`}>
                <HistoryView device={opening.value} tripId={route.tripId} when={route.when} />
              </Screen>
            )}
            {screen === "drive" && route.tripId && route.day && (
              <Screen key={`drive-${route.tripId}-${route.day}`}>
                <DriveView device={opening.value} tripId={route.tripId} day={route.day} />
              </Screen>
            )}
            {screen === "story" && route.tripId && (
              <Screen key={`story-${route.tripId}`}>
                <StoryView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "hut" && route.tripId && route.itemId && (
              <Screen key={`hut-${route.tripId}-${route.itemId}`}>
                <HutView device={opening.value} tripId={route.tripId} itemId={route.itemId} />
              </Screen>
            )}
            {screen === "book" && route.tripId && route.itemId && (
              <Screen key={`book-${route.tripId}-${route.itemId}`}>
                <BookView device={opening.value} tripId={route.tripId} itemId={route.itemId} />
              </Screen>
            )}
            {screen === "checkin" && route.tripId && (
              <Screen key={`checkin-${route.tripId}`}>
                <CheckInView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "invite" && route.tripId && (
              <Screen key={`invite-${route.tripId}`}>
                <InviteView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "battery" && (
              <Screen key={`battery-${route.tripId ?? ""}`}>
                <BatteryView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "getting" && route.tripId && (
              <Screen key={`getting-${route.tripId}`}>
                <GettingView device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "savemap" && route.tripId && (
              <Screen key={`savemap-${route.tripId}`}>
                <SaveTripMap device={opening.value} tripId={route.tripId} />
              </Screen>
            )}
            {screen === "climb" && route.tripId && route.day && (
              <Screen key={`climb-${route.tripId}-${route.day}`}>
                <ClimbView device={opening.value} tripId={route.tripId} day={route.day} />
              </Screen>
            )}
            {screen === "card" && (
              <Screen key="card">
                <CardView device={opening.value} />
              </Screen>
            )}
            {screen === "maps" && (
              <Screen key="maps">
                <Areas device={opening.value} />
              </Screen>
            )}
            {screen === "here" && (
              <Screen key="here">
                <Here device={opening.value} />
              </Screen>
            )}
            {screen === "emergency" && (
              <Screen key="emergency">
                {__SHOW_DRAFTS__ ? <Emergency device={opening.value} tripId={route.tripId} /> : <p className="empty">This page isn’t ready yet.</p>}
              </Screen>
            )}
            {screen === "search" && (
              <Screen key="search">
                <SearchView device={opening.value} />
              </Screen>
            )}
            {screen === "install" && (
              <Screen key="install">
                <Install />
              </Screen>
            )}
            {screen === "test" && (
              <Screen key="test">
                <TestPage device={opening.value} />
              </Screen>
            )}
          </>
        )}
      </main>

      {/* Design 46 has no menu: nothing to tap by mistake. */}
      {!firstRun && screen !== "emergency" && (
        <>
          <BottomNav current={screen} />
          <SideMenu current={screen} />
        </>
      )}
      {opening.state === "open" && <NightColours device={opening.value} />}
    </div>
  )
}

function Shown({ when, children }: { when: boolean; children: React.ReactNode }) {
  return (
    // No fade: shown again, it is there at once, like any other screen.
    <motion.div hidden={!when} initial={false} animate={when ? { y: 0 } : { y: 6 }} transition={appear.transition}>
      {children}
    </motion.div>
  )
}

function backFor(route: ReturnType<typeof useRoute>, setupDone: boolean): { href: string; label: string } | null {
  if (route.screen === "test" || route.screen === "install" || route.screen === "list") return { href: hrefFor("settings"), label: "Back to settings" }
  if (route.screen === "new" || route.screen === "trip" || route.screen === "search") return { href: hrefFor("trips"), label: "Back to your trips" }
  if ((route.screen === "stop" || route.screen === "add") && route.tripId) return { href: tripHref(route.tripId, route.day), label: route.day ? "Back to the day" : "Back to the trip" }
  if (route.screen === "ticket" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "history" && route.tripId)
    return route.when ? { href: historyHref(route.tripId), label: "Back to what changed" } : { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "book" && route.tripId && route.itemId) return { href: hutHref(route.tripId, route.itemId), label: "Back to the hut" }
  if (route.screen === "checkin" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "invite" && route.tripId) return { href: peopleHref(route.tripId), label: "Back to your people" }
  if (route.screen === "guests" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "people" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "hut" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "battery") return route.tripId ? { href: tripHref(route.tripId), label: "Back to the trip" } : { href: hrefFor("settings"), label: "Back to settings" }
  if (route.screen === "getting") return { href: hrefFor("sync"), label: "Back to sync" }
  if (route.screen === "savemap" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "climb" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "drive" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "story" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "clash" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "ideas" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "packing" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "money" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "cost" && route.tripId) return { href: moneyHref(route.tripId), label: "Back to money" }
  if (route.screen === "day" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "name" && setupDone) return { href: hrefFor("settings"), label: "Back to settings" }
  if (route.screen === "name" || route.screen === "restore") return { href: hrefFor("welcome"), label: "Back" }
  if (route.screen === "account" || route.screen === "login") return setupDone ? { href: hrefFor("settings"), label: "Back to settings" } : { href: hrefFor("welcome"), label: "Back" }
  if (route.screen === "recovery") return setupDone ? { href: hrefFor("settings"), label: "Back to settings" } : { href: hrefFor("name"), label: "Back" }
  if (route.screen === "emergency") return route.tripId ? { href: tripHref(route.tripId), label: "Back to the trip" } : { href: hrefFor("trips"), label: "Back to your trips" }
  if (route.screen === "card") return { href: hrefFor("settings"), label: "Back to settings" }
  if (route.screen === "maps") return { href: hrefFor("settings"), label: "Back to settings" }
  if (route.screen === "file") return { href: hrefFor("sync"), label: "Back to sync" }
  return null
}

/** The trip's name, the hut's, or the day's, as the headline. */
function TripTitle({ device, tripId, day, ideas, hut, climb }: { device: Device; tripId: string; day?: string; ideas?: boolean; hut?: string; climb?: boolean }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  return <Headline text={tripTitle(plan, day, { ideas, hut, climb })} />
}

function tripTitle(plan: PlanDoc | undefined, day: string | undefined, { ideas, hut, climb }: { ideas?: boolean; hut?: string; climb?: boolean }): string {
  if (hut) {
    const item = plan?.items[hut]
    return item ? item.text || item.place?.name.split(",")[0] || "The hut" : "The hut"
  }
  if (climb && day) {
    const n = plan ? dayNumber(plan, day) : 0
    return n > 0 ? `Day ${n}, the climb` : "The climb"
  }
  if (ideas) return plan ? `Ideas for ${plan.where?.name.split(",")[0] || plan.name}` : "Ideas"
  if (day) return day === "none" ? "Not on a day yet" : formatDay(day)
  return plan?.name ?? "Trip"
}
