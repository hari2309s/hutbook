import type { CSSProperties } from "react"
import { deviceWord } from "./deviceWord.js"

// While the trips open from this phone's storage: the app's icon (D19) on
// its own, without its clay square, with the planner's squares filling and
// emptying in a scattered order, as a map's squares do while it loads
// (design 53, MapVeil.tsx). Only a look: it says nothing about how much has
// opened (rule 2). It shows only if opening is slow (see .opening in
// styles.css). CSS animations only, no timers (rule 6). With "reduce
// motion" on, the icon stands still as it is drawn on the home screen.
//
// Drawn from icons/icon-512.png, measured, in its own 512 px coordinates.

/** The grid's lines: 8 across, 6 down, 39.6 apart. */
const STEP = 39.6
const XS = Array.from({ length: 8 }, (_, i) => 136.6 + i * STEP)
const YS = Array.from({ length: 6 }, (_, i) => 133.4 + i * STEP)

/** The squares: five columns of four on the left, two of five on the right, filled in the icon. */
const CELLS = XS.slice(0, 7).flatMap((x, col) =>
  YS.slice(col < 5 ? 1 : 0, 5).map((y) => ({ x, y, filled: col >= 5 })),
)
/** A scattered order, the same every time: 13 and 30 share no factor. */
const ORDER = CELLS.map((_, i) => (i * 13) % CELLS.length)

const GRID = [
  ...XS.map((x, i) => `M${x} ${i < 5 ? YS[1] : YS[0]}V${YS[5]}`),
  ...YS.map((y, i) => `M${i === 0 ? XS[5] : XS[0]} ${y}H${XS[7]}`),
].join("")

export function Opening() {
  return (
    <div className="opening" aria-busy="true">
      <h1 className="sr-only opening-title">Opening your trips</h1>
      <p className="sr-only" role="status">
        From this {deviceWord()}, no internet needed
      </p>
      <svg className="opening-icon" viewBox="46 76 420 360" aria-hidden="true">
        {/* The covers, showing at the sides. */}
        <rect className="i-cover-shade" x="51" y="94" width="20" height="263" />
        <rect className="i-cover" x="51" y="94" width="13" height="248" />
        <rect className="i-cover-shade" x="441" y="94" width="20" height="263" />
        <rect className="i-cover" x="448" y="94" width="13" height="248" />
        {/* The pages, rounded where they meet, lighter and darker by the spine. */}
        <path className="i-page" d="M71 81H240A16 16 0 0 1 256 97V357H71Z" />
        <path className="i-page-light" d="M229 357V97A16 16 0 0 0 213 81H240A16 16 0 0 1 256 97V357Z" />
        <path className="i-page" d="M256 97A16 16 0 0 1 272 81H441V357H256Z" />
        <path className="i-page-shade" d="M256 97A16 16 0 0 1 272 81H299A16 16 0 0 0 283 97V357H256Z" />
        {/* The heading: two lines, and a mark over each day's column. */}
        <g className="i-slate">
          <rect x="84" y="107.5" width="46" height="12.5" />
          <rect x="84" y="127.5" width="33" height="12.5" />
          <rect x="150" y="107.5" width="13" height="12.5" />
          <rect x="189.5" y="107.5" width="13" height="12.5" />
          <rect x="229" y="107.5" width="13" height="12.5" />
          <rect x="308.5" y="107.5" width="13" height="12.5" />
        </g>
        <g className="i-clay">
          <rect x="348.5" y="107.5" width="13" height="12.5" />
          <rect x="388.5" y="107.5" width="13" height="12.5" />
        </g>
        {/* The squares: lighter than the page, filled with clay in turn. */}
        <path className="i-square" d={`M${XS[0]} ${YS[1]}H${XS[5]}V${YS[0]}H${XS[7]}V${YS[5]}H${XS[0]}Z`} />
        {CELLS.map((c, i) => (
          <rect
            key={i}
            className={c.filled ? "i-fill filled" : "i-fill"}
            x={c.x}
            y={c.y}
            width={STEP}
            height={STEP}
            style={{ "--o": ORDER[i] } as CSSProperties}
          />
        ))}
        <path className="i-grid" d={GRID} />
        {/* The pen: lit above, in shade below. */}
        <path className="i-slate" d="M73 391.5L111 378V391.5Z" />
        <path className="i-slate-dark" d="M73 391.5H111V405Z" />
        <rect className="i-page-light" x="111" y="378" width="230" height="13.5" />
        <rect className="i-cover-shade" x="111" y="391.5" width="230" height="13.5" />
        <rect className="i-slate" x="341" y="378" width="86" height="13.5" />
        <rect className="i-slate-dark" x="341" y="391.5" width="86" height="13.5" />
        <path className="i-slate-dark" d="M425 378H428A13.5 13.5 0 0 1 428 405H425Z" />
        <path className="i-clip" d="M349.5 423.5H411A10 10 0 0 0 421 413.5V404" />
      </svg>
    </div>
  )
}
