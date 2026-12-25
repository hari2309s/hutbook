import { describe, expect, it } from "vitest"
import {
  addHref,
  batteryHref,
  bookHref,
  checkInHref,
  clashHref,
  climbHref,
  costHref,
  driveHref,
  emergencyHref,
  gettingHref,
  guestsHref,
  historyHref,
  hrefFor,
  hutHref,
  ideasHref,
  inviteHref,
  moneyHref,
  oldAddress,
  packingHref,
  pathFor,
  peopleHref,
  placeHref,
  routeFor,
  saveMapHref,
  stopHref,
  storyHref,
  storyBookHref,
  storyPhotoHref,
  storyPickedHref,
  storySaveHref,
  ticketHref,
  tripHref,
  weatherHref,
  type Route,
  type Screen,
} from "./nav.js"

// Every screen, keyed by screen so a new one can't be left out: each address
// opens its route, and the route gives the same address back. The ids have
// a space and a slash in them, so encoding is covered too.
const T = "trip 1/a"
const t = encodeURIComponent(T)
const I = "item 2/b"
const i = encodeURIComponent(I)

const SCREENS: Record<Screen, [path: string, route: Route, built?: string][]> = {
  trips: [["/", { screen: "trips" }, hrefFor("trips")]],
  calendar: [["/calendar", { screen: "calendar" }, hrefFor("calendar")]],
  welcome: [["/start", { screen: "welcome" }, hrefFor("welcome")]],
  name: [["/name", { screen: "name" }, hrefFor("name")]],
  recovery: [["/recovery", { screen: "recovery" }, hrefFor("recovery")]],
  account: [["/account", { screen: "account" }, hrefFor("account")]],
  login: [["/login", { screen: "login" }, hrefFor("login")]],
  restore: [["/restore", { screen: "restore" }, hrefFor("restore")]],
  new: [["/new", { screen: "new" }, hrefFor("new")]],
  maps: [["/offline-maps", { screen: "maps" }, hrefFor("maps")]],
  card: [["/card", { screen: "card" }, hrefFor("card")]],
  here: [["/here", { screen: "here" }, hrefFor("here")]],
  list: [["/list", { screen: "list" }, hrefFor("list")]],
  sync: [["/sync", { screen: "sync" }, hrefFor("sync")]],
  file: [["/file", { screen: "file" }, hrefFor("file")]],
  settings: [["/settings", { screen: "settings" }, hrefFor("settings")]],
  test: [["/test", { screen: "test" }, hrefFor("test")]],
  install: [["/install", { screen: "install" }, hrefFor("install")]],
  search: [["/search", { screen: "search" }, hrefFor("search")]],
  emergency: [
    ["/emergency", { screen: "emergency" }, emergencyHref()],
    [`/emergency/${t}`, { screen: "emergency", tripId: T }, emergencyHref(T)],
  ],
  battery: [
    ["/battery", { screen: "battery" }, batteryHref()],
    [`/battery/${t}`, { screen: "battery", tripId: T }, batteryHref(T)],
  ],
  trip: [[`/trip/${t}`, { screen: "trip", tripId: T }, tripHref(T)]],
  day: [
    [`/trip/${t}/2027-07-02`, { screen: "day", tripId: T, day: "2027-07-02" }, tripHref(T, "2027-07-02")],
    [`/trip/${t}/none`, { screen: "day", tripId: T, day: "none" }, tripHref(T, "none")],
  ],
  stop: [
    [`/stop/${t}/2027-07-02/${i}`, { screen: "stop", tripId: T, day: "2027-07-02", itemId: I }, stopHref(T, "2027-07-02", I)],
    [`/stop/${t}/none/${i}`, { screen: "stop", tripId: T, day: "none", itemId: I }, stopHref(T, null, I)],
  ],
  add: [
    [`/add/${t}`, { screen: "add", tripId: T }, addHref(T)],
    [`/add/${t}/2027-07-02`, { screen: "add", tripId: T, day: "2027-07-02" }, addHref(T, "2027-07-02")],
    [`/add/${t}/none`, { screen: "add", tripId: T, day: "none" }, addHref(T, null)],
  ],
  ticket: [[`/ticket/${t}/${i}`, { screen: "ticket", tripId: T, itemId: I }, ticketHref(T, I)]],
  money: [[`/money/${t}`, { screen: "money", tripId: T }, moneyHref(T)]],
  cost: [
    [`/cost/${t}`, { screen: "cost", tripId: T }, costHref(T)],
    [`/cost/${t}/${i}`, { screen: "cost", tripId: T, itemId: I }, costHref(T, I)],
  ],
  packing: [[`/packing/${t}`, { screen: "packing", tripId: T }, packingHref(T)]],
  ideas: [[`/ideas/${t}`, { screen: "ideas", tripId: T }, ideasHref(T)]],
  checkin: [[`/checkin/${t}`, { screen: "checkin", tripId: T }, checkInHref(T)]],
  invite: [[`/invite/${t}`, { screen: "invite", tripId: T }, inviteHref(T)]],
  people: [[`/people/${t}`, { screen: "people", tripId: T }, peopleHref(T)]],
  guests: [[`/guests/${t}`, { screen: "guests", tripId: T }, guestsHref(T)]],
  getting: [[`/getting/${t}`, { screen: "getting", tripId: T }, gettingHref(T)]],
  savemap: [[`/savemap/${t}`, { screen: "savemap", tripId: T }, saveMapHref(T)]],
  story: [[`/story/${t}`, { screen: "story", tripId: T }, storyHref(T)]],
  storyPicked: [[`/story/${t}/new-photos`, { screen: "storyPicked", tripId: T }, storyPickedHref(T)]],
  storyPhoto: [[`/story/${t}/photo/${i}`, { screen: "storyPhoto", tripId: T, itemId: I }, storyPhotoHref(T, I)]],
  storyBook: [[`/story/${t}/book`, { screen: "storyBook", tripId: T }, storyBookHref(T)]],
  storySave: [[`/story/${t}/save`, { screen: "storySave", tripId: T }, storySaveHref(T)]],
  history: [
    [`/history/${t}`, { screen: "history", tripId: T }, historyHref(T)],
    [`/history/${t}/yesterday`, { screen: "history", tripId: T, when: "yesterday" }, historyHref(T, "yesterday")],
    [`/history/${t}/week`, { screen: "history", tripId: T, when: "week" }, historyHref(T, "week")],
    [`/history/${t}/start`, { screen: "history", tripId: T, when: "start" }, historyHref(T, "start")],
  ],
  book: [[`/book/${t}/${i}`, { screen: "book", tripId: T, itemId: I }, bookHref(T, I)]],
  hut: [[`/hut/${t}/${i}`, { screen: "hut", tripId: T, itemId: I }, hutHref(T, I)]],
  climb: [[`/climb/${t}/2027-07-02`, { screen: "climb", tripId: T, day: "2027-07-02" }, climbHref(T, "2027-07-02")]],
  drive: [[`/drive/${t}/2027-07-02`, { screen: "drive", tripId: T, day: "2027-07-02" }, driveHref(T, "2027-07-02")]],
  clash: [
    [`/clash/${t}/2027-07-02`, { screen: "clash", tripId: T, day: "2027-07-02" }, clashHref(T, "2027-07-02")],
    [`/clash/${t}/none`, { screen: "clash", tripId: T, day: "none" }, clashHref(T, "none")],
  ],
  place: [[`/place/${t}/2027-07-02`, { screen: "place", tripId: T, day: "2027-07-02" }, placeHref(T, "2027-07-02")]],
  weather: [[`/weather/${t}/2027-07-02`, { screen: "weather", tripId: T, day: "2027-07-02" }, weatherHref(T, "2027-07-02")]],
}

