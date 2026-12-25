import {
  addCost,
  addDays,
  addPackItem,
  addPlanItem,
  setDayTitle,
  setItemNote,
  setItemUntil,
  setMemberName,
  setMemory,
  setPacked,
  setVote,
  myTrips,
  type DateString,
  type PersonId,
  type Place,
  type PlanChange,
  type PlanDoc,
  type TripKind,
} from "@hutbook/core"
import { finishSetup } from "../platform/setup.js"
import { KeyStore } from "../platform/keyStore.js"
import { slotName } from "../platform/slot.js"
import { writeTrack } from "../platform/trackStore.js"
import { todayString } from "../trips/format.js"
import type { Device } from "../sync/device.js"
import { archiveTrip, createTrip, hasTrips } from "../sync/trips.js"
import placesFile from "./places.json"
import trailsFile from "./trails.json"

// The demo (D46, D49): John from Berlin, with Amsterdam, the tulip fields and
// the windmills last month,
// Sam and Rosie's wedding in Zell am See going on now, with a hike each day,
// Egypt coming up, and the Alps last summer, archived, so the list shows a
// trip in every state. Made on this phone the first time the demo opens,
// dated around today, so one trip is always going on. The people and
// bookings are made up; every place and every trail is real OpenStreetMap
// data (scripts/demo-places.mjs, scripts/demo-trails.mjs), never invented.
// Loaded only in the demo, never in the app's first script.

const PLACES = placesFile as Record<string, Place>
const place = (id: string): Place => {
  const p = PLACES[id]
  if (!p) throw new Error(`No demo place “${id}”`)
  return p
}

// The friends John travels with, one on each trip. Not real devices: their
// IDs can't match a phone's key, so the trips never sync anywhere.
type Friend = { id: PersonId; name: string }
const ANASTASIIA: Friend = { id: "demo-anastasiia", name: "Anastasiia" }
const CAROL: Friend = { id: "demo-carol", name: "Carol" }
const LENA: Friend = { id: "demo-lena", name: "Lena" }

const SEEDED = "demoSeededOn"
const VERSION_KEY = "demoVersion"
/** Raised when the demo's trips change, so a demo opened before gets the new ones. 2: the Netherlands and the Alps (D49). 3: new amounts for the Netherlands. */
const VERSION = 3

/**
 * Fills the demo device, the first time it opens. Again when it was filled
 * long enough ago that the wedding is over, or with an older set of trips:
 * the old trips are archived (never deleted) and new ones made around today.
 */
export async function seedDemo(device: Device): Promise<void> {
  const store = new KeyStore(slotName("hutbook-device", device.slot))
  const today = todayString()
  const seededOn = await store.get<string>(SEEDED)
  const version = (await store.get<number>(VERSION_KEY)) ?? 1
  if (seededOn && version === VERSION && hasTrips(device) && addDays(seededOn, 2) >= today) return
  // The made-up trips of an earlier visit, and anything added to them, stay in the archive.
  for (const t of myTrips(device.personal.doc())) await archiveTrip(device, t.id, true)

  await device.identity.setDisplayName("John")
  await device.list.change(setMemberName(device.identity.deviceId, "John"))
  const john = device.identity.deviceId
  const at = new Date().toISOString()

  await alps(device, john, at, today)
  await netherlands(device, john, at, today)
  await wedding(device, john, at, today)
  await egypt(device, john, at, today)

  await store.set(SEEDED, today)
  await store.set(VERSION_KEY, VERSION)
  await finishSetup()
}

// ---------------------------------------------------------------- writing a day

type Line = {
  kind?: "note" | "place" | "stay" | "transit"
  text: string
  time?: string
  until?: string
  place?: string
  note?: string
  booked?: PersonId
}

/** Adds a day's lines in order, with its title. */
function day(date: DateString, title: string, tz: string, lines: Line[], by: PersonId, at: string): PlanChange {
  return (d) => {
    setDayTitle(date, title)(d)
    for (const l of lines) {
      const id = crypto.randomUUID()
      addPlanItem({ id, kind: l.kind ?? "note", text: l.text, day: date, by, at, ...(l.time ? { time: { local: l.time, tz } } : {}), ...(l.place ? { place: place(l.place) } : {}) })(d)
      if (l.until) setItemUntil(id, { local: l.until, tz })(d)
      if (l.note) setItemNote(id, l.note)(d)
      if (l.booked) d.items[id]!.claims[l.booked] = "booked"
    }
  }
}

