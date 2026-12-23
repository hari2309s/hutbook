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

export function Headline({ text, plain, serif, level = 1, className }: { text?: string; plain?: string; serif?: string; level?: 1 | 2; className?: string }) {
  const [a, b] = text !== undefined ? splitHeadline(text) : [plain ?? "", serif ?? ""]
  const ownLine = text?.includes("\n")
  const H = level === 1 ? "h1" : "h2"
  // Each line is about 350 px wide: shorter headlines are set bigger.
  const n = a.length + b.length + 1
  const size = n <= 11 ? "s" : n <= 15 ? "m" : n <= 19 ? "l" : n <= 22 ? "xl" : "xxl"
  return (
    <H className={`headline${className ? ` ${className}` : ""}`} data-size={size}>
      {a}
      {a && b ? " " : ""}
      {b && <span className={ownLine ? "serif own-line" : "serif"}>{b}</span>}
    </H>
  )
}
