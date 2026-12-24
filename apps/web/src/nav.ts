import { useSyncExternalStore } from "react"

// Screens are addressed by the URL hash, so the browser's back button works
// and nothing needs a server to route. Trip screens carry the trip's ID and,
// for one day, its date: #trip/<id> and #trip/<id>/<YYYY-MM-DD>.

export type Screen = "account" | "login" | "welcome" | "name" | "recovery" | "restore" | "trips" | "new" | "trip" | "day" | "ticket" | "money" | "cost" | "packing" | "ideas" | "clash" | "history" | "story" | "drive" | "hut" | "book" | "climb" | "battery" | "invite" | "checkin" | "maps" | "emergency" | "card" | "here" | "list" | "sync" | "file" | "settings" | "test" | "install" | "search" | "savemap" | "stop" | "add" | "people" | "guests" | "getting"

export type Route = { screen: Screen; tripId?: string; day?: string; itemId?: string; when?: "yesterday" | "week" | "start" }

const HASHES: Record<Exclude<Screen, "trip" | "day" | "ticket" | "money" | "cost" | "packing" | "ideas" | "clash" | "history" | "story" | "drive" | "hut" | "book" | "climb" | "battery" | "invite" | "checkin" | "savemap" | "stop" | "add" | "people" | "guests" | "getting">, string> = {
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
  card: "#card",
  here: "#here",
  list: "#list",
  sync: "#sync",
  file: "#file",
  settings: "#settings",
  test: "#test",
  install: "#install",
  search: "#search",
}

export function hrefFor(screen: Exclude<Screen, "trip" | "day" | "ticket" | "money" | "cost" | "packing" | "ideas" | "clash" | "history" | "story" | "drive" | "hut" | "book" | "climb" | "battery" | "invite" | "checkin" | "savemap" | "stop" | "add" | "people" | "guests" | "getting">): string {
  return HASHES[screen] || "#"
}

export function tripHref(tripId: string, day?: string): string {
  return `#trip/${encodeURIComponent(tripId)}${day ? `/${day}` : ""}`
}

/** The emergency page, opened from a trip so Back returns to it. */
export function emergencyHref(tripId?: string): string {
  return tripId ? `#emergency/${encodeURIComponent(tripId)}` : "#emergency"
}

/** Changing one stop (design 15). `day` is where to go back to. */
export function stopHref(tripId: string, day: string | null, itemId: string): string {
  return `#stop/${encodeURIComponent(tripId)}/${day ?? "none"}/${encodeURIComponent(itemId)}`
}

/** Adding to the trip in your own words (design 14), from a day or from the trip. */
export function addHref(tripId: string, day?: string | null): string {
  return `#add/${encodeURIComponent(tripId)}${day === undefined ? "" : `/${day ?? "none"}`}`
}

/** Wedding replies, for the hosts (design 28). */
export function guestsHref(tripId: string): string {
  return `#guests/${encodeURIComponent(tripId)}`
}

/** Who is on the trip (design 19). */
export function peopleHref(tripId: string): string {
  return `#people/${encodeURIComponent(tripId)}`
}

export function ticketHref(tripId: string, itemId: string): string {
  return `#ticket/${encodeURIComponent(tripId)}/${encodeURIComponent(itemId)}`
}

/** Money on a trip (design 11). */
export function moneyHref(tripId: string): string {
  return `#money/${encodeURIComponent(tripId)}`
}

/** Add a cost (design 28), or correct one when a cost id is given. */
export function costHref(tripId: string, costId?: string): string {
  return `#cost/${encodeURIComponent(tripId)}${costId ? `/${encodeURIComponent(costId)}` : ""}`
}

/** The packing list (design 12). */
export function packingHref(tripId: string): string {
  return `#packing/${encodeURIComponent(tripId)}`
}

/** Ideas and who is in for them (design 37). */
export function ideasHref(tripId: string): string {
  return `#ideas/${encodeURIComponent(tripId)}`
}

/** Tell someone you're OK (design 32). */
export function checkInHref(tripId: string): string {
  return `#checkin/${encodeURIComponent(tripId)}`
}

/** Invite someone to a trip (design 09). */
export function inviteHref(tripId: string): string {
  return `#invite/${encodeURIComponent(tripId)}`
}

/** The trip's own hut book for a stay (design 34). */
export function bookHref(tripId: string, itemId: string): string {
  return `#book/${encodeURIComponent(tripId)}/${encodeURIComponent(itemId)}`
}

/** A hut's details (design 33). */
export function hutHref(tripId: string, itemId: string): string {
  return `#hut/${encodeURIComponent(tripId)}/${encodeURIComponent(itemId)}`
}

/** The battery plan (design 36), for a trip or on its own. */
export function batteryHref(tripId?: string): string {
  return tripId ? `#battery/${encodeURIComponent(tripId)}` : "#battery"
}

/** Saving a trip's map: choose, download, check (designs 47 to 52). */
/** Design 06: a trip arriving from another phone. */
export function gettingHref(tripId: string): string {
  return `#getting/${encodeURIComponent(tripId)}`
}

export function saveMapHref(tripId: string): string {
  return `#savemap/${encodeURIComponent(tripId)}`
}

/** A day's climb (design 35). */
export function climbHref(tripId: string, day: string): string {
  return `#climb/${encodeURIComponent(tripId)}/${day}`
}

/** A day's drive (design 13). */
export function driveHref(tripId: string, day: string): string {
  return `#drive/${encodeURIComponent(tripId)}/${day}`
}

/** Two stays booked for one day (design 10). */
export function clashHref(tripId: string, day: string): string {
  return `#clash/${encodeURIComponent(tripId)}/${day}`
}

