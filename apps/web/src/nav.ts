import { useSyncExternalStore } from "react"

// Screens have plain addresses, so the browser's back button works and links
// can be shared: /settings, /trip/<id> and /trip/<id>/<YYYY-MM-DD> for a day.
// The host sends every address to the app (vercel.json), and offline the
// service worker does. Moving between screens never reloads the page.
//
// Addresses used to be in the hash (#trip/<id>). Old links still work: they
// are turned into the plain address as they arrive.

/**
 * Every screen and its address, in one table. A pattern is the path with a
 * named part for each value the screen needs:
 *
 * - `:tripId`, `:itemId`: any one part of the path, URL-encoded.
 * - `:day`: a date (YYYY-MM-DD) or "none", for a stop with no day yet.
 * - `:date`: a date only. It fills the route's `day` too.
 * - `:when`: yesterday, week or start (the trip as it was).
 *
 * A "?" after the last part makes it optional. Each screen has exactly one
 * pattern, so an address can be built back from a route (`pathFor`).
 */
const ROUTES = {
  trips: "/",
  calendar: "/calendar",
  welcome: "/start",
  name: "/name",
  recovery: "/recovery",
  account: "/account",
  login: "/login",
  restore: "/restore",
  new: "/new",
  maps: "/offline-maps",
  card: "/card",
  here: "/here",
  list: "/list",
  sync: "/sync",
  file: "/file",
  settings: "/settings",
  test: "/test",
  install: "/install",
  search: "/search",
  emergency: "/emergency/:tripId?",
  battery: "/battery/:tripId?",
  trip: "/trip/:tripId",
  day: "/trip/:tripId/:day",
  stop: "/stop/:tripId/:day/:itemId",
  add: "/add/:tripId/:day?",
  ticket: "/ticket/:tripId/:itemId",
  money: "/money/:tripId",
  cost: "/cost/:tripId/:itemId?",
  packing: "/packing/:tripId",
  ideas: "/ideas/:tripId",
  checkin: "/checkin/:tripId",
  invite: "/invite/:tripId",
  people: "/people/:tripId",
  guests: "/guests/:tripId",
  getting: "/getting/:tripId",
  savemap: "/savemap/:tripId",
  story: "/story/:tripId",
  storyPicked: "/story/:tripId/new-photos",
  storyPhoto: "/story/:tripId/photo/:itemId",
  storyBook: "/story/:tripId/book",
  storySave: "/story/:tripId/save",
  history: "/history/:tripId/:when?",
  book: "/book/:tripId/:itemId",
  hut: "/hut/:tripId/:itemId",
  climb: "/climb/:tripId/:date",
  drive: "/drive/:tripId/:date",
  clash: "/clash/:tripId/:day",
  place: "/place/:tripId/:date",
  weather: "/weather/:tripId/:date",
} as const

export type Screen = keyof typeof ROUTES

export type Route = { screen: Screen; tripId?: string; day?: string; itemId?: string; when?: "yesterday" | "week" | "start" }

/** Screens whose address needs no trip, day or item. */
export type PlainScreen = { [S in Screen]: (typeof ROUTES)[S] extends `${string}:${string}` ? never : S }[Screen]

type Value = Exclude<keyof Route, "screen">
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** What each named part may hold, and which value of the route it fills. */
const PARTS: Record<string, { value: Value; fits: (part: string) => boolean }> = {
  tripId: { value: "tripId", fits: (p) => p !== "" },
  itemId: { value: "itemId", fits: (p) => p !== "" },
  day: { value: "day", fits: (p) => DATE.test(p) || p === "none" },
  date: { value: "day", fits: (p) => DATE.test(p) },
  when: { value: "when", fits: (p) => p === "yesterday" || p === "week" || p === "start" },
}

/** "/trip/x/" → ["trip", "x"], "/" → []. */
function partsOf(path: string): string[] {
  const p = path.replace(/\/+$/, "")
  return p === "" ? [] : p.slice(1).split("/")
}

/** A pattern's named part ("tripId" for ":tripId?"), and whether it may be left out. */
function named(part: string): { kind: (typeof PARTS)[string]; optional: boolean } | null {
  if (!part.startsWith(":")) return null
  const optional = part.endsWith("?")
  return { kind: PARTS[part.slice(1, optional ? -1 : undefined)]!, optional }
}

