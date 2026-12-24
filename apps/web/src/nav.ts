import { useSyncExternalStore } from "react"

// Screens have plain addresses, so the browser's back button works and links
// can be shared: /settings, /trip/<id> and /trip/<id>/<YYYY-MM-DD> for a day.
// The host sends every address to the app (vercel.json), and offline the
// service worker does. Moving between screens never reloads the page.
//
// Addresses used to be in the hash (#trip/<id>). Old links still work: they
// are turned into the plain address as they arrive.

export type Screen = "account" | "login" | "welcome" | "name" | "recovery" | "restore" | "trips" | "new" | "trip" | "day" | "ticket" | "money" | "cost" | "packing" | "ideas" | "clash" | "history" | "story" | "drive" | "hut" | "book" | "climb" | "battery" | "invite" | "checkin" | "maps" | "emergency" | "card" | "here" | "list" | "sync" | "file" | "settings" | "test" | "install" | "search" | "savemap" | "stop" | "add" | "people" | "guests" | "getting"

export type Route = { screen: Screen; tripId?: string; day?: string; itemId?: string; when?: "yesterday" | "week" | "start" }

const PATHS: Record<Exclude<Screen, "trip" | "day" | "ticket" | "money" | "cost" | "packing" | "ideas" | "clash" | "history" | "story" | "drive" | "hut" | "book" | "climb" | "battery" | "invite" | "checkin" | "savemap" | "stop" | "add" | "people" | "guests" | "getting">, string> = {
  trips: "/",
  welcome: "/start",
  name: "/name",
  recovery: "/recovery",
  account: "/account",
  login: "/login",
  restore: "/restore",
  new: "/new",
  maps: "/offline-maps",
  emergency: "/emergency",
  card: "/card",
  here: "/here",
  list: "/list",
  sync: "/sync",
  file: "/file",
  settings: "/settings",
  test: "/test",
  install: "/install",
  search: "/search",
}

export function hrefFor(screen: Exclude<Screen, "trip" | "day" | "ticket" | "money" | "cost" | "packing" | "ideas" | "clash" | "history" | "story" | "drive" | "hut" | "book" | "climb" | "battery" | "invite" | "checkin" | "savemap" | "stop" | "add" | "people" | "guests" | "getting">): string {
  return PATHS[screen]
}

export function tripHref(tripId: string, day?: string): string {
  return `/trip/${encodeURIComponent(tripId)}${day ? `/${day}` : ""}`
}

/** The emergency page, opened from a trip so Back returns to it. */
export function emergencyHref(tripId?: string): string {
  return tripId ? `/emergency/${encodeURIComponent(tripId)}` : "/emergency"
}

/** Changing one stop (design 15). `day` is where to go back to. */
export function stopHref(tripId: string, day: string | null, itemId: string): string {
  return `/stop/${encodeURIComponent(tripId)}/${day ?? "none"}/${encodeURIComponent(itemId)}`
}

/** Adding to the trip in your own words (design 14), from a day or from the trip. */
export function addHref(tripId: string, day?: string | null): string {
  return `/add/${encodeURIComponent(tripId)}${day === undefined ? "" : `/${day ?? "none"}`}`
}

/** Wedding replies, for the hosts (design 28). */
export function guestsHref(tripId: string): string {
  return `/guests/${encodeURIComponent(tripId)}`
}

/** Who is on the trip (design 19). */
export function peopleHref(tripId: string): string {
  return `/people/${encodeURIComponent(tripId)}`
}

export function ticketHref(tripId: string, itemId: string): string {
  return `/ticket/${encodeURIComponent(tripId)}/${encodeURIComponent(itemId)}`
}

/** Money on a trip (design 11). */
export function moneyHref(tripId: string): string {
  return `/money/${encodeURIComponent(tripId)}`
}

/** Add a cost (design 28), or correct one when a cost id is given. */
export function costHref(tripId: string, costId?: string): string {
  return `/cost/${encodeURIComponent(tripId)}${costId ? `/${encodeURIComponent(costId)}` : ""}`
}

/** The packing list (design 12). */
export function packingHref(tripId: string): string {
  return `/packing/${encodeURIComponent(tripId)}`
}

/** Ideas and who is in for them (design 37). */
export function ideasHref(tripId: string): string {
  return `/ideas/${encodeURIComponent(tripId)}`
}

/** Tell someone you're OK (design 32). */
export function checkInHref(tripId: string): string {
  return `/checkin/${encodeURIComponent(tripId)}`
}

/** Invite someone to a trip (design 09). */
export function inviteHref(tripId: string): string {
  return `/invite/${encodeURIComponent(tripId)}`
}

/** The trip's own hut book for a stay (design 34). */
export function bookHref(tripId: string, itemId: string): string {
  return `/book/${encodeURIComponent(tripId)}/${encodeURIComponent(itemId)}`
}

/** A hut's details (design 33). */
export function hutHref(tripId: string, itemId: string): string {
  return `/hut/${encodeURIComponent(tripId)}/${encodeURIComponent(itemId)}`
}

