import { motion } from "motion/react"
import { appear } from "./motion.js"

// While the list opens from this phone's storage. Layout follows
// design/23-Opening: a calm band with two lines, and the trips table drawn
// empty below it, date squares and all. Nothing here moves on a timer.

const rows = [
  [126, 172],
  [156, 130],
  [164, 212],
  [140, 116],
]

export function Opening() {
  return (
    <motion.div className="opening" aria-busy="true" {...appear}>
      <div className="opening-band">
        <p className="opening-title">Opening your trips</p>
        <p className="opening-sub">From this phone, no internet needed</p>
      </div>
      <div className="opening-rows" aria-hidden="true">
        {rows.map(([a, b], i) => (
          <div className="skeleton-row" key={i}>
            <span className="skeleton-date" />
            <span className="skeleton-text">
              <span className="bone" style={{ width: a, height: 15 }} />
              <span className="bone" style={{ width: b, height: 11 }} />
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  )
}
