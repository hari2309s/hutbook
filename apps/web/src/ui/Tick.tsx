import { motion } from "motion/react"
import { quick } from "../motion.js"
import { usePalette } from "../platform/theme.js"

/** The checkbox from the packing design: slate fill and a tick that draws in. */
export function Tick({ on }: { on: boolean }) {
  const c = usePalette()
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
      <motion.rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="3"
        stroke={c.action}
        strokeWidth="2"
        initial={false}
        animate={{ fill: on ? c.action : c.card }}
        transition={quick}
      />
      <motion.path
        d="M7 12.5L10.5 16L17 8.5"
        fill="none"
        stroke={c.onAction}
        strokeWidth="2.6"
        initial={false}
        animate={{ pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }}
        transition={quick}
      />
    </svg>
  )
}

/** The square tick box from the designs: ink when ticked, with a light tick. */
export function TickBox({ on }: { on: boolean }) {
  return (
    <span
      className={`tick-box flex flex-none items-center justify-center w-[26px] h-[26px] border-[1.5px] rounded transition-[background] duration-150 ease-[ease] ${on ? "on border-day-picked bg-day-picked [&_svg]:stroke-on-day-picked" : "border-ink bg-page [&_svg]:stroke-transparent"}`}
      aria-hidden="true"
    >
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9.5L7.5 14L15 4.5" />
      </svg>
    </span>
  )
}