/** What changed (design 29), or the trip as it was. */
export function historyHref(tripId: string, when?: "yesterday" | "week" | "start"): string {
  return `#history/${encodeURIComponent(tripId)}${when ? `/${when}` : ""}`
}

/** The finished trip (design 40). */
export function storyHref(tripId: string): string {
  return `#story/${encodeURIComponent(tripId)}`
}

function routeFromHash(hash: string): Route {
  const history = /^#history\/([^/]+)(?:\/(yesterday|week|start))?$/.exec(hash)
  if (history) return { screen: "history", tripId: decodeURIComponent(history[1]!), ...(history[2] ? { when: history[2] as "yesterday" | "week" | "start" } : {}) }
  const checkin = /^#checkin\/([^/]+)$/.exec(hash)
  if (checkin) return { screen: "checkin", tripId: decodeURIComponent(checkin[1]!) }
  const invite = /^#invite\/([^/]+)$/.exec(hash)
  if (invite) return { screen: "invite", tripId: decodeURIComponent(invite[1]!) }
  const book = /^#book\/([^/]+)\/([^/]+)$/.exec(hash)
  if (book) return { screen: "book", tripId: decodeURIComponent(book[1]!), itemId: decodeURIComponent(book[2]!) }
  const hut = /^#hut\/([^/]+)\/([^/]+)$/.exec(hash)
  if (hut) return { screen: "hut", tripId: decodeURIComponent(hut[1]!), itemId: decodeURIComponent(hut[2]!) }
  const battery = /^#battery(?:\/([^/]+))?$/.exec(hash)
  if (battery) return battery[1] ? { screen: "battery", tripId: decodeURIComponent(battery[1]) } : { screen: "battery" }
  const getting = /^#getting\/([^/]+)$/.exec(hash)
  if (getting) return { screen: "getting", tripId: decodeURIComponent(getting[1]!) }
  const savemap = /^#savemap\/([^/]+)$/.exec(hash)
  if (savemap) return { screen: "savemap", tripId: decodeURIComponent(savemap[1]!) }
  const climb = /^#climb\/([^/]+)\/(\d{4}-\d{2}-\d{2})$/.exec(hash)
  if (climb) return { screen: "climb", tripId: decodeURIComponent(climb[1]!), day: climb[2]! }
  const drive = /^#drive\/([^/]+)\/(\d{4}-\d{2}-\d{2})$/.exec(hash)
  if (drive) return { screen: "drive", tripId: decodeURIComponent(drive[1]!), day: drive[2]! }
  const story = /^#story\/([^/]+)$/.exec(hash)
  if (story) return { screen: "story", tripId: decodeURIComponent(story[1]!) }
  const clash = /^#clash\/([^/]+)\/(\d{4}-\d{2}-\d{2}|none)$/.exec(hash)
  if (clash) return { screen: "clash", tripId: decodeURIComponent(clash[1]!), day: clash[2]! }
  const ideas = /^#ideas\/([^/]+)$/.exec(hash)
  if (ideas) return { screen: "ideas", tripId: decodeURIComponent(ideas[1]!) }
  const packing = /^#packing\/([^/]+)$/.exec(hash)
  if (packing) return { screen: "packing", tripId: decodeURIComponent(packing[1]!) }
  const money = /^#money\/([^/]+)$/.exec(hash)
  if (money) return { screen: "money", tripId: decodeURIComponent(money[1]!) }
  const cost = /^#cost\/([^/]+)(?:\/([^/]+))?$/.exec(hash)
  if (cost) return { screen: "cost", tripId: decodeURIComponent(cost[1]!), ...(cost[2] ? { itemId: decodeURIComponent(cost[2]) } : {}) }
  const guests = /^#guests\/([^/]+)$/.exec(hash)
  if (guests) return { screen: "guests", tripId: decodeURIComponent(guests[1]!) }
  const people = /^#people\/([^/]+)$/.exec(hash)
  if (people) return { screen: "people", tripId: decodeURIComponent(people[1]!) }
  const stop = /^#stop\/([^/]+)\/(\d{4}-\d{2}-\d{2}|none)\/([^/]+)$/.exec(hash)
  if (stop) return { screen: "stop", tripId: decodeURIComponent(stop[1]!), day: stop[2]!, itemId: decodeURIComponent(stop[3]!) }
  const add = /^#add\/([^/]+)(?:\/(\d{4}-\d{2}-\d{2}|none))?$/.exec(hash)
  if (add) return { screen: "add", tripId: decodeURIComponent(add[1]!), ...(add[2] ? { day: add[2] } : {}) }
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

/**
 * Going home sets an empty hash, which leaves a lone "#" in the address bar.
 * It is tidied away: the same screen and the same history entry, just a
 * cleaner address. Screens keep their own "#trip/…" addresses.
 */
export function startTidyAddress() {
  const tidy = () => {
    if (location.href.endsWith("#")) history.replaceState(history.state, "", location.pathname + location.search)
  }
  addEventListener("hashchange", tidy)
  addEventListener("popstate", tidy)
  tidy()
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

export function goTo(screen: Exclude<Screen, "trip" | "day" | "ticket" | "money" | "cost" | "packing" | "ideas" | "clash" | "history" | "story" | "drive" | "hut" | "book" | "climb" | "battery" | "invite" | "checkin" | "savemap" | "stop" | "add" | "people" | "guests" | "getting">) {
  location.hash = HASHES[screen]
}

export function goToTrip(tripId: string, day?: string) {
  location.hash = tripHref(tripId, day)
}
