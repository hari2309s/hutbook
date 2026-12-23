// Designs 34, 49 to 51: download progress as two rows of squares. Each
// square is a share of the map; one partly done is half filled. The count
// beside it is the real figure, so the squares never overstate (rule 2).

const COUNT = 34

/** `running`: parts are arriving now, so the square being filled breathes. */
export function Squares({ done, total, label, running }: { done: number; total: number; label: string; running?: boolean }) {
  const share = total > 0 ? Math.min(1, done / total) : 0
  const full = Math.floor(share * COUNT)
  const part = share * COUNT - full > 0 && full < COUNT
  return (
    <div className={running ? "squares running" : "squares"} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
      {Array.from({ length: COUNT }, (_, i) => (
        <span key={i} className={i < full ? "square on" : i === full && part ? "square part" : "square"} />
      ))}
    </div>
  )
}
