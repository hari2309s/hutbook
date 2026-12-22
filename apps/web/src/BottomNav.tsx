import { motion } from "motion/react"
import { settle } from "./motion.js"
import { goTo, hrefFor, type Screen } from "./nav.js"

// The main menu from the designs: four places and a green "+" in the middle.

const ICON = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const

const icons: Record<"list" | "sync" | "file" | "settings", React.ReactNode> = {
  list: (
    <>
      <rect x="3" y="4" width="5" height="5" rx="1" />
      <path d="M4.5 16.5L6 18L8.5 15M12 6.5H21M12 16.5H21" />
    </>
  ),
  sync: <path d="M4 9A8.5 8.5 0 0 1 19 7M20 3V8H15M20 15A8.5 8.5 0 0 1 5 17M4 21V16H9" />,
  file: <path d="M6 3H14L19 8V21H6ZM14 3V8H19M9 13H16M9 17H14" />,
  settings: (
    <>
      <path d="M3 7H12M18 7H21M3 17H6M12 17H21" />
      <circle cx="15" cy="7" r="3" />
      <circle cx="9" cy="17" r="3" />
    </>
  ),
}

const places: { screen: keyof typeof icons; label: string }[] = [
  { screen: "list", label: "List" },
  { screen: "sync", label: "Sync" },
  { screen: "file", label: "Trip file" },
  { screen: "settings", label: "Settings" },
]

export function BottomNav({ current }: { current: Screen }) {
  const link = ({ screen, label }: (typeof places)[number]) => {
    const here = current === screen || (screen === "settings" && (current === "test" || current === "install"))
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
        aria-label="Add to the list"
        onClick={() => {
          goTo("list")
          // Wait one frame for the list to show, then put the cursor in the box.
          requestAnimationFrame(() => {
            const input = document.getElementById("new-item")
            const still = matchMedia("(prefers-reduced-motion: reduce)").matches
            input?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" })
            input?.focus({ preventScroll: true })
          })
        }}
      >
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round">
          <path d="M13 4V22M4 13H22" />
        </svg>
      </button>
      {places.slice(2).map(link)}
    </nav>
  )
}
