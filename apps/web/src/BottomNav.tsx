import { motion } from "motion/react"
import { settle } from "./motion.js"
import { goTo, hrefFor, type Screen } from "./nav.js"

// The main menu from the designs (D31): four words and an ink "+" in the
// middle, in a box with rounded corners. The tab you're on is highlighted
// and underlined.

type Place = "trips" | "here" | "sync" | "settings"

export const places: { screen: Place; label: string }[] = [
  { screen: "trips", label: "Trips" },
  { screen: "here", label: "Here" },
  { screen: "sync", label: "Sync" },
  { screen: "settings", label: "Settings" },
]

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

/** What "+" (or Add) does here: add to the list or the day, or plan a new trip. */
export function addHere(current: Screen) {
  const field = current === "list" ? "new-item" : current === "day" ? "new-plan-item" : null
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
  const link = ({ screen, label }: (typeof places)[number]) => {
    const here = tab === screen
    return (
      <a key={screen} href={hrefFor(screen)} className={`nav-item${here ? " here" : ""}`} aria-current={here ? "page" : undefined}>
        {here && <motion.span className="nav-mark" layoutId="nav-mark" transition={settle} />}
        <span className="nav-word">{label}</span>
      </a>
    )
  }

  return (
    <nav aria-label="Main menu" className="bottom-nav">
      {places.slice(0, 2).map(link)}
      <button
        type="button"
        className="nav-add"
        aria-label={addLabel(current)}
        // On a day or the list, add there. Anywhere else, plan a new trip.
        onClick={() => addHere(current)}
      >
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M11 4V18M4 11H18" />
        </svg>
      </button>
      {places.slice(2).map(link)}
    </nav>
  )
}
