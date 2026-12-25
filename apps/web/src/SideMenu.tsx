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
    // Shown only lying down; the class name stays for the screens that hide it.
    <aside className="side-menu hidden tablet:fixed tablet:z-3 tablet:inset-y-0 tablet:left-0 tablet:w-[204px] tablet:flex tablet:flex-col tablet:pt-[calc(28px+env(safe-area-inset-top))] tablet:px-4 tablet:pb-[calc(24px+env(safe-area-inset-bottom))] tablet:bg-[linear-gradient(var(--fade-start),var(--fade-mid)_34%,var(--page)_72%)] tablet:shadow-[1px_0_0_var(--line-soft)]">
      <a className="mx-3 mt-0.5 mb-[22px] text-22 font-bold tracking-[-0.02em] text-ink no-underline" href={hrefFor("trips")}>
        {APP_NAME}
      </a>
      <nav aria-label="Main menu" className="flex flex-col gap-1">
        {places.map(({ screen, label }) => {
          const here = tab === screen
          return (
            <a key={screen} href={hrefFor(screen)} className="group relative h-12 pt-nudge px-3 flex items-center rounded text-ink text-18 no-underline" aria-current={here ? "page" : undefined}>
              {/* The highlight slides to the place you're on. */}
              {here && <motion.span className="absolute inset-0 rounded bg-page" layoutId="side-mark" transition={settle} />}
              <span
                className={
                  here
                    ? "relative [text-decoration-line:underline] underline-offset-[5px]"
                    : "relative group-[:hover]:[text-decoration-line:underline] group-[:hover]:decoration-line-soft group-[:hover]:underline-offset-[5px]"
                }
              >
                {label}
              </span>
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
