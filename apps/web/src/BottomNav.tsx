import { useState } from "react"
import { MenuMark } from "./menuMark.js"
import { goTo, hrefFor, type Screen } from "./nav.js"

// The main menu from the designs (D31, D45): four words and an ink "+" in
// the middle, in a box with rounded corners. The tab you're on is
// highlighted and underlined. On a phone, Settings is the button at the top
// right instead (App.tsx); the side menu on a tablet lists it with the rest.

type Place = "trips" | "calendar" | "here" | "sync" | "settings"

export const places: { screen: Place; label: string }[] = [
  { screen: "trips", label: "Trips" },
  { screen: "calendar", label: "Calendar" },
  { screen: "here", label: "Here" },
  { screen: "sync", label: "Sync" },
  { screen: "settings", label: "Settings" },
]

/** The bottom menu's places: Settings has its own button at the top. */
const BOTTOM = places.filter((p) => p.screen !== "settings")

/** Which tab a screen belongs to. */
const UNDER: Partial<Record<Screen, Place>> = {
  test: "settings",
  install: "settings",
  maps: "settings",
  list: "settings",
  account: "settings",
  login: "settings",
  battery: "settings",
  card: "settings",
  new: "trips",
  search: "trips",
  trip: "trips",
  day: "trips",
  ticket: "trips",
  money: "trips",
  cost: "trips",
  packing: "trips",
  ideas: "trips",
  clash: "trips",
  story: "trips",
  storyPicked: "trips",
  storyPhoto: "trips",
  storyBook: "trips",
  storySave: "trips",
  drive: "trips",
  invite: "trips",
  emergency: "trips",
  hut: "here",
  book: "here",
  climb: "here",
  history: "sync",
  file: "sync",
  getting: "sync",
  savemap: "trips",
  stop: "trips",
  add: "trips",
  people: "trips",
  guests: "trips",
  checkin: "trips",
}

/** The tab a screen sits under, for the highlight. */
export function tabFor(current: Screen): Screen {
  return UNDER[current] ?? current
}

/** Sent when "+" is pressed on a day: the day opens a new line. */
export const ADD_LINE = "hutbook-add-line"

/** Sent when "+" is pressed on the calendar: a new trip, with any days picked there. */
export const PLAN_PICKED = "hutbook-plan-picked"

/** What "+" (or Add) does here: add to the list or the day, or plan a new trip. */
export function addHere(current: Screen) {
  // A day opens a new line where it goes (DayView, design 57).
  if (current === "day") return void dispatchEvent(new Event(ADD_LINE))
  if (current === "calendar") return void dispatchEvent(new Event(PLAN_PICKED))
  const field = current === "list" ? "new-item" : null
  if (!field) return goTo("new")
  // Wait one frame for the screen to show, then put the cursor in the box.
  requestAnimationFrame(() => {
    const input = document.getElementById(field)
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    input?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" })
    input?.focus({ preventScroll: true })
  })
}

export function addLabel(current: Screen): string {
  return current === "list" ? "Add to the list" : current === "day" ? "Add to this day" : "Plan a trip"
}

export function BottomNav({ current }: { current: Screen }) {
  const tab = tabFor(current)
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const link = ({ screen, label }: (typeof places)[number]) => {
    const here = tab === screen
    return (
      <a
        key={screen}
        href={hrefFor(screen)}
        // Shrinks on a narrow phone instead of running out of the menu, with
        // less room around each word on a phone 320 px wide, so all five fit.
        className="relative flex-initial min-w-touch h-[46px] pt-nudge px-[13px] last:px-2.5 max-[360px]:px-1.5 max-[360px]:last:px-1.5 flex items-center justify-center rounded text-ink text-15 font-normal no-underline underline-offset-[5px]"
        aria-current={here ? "page" : undefined}
      >
        {/* Every word has the underline; only the tab you're on shows it, and
            it fades in as the highlight arrives instead of jumping ahead of it. */}
        <span className={`relative [text-decoration-line:underline] underline-offset-[5px] transition-[text-decoration-color] duration-200 ease-out ${here ? "decoration-current" : "decoration-transparent"}`}>{label}</span>
      </a>
    )
  }

  return (
    // The class name stays for the screenshot checks. The bottom menu is the
    // one box with 6 px corners. A tablet lying down has the side menu instead.
    <nav
      ref={setMenu}
      aria-label="Main menu"
      className="bottom-nav fixed z-3 inset-x-0 bottom-[calc(16px+env(safe-area-inset-bottom))] w-[calc(100%-32px)] max-w-[448px] tablet-portrait:max-w-[544px] mx-auto h-[60px] px-1.5 max-[360px]:px-1 flex items-center justify-between bg-menu border border-line rounded-menu tablet:hidden"
    >
      {/* The highlight slides to the tab you're on (menuMark.tsx). */}
      <MenuMark menu={menu} place={tab} className="bg-highlight" />
      {BOTTOM.slice(0, 2).map(link)}
      {/* Positioned, so the highlight passes under "+" on its way between Here and Sync. */}
      <button
        type="button"
        className="relative flex-none w-12 h-12 flex items-center justify-center border-0 rounded bg-action cursor-pointer"
        aria-label={addLabel(current)}
        // On a day or the list, add there. Anywhere else, plan a new trip.
        onClick={() => addHere(current)}
      >
        {/* The colour is on the mark: the global button rule sets the button's own. */}
        <svg aria-hidden="true" className="text-on-action" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M11 4V18M4 11H18" />
        </svg>
      </button>
      {BOTTOM.slice(2).map(link)}
    </nav>
  )
}
