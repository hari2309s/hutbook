import { APP_NAME, dayNumber, type PlanDoc } from "@hutbook/core"
import { motion } from "motion/react"
import { createElement, lazy, Suspense, useEffect, useLayoutEffect, useState, type ComponentType } from "react"
import { Headline } from "./Headline.js"
import { NightColours } from "./NightColours.js"
import { ListView } from "./ListView.js"
import { appear, screen as screenMotion } from "./motion.js"
import { hrefFor, navigate, routeFor, type Route, type Screen } from "./nav.js"
import { PairPanel } from "./PairPanel.js"
import { Settings } from "./Settings.js"
import { TripFilePanel } from "./TripFilePanel.js"
import { useArrivals } from "./sync/arrivals.js"
import { type Device } from "./sync/device.js"
import { usePeerName } from "./sync/peerStatus.js"
import { hasTrips, useDoc, usePlan } from "./sync/trips.js"
import { CalendarView } from "./calendar/CalendarView.js"
import { DayView } from "./trips/DayView.js"
import { formatDay } from "./trips/format.js"
import { Home } from "./trips/Home.js"
import { NameStep, Recovery, Restore, Welcome } from "./setup/Setup.js"
import { NewTrip } from "./trips/NewTrip.js"
import { TripView } from "./trips/TripView.js"
import { TicketView } from "./trips/TicketView.js"
import { StopView } from "./trips/StopView.js"
import { PeopleView } from "./trips/PeopleView.js"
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
import { ClimbView } from "./trips/ClimbView.js"
import { Areas } from "./maps/AreasScreen.js"
import { CardView } from "./safety/CardView.js"
import { SaveTripMap } from "./maps/SaveTripMap.js"
import { Emergency } from "./safety/Emergency.js"
import { Here } from "./maps/Here.js"
import { SearchView } from "./trips/SearchView.js"
import { deviceWord } from "./deviceWord.js"
import { EMPTY } from "./ui/classes.js"

// Everything that needs the trips, and so Automerge and its WASM. App.tsx
// loads this after it has drawn the frame and the opening screen, so a cold
// start is never a blank page while the WASM compiles.

export { getDevice } from "./sync/device.js"
export { LockScreen } from "./LockScreen.js"
export { GivenNotices } from "./GivenNotice.js"
// Map downloads run outside the screens, from the moment the device opens (D37).
export { startMapJobs } from "./maps/jobs/runner.js"

/**
 * A screen few people open, kept out of the code the app starts with. Until
 * it is here, its headline stands in (see `Later`). But some screens write
 * their own headline from the trip ("Four days, one book" for the finished
 * trip), so the stand-in flashed the wrong words first. `preload` fetches it
 * ahead, and once it is here the screen draws at once, with no stand-in.
 */
function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | undefined
  let loading: Promise<void> | undefined
  const preload = (): Promise<void> =>
    (loading ??= load().then(
      (screen) => {
        loaded = screen
      },
      (e: unknown) => {
        // Not fetched (an update on its way, say): try again when it's shown.
        loading = undefined
        throw e
      },
    ))
  const Lazy = lazy(async () => {
    await preload()
    return { default: loaded! }
  }) as unknown as ComponentType<P>
  function LaterScreen(props: P) {
    // Picked once for each screen shown: changing from one to the other
    // would draw the screen afresh and lose what was typed.
    const [screen] = useState(() => loaded ?? Lazy)
    return createElement(screen, props)
  }
  return Object.assign(LaterScreen, { preload })
}

const AccountScreen = later(() => import("./AccountScreen.js").then((m) => m.AccountScreen))
const Install = later(() => import("./Install.js").then((m) => m.Install))
const TestPage = later(() => import("./testPage/TestPage.js").then((m) => m.TestPage))
const GuestsView = later(() => import("./trips/GuestsView.js").then((m) => m.GuestsView))
const HistoryView = later(() => import("./trips/HistoryView.js").then((m) => m.HistoryView))
const StoryView = later(() => import("./trips/StoryView.js").then((m) => m.StoryView))
const PickedPhotos = later(() => import("./photos/PickedPhotos.js").then((m) => m.PickedPhotos))
const PhotoView = later(() => import("./photos/PhotoView.js").then((m) => m.PhotoView))
const BookPreview = later(() => import("./book/BookScreens.js").then((m) => m.BookPreview))
const SaveBook = later(() => import("./book/BookScreens.js").then((m) => m.SaveBook))
const PlaceFound = later(() => import("./trips/PlaceFound.js").then((m) => m.PlaceFound))
const WeatherView = later(() => import("./weather/WeatherView.js").then((m) => m.WeatherView))

