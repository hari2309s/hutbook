import { useSyncExternalStore } from "react"

// True on a tablet lying down: the same test as the tablet layout in
// styles.css. For the few things the tablet shows that a phone never draws,
// such as the map in the finished trip's book (tablet design 24). It listens
// for the screen turning; it never polls.

const QUERY = "(min-width: 1000px) and (orientation: landscape)"

export function useLyingDown(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(QUERY)
      m.addEventListener("change", cb)
      return () => m.removeEventListener("change", cb)
    },
    () => matchMedia(QUERY).matches,
  )
}
