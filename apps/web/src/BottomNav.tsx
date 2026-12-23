import { motion } from "motion/react"
import { settle } from "./motion.js"
import { goTo, hrefFor, type Screen } from "./nav.js"

// The main menu from the designs: four places and a slate "+" in the middle.

const ICON = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const

const icons: Record<"trips" | "here" | "sync" | "settings", React.ReactNode> = {
  // A folded map, as in the designs.
  trips: <path d="M3 6L9 3.5L15 6L21 3.5V18L15 20.5L9 18L3 20.5ZM9 3.5V18M15 6V20.5" />,
  // Cross hairs: where am I.
  here: (
    <>
      <circle cx="12" cy="12" r="6" />
      <path d="M12 2V6M12 18V22M2 12H6M18 12H22" />
    </>
  ),
  sync: <path d="M4 9A8.5 8.5 0 0 1 19 7M20 3V8H15M20 15A8.5 8.5 0 0 1 5 17M4 21V16H9" />,
  settings: (
    <>
      <path d="M3 7H12M18 7H21M3 17H6M12 17H21" />
      <circle cx="15" cy="7" r="3" />
      <circle cx="9" cy="17" r="3" />
    </>
  ),
}

const places: { screen: keyof typeof icons; label: string }[] = [
  { screen: "trips", label: "Trips" },
  { screen: "here", label: "Here" },
  { screen: "sync", label: "Sync" },
  { screen: "settings", label: "Settings" },
]

export function BottomNav({ current }: { current: Screen }) {
  const link = ({ screen, label }: (typeof places)[number]) => {
    const here =
      current === screen ||
      (screen === "settings" && (current === "test" || current === "install" || current === "maps" || current === "list" || current === "account" || current === "login" || current === "battery")) ||
      (screen === "trips" && (current === "new" || current === "trip" || current === "day" || current === "ticket" || current === "money" || current === "cost" || current === "packing" || current === "ideas" || current === "clash" || current === "history" || current === "story" || current === "drive" || current === "hut" || current === "climb" || current === "emergency")) ||
      (screen === "sync" && current === "file")
    return (
      <a key={screen} href={hrefFor(screen)} className={`nav-item${here ? " here" : ""}`} aria-current={here ? "page" : undefined}>
        {here && <motion.span className="nav-bar" layoutId="nav-bar" transition={settle} />}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...ICON}>
          {icons[screen]}
        </svg>
        {label}
      </a>
    )
  }

  return (
    <nav aria-label="Main menu" className="bottom-nav">
      {places.slice(0, 2).map(link)}
      <button
        type="button"
        className="nav-add"
        aria-label={current === "list" ? "Add to the list" : current === "day" ? "Add to this day" : "Plan a trip"}
        onClick={() => {
          // On a day or the list, add there. Anywhere else, plan a new trip.
          const field = current === "list" ? "new-item" : current === "day" ? "new-plan-item" : null
          if (!field) return goTo("new")
          // Wait one frame for the screen to show, then put the cursor in the box.
          requestAnimationFrame(() => {
            const input = document.getElementById(field)
            const still = matchMedia("(prefers-reduced-motion: reduce)").matches
            input?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" })
            input?.focus({ preventScroll: true })
          })
        }}
      >
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 26 26" fill="none" style={{ stroke: "var(--on-action)" }} strokeWidth="3" strokeLinecap="round">
          <path d="M13 4V22M4 13H22" />
        </svg>
      </button>
      {places.slice(2).map(link)}
    </nav>
  )
}
