// The name only: the rest of core brings Automerge, which waits for its WASM.
import { APP_NAME } from "@hutbook/core/brand"
import { motion } from "motion/react"
import { addHere, addLabel, places, tabFor } from "./BottomNav.js"
import { DownloadLine } from "./DownloadNotice.js"
import { settle } from "./motion.js"
import { hrefFor, type Screen } from "./nav.js"
import { StoredLine } from "./trips/StoredLine.js"

// The tablet's menu, lying down (tablet designs): the bottom menu becomes a
// 204 px column on the left with the name, the four places, Add, and what is
// saved where, with a map download's progress line above it (D37).
// Standing up, the bottom menu stays. CSS picks one of the two.

export function SideMenu({ current }: { current: Screen }) {
  const tab = tabFor(current)
  return (
    <aside className="side-menu">
      <a className="side-name" href={hrefFor("trips")}>
        {APP_NAME}
      </a>
      <nav aria-label="Main menu" className="side-nav">
        {places.map(({ screen, label }) => {
          const here = tab === screen
          return (
            <a key={screen} href={hrefFor(screen)} className={`side-item${here ? " here" : ""}`} aria-current={here ? "page" : undefined}>
              {/* The highlight slides to the place you're on. */}
              {here && <motion.span className="side-mark" layoutId="side-mark" transition={settle} />}
              <span className="side-word">{label}</span>
            </a>
          )
        })}
        <button type="button" className="button side-add" aria-label={sideAddLabel(current)} onClick={() => addHere(current)}>
          Add
        </button>
      </nav>
      <DownloadLine />
      <StoredLine className="side-saved" />
    </aside>
  )
}

/** Starts with the word on the button, "Add", so speaking it works too. */
function sideAddLabel(current: Screen): string {
  const label = addLabel(current)
  return label.startsWith("Add") ? label : `Add: ${label.charAt(0).toLowerCase()}${label.slice(1)}`
}
