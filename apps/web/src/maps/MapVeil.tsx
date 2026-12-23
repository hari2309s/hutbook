import type { CSSProperties } from "react"

// Design 53's squares over a map until it has drawn: page-coloured with a
// thin edge, so an empty map never looks like empty land. They breathe while
// the map loads and give way in a scattered order once it has drawn. Only a
// look: they say nothing about how much has arrived (rule 2).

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
