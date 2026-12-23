import { nightNow, placedStops, tripDays, type PlanDoc } from "@hutbook/core"
import { useEffect, useState } from "react"
import { lastPosition, useMyPosition } from "./maps/myPosition.js"
import { setNightNow, useNightColours } from "./platform/theme.js"
import type { Device } from "./sync/device.js"
import { useMyTrips } from "./sync/trips.js"
import { todayString } from "./trips/format.js"

// Night colours (design 22): dark from sunset to sunrise where you are. The
// place is a trip under way today (today's last stop with a place, else its
// main place), else the last position found when someone tapped this visit.
// Worked out when the app opens or comes back to the front, and on each
// screen change: never on a timer (rule 6).

type Place = { lat: number; lon: number; name: string }

/** Where today's trip is, if one is under way. */
export function tripPlaceToday(plans: PlanDoc[], today: string): Place | undefined {
  for (const plan of plans) {
    if (!plan.dates || plan.dates.start > today || plan.dates.end < today) continue
    const days = tripDays(plan).filter((d) => d <= today)
    for (const d of days.reverse()) {
      const stop = placedStops(plan, d).at(-1)
      if (stop?.place) return { lat: stop.place.lat, lon: stop.place.lon, name: (stop.text || stop.place.name).split(",")[0]! }
    }
    if (plan.where) return { lat: plan.where.lat, lon: plan.where.lon, name: plan.where.name.split(",")[0]! }
  }
  return undefined
}

export function NightColours({ device }: { device: Device }) {
  const { on } = useNightColours()
  return on ? <Watch device={device} /> : null
}

function Watch({ device }: { device: Device }) {
  const trips = useMyTrips(device)
  const here = lastPosition(useMyPosition())
  const { now: known } = useNightColours()
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const again = () => document.visibilityState === "visible" && setTick((t) => t + 1)
    const onHash = () => setTick((t) => t + 1)
    document.addEventListener("visibilitychange", again)
    addEventListener("hashchange", onHash)
    return () => {
      document.removeEventListener("visibilitychange", again)
      removeEventListener("hashchange", onHash)
    }
  }, [])

  useEffect(() => {
    if (trips.state !== "open") return
    const now = new Date()
    const place =
      tripPlaceToday(
        trips.value.filter((t) => !t.archived).map((t) => t.plan),
        todayString(now),
      ) ?? (here ? { lat: here.lat, lon: here.lon, name: "where you were" } : undefined)
    // No place now (a GPS fix lasts only for this visit): keep the last answer until its sunrise or sunset.
    if (!place) {
      if (!known || known.until <= now.getTime()) setNightNow(null)
      return
    }
    const n = nightNow(place.lat, place.lon, now)
    setNightNow({ dark: n.dark, until: n.until.getTime(), place: place.name })
  }, [trips, here, tick])

  return null
}