function cost(what: string, euros: number, paidBy: PersonId, split: PersonId[], by: PersonId, at: string): PlanChange {
  return addCost({ id: crypto.randomUUID(), what, cents: Math.round(euros * 100), currency: "EUR", paidBy, split, by, addedAt: at })
}

function pack(text: string, who: PersonId, packed: boolean, by: PersonId, at: string): PlanChange {
  const id = crypto.randomUUID()
  return (d) => {
    addPackItem({ id, text, who, by, at })(d)
    if (packed) setPacked(id, { by: who, at })(d)
  }
}

function idea(text: string, votes: PersonId[], by: PersonId, at: string, placeId?: string): PlanChange {
  const id = crypto.randomUUID()
  return (d) => {
    addPlanItem({ id, kind: placeId ? "place" : "note", text, day: null, by, at, ...(placeId ? { place: place(placeId) } : {}) })(d)
    for (const v of votes) setVote(id, v, 1)(d)
  }
}

async function make(device: Device, name: string, dates: { start: DateString; end: DateString }, kinds: TripKind[], where: string, fill: PlanChange, friend?: Friend): Promise<string> {
  return createTrip(device, { name, dates, kinds, where: place(where) }, (d: PlanDoc) => {
    if (friend) d.members[friend.id] = { name: friend.name }
    fill(d)
  })
}

// ---------------------------------------------------------------- Amsterdam, the tulips and the windmills, last month

async function netherlands(device: Device, john: PersonId, at: string, today: DateString) {
  // The 12th to the 16th of last month.
  const [y, m] = today.split("-").map(Number) as [number, number]
  const last = new Date(Date.UTC(y, m - 2, 12)).toISOString().slice(0, 10)
  const d = (n: number) => addDays(last, n)
  const tz = "Europe/Amsterdam"
  const ana = ANASTASIIA.id
  await make(
    device,
    "Amsterdam, tulips and windmills",
    { start: d(0), end: d(4) },
    ["train"],
    "amsterdam",
    (p) => {
      day(d(0), "Berlin to Amsterdam", tz, [
        { kind: "transit", text: "Train Berlin Hbf to Amsterdam Centraal", time: "07:52", until: "14:10", place: "amsterdamCentraal", note: "Seats 41 and 42, coach 9." },
        { kind: "stay", text: "Flat in the Jordaan, 4 nights", place: "jordaan", booked: ana },
        { kind: "place", text: "Dinner at the Foodhallen", time: "19:30", place: "foodhallen" },
      ], john, at)(p)
      day(d(1), "Amsterdam", tz, [
        { kind: "place", text: "Walk through the Vondelpark", time: "10:30", place: "vondelpark" },
        { text: "Along the canals, no plan", time: "14:00" },
        { kind: "transit", text: "Canal boat from Centraal", time: "18:00", place: "amsterdamCentraal" },
      ], john, at)(p)
      day(d(2), "The tulip fields", tz, [
        { kind: "transit", text: "Train and bus to Keukenhof", time: "08:40" },
        { kind: "place", text: "Keukenhof", time: "10:00", place: "keukenhof" },
        { kind: "place", text: "Bikes through the bulb fields around Lisse", time: "14:00", place: "lisse", note: "Bikes from the stand by the entrance, back by six." },
      ], john, at)(p)
      day(d(3), "The windmills", tz, [
        { kind: "transit", text: "Train to Zaandijk Zaanse Schans", time: "09:15", place: "zaandijk" },
        { kind: "place", text: "The windmills at Zaanse Schans", time: "10:00", place: "zaanseSchans", note: "One of the mills lets you climb inside while it works." },
      ], john, at)(p)
      day(d(4), "Home", tz, [{ kind: "transit", text: "Train Amsterdam Centraal to Berlin Hbf", time: "10:30", until: "16:50", place: "berlinHbf" }], john, at)(p)
      setMemory(d(0), ana, "Bitterballen at the Foodhallen, too hot to eat and gone in a minute.", at)(p)
      setMemory(d(2), ana, "We cycled past fields that looked painted.", at)(p)
      setMemory(d(2), john, "Rows of red and yellow as far as we could see.", at)(p)
      setMemory(d(3), john, "Climbed inside a windmill while its sails were turning.", at)(p)
      setMemory(d(4), john, "Already planning the next one.", at)(p)
      // €1,031.60 in all: John paid €487.60 and Anastasiia €544, so John owes her €28.20.
      cost("Train tickets for two, both ways", 189.6, john, [john, ana], john, at)(p)
      cost("Flat in the Jordaan, 4 nights", 480, ana, [john, ana], john, at)(p)
      cost("Keukenhof for two", 44, john, [john, ana], john, at)(p)
      cost("Bikes for the day", 28, ana, [john, ana], john, at)(p)
      cost("The windmill visit", 18, john, [john, ana], john, at)(p)
      cost("Canal boat", 36, ana, [john, ana], john, at)(p)
      cost("Dinners", 236, john, [john, ana], john, at)(p)
    },
    ANASTASIIA,
  )
}

