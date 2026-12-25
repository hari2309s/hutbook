// Designs 34, 49 to 51: download progress as two rows of squares. Each
// square is a share of the map; one partly done is half filled. The count
// beside it is the real figure, so the squares never overstate (rule 2).

const COUNT = 34

// The squares fill as parts arrive, and the one being saved breathes, so a
// download looks alive without claiming more than the count beside it. Only
// with motion allowed; the keyframes are in styles.css.
const SQUARE = "aspect-square rounded border border-ink motion-safe:transition-[background-color] motion-safe:duration-500 motion-safe:ease-out"
const ON = `${SQUARE} bg-ink motion-safe:animate-[square-in_0.5s_ease-out]`
const PART = `${SQUARE} bg-[linear-gradient(to_top,var(--ink)_50%,var(--page)_50%)]`
const EMPTY = `${SQUARE} bg-page`

/** `running`: parts are arriving now, so the square being filled breathes. */
export function Squares({ done, total, label, running }: { done: number; total: number; label: string; running?: boolean }) {
  const share = total > 0 ? Math.min(1, done / total) : 0
  const full = Math.floor(share * COUNT)
  const part = share * COUNT - full > 0 && full < COUNT
  return (
    // "squares": the map offer on a trip sets its own margin (styles.css).
    <div className="squares mx-0 mt-3.5 mb-0 grid grid-cols-[repeat(17,minmax(0,1fr))] gap-[3px]" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
      {Array.from({ length: COUNT }, (_, i) => (
        <span key={i} className={i < full ? ON : i === full && part ? (running ? `${PART} motion-safe:animate-[square-saving_1.6s_ease-in-out_infinite]` : PART) : EMPTY} />
      ))}
    </div>
  )
}
