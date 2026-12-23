import { useSyncExternalStore } from "react"

// Screens are addressed by the URL hash, so the browser's back button works
// and nothing needs a server to route. Trip screens carry the trip's ID and,
// for one day, its date: #trip/<id> and #trip/<id>/<YYYY-MM-DD>.

export type Screen = "account" | "login" | "welcome" | "name" | "recovery" | "restore" | "trips" | "new" | "trip" | "day" | "ticket" | "maps" | "emergency" | "here" | "list" | "sync" | "file" | "settings" | "test" | "install"

export type Route = { screen: Screen; tripId?: string; day?: string; itemId?: string }

const HASHES: Record<Exclude<Screen, "trip" | "day" | "ticket">, string> = {
  trips: "",
  welcome: "#welcome",
  name: "#name",
  recovery: "#recovery",
  account: "#account",
  login: "#login",
  restore: "#restore",
  new: "#new",
  maps: "#maps",
  emergency: "#emergency",
  here: "#here",
  list: "#list",
  sync: "#sync",
  file: "#file",
  settings: "#settings",
  test: "#test",
  install: "#install",
}

export function hrefFor(screen: Exclude<Screen, "trip" | "day" | "ticket">): string {
  return HASHES[screen] || "#"
}

export function tripHref(tripId: string, day?: string): string {
  return `#trip/${encodeURIComponent(tripId)}${day ? `/${day}` : ""}`
}

/** The emergency page, opened from a trip so Back returns to it. */
export function emergencyHref(tripId?: string): string {
  return tripId ? `#emergency/${encodeURIComponent(tripId)}` : "#emergency"
}

export function ticketHref(tripId: string, itemId: string): string {
  return `#ticket/${encodeURIComponent(tripId)}/${encodeURIComponent(itemId)}`
}

function routeFromHash(hash: string): Route {
  const ticket = /^#ticket\/([^/]+)\/([^/]+)$/.exec(hash)
  if (ticket) return { screen: "ticket", tripId: decodeURIComponent(ticket[1]!), itemId: decodeURIComponent(ticket[2]!) }
  const emergency = /^#emergency\/([^/]+)$/.exec(hash)
  if (emergency) return { screen: "emergency", tripId: decodeURIComponent(emergency[1]!) }
  const trip = /^#trip\/([^/]+)(?:\/(\d{4}-\d{2}-\d{2}|none))?$/.exec(hash)
  if (trip) {
    const tripId = decodeURIComponent(trip[1]!)
    return trip[2] ? { screen: "day", tripId, day: trip[2] } : { screen: "trip", tripId }
  }
  for (const [screen, h] of Object.entries(HASHES) as [Screen, string][]) {
    if (h && h === hash) return { screen }
  }
  return { screen: "trips" }
}

function useHash(): string {
  return useSyncExternalStore(
    (cb) => {
      addEventListener("hashchange", cb)
      return () => removeEventListener("hashchange", cb)
    },
    () => location.hash,
  )
}

export function useRoute(): Route {
  const hash = useHash()
  // Same hash, same object, so effects keyed on the route don't rerun.
  return cachedRoute(hash)
}

let lastHash: string | undefined
let lastRoute: Route = { screen: "trips" }
function cachedRoute(hash: string): Route {
  if (hash !== lastHash) {
    lastHash = hash
    lastRoute = routeFromHash(hash)
  }
  return lastRoute
}

export function useScreen(): Screen {
  return useRoute().screen
}

export function goTo(screen: Exclude<Screen, "trip" | "day" | "ticket">) {
  location.hash = HASHES[screen]
}

export function goToTrip(tripId: string, day?: string) {
  location.hash = tripHref(tripId, day)
}