// ---------------------------------------------------------------- The Alps, last summer, archived

async function alps(device: Device, john: PersonId, at: string, today: DateString) {
  // The 10th to the 12th of August last year, and long since archived.
  const start = `${Number(today.slice(0, 4)) - 1}-08-10`
  const d = (n: number) => addDays(start, n)
  const tz = "Europe/Vienna"
  const id = await make(
    device,
    "Alps in August",
    { start: d(0), end: d(2) },
    ["train", "remote"],
    "innsbruck",
    (p) => {
      day(d(0), "Berlin to Innsbruck", tz, [
        { kind: "transit", text: "Night train Berlin Hbf to Innsbruck", time: "20:00", place: "innsbruck" },
      ], john, at)(p)
      day(d(1), "Up the Stubai valley", tz, [{ kind: "stay", text: "Guesthouse in Neustift", place: "neustift", booked: john }], john, at)(p)
      day(d(2), "Home", tz, [{ kind: "transit", text: "Train Innsbruck to Berlin Hbf", time: "09:30", place: "berlinHbf" }], john, at)(p)
      setMemory(d(1), john, "Rain all day, and the best soup of the summer.", at)(p)
    },
  )
  await archiveTrip(device, id, true)
}

// ---------------------------------------------------------------- Zell am See, now

async function wedding(device: Device, john: PersonId, at: string, today: DateString) {
  const d = (n: number) => addDays(today, n)
  const tz = "Europe/Vienna"
  const carol = CAROL.id
  const id = await make(
    device,
    "Sam and Rosie’s wedding",
    { start: d(-2), end: d(2) },
    ["train", "remote"],
    "zell",
    (p) => {
      day(d(-2), "Berlin to Zell am See", tz, [
        { kind: "transit", text: "Train Berlin Hbf to München Hbf", time: "06:29", until: "10:31", place: "munichHbf" },
        { kind: "transit", text: "Train München Hbf to Zell am See", time: "11:22", until: "14:24", place: "zellStation" },
        { kind: "stay", text: "Room by the lake, 4 nights", place: "zell", booked: carol },
        { text: "Dinner with Sam and Rosie’s families", time: "19:30" },
      ], john, at)(p)
      day(d(-1), "Pinzgauer Spaziergang", tz, [
        { kind: "transit", text: "Cable car up the Schmittenhöhe", time: "08:30", place: "schmittenBahn" },
        { kind: "place", text: "Pinzgauer Spaziergang to Saalbach", time: "09:15", place: "schmittenhoehe", note: "About 17 km along the ridge. Track loaded for the climb." },
        { kind: "place", text: "Saalbach, then the bus back", time: "16:30", place: "saalbach" },
      ], john, at)(p)
      day(d(0), "Up the Schmittenweg", tz, [
        { kind: "place", text: "Walk the Schmittenweg up to the Schmittenhöhe", time: "09:00", place: "schmittenhoehe", note: "Track loaded for the climb." },
        { kind: "transit", text: "Cable car back down", time: "13:30", place: "schmittenBahn" },
        { kind: "place", text: "Help Rosie set up the tables", time: "18:00", place: "prielau" },
      ], john, at)(p)
      day(d(1), "The wedding", tz, [
        { kind: "place", text: "Ceremony in the castle garden", time: "14:00", until: "15:00", place: "prielau", note: "Card and gift are in John’s suitcase." },
        { text: "Photos by the lake", time: "15:30" },
        { kind: "place", text: "Dinner and dancing", time: "18:30", place: "prielau" },
      ], john, at)(p)
      day(d(2), "Round the lake, then home", tz, [
        { kind: "place", text: "Seepromenade, along the lake", time: "09:30", place: "zell", note: "Track loaded. Flat, about 11 km." },
        { kind: "transit", text: "Train Zell am See to Berlin Hbf, change in München", time: "15:35", until: "23:31", place: "berlinHbf" },
      ], john, at)(p)
      idea("A swim in the Zeller See if it’s warm enough", [carol], john, at, "zell")(p)
      for (const [text, who, packed] of [
        ["Suit and shoes", john, true],
        ["Card and gift", john, true],
        ["Hiking boots", john, true],
        ["Rain jacket", john, true],
        ["Dress for the wedding", carol, true],
        ["Sun cream", carol, false],
        ["Head torch", john, false],
      ] as const)
        pack(text, who, packed, john, at)(p)
      cost("Train tickets for two", 258, john, [john, carol], john, at)(p)
      cost("Room by the lake, 4 nights", 640, carol, [john, carol], john, at)(p)
      cost("Wedding gift", 200, john, [john, carol], john, at)(p)
      cost("Cable car, two days", 96, carol, [john, carol], john, at)(p)
    },
    CAROL,
  )
  // One real trail for each walking day. Tracks stay on this phone, never in the trip.
  const byDay: Record<string, DateString> = { "pinzgauer-spaziergang": d(-1), schmittenweg: d(0), seepromenade: d(2) }
  for (const t of trailsFile.trails) {
    const on = byDay[t.id]
    if (!on) continue
    await writeTrack(device.slot, {
      key: `${id}/${on}`,
      file: `${t.name} (${t.source})`,
      loadedAt: at,
      points: t.points,
      ...("breaks" in t && t.breaks ? { breaks: t.breaks } : {}),
      heights: t.heights,
      heightsAt: `${trailsFile.madeAt}T12:00:00.000Z`,
      heightsSource: trailsFile.heightsSource,
    })
  }
}

