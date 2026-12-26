// The frame of the app: the fade, the back button or the name, the menus and
// the opening screen. It needs nothing from Automerge, so it draws at once;
// the screens and the trips come in with Screens.tsx (see loading.ts).
// Automerge's WASM takes a while to compile on a phone, and the page was
// blank until it had.
import { APP_NAME } from "@hutbook/core/brand"
import { LayoutGroup } from "motion/react"
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { DownloadNotice } from "./DownloadNotice.js"
import { openAccount } from "./platform/account.js"
import { BottomNav } from "./BottomNav.js"
import { SideMenu } from "./SideMenu.js"
import { historyHref, hrefFor, hutHref, moneyHref, peopleHref, storyBookHref, storyHref, tripHref, useRoute, type Screen, navigate } from "./nav.js"
import { Opening } from "./Opening.js"
import { UpdateBanner } from "./UpdateBanner.js"
import { useLoaded } from "./loading.js"
import { useSetup } from "./platform/setup.js"
import { useLock } from "./platform/lock.js"
import { deviceSlot, isDemo } from "./platform/slot.js"
import { LeaveDemo } from "./LeaveDemo.js"
import { deviceWord } from "./deviceWord.js"
import { useScreenFocus, useScreenTitle } from "./screenFocus.js"
import { ALERT, ICON_BUTTON } from "./ui/classes.js"

/** Screens about lists, forms or codes: two columns on a tablet (the
 *  `two-columns` rules in styles.css). Clashes get the wide page there too,
 *  but stay one column. */
const TWO_COLUMNS: ReadonlySet<Screen> = new Set<Screen>([
  "search", "new", "ticket", "ideas", "people", "invite", "money", "cost", "history", "guests",
  "sync", "file", "card", "battery", "climb", "book", "test", "list", "account", "login",
])

/** The fade at the top of every screen, behind everything. Its class name
 *  stays for the screens that change it (styles.css). */
const FADE =
  "top-fade absolute z-0 top-0 inset-x-0 h-[calc(230px+env(safe-area-inset-top))] bg-[linear-gradient(var(--fade-start),var(--fade-mid)_55%,var(--page))] pointer-events-none tablet:left-(--side) tablet:h-[calc(360px+env(safe-area-inset-top))]"

/** The square back button, or the name, top left. */
const TOP_BAR =
  "top-bar absolute z-2 top-[calc(20px+env(safe-area-inset-top))] inset-x-4 h-touch flex items-center justify-between pointer-events-none *:pointer-events-auto tablet:left-[calc(var(--side)+var(--gutter)-2px)] tablet:right-(--gutter) tablet:top-[calc(24px+env(safe-area-inset-top))]"

/** The name. A tablet lying down hides it outside first run (styles.css). */
const WORDMARK = "wordmark ml-1 pt-0.5 text-19 font-bold tracking-[-0.02em] text-ink no-underline"

/** The places in the bottom menu, where Settings is the button at the top right on a phone (D45). */
const MENU_PLACES: ReadonlySet<Screen> = new Set<Screen>(["trips", "calendar", "here", "sync"])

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
 * Room for the floating notices below the last thing on a screen, measured
 * as they come and go, never guessed. Set as `--notice-room` on the frame.
 * Driven by the notices' own changes, never a timer (rule 6).
 */
function useNoticeRoom(stack: RefObject<HTMLDivElement | null>, frame: RefObject<HTMLDivElement | null>, shown: boolean) {
  useLayoutEffect(() => {
    const el = stack.current
    if (!shown || !el || typeof ResizeObserver !== "function") return
    let last = -1
    const measure = () => {
      // Only notices that show: a tablet lying down moves the line to the side menu.
      const shown = [...el.querySelectorAll<HTMLElement>(".notice.banner.floating, .download-notices .frame-notice")].filter((n) => n.offsetParent !== null)
      const top = Math.min(...shown.map((n) => n.getBoundingClientRect().top))
      const room = shown.length > 0 ? Math.ceil(el.getBoundingClientRect().bottom - top) + 8 : 0
      if (room === last) return
      last = room
      frame.current?.style.setProperty("--notice-room", `${room}px`)
    }
    const resized = new ResizeObserver(measure)
    resized.observe(el)
    // A notice that has finished going changes no size of its own.
    const changed = new MutationObserver(measure)
    changed.observe(el, { childList: true, subtree: true })
    measure()
    return () => {
      resized.disconnect()
      changed.disconnect()
    }
    // `shown`: the notices aren't on the page while the app is locked or
    // still finding out whether it's set up. Measure again once they are.
  }, [stack, frame, shown])
}

/** First run's screens: no menus, and their back buttons lead through setup. */
const FIRST_RUN: ReadonlySet<Screen> = new Set<Screen>(["welcome", "name", "recovery", "restore", "account", "login"])

