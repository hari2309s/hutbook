import type { CSSProperties } from "react"

// Design 53's squares over a map until it has drawn: page-coloured with a
// thin edge, so an empty map never looks like empty land. They breathe while
// the map loads and give way in a scattered order once it has drawn. Only a
// look: they say nothing about how much has arrived (rule 2).

// The boxed map the veil sits in (MapView, LiveMap, and Here while the map's
// code loads). The class names stay for the rules that reach them in
// styles.css: Here's full-width map and the tablet layouts.
export const MAP = "map mx-0 mt-4 mb-0"
export const MAP_CANVAS = "map-canvas h-[280px] overflow-hidden rounded border border-line bg-light"
export const MAP_CAPTION = "map-caption mt-1.5 text-14 text-muted"

const COUNT = 7 * 8
/** A scattered order, the same every time: 37 and 56 share no factor. */
const ORDER = Array.from({ length: COUNT }, (_, i) => (i * 37) % COUNT)

export function MapVeil({ drawn }: { drawn: boolean }) {
  return (
    <div className={drawn ? "map-veil drawn" : "map-veil"} aria-hidden="true">
      {ORDER.map((o, i) => (
        <span key={i} style={{ "--o": o } as CSSProperties} />
      ))}
    </div>
  )
}