/** The battery plan (design 36), for a trip or on its own. */
export function batteryHref(tripId?: string): string {
  return tripId ? `/battery/${encodeURIComponent(tripId)}` : "/battery"
}

/** Saving a trip's map: choose, download, check (designs 47 to 52). */
/** Design 06: a trip arriving from another phone. */
export function gettingHref(tripId: string): string {
  return `/getting/${encodeURIComponent(tripId)}`
}

export function saveMapHref(tripId: string): string {
  return `/savemap/${encodeURIComponent(tripId)}`
}

/** A day's climb (design 35). */
export function climbHref(tripId: string, day: string): string {
  return `/climb/${encodeURIComponent(tripId)}/${day}`
}

/** A day's drive (design 13). */
export function driveHref(tripId: string, day: string): string {
  return `/drive/${encodeURIComponent(tripId)}/${day}`
}

/** Two stays booked for one day (design 10). */
export function clashHref(tripId: string, day: string): string {
  return `/clash/${encodeURIComponent(tripId)}/${day}`
}

/** What changed (design 29), or the trip as it was. */
export function historyHref(tripId: string, when?: "yesterday" | "week" | "start"): string {
  return `/history/${encodeURIComponent(tripId)}${when ? `/${when}` : ""}`
}

/** The finished trip (design 40). */
export function storyHref(tripId: string): string {
  return `/story/${encodeURIComponent(tripId)}`
}

/** Where an address used to be: /start was #welcome, /offline-maps was #maps. */
const OLD_NAMES: Record<string, string> = { "#welcome": "#start", "#maps": "#offline-maps" }

/** The route key for a path: "/trip/x" → "#trip/x", "/" → "". */
function keyFromPath(path: string): string {
  const p = path.length > 1 ? path.replace(/\/+$/, "") : path
  return p === "/" ? "" : `#${p.slice(1)}`
}

/** A damaged address (a stray "%" in a pasted link) opens Your trips instead of a blank app. */
function routeFromHash(hash: string): Route {
  try {
    return parseRoute(hash)
  } catch {
    return { screen: "trips" }
  }
}

function parseRoute(hash: string): Route {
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
  for (const [screen, p] of Object.entries(PATHS) as [Screen, string][]) {
    if (p !== "/" && keyFromPath(p) === hash) return { screen }
  }
  return { screen: "trips" }
}

const listeners = new Set<() => void>()
function changed() {
  for (const l of listeners) l()
}

/** Calls `cb` whenever the screen's address changes. */
export function onAddressChange(cb: () => void): () => void {
  listeners.add(cb)
  addEventListener("popstate", cb)
  return () => {
    listeners.delete(cb)
    removeEventListener("popstate", cb)
  }
}

function useKey(): string {
  return useSyncExternalStore(onAddressChange, () => keyFromPath(location.pathname))
}

/**
 * Opens a screen by its address, as a new step for the back button. The
 * query stays, so a test device (`?device=b`) stays that device.
 */
export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const to = withQuery(oldAddress(path) ?? path)
  if (to === location.pathname + location.search && !location.hash) return
  history[opts.replace ? "replaceState" : "pushState"](null, "", to)
  changed()
}

function withQuery(path: string): string {
  return path.includes("?") ? path : path + location.search
}

/** The plain address for an old "#…" one, or null if it isn't a screen. */
function oldAddress(hash: string): string | null {
  if (!hash.startsWith("#")) return null
  if (hash === "#") return "/"
  const key = OLD_NAMES[hash] ?? hash
  return routeFromHash(key).screen === "trips" ? null : `/${key.slice(1)}`
}

/** Paths that are files or the server's, never a screen: links to them load normally. */
const NOT_SCREENS = /^\/(welcome|api|sb|tiles|heights|maps|icons|fonts|overview|assets)(\/|$)|\.[a-z0-9]+$/i

/**
 * Turns old "#…" addresses into plain ones (on opening, and when a script or
 * an old link sets the hash), tidies a lone "#", and keeps taps on the app's
 * own links inside the page instead of loading it again.
 */
export function startRouting() {
  const fromHash = () => {
    // A lone "#" reads as no hash at all, so look at the address itself.
    const to = oldAddress(location.href.endsWith("#") ? "#" : location.hash)
    if (to === null) return
    history.replaceState(null, "", to === "/" ? location.pathname + location.search : withQuery(to))
    changed()
  }
  addEventListener("hashchange", fromHash)
  fromHash()

  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return
    const url = new URL(a.href)
    if (url.origin !== location.origin || NOT_SCREENS.test(url.pathname)) return
    // A jump within the same screen ("#trip-people") is the browser's to do.
    if (url.hash && !oldAddress(url.hash)) return
    e.preventDefault()
    navigate(url.hash ? url.hash : url.pathname + url.search)
  })
}

export function useRoute(): Route {
  const key = useKey()
  // Same address, same object, so effects keyed on the route don't rerun.
  return cachedRoute(key)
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
  navigate(PATHS[screen])
}

export function goToTrip(tripId: string, day?: string) {
  navigate(tripHref(tripId, day))
}
