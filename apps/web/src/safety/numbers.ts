import { setEmergencyNumbers, type CountryNumbers, type NumberUse, type PlanDoc } from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { useEffect, useState } from "react"
import { countryAt } from "../places/search.js"
import { useNetwork } from "../platform/network.js"
import { changePlan } from "../sync/trips.js"
import { tripPoints } from "../trips/points.js"

// Emergency numbers for the countries a trip visits (decision D16). Looked up
// through our server while the trip is open with internet, then kept in the
// trip, so they are there with no signal and on every phone in the trip.
// Draft until reviewed (D15): nothing is looked up in the released app.

/** Numbers older than this are looked up again when there is internet. */
const FRESH_DAYS = 30

export const USE_LABEL: Record<NumberUse, string> = { police: "Police", ambulance: "Ambulance", fire: "Fire", general: "Other emergency" }

/** Each position's country, found once per app session: the scan is long. */
const countryCache = new Map<string, Promise<string | undefined>>()

function cachedCountryAt(lat: number, lon: number): Promise<string | undefined> {
  const key = `${lat},${lon}`
  let found = countryCache.get(key)
  if (!found) {
    found = countryAt(lat, lon)
    // A failure (the town list didn't load) may work next time.
    found.catch(() => countryCache.delete(key))
    countryCache.set(key, found)
  }
  return found
}

/**
 * The countries of the trip's places, from the town list on this phone.
 * Only drafts use them (D15, D16), so the released app never loads the list
 * for this.
 */
export function useTripCountries(plan: PlanDoc): string[] | undefined {
  const points = tripPoints(plan)
  const key = points.map((p) => `${p.lat},${p.lon}`).join(";")
  const [countries, setCountries] = useState<{ key: string; list: string[] }>()
  useEffect(() => {
    if (!__SHOW_DRAFTS__) return
    let stale = false
    const pts = key ? key.split(";").map((s) => s.split(",").map(Number) as [number, number]) : []
    void Promise.all(pts.map(([lat, lon]) => cachedCountryAt(lat, lon).catch(() => undefined))).then((found) => {
      if (!stale) setCountries({ key, list: [...new Set(found.filter((c): c is string => !!c))] })
    })
    return () => {
      stale = true
    }
  }, [key])
  return countries?.key === key ? countries.list : undefined
}

const tried = new Set<string>()

async function lookUp(country: string): Promise<CountryNumbers | undefined> {
  const r = await fetch(`/api/emergency?country=${country}`, { signal: AbortSignal.timeout(10_000) })
  if (!r.ok) return undefined
  const body = (await r.json()) as { numbers?: { number: string; use: NumberUse }[]; source?: string }
  if (!body.numbers?.length) return undefined
  return { numbers: body.numbers, source: body.source ?? "Wikidata", checkedAt: new Date().toISOString() }
}

/**
 * While the trip is open and the phone has internet, looks up any country
 * with no numbers yet, or old ones. Once per country per app session: a
 * failure waits for the next time the app opens, never a timer.
 */
export function useEmergencyLookup(tripId: string, handle: DocHandle<PlanDoc, any>, plan: PlanDoc) {
  const countries = useTripCountries(plan)
  const net = useNetwork()
  const online = net.state === "online"
  useEffect(() => {
    if (!__SHOW_DRAFTS__ || !online || !countries) return
    const now = Date.now()
    for (const c of countries) {
      const have = plan.emergency?.[c]
      if (have && now - Date.parse(have.checkedAt) < FRESH_DAYS * 86_400_000) continue
      const key = `${tripId}:${c}`
      if (tried.has(key)) continue
      tried.add(key)
      void lookUp(c)
        .then((found) => found && changePlan(handle, setEmergencyNumbers(c, found)))
        .catch(() => undefined)
    }
  }, [tripId, handle, plan.emergency, countries, online])
}
