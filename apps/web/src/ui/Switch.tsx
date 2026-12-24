import { motion } from "motion/react"
import { quick, settle } from "../motion.js"
import { usePalette } from "../platform/theme.js"

/** The square switch from the designs (D31): ink when on, with the square on the right. */
export function Switch({ on }: { on: boolean }) {
  const c = usePalette()
  return (
    <svg aria-hidden="true" width="50" height="28" viewBox="0 0 50 28" className="switch">
      <motion.rect x="0.75" y="0.75" width="48.5" height="26.5" rx="4" strokeWidth="1.5" stroke={c.ink} initial={false} animate={{ fill: on ? c.ink : c.card }} transition={quick} />
      <motion.rect y="6" width="16" height="16" rx="2" initial={false} animate={{ x: on ? 28 : 6, fill: on ? c.card : c.ink }} transition={settle} />
    </svg>
  )
}
