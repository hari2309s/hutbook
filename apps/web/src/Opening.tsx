
import { deviceWord } from "./deviceWord.js"
// While the trips open from this phone's storage. Layout follows design 07
// (D31): the headline low in the fade, and the trips table drawn empty below
// it, date squares and all. It shows only if opening is slow (see .opening
// in styles.css). Nothing here moves on a timer.

const rows = [
  [140, 190],
  [176, 140],
  [158, 210],
  [150, 126],
]

export function Opening() {
  return (
    <div className="opening" aria-busy="true">
      <h1 className="headline opening-title">
        Opening <span className="serif">your trips</span>
      </h1>
      <p className="opening-sub" role="status">
        From this {deviceWord()}, no internet needed
      </p>
      <div className="opening-rows" aria-hidden="true">
        {rows.map(([a, b], i) => (
          <div className="skeleton-row" key={i}>
            <span className="skeleton-date" />
            <span className="skeleton-text">
              <span className="bone" style={{ width: a, height: 16 }} />
              <span className="bone" style={{ width: b, height: 12 }} />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
