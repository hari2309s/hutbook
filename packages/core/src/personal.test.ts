import * as A from "@automerge/automerge"
import { describe, expect, it } from "vitest"
import { addTrip, archivedTrips, myTrips, personalGenesis, setTripArchived, type PersonalDoc } from "./personal.js"

const fresh = () => A.load<PersonalDoc>(personalGenesis())

describe("your trip list", () => {
  it("lists trips newest first", () => {
    let doc = fresh()
    doc = A.change(doc, addTrip("rugen", "2027-01-01T10:00:00Z"))
    doc = A.change(doc, addTrip("slovenia", "2027-02-01T10:00:00Z"))
    expect(myTrips(doc).map((t) => t.id)).toEqual(["slovenia", "rugen"])
  })

  it("archives a trip instead of removing it, and brings it back", () => {
    let doc = A.change(fresh(), addTrip("rugen", "2027-01-01T10:00:00Z"))
    doc = A.change(doc, setTripArchived("rugen", true))
    expect(myTrips(doc)).toEqual([])
    expect(archivedTrips(doc).map((t) => t.id)).toEqual(["rugen"])
    doc = A.change(doc, setTripArchived("rugen", false))
    expect(myTrips(doc).map((t) => t.id)).toEqual(["rugen"])
  })

  it("merges the lists of two of your phones that each started one", () => {
    const a = A.change(fresh(), addTrip("rugen", "2027-01-01T10:00:00Z"))
    const b = A.change(fresh(), addTrip("slovenia", "2027-02-01T10:00:00Z"))
    expect(myTrips(A.merge(A.clone(a), b)).map((t) => t.id)).toEqual(["slovenia", "rugen"])
    expect(A.toJS(A.merge(A.clone(a), b))).toEqual(A.toJS(A.merge(A.clone(b), a)))
  })

  it("adding a trip twice changes nothing", () => {
    const doc = A.change(fresh(), addTrip("rugen", "2027-01-01T10:00:00Z"))
    expect(A.getHeads(A.change(doc, addTrip("rugen", "2027-05-01T10:00:00Z")))).toEqual(A.getHeads(doc))
  })
})
