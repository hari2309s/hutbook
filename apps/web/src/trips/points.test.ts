import { addPlanItem, newPlan, setItemArchived, type ItemKind, type PlanDoc } from "@hutbook/core"
import { describe, expect, it } from "vitest"
import { planArea } from "../maps/tripArea.js"
import { defaultMapKeys, mapLegs, mapPlaces, tripMapPlaces, WHERE_KEY } from "./points.js"

// Which places a saved trip map covers (D47): every place but journeys,
// unless someone ticks or unticks one, and the strip never runs along a
// train ride or a flight.

const ME = "me"
const AT = "2027-01-01T10:00:00.000Z"
const at = (name: string, lat: number, lon: number) => ({ name, lat, lon, source: "OpenStreetMap" })
const BERLIN = at("Berlin Hauptbahnhof", 52.525, 13.369)
const CAIRO = at("Zamalek", 30.063, 31.22)
const PYRAMIDS = at("Great Pyramid of Giza", 29.979, 31.134)
const ASWAN = at("Aswan", 24.091, 32.897)

type Line = [id: string, kind: ItemKind, place?: ReturnType<typeof at>, day?: string | null]

function trip(lines: Line[], where = CAIRO): PlanDoc {
  const plan = newPlan({ name: "Egypt", dates: { start: "2027-02-01", end: "2027-02-03" }, kinds: [], by: ME, byName: "John", where })
  for (const [id, kind, place, day = "2027-02-01"] of lines) addPlanItem({ id, kind, text: id, day, by: ME, at: AT, ...(place ? { place } : {}) })(plan)
  return plan
}

describe("places on a trip map", () => {
  it("leaves out journeys unless ticked", () => {
    const plan = trip([
      ["flight", "transit", BERLIN],
      ["pyramids", "place", PYRAMIDS],
    ])
    expect(mapPlaces(plan).map((p) => p.label)).toEqual(["Zamalek", "pyramids"])
    expect([...defaultMapKeys(plan)]).toEqual([WHERE_KEY, "pyramids"])
    expect(mapPlaces(plan, new Set([WHERE_KEY, "flight", "pyramids"])).map((p) => p.label)).toEqual(["Zamalek", "flight", "pyramids"])
  })

  it("lists every place in day order, then those not on a day, and never archived ones", () => {
    const plan = trip([
      ["later", "place", ASWAN, "2027-02-03"],
      ["idea", "place", PYRAMIDS, null],
      ["first", "place", PYRAMIDS, "2027-02-01"],
      ["gone", "place", PYRAMIDS, "2027-02-02"],
      ["note", "note", undefined, "2027-02-02"],
    ])
    setItemArchived("gone", true)(plan)
    const places = tripMapPlaces(plan)
    expect(places.map((p) => p.key)).toEqual([WHERE_KEY, "first", "later", "idea"])
    expect(places.find((p) => p.key === "idea")?.day).toBeNull()
  })

  it("starts a new run of stops at each journey, even one without a place", () => {
    const plan = trip([
      ["pyramids", "place", PYRAMIDS],
      ["train", "transit"],
      ["aswan", "stay", ASWAN],
    ])
    expect(mapLegs(plan).map((run) => run.map((p) => p.label))).toEqual([["Zamalek"], ["pyramids"], ["aswan"]])
  })

  it("joins stops in a row, skipping one that is unticked without breaking the run", () => {
    const plan = trip([
      ["a", "place", PYRAMIDS],
      ["b", "place", ASWAN],
      ["c", "place", PYRAMIDS],
    ])
    expect(mapLegs(plan, new Set(["a", "c"])).map((run) => run.map((p) => p.label))).toEqual([["a", "c"]])
  })

  it("gives a ticked journey only the strip round its own place", () => {
    const plan = trip([
      ["pyramids", "place", PYRAMIDS],
      ["flight", "transit", BERLIN],
      ["aswan", "stay", ASWAN],
    ])
    const legs = mapLegs(plan, new Set(["pyramids", "flight", "aswan"]))
    expect(legs.map((run) => run.map((p) => p.label))).toEqual([["pyramids"], ["flight"], ["aswan"]])
  })

  it("saves far less map when the strip breaks at a train ride", () => {
    const plan = trip([
      ["pyramids", "place", PYRAMIDS],
      ["train", "transit"],
      ["aswan", "stay", ASWAN],
    ])
    const points = mapPlaces(plan)
    const broken = planArea("strip", points, [], mapLegs(plan))
    const joined = planArea("strip", points, [], [points])
    expect(broken.tiles.length).toBeLessThan(joined.tiles.length / 10)
  })
})
