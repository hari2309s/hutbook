import { useSyncExternalStore } from "react"

// True on a tablet lying down: the same test as the tablet layout in
// styles.css. For the few things the tablet shows that a phone never draws,
// such as the map in the finished trip's book (tablet design 24). It listens
// for the screen turning; it never polls.

const QUERY = "(min-width: 1000px) and (orientation: landscape)"

// One query for the whole app, made once. None where there is no window to
// measure (tests): then it is never lying down.
const media = typeof matchMedia === "function" ? matchMedia(QUERY) : undefined

function subscribe(cb: () => void) {
  media?.addEventListener("change", cb)
  return () => media?.removeEventListener("change", cb)
}

const lyingDown = () => media?.matches ?? false

export function useLyingDown(): boolean {
  return useSyncExternalStore(subscribe, lyingDown, lyingDown)
}
