/**
 * In the demo (D46), beside the name: says the trips are made up, and goes
 * back to the welcome page. A full page load there (it isn't a screen), so
 * the demo's storage closes and the visitor's own trips are never opened
 * beside it.
 */
export function LeaveDemo({ className = "" }: { className?: string }) {
  return (
    <a
      className={`inline-flex items-center h-touch pt-nudge px-3 rounded border border-line bg-page text-15 text-ink no-underline ${className}`}
      href="/welcome"
      aria-label="Leave the demo. Its trips are made up."
    >
      Leave the demo
    </a>
  )
}