// ---------------------------------------------------------------- Egypt, coming up

async function egypt(device: Device, john: PersonId, at: string, today: DateString) {
  const start = addDays(today, 45)
  const d = (n: number) => addDays(start, n)
  const tz = "Africa/Cairo"
  const lena = LENA.id
  await make(
    device,
    "Egypt along the Nile",
    { start: d(0), end: d(9) },
    ["train"],
    "zamalek",
    (p) => {
      day(d(0), "Berlin to Cairo", tz, [
        { kind: "transit", text: "Flight BER to Cairo", time: "10:05", until: "15:20", place: "cairoAirport" },
        { kind: "stay", text: "Hotel in Zamalek, 3 nights", place: "zamalek", booked: john },
      ], john, at)(p)
      day(d(1), "The pyramids", tz, [
        { kind: "place", text: "Pyramids of Giza, early before the heat", time: "08:00", place: "pyramids" },
        { kind: "place", text: "Grand Egyptian Museum", time: "13:00", place: "museum" },
      ], john, at)(p)
      day(d(2), "Old Cairo, then the night train", tz, [
        { kind: "place", text: "Khan el-Khalili", time: "11:00", place: "khan" },
        { kind: "transit", text: "Sleeper train to Aswan", time: "20:00", place: "ramses", note: "Two berths, still to book." },
      ], john, at)(p)
      day(d(3), "Aswan", tz, [
        { kind: "stay", text: "Guesthouse on the Nile, 2 nights", place: "aswan" },
        { kind: "place", text: "Boat to Philae Temple", time: "16:00", place: "philae" },
      ], john, at)(p)
      day(d(4), "Aswan", tz, [{ text: "Felucca at sunset", time: "17:00" }], john, at)(p)
      day(d(5), "On the Nile", tz, [{ kind: "transit", text: "Boat from Aswan to Luxor, 2 nights", time: "09:00", place: "luxor" }], john, at)(p)
      day(d(7), "Luxor", tz, [
        { kind: "place", text: "Valley of the Kings", time: "06:30", place: "valleyKings" },
        { kind: "stay", text: "Hotel in Luxor, 2 nights", place: "luxor" },
        { kind: "place", text: "Karnak Temple", time: "17:00", place: "karnak" },
      ], john, at)(p)
      day(d(9), "Home", tz, [
        { kind: "transit", text: "Flight Luxor to Cairo", time: "09:40", place: "luxorAirport" },
        { kind: "transit", text: "Flight Cairo to BER", time: "14:30", place: "ber" },
      ], john, at)(p)
      idea("Day trip to Abu Simbel from Aswan", [lena, john], john, at)(p)
      idea("Hot air balloon over Luxor at sunrise", [lena], john, at, "luxor")(p)
      for (const [text, who] of [
        ["Sun hat", john],
        ["Sun cream", lena],
        ["Light scarf for the temples", lena],
        ["Travel documents", john],
        ["Walking sandals", john],
      ] as const)
        pack(text, who, false, john, at)(p)
      cost("Flights for two", 980, john, [john, lena], john, at)(p)
      cost("Hotel in Zamalek, 3 nights", 312, lena, [john, lena], john, at)(p)
    },
    LENA,
  )
}
