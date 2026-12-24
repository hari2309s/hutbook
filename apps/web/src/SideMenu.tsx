import { APP_NAME } from "@hutbook/core"
import { motion } from "motion/react"
import { addHere, addLabel, places, tabFor } from "./BottomNav.js"
import { settle } from "./motion.js"
import { hrefFor, type Screen } from "./nav.js"
import { useSetup } from "./platform/setup.js"
import { backupWhen } from "./trips/Home.js"

// The tablet's menu, lying down (tablet designs): the bottom menu becomes a
// 204 px column on the left with the name, the four places, Add, and what is
// saved where. Standing up, the bottom menu stays. CSS picks one of the two.

/** "tablet" on a touch screen, "computer" with a mouse: what this device is. */
function deviceWord(): string {
  return matchMedia("(pointer: coarse)").matches ? "tablet" : "computer"
}

export function SideMenu({ current }: { current: Screen }) {
  const tab = tabFor(current)
  const setup = useSetup()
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
        <button type="button" className="button side-add" aria-label={addLabel(current)} onClick={() => addHere(current)}>
          Add
        </button>
      </nav>
      <p className="side-saved">
        Saved on this {deviceWord()}.{" "}
        {setup.recoverySavedAt ? (
          `Last backup ${backupWhen(setup.recoverySavedAt)}.`
        ) : (
          <>
            No backup yet. <a href={hrefFor("recovery")}>Save a recovery file</a>
          </>
        )}
      </p>
    </aside>
  )
}