/** The route's values if `parts` fit `pattern`, or null. Throws on a damaged "%". */
function match(pattern: string, parts: string[]): Partial<Record<Value, string>> | null {
  const want = partsOf(pattern)
  if (parts.length > want.length) return null
  const values: Partial<Record<Value, string>> = {}
  for (const [i, w] of want.entries()) {
    const part = parts[i]
    const n = named(w)
    if (!n) {
      if (part !== w) return null
    } else if (part === undefined) {
      if (!n.optional) return null
    } else {
      if (!n.kind.fits(part)) return null
      values[n.kind.value] = decodeURIComponent(part)
    }
  }
  return values
}

/**
 * The screen at a path: "/trip/x/2027-07-02" is that day of trip x. An
 * unknown or damaged address (a stray "%" in a pasted link) opens Your trips
 * instead of a blank app.
 */
export function routeFor(path: string): Route {
  const parts = partsOf(path)
  try {
    for (const [screen, pattern] of Object.entries(ROUTES) as [Screen, string][]) {
      const values = match(pattern, parts)
      if (values) return { screen, ...values } as Route
    }
  } catch {
    // A damaged address: Your trips, below.
  }
  return { screen: "trips" }
}

/** The address of a route, the opposite of `routeFor`. */
export function pathFor(route: Route): string {
  let path = ""
  for (const w of partsOf(ROUTES[route.screen])) {
    const n = named(w)
    if (!n) {
      path += `/${w}`
      continue
    }
    const value = route[n.kind.value]
    if (value === undefined) {
      if (n.optional) break
      throw new Error(`The ${route.screen} screen's address needs ${w}.`)
    }
    path += `/${encodeURIComponent(value)}`
  }
  return path || "/"
}

export function hrefFor(screen: PlainScreen): string {
  return ROUTES[screen]
}

export function tripHref(tripId: string, day?: string): string {
  return day ? pathFor({ screen: "day", tripId, day }) : pathFor({ screen: "trip", tripId })
}

/** The emergency page, opened from a trip so Back returns to it. */
export function emergencyHref(tripId?: string): string {
  return pathFor({ screen: "emergency", ...(tripId ? { tripId } : {}) })
}

/** Changing one stop (design 15). `day` is where to go back to. */
export function stopHref(tripId: string, day: string | null, itemId: string): string {
  return pathFor({ screen: "stop", tripId, day: day ?? "none", itemId })
}

/** Adding to the trip in your own words (design 14), from a day or from the trip. */
export function addHref(tripId: string, day?: string | null): string {
  return pathFor({ screen: "add", tripId, ...(day === undefined ? {} : { day: day ?? "none" }) })
}

/** Wedding replies, for the hosts (design 28). */
export function guestsHref(tripId: string): string {
  return pathFor({ screen: "guests", tripId })
}

/** Who is on the trip (design 19). */
export function peopleHref(tripId: string): string {
  return pathFor({ screen: "people", tripId })
}

export function ticketHref(tripId: string, itemId: string): string {
  return pathFor({ screen: "ticket", tripId, itemId })
}

/** Money on a trip (design 11). */
export function moneyHref(tripId: string): string {
  return pathFor({ screen: "money", tripId })
}

/** Add a cost (design 28), or correct one when a cost id is given. */
export function costHref(tripId: string, costId?: string): string {
  return pathFor({ screen: "cost", tripId, ...(costId ? { itemId: costId } : {}) })
}

/** The packing list (design 12). */
export function packingHref(tripId: string): string {
  return pathFor({ screen: "packing", tripId })
}

/** Ideas and who is in for them (design 37). */
export function ideasHref(tripId: string): string {
  return pathFor({ screen: "ideas", tripId })
}

/** Tell someone you're OK (design 32). */
export function checkInHref(tripId: string): string {
  return pathFor({ screen: "checkin", tripId })
}

/** Invite someone to a trip (design 09). */
export function inviteHref(tripId: string): string {
  return pathFor({ screen: "invite", tripId })
}

