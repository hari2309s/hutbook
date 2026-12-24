import { useLayoutEffect, useRef, useState } from "react"

// The big headline from the designs (D31): plain words in thin Overpass,
// then the rest in the thin serif. "Berlin to Trieste" reads "Berlin", then
// "to Trieste" in the serif.

const JOINS = /\s(to|for|and|is|are|owes|with|on|your|you’re|you)\s/i

/**
 * Splits a title into its plain half and its serif half. "Plain|serif"
 * splits there; "Plain\nserif" also puts the serif half on its own line.
 */
export function splitHeadline(text: string): [string, string] {
  const t = text.trim()
  const by = t.includes("\n") ? "\n" : t.includes("|") ? "|" : undefined
  if (by) return t.split(by, 2).map((x) => x.trim()) as [string, string]
  const comma = t.indexOf(", ")
  if (comma > 0) return [t.slice(0, comma + 1), t.slice(comma + 2)]
  const join = JOINS.exec(t)
  if (join && join.index > 0) return [t.slice(0, join.index), t.slice(join.index + 1)]
  const space = t.indexOf(" ")
  if (space < 0) return ["", t]
  return [t.slice(0, space), t.slice(space + 1)]
}

export function Headline({
  text,
  plain,
  serif,
  level = 1,
  className,
  scroll,
}: {
  text?: string
  plain?: string
  serif?: string
  level?: 1 | 2
  className?: string
  /** For names: one big line that glides along to show a name too long to fit. */
  scroll?: boolean
}) {
  const [a, b] = text !== undefined ? splitHeadline(text) : [plain ?? "", serif ?? ""]
  const ownLine = text?.includes("\n")
  const H = level === 1 ? "h1" : "h2"
  // Each line is about 350 px wide: shorter headlines are set bigger.
  const n = a.length + b.length + 1
  const size = n <= 11 ? "s" : n <= 15 ? "m" : n <= 19 ? "l" : n <= 22 ? "xl" : "xxl"
  if (scroll && !ownLine) return <ScrollingHeadline H={H} a={a} b={b} size={size === "xl" || size === "xxl" ? "l" : size} className={className} />
  return (
    <H className={`headline${className ? ` ${className}` : ""}`} data-size={size}>
      {a}
      {a && b ? " " : ""}
      {b && <span className={ownLine ? "serif own-line" : "serif"}>{b}</span>}
    </H>
  )
}

/**
 * A name too long for one line glides to its end, rests, and glides back:
 * once when it appears and again on each tap or key press, never on a loop
 * (rule 6), and all in under 5 seconds. It measures itself when its size
 * changes, not on a timer. With reduced motion it wraps instead (styles.css).
 */
function ScrollingHeadline({ H, a, b, size, className }: { H: "h1" | "h2"; a: string; b: string; size: string; className?: string }) {
  const box = useRef<HTMLHeadingElement>(null)
  const track = useRef<HTMLSpanElement>(null)
  const [shift, setShift] = useState(0)
  const [run, setRun] = useState(0)
  const long = shift > 2
  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current || !track.current) return
      setShift(Math.max(0, Math.ceil(track.current.scrollWidth - box.current.clientWidth)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (box.current) ro.observe(box.current)
    if (track.current) ro.observe(track.current)
    return () => ro.disconnect()
  }, [a, b, long, run])
  const words = (
    <>
      {a}
      {a && b ? " " : ""}
      {b && <span className="serif">{b}</span>}
    </>
  )
  return (
    <H
      ref={box}
      className={`headline scrolling${long ? " long" : ""}${className ? ` ${className}` : ""}`}
      data-size={size}
      aria-label={long ? undefined : `${a}${a && b ? " " : ""}${b}`}
      // The whole glide, there and back with its rests, takes 3 to 4.4 seconds.
      style={long ? ({ "--shift": `-${shift}px`, "--glide": `${Math.min(4.4, Math.max(3, 2.4 + shift / 200)).toFixed(2)}s` } as React.CSSProperties) : undefined}
    >
      {long ? (
        // A button inside the headline, so a keyboard can play the glide again
        // and the headline stays a headline. Its words are the name.
        <button type="button" className="headline-replay" onClick={() => setRun((r) => r + 1)}>
          <span ref={track} key={run} className="scrolling-track">
            {words}
          </span>
        </button>
      ) : (
        <span ref={track} key={run} className="scrolling-track" aria-hidden="true">
          {words}
        </span>
      )}
    </H>
  )
}