export function App() {
  const opening = useLoaded()
  const route = useRoute()
  const { screen } = route
  useScrollPerScreen(screen)
  useScreenFocus(route)
  useScreenTitle()
  const setup = useSetup()
  const lock = useLock(deviceSlot())
  const back = backFor(route, setup.done)
  const demo = isDemo()
  const frame = useRef<HTMLDivElement>(null)
  const notices = useRef<HTMLDivElement>(null)
  useNoticeRoom(notices, frame, setup.known && !lock.locked)

  // An account, only if someone is signed in or just came back from signing
  // in (D21). Then go where the sign-in started.
  useEffect(() => {
    void openAccount().then((after) => {
      if (after) navigate(after, { replace: true })
    })
  }, [])
  // A new phone opening Your trips' address goes on to the welcome screen as
  // soon as its trips are open (Screens.tsx), so it looks like first run
  // while they open. A phone with trips but no setup gets its menus then.
  const firstRun = !setup.done && (FIRST_RUN.has(screen) || (screen === "trips" && opening.state !== "open"))
  const failed = opening.state === "failed" && (
    <p role="alert" className={ALERT}>
      This {deviceWord()} could not open its storage: {opening.error}
    </p>
  )

  if (lock.locked) {
    return (
      <div className="app first-run">
        <div className={FADE} aria-hidden="true" />
        <div className={TOP_BAR}>
          <span className={WORDMARK}>{APP_NAME}</span>
        </div>
        <main className="page">
          {opening.state === "open" ? <opening.value.ui.LockScreen slot={deviceSlot()} device={opening.value.device} /> : (failed || <Opening />)}
        </main>
      </div>
    )
  }

  // Until this phone says whether it's set up (`known`), nothing that depends
  // on it: no menus, no back button, no first-run look, no notices. Only the
  // fade and the opening screen (which shows only if opening is slow). Only
  // on a phone's first start, for a frame or two: after that a copy is kept
  // for the first frame (platform/setup.ts). The same frame throughout, with
  // parts left out, not a different one: the opening screen must stay the
  // same element, or its delay would start again and a slow phone would see
  // it go and come back.
  const known = setup.known

  return (
    // The screen's name lets the tablet layouts pick a shape per screen.
    <div ref={frame} className={`app${known && firstRun ? " first-run" : ""}${TWO_COLUMNS.has(screen) ? " two-columns" : ""}`} data-screen={screen}>
      <div className={FADE} aria-hidden="true" />
      <div className={TOP_BAR}>
        {!known ? null : back ? (
          <a className={ICON_BUTTON} href={back.href} aria-label={back.label}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 4L7 11L14 18" />
            </svg>
          </a>
        ) : (
          <div className="flex items-center gap-2.5">
            <a className={WORDMARK} href={firstRun ? undefined : hrefFor("trips")}>
              {APP_NAME}
            </a>
            {demo && <LeaveDemo className="tablet:hidden" />}
          </div>
        )}
        {/* A tablet lying down has Settings in the side menu instead. */}
        {known && !back && !firstRun && MENU_PLACES.has(screen) && (
          <a className={`${ICON_BUTTON} top-settings mr-1 tablet:hidden`} href={hrefFor("settings")} aria-label="Settings">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M3 7H11M17 7H19M3 15H5M11 15H19" />
              <circle cx="14" cy="7" r="2.6" />
              <circle cx="8" cy="15" r="2.6" />
            </svg>
          </a>
        )}
      </div>

      <main className="page">
        {/* One stack for the frame's notices: a given trip, the update notice
            and the map downloads (D37), so they sit on top of each other and
            move smoothly as they come and go. Never on the lock screen: trip
            names don't show there. */}
        <div
          ref={notices}
          className="frame-notices fixed z-4 inset-x-0 bottom-[calc(16px+60px+10px+env(safe-area-inset-bottom))] w-[calc(100%-32px)] max-w-[448px] mx-auto flex flex-col gap-2 pointer-events-none tablet:left-(--side) tablet:bottom-[calc(24px+env(safe-area-inset-bottom))]"
        >
          {known && opening.state === "open" && !firstRun && screen !== "emergency" && <opening.value.ui.GivenNotices device={opening.value.device} />}
          {known && (
            <LayoutGroup>
              <UpdateBanner />
              <DownloadNotice firstRun={firstRun} />
            </LayoutGroup>
          )}
        </div>
        {/* Only while this phone's storage opens, and gone the moment it has:
            fading out, it sat over the first screen and pushed it down. */}
        {opening.state === "opening" && <Opening />}
        {failed}
        {opening.state === "open" && <opening.value.ui.Screens device={opening.value.device} route={route} setupDone={setup.done} />}
      </main>

      {/* Design 46 has no menu: nothing to tap by mistake. */}
      {known && !firstRun && screen !== "emergency" && (
        <>
          <BottomNav current={screen} />
          <SideMenu current={screen} />
        </>
      )}
    </div>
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
  if ((route.screen === "storyPicked" || route.screen === "storyPhoto" || route.screen === "storyBook") && route.tripId) return { href: storyHref(route.tripId), label: "Back to the book" }
  if (route.screen === "storySave" && route.tripId) return { href: storyBookHref(route.tripId), label: "Back to the pages" }
  if (route.screen === "clash" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "ideas" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "packing" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "money" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  if (route.screen === "cost" && route.tripId) return { href: moneyHref(route.tripId), label: "Back to money" }
  if (route.screen === "day" && route.tripId) return { href: tripHref(route.tripId), label: "Back to the trip" }
  // Place found (59) opens its search again on the day it came from.
  if (route.screen === "place" && route.tripId && route.day) return { href: tripHref(route.tripId, route.day), label: "Back to the results" }
  if (route.screen === "weather" && route.tripId && route.day) return { href: tripHref(route.tripId, route.day), label: "Back to the day" }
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
