import { motion } from "motion/react"
import { appear } from "./motion.js"

// While the list opens from this phone's storage. Layout follows
// design/23-Opening: a calm band with two lines, and grey shapes where the
// rows will be. Nothing here moves on a timer.

const rows = [
  [150, 110],
  [180, 126],
  [164, 196],
  [140, 110],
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
            <span className="bone" style={{ width: 24, height: 24 }} />
            <span>
              <span className="bone" style={{ width: a, height: 16 }} />
              <span className="bone" style={{ width: b, height: 12, marginTop: 8 }} />
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  )
}
