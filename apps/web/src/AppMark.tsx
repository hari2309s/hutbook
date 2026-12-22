import { APP_NAME } from "@hutbook/core"
import { motion } from "motion/react"
import { hrefFor } from "./nav.js"

// The app icon in the top bar, on every screen: a green page with three
// lines, like a hut logbook. The lines shrink and grow back once each time
// the screen changes, and keep doing it while the app is opening. Nothing
// runs in between, so it costs no battery at rest (rule 6). With "reduce
// motion" on, the lines stay still.

/** The lines of public/icons/icon.svg, in its 64-unit box. */
const LINES = [
  { y: 21.12, width: 28.16 },
  { y: 30.08, width: 28.16 },
  { y: 39.04, width: 17.92 },
]

export function AppMark({ screenKey, busy, link }: { screenKey: string; busy: boolean; link: boolean }) {
  const mark = (
    <svg aria-hidden="true" width="44" height="44" viewBox="0 0 64 64">
      <rect width="64" height="64" rx="12" fill="#0A6244" />
      {LINES.map((l, i) => (
        <motion.rect
          // A new key on each screen change plays the lines again.
          key={`${screenKey}-${busy}-${i}`}
          x="17.92"
          y={l.y}
          width={l.width}
          height="3.84"
          rx="1.2"
          fill="#fff"
          style={{ originX: 0 }}
          animate={{ scaleX: [1, 0.3, 1] }}
          transition={{ duration: 0.7, ease: [0.4, 0, 0.2, 1], delay: i * 0.08, ...(busy ? { repeat: Infinity, repeatDelay: 0.15 } : {}) }}
        />
      ))}
    </svg>
  )
  return link ? (
    <a className="app-mark" href={hrefFor("trips")} aria-label={`${APP_NAME}, your trips`}>
      {mark}
    </a>
  ) : (
    <span className="app-mark" role="img" aria-label={APP_NAME}>
      {mark}
    </span>
  )
}