/** The trip's own hut book for a stay (design 34). */
export function bookHref(tripId: string, itemId: string): string {
  return pathFor({ screen: "book", tripId, itemId })
}

/** A hut's details (design 33). */
export function hutHref(tripId: string, itemId: string): string {
  return pathFor({ screen: "hut", tripId, itemId })
}

/** The battery plan (design 36), for a trip or on its own. */
export function batteryHref(tripId?: string): string {
  return pathFor({ screen: "battery", ...(tripId ? { tripId } : {}) })
}

/** Design 06: a trip arriving from another phone. */
export function gettingHref(tripId: string): string {
  return pathFor({ screen: "getting", tripId })
}

/** Saving a trip's map: choose, download, check (designs 47 to 52). */
export function saveMapHref(tripId: string): string {
  return pathFor({ screen: "savemap", tripId })
}

/** A day's climb (design 35). */
export function climbHref(tripId: string, day: string): string {
  return pathFor({ screen: "climb", tripId, day })
}

/** A day's drive (design 13). */
export function driveHref(tripId: string, day: string): string {
  return pathFor({ screen: "drive", tripId, day })
}

/** Two stays booked for one day (design 10). */
export function clashHref(tripId: string, day: string): string {
  return pathFor({ screen: "clash", tripId, day })
}

/** A place picked with \place, before it goes in the day (screen 59). */
export function placeHref(tripId: string, day: string): string {
  return pathFor({ screen: "place", tripId, day })
}

/** The day's weather (screens 60, 62 and 63). */
export function weatherHref(tripId: string, day: string): string {
  return pathFor({ screen: "weather", tripId, day })
}

/** What changed (design 29), or the trip as it was. */
export function historyHref(tripId: string, when?: "yesterday" | "week" | "start"): string {
  return pathFor({ screen: "history", tripId, ...(when ? { when } : {}) })
}

/** The finished trip (design 40). */
export function storyHref(tripId: string): string {
  return pathFor({ screen: "story", tripId })
}

/** Photos just picked, by day, before they're kept (design 81). */
export function storyPickedHref(tripId: string): string {
  return pathFor({ screen: "storyPicked", tripId })
}

/** One photo in a trip's story (design 82). */
export function storyPhotoHref(tripId: string, photoId: string): string {
  return pathFor({ screen: "storyPhoto", tripId, itemId: photoId })
}

/** The finished trip's book, to read before saving it (design 83). */
export function storyBookHref(tripId: string): string {
  return pathFor({ screen: "storyBook", tripId })
}

/** Saving the book: download, share or print (designs 84 and 84b). */
export function storySaveHref(tripId: string): string {
  return pathFor({ screen: "storySave", tripId })
}

/** Old addresses whose names changed when they became paths. */
const RENAMED: Record<string, string> = { "#welcome": "/start", "#maps": "/offline-maps" }

/**
 * The plain address for an old "#…" one ("#trip/x" is "/trip/x"), or null if
 * it isn't a screen: "#trip-people" is a place on a page, not an address.
 */
export function oldAddress(hash: string): string | null {
  if (!hash.startsWith("#")) return null
  if (hash === "#") return "/"
  const route = routeFor(RENAMED[hash] ?? `/${hash.slice(1)}`)
  return route.screen === "trips" ? null : pathFor(route)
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

/**
 * Opens a screen by its address, as a new step for the back button. The
 * query stays, so a test device (`?device=b`) stays that device. An old
 * "#…" address opens its plain one.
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
  const path = useSyncExternalStore(onAddressChange, () => location.pathname)
  // Same address, same object, so effects keyed on the route don't rerun.
  return cachedRoute(path)
}

let lastPath: string | undefined
let lastRoute: Route = { screen: "trips" }
function cachedRoute(path: string): Route {
  if (path !== lastPath) {
    lastPath = path
    lastRoute = routeFor(path)
  }
  return lastRoute
}

export function useScreen(): Screen {
  return useRoute().screen
}

export function goTo(screen: PlainScreen) {
  navigate(hrefFor(screen))
}

export function goToTrip(tripId: string, day?: string) {
  navigate(tripHref(tripId, day))
}
