// The name only: the rest of core brings Automerge, which waits for its WASM.
import { APP_NAME } from "@hutbook/core/brand"
import { BUTTON } from "./ui/classes.js"
import { useState } from "react"
import { addHere, addLabel, places, tabFor } from "./BottomNav.js"
import { DownloadLine } from "./DownloadNotice.js"
import { MenuMark } from "./menuMark.js"
import { hrefFor, type Screen } from "./nav.js"
import { LeaveDemo } from "./LeaveDemo.js"
import { isDemo } from "./platform/slot.js"
import { StoredLine } from "./trips/StoredLine.js"

// The tablet's menu, lying down (tablet designs): the bottom menu becomes a
// 204 px column on the left with the name, the five places, Add, and what is
// saved where, with a map download's progress line above it (D37).
// Standing up, the bottom menu stays. CSS picks one of the two.

export function SideMenu({ current }: { current: Screen }) {
  const tab = tabFor(current)
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  return (
    // Shown only lying down; the class name stays for the screens that hide it.
    <aside className="side-menu hidden tablet:fixed tablet:z-3 tablet:inset-y-0 tablet:left-0 tablet:w-[204px] tablet:flex tablet:flex-col tablet:pt-[calc(28px+env(safe-area-inset-top))] tablet:px-4 tablet:pb-[calc(24px+env(safe-area-inset-bottom))] tablet:bg-[linear-gradient(var(--fade-start),var(--fade-mid)_34%,var(--page)_72%)] tablet:shadow-[1px_0_0_var(--line-soft)]">
      <a className="mx-3 mt-0.5 mb-[22px] text-22 font-bold tracking-[-0.02em] text-ink no-underline" href={hrefFor("trips")}>
        {APP_NAME}
      </a>
      {isDemo() && <LeaveDemo className="mx-3 -mt-2.5 mb-[22px] self-start" />}
      {/* Positioned, so the highlight is placed within it (menuMark.tsx). */}
      <nav ref={setMenu} aria-label="Main menu" className="relative flex flex-col gap-1">
        <MenuMark menu={menu} place={tab} className="bg-page" />
        {places.map(({ screen, label }) => {
          const here = tab === screen
          return (
            <a key={screen} href={hrefFor(screen)} className="group relative h-12 pt-nudge px-3 flex items-center rounded text-ink text-18 no-underline" aria-current={here ? "page" : undefined}>
              {/* The underline fades in with the highlight. Elsewhere it shows soft on hover. */}
              <span
                className={`relative [text-decoration-line:underline] underline-offset-[5px] transition-[text-decoration-color] duration-200 ease-out ${
                  here ? "decoration-current" : "decoration-transparent group-[:hover]:decoration-line-soft"
                }`}
              >
                {label}
              </span>
            </a>
          )
        })}
        <button type="button" className={`${BUTTON} side-add`} aria-label={sideAddLabel(current)} onClick={() => addHere(current)}>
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
