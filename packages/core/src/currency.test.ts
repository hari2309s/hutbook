import * as A from "@automerge/automerge"
import { describe, expect, it } from "vitest"
import { addCost, canChangeCurrency, mixedCurrencies, setTripCurrency, tripCurrency } from "./money.js"
import { newPlan, type PlanDoc } from "./plan.js"
import { checkPlanShape } from "./planShape.js"

// One currency per trip (D54): chosen while there are no costs, euros
// unless changed, and never changed once a cost is added.

const plan = () => newPlan({ name: "Copenhagen", dates: null, kinds: [], by: "me", byName: "John" })
const cost = (id: string, currency: string, at = "t1") => addCost({ id, what: "Smørrebrød", cents: 12_000, currency, paidBy: "me", split: ["me"], by: "me", addedAt: at })

describe("a trip's currency", () => {
  it("is euros until someone picks another, while there are no costs", () => {
    const p = plan()
    expect(tripCurrency(p)).toBe("EUR")
    setTripCurrency("DKK")(p)
    expect(tripCurrency(p)).toBe("DKK")
    expect(canChangeCurrency(p)).toBe(true)
  })

  it("can't change once a cost is added", () => {
    const p = plan()
    setTripCurrency("DKK")(p)
    cost("a", "DKK")(p)
    expect(canChangeCurrency(p)).toBe(false)
    expect(() => setTripCurrency("EUR")(p)).toThrow(RangeError)
    expect(tripCurrency(p)).toBe("DKK")
    expect(() => setTripCurrency("euros")).toThrow(RangeError)
  })

  it("follows the oldest cost when two phones chose differently while apart, and says the costs are mixed", () => {
    // The cost list already exists, as in a trip both phones have synced.
    const base = A.from<PlanDoc>({ ...plan(), costs: {} })
    const one = A.change(A.clone(base), (d) => cost("a", "EUR", "t1")(d))
    const two = A.change(A.clone(base), (d) => {
      setTripCurrency("DKK")(d)
      cost("b", "DKK", "t2")(d)
    })
    const merged = A.merge(one, two)
    expect(tripCurrency(merged)).toBe("EUR")
    expect(mixedCurrencies(merged).sort()).toEqual(["DKK", "EUR"])
    expect(mixedCurrencies(one)).toEqual([])
  })

  it("is checked when a trip is opened", () => {
    expect(checkPlanShape({ ...plan(), currency: "DKK" })).toBe(true)
    expect(checkPlanShape({ ...plan(), currency: "kroner" })).toBe(false)
  })
})