const CASES = Object.values(SCREENS).flat()

describe("addresses", () => {
  it.each(CASES)("%s opens its screen and is built back the same", (path, route, built) => {
    expect(routeFor(path)).toEqual(route)
    expect(pathFor(route)).toBe(path)
    expect(built).toBe(path)
  })

  it("ignores a slash at the end", () => {
    expect(routeFor(`/trip/${t}/`)).toEqual({ screen: "trip", tripId: T })
    expect(routeFor("/settings/")).toEqual({ screen: "settings" })
  })

  it.each([
    "/nowhere",
    "/trip",
    `/trip/${t}/tomorrow`,
    `/trip/${t}/2027-07-02/more`,
    `/climb/${t}/none`,
    `/history/${t}/month`,
    `/ticket/${t}`,
    "/trip//2027-07-02",
    "/trip/%E0%A4%A",
    "/settings/extra",
  ])("%s, unknown or damaged, opens Your trips", (path) => {
    expect(routeFor(path)).toEqual({ screen: "trips" })
  })
})

describe("old # addresses", () => {
  it.each(CASES.filter(([path]) => path !== "/"))("#%s opens the same screen at its plain address", (path, route) => {
    const to = oldAddress(`#${path.slice(1)}`)
    expect(to).toBe(path)
    expect(routeFor(to!)).toEqual(route)
  })

  it("keeps the names that changed", () => {
    expect(oldAddress("#welcome")).toBe("/start")
    expect(oldAddress("#maps")).toBe("/offline-maps")
  })

  it("turns a lone # into Your trips", () => {
    expect(oldAddress("#")).toBe("/")
  })

  it.each(["#trip-people", "#nowhere", "#trip", "#trip/%E0%A4%A", "", "/trip/x"])("leaves %s alone: it isn't an old address", (hash) => {
    expect(oldAddress(hash)).toBeNull()
  })
})