const LATER: Partial<Record<Screen, { preload(): Promise<void> }>> = {
  account: AccountScreen,
  login: AccountScreen,
  install: Install,
  test: TestPage,
  guests: GuestsView,
  history: HistoryView,
  story: StoryView,
  storyPicked: PickedPhotos,
  storyPhoto: PhotoView,
  storyBook: BookPreview,
  storySave: SaveBook,
  place: PlaceFound,
  weather: WeatherView,
}

/**
 * The screen at this address, fetched while the trips open (loading.ts), so
 * a refresh draws it straight away. Never fails: a screen that couldn't be
 * fetched now is fetched again when it's shown.
 */
export function preloadScreen(path: string): Promise<void> {
  return LATER[routeFor(path).screen]?.preload().catch(() => undefined) ?? Promise.resolve()
}

/** The rest, from this phone's own copy, once the first screen is up: when the phone is next idle, where it can say so. */
function preloadLaterScreens() {
  const fetchAll = () => {
    for (const s of new Set(Object.values(LATER))) void s.preload().catch(() => undefined)
  }
  if (typeof requestIdleCallback === "function") requestIdleCallback(fetchAll)
  else fetchAll()
}

/** Screens that draw their own headline, under a map or in their own words. */
const OWN_HEADLINE = new Set<Screen>(["calendar", "guests","people", "stop", "add", "savemap", "welcome", "trips", "trip", "day", "drive", "ticket", "money", "story", "storyPicked", "storyPhoto", "storyBook", "packing", "battery", "here", "checkin", "climb", "place", "weather", ...(__SHOW_DRAFTS__ ? (["emergency"] as const) : [])])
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
  calendar: "Your|calendar",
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
  storyPicked: "Photos,|by day",
  storyPhoto: "Photo",
  storyBook: "Read it|first",
  storySave: "Save|the book",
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
  place: "Place|found",
  weather: "Weather|for the day",
}

/**
 * One screen. The next one replaces it in the same frame: nothing waits for
 * the old one to fade out, so moving between screens never shows a blank
 * page (see `screen` in motion.ts).
 */
function Screen({ children }: { children: React.ReactNode }) {
  return <motion.div {...screenMotion}>{children}</motion.div>
}

/** A screen loaded the first time it opens. Its headline stands in until then, if the screen draws its own. */
function Later({ screen, children }: { screen: Screen; children: React.ReactNode }) {
  return <Suspense fallback={OWN_HEADLINE.has(screen) ? <Headline text={TITLES[screen]} /> : null}>{children}</Suspense>
}

