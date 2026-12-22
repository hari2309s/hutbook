import { useSyncExternalStore } from "react"

// Screens are addressed by the URL hash, so the browser's back button works
// and nothing needs a server to route.

export type Screen = "list" | "sync" | "file" | "settings" | "test" | "install"

const HASHES: Record<Screen, string> = {
  list: "",
  sync: "#sync",
  file: "#file",
  settings: "#settings",
  test: "#test",
  install: "#install",
}

export function hrefFor(screen: Screen): string {
  return HASHES[screen] || "#"
}

function screenFromHash(hash: string): Screen {
  for (const [screen, h] of Object.entries(HASHES) as [Screen, string][]) {
    if (h && h === hash) return screen
  }
  return "list"
}

export function useScreen(): Screen {
  const hash = useSyncExternalStore(
    (cb) => {
      addEventListener("hashchange", cb)
      return () => removeEventListener("hashchange", cb)
    },
    () => location.hash,
  )
  return screenFromHash(hash)
}

export function goTo(screen: Screen) {
  location.hash = HASHES[screen]
}
