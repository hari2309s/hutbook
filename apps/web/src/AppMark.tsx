import { APP_NAME } from "@hutbook/core"
import { motion } from "motion/react"
import { hrefFor } from "./nav.js"

// The app icon in the top bar, on every screen (D19). It bounces gently once
// each time the screen changes, and keeps doing it while the app is opening.
// Nothing runs in between, so it costs no battery at rest (rule 6). With
// "reduce motion" on, it stays still.

export function AppMark({ screenKey, busy, link }: { screenKey: string; busy: boolean; link: boolean }) {
  const mark = (
    <motion.img
      // A new key on each screen change plays the bounce again.
      key={`${screenKey}-${busy}`}
      src="/icons/icon-192.png"
      alt=""
      width="40"
      height="40"
      draggable={false}
      animate={{ scale: [1, 0.86, 1.06, 1], rotate: [0, -4, 2, 0] }}
      transition={{ duration: 0.6, ease: [0.4, 0, 0.2, 1], ...(busy ? { repeat: Infinity, repeatDelay: 0.2 } : {}) }}
    />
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