/** The headline and the screen for this address, once the trips are open. */
export function Screens({ device, route, setupDone }: { device: Device; route: Route; setupDone: boolean }) {
  const syncing = useArrivals()
  const peerName = usePeerName()
  const { screen } = route

  // First open: welcome, unless this phone already has trips. Decided here,
  // so Your trips is never drawn on the way, and moved before the frame is
  // painted. In place of the address, so Back doesn't land on it and bounce.
  const toWelcome = !setupDone && screen === "trips" && !hasTrips(device)
  useLayoutEffect(() => {
    if (toWelcome) navigate(hrefFor("welcome"), { replace: true })
  }, [toWelcome])

  // Once the first screen is up, the screens loaded later are fetched from
  // this phone, so opening one never shows a stand-in headline first.
  useEffect(() => preloadLaterScreens(), [])

  return (
    <>
      {!OWN_HEADLINE.has(screen) && (
        <motion.div key={location.pathname} {...screenMotion}>
          {route.tripId && TRIP_TITLED.has(screen) ? (
            <TripTitle device={device} tripId={route.tripId} day={route.day} ideas={screen === "ideas"} hut={screen === "hut" ? route.itemId : undefined} climb={screen === "climb"} />
          ) : (
            <Headline text={screen === "sync" && syncing ? `Syncing|with ${peerName ?? "the other phone"}` : screen === "history" && route.when ? "The trip as it was" : screen === "cost" && route.itemId ? "Correct a cost" : TITLES[screen]} className={screen === "emergency" || screen === "card" ? "emergency-headline" : undefined} />
          )}
        </motion.div>
      )}
      {/* Hidden, not unmounted: leaving a screen must not drop a live connection. */}
      <Shown when={screen === "list"}>
        <ListView device={device} />
      </Shown>
      <Shown when={screen === "sync"}>
        <PairPanel />
      </Shown>
      <Shown when={screen === "file"}>
        <TripFilePanel />
      </Shown>
      <Shown when={screen === "settings"}>
        <Settings device={device} visible={screen === "settings"} />
      </Shown>
      {screen === "welcome" && (
        <Screen key="welcome">
          <Welcome device={device} />
        </Screen>
      )}
      {screen === "name" && (
        <Screen key="name">
          <NameStep device={device} />
        </Screen>
      )}
      {screen === "recovery" && (
        <Screen key="recovery">
          <Recovery device={device} />
        </Screen>
      )}
      {(screen === "account" || screen === "login") && (
        <Screen key="account">
          <Later screen={screen}>
            <AccountScreen device={device} mode={screen === "login" ? "login" : "signup"} />
          </Later>
        </Screen>
      )}
      {screen === "restore" && (
        <Screen key="restore">
          <Restore device={device} />
        </Screen>
      )}
      {screen === "trips" && !toWelcome && (
        <Screen key="trips">
          <Home device={device} />
        </Screen>
      )}
      {screen === "calendar" && (
        <Screen key="calendar">
          <CalendarView device={device} />
        </Screen>
      )}
      {screen === "new" && (
        <Screen key="new">
          <NewTrip device={device} />
        </Screen>
      )}
      {screen === "trip" && route.tripId && (
        <Screen key={`trip-${route.tripId}`}>
          <TripView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "day" && route.tripId && route.day && (
        <Screen key={`day-${route.tripId}-${route.day}`}>
          <DayView device={device} tripId={route.tripId} day={route.day} />
        </Screen>
      )}
      {screen === "place" && route.tripId && route.day && (
        <Screen key={`place-${route.tripId}-${route.day}`}>
          <Later screen={screen}>
            <PlaceFound device={device} tripId={route.tripId} day={route.day} />
          </Later>
        </Screen>
      )}
      {screen === "weather" && route.tripId && route.day && (
        <Screen key={`weather-${route.tripId}-${route.day}`}>
          <Later screen={screen}>
            <WeatherView device={device} tripId={route.tripId} day={route.day} />
          </Later>
        </Screen>
      )}
      {screen === "guests" && route.tripId && (
        <Screen key={`guests-${route.tripId}`}>
          <Later screen={screen}>
            <GuestsView device={device} tripId={route.tripId} />
          </Later>
        </Screen>
      )}
      {screen === "people" && route.tripId && (
        <Screen key={`people-${route.tripId}`}>
          <PeopleView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "stop" && route.tripId && route.itemId && route.day && (
        <Screen key={`stop-${route.itemId}`}>
          <StopView device={device} tripId={route.tripId} day={route.day} itemId={route.itemId} />
        </Screen>
      )}
      {screen === "add" && route.tripId && (
        <Screen key={`add-${route.tripId}-${route.day ?? ""}`}>
          <AddView device={device} tripId={route.tripId} day={route.day} />
        </Screen>
      )}
      {screen === "ticket" && route.tripId && route.itemId && (
        <Screen key={`ticket-${route.itemId}`}>
          <TicketView device={device} tripId={route.tripId} itemId={route.itemId} />
        </Screen>
      )}
      {screen === "money" && route.tripId && (
        <Screen key={`money-${route.tripId}`}>
          <MoneyView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "cost" && route.tripId && (
        <Screen key={`cost-${route.tripId}-${route.itemId ?? "new"}`}>
          <CostView device={device} tripId={route.tripId} costId={route.itemId} />
        </Screen>
      )}
      {screen === "packing" && route.tripId && (
        <Screen key={`packing-${route.tripId}`}>
          <PackingView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "ideas" && route.tripId && (
        <Screen key={`ideas-${route.tripId}`}>
          <IdeasView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "clash" && route.tripId && route.day && (
        <Screen key={`clash-${route.tripId}-${route.day}`}>
          <ClashView device={device} tripId={route.tripId} day={route.day} />
        </Screen>
      )}
      {screen === "history" && route.tripId && (
        <Screen key={`history-${route.tripId}-${route.when ?? "now"}`}>
          <Later screen={screen}>
            <HistoryView device={device} tripId={route.tripId} when={route.when} />
          </Later>
        </Screen>
      )}
      {screen === "drive" && route.tripId && route.day && (
        <Screen key={`drive-${route.tripId}-${route.day}`}>
          <DriveView device={device} tripId={route.tripId} day={route.day} />
        </Screen>
      )}
      {screen === "story" && route.tripId && (
        <Screen key={`story-${route.tripId}`}>
          <Later screen={screen}>
            <StoryView device={device} tripId={route.tripId} />
          </Later>
        </Screen>
      )}
      {screen === "storyPicked" && route.tripId && (
        <Screen key={`story-picked-${route.tripId}`}>
          <Later screen={screen}>
            <PickedPhotos device={device} tripId={route.tripId} />
          </Later>
        </Screen>
      )}
      {screen === "storyPhoto" && route.tripId && route.itemId && (
        <Screen key={`story-photo-${route.itemId}`}>
          <Later screen={screen}>
            <PhotoView device={device} tripId={route.tripId} photoId={route.itemId} />
          </Later>
        </Screen>
      )}
      {screen === "storyBook" && route.tripId && (
        <Screen key={`story-book-${route.tripId}`}>
          <Later screen={screen}>
            <BookPreview device={device} tripId={route.tripId} />
          </Later>
        </Screen>
      )}
      {screen === "storySave" && route.tripId && (
        <Screen key={`story-save-${route.tripId}`}>
          <Later screen={screen}>
            <SaveBook device={device} tripId={route.tripId} />
          </Later>
        </Screen>
      )}
      {screen === "hut" && route.tripId && route.itemId && (
        <Screen key={`hut-${route.tripId}-${route.itemId}`}>
          <HutView device={device} tripId={route.tripId} itemId={route.itemId} />
        </Screen>
      )}
      {screen === "book" && route.tripId && route.itemId && (
        <Screen key={`book-${route.tripId}-${route.itemId}`}>
          <BookView device={device} tripId={route.tripId} itemId={route.itemId} />
        </Screen>
      )}
      {screen === "checkin" && route.tripId && (
        <Screen key={`checkin-${route.tripId}`}>
          <CheckInView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "invite" && route.tripId && (
        <Screen key={`invite-${route.tripId}`}>
          <InviteView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "battery" && (
        <Screen key={`battery-${route.tripId ?? ""}`}>
          <BatteryView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "getting" && route.tripId && (
        <Screen key={`getting-${route.tripId}`}>
          <GettingView device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "savemap" && route.tripId && (
        <Screen key={`savemap-${route.tripId}`}>
          <SaveTripMap device={device} tripId={route.tripId} />
        </Screen>
      )}
      {screen === "climb" && route.tripId && route.day && (
        <Screen key={`climb-${route.tripId}-${route.day}`}>
          <ClimbView device={device} tripId={route.tripId} day={route.day} />
        </Screen>
      )}
      {screen === "card" && (
        <Screen key="card">
          <CardView device={device} />
        </Screen>
      )}
      {screen === "maps" && (
        <Screen key="maps">
          <Areas device={device} />
        </Screen>
      )}
      {screen === "here" && (
        <Screen key="here">
          <Here device={device} />
        </Screen>
      )}
      {screen === "emergency" && (
        <Screen key="emergency">
          {__SHOW_DRAFTS__ ? <Emergency device={device} tripId={route.tripId} /> : <p className={EMPTY}>This page isn’t ready yet.</p>}
        </Screen>
      )}
      {screen === "search" && (
        <Screen key="search">
          <SearchView device={device} />
        </Screen>
      )}
      {screen === "install" && (
        <Screen key="install">
          <Later screen={screen}>
            <Install />
          </Later>
        </Screen>
      )}
      {screen === "test" && (
        <Screen key="test">
          <Later screen={screen}>
            <TestPage device={device} />
          </Later>
        </Screen>
      )}
      {/* Draws nothing: it only follows night and day for the colours. */}
      <NightColours device={device} />
    </>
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
