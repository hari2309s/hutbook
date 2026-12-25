import { itemsOn, moveToSlot, setItemTime, setItemUntil, tripPeople, type PlanChange, type PlanDoc, type PlanItem } from "@hutbook/core"
import { useCallback, useEffect, useRef, useState } from "react"
import { useNetwork } from "../platform/network.js"
import type { Device } from "../sync/device.js"
import { listWords } from "../trips/money.js"
import {
  fetchDayForecast,
  ForecastUnavailable,
  isStale,
  saveForecast,
  setWeatherChoice,
  useSavedForecast,
  useWeatherChoice,
  withinReach,
  type DayForecast,
  type ForecastStop,
  type StopWeather,
} from "./forecast.js"
import { plannedInstant } from "./time.js"

// The weather in one day of a plan (screens 60 to 63): where each stop is,
// when the day is checked, and whether swapping two stops would dodge the
// rain. Forecasts stay on this phone (forecast.ts); nothing here goes in
// the trip except a swap that someone chose.

/** Where a stop's weather is read: its own place, or the nearest placed stop before it, after it, or the trip's place. */
export type StopSpot = { lat: number; lon: number; name: string; own: boolean }

const shortName = (name: string) => name.split(",")[0]!.trim()

export function stopSpots(plan: PlanDoc, day: string): Map<string, StopSpot> {
  const items = itemsOn(plan, day)
  const out = new Map<string, StopSpot>()
  for (const [i, item] of items.entries()) {
    if (item.place) {
      out.set(item.id, { lat: item.place.lat, lon: item.place.lon, name: shortName(item.place.name), own: true })
      continue
    }
    const before = items.slice(0, i).reverse().find((x) => x.place)
    const after = items.slice(i + 1).find((x) => x.place)
    const p = before?.place ?? after?.place ?? plan.where
    if (p) out.set(item.id, { lat: p.lat, lon: p.lon, name: shortName(p.name), own: false })
  }
  return out
}

/** The stops worth asking about: a planned time and somewhere to read the weather. */
export function forecastStops(plan: PlanDoc, day: string): ForecastStop[] {
  const spots = stopSpots(plan, day)
  const out: ForecastStop[] = []
  for (const item of itemsOn(plan, day)) {
    const spot = spots.get(item.id)
    if (!spot || !item.time) continue
    const at = plannedInstant(day, item.time.local, item.time.tz)
    if (Number.isFinite(at.getTime())) out.push({ itemId: item.id, lat: spot.lat, lon: spot.lon, at })
  }
  return out
}

/**
 * The forecast's stops still planned for the time they were checked for. A
 * stop moved since, or gone, shows no weather until the day is checked again.
 */
export function stillPlanned(f: DayForecast | undefined, plan: PlanDoc, day: string): DayForecast | undefined {
  if (!f) return undefined
  const items = new Map(itemsOn(plan, day).map((i) => [i.id, i]))
  const stops = f.stops.filter((s) => {
    const item = items.get(s.itemId)
    if (!item?.time) return false
    if (!s.at) return true
    return plannedInstant(day, item.time.local, item.time.tz).getTime() === Date.parse(s.at)
  })
  return { ...f, stops }
}

/** The stop most likely to get wet: wet first, then the highest chance, then the most rain. */
export function riskiest(f: DayForecast | undefined): StopWeather | undefined {
  const wet = f?.stops.filter((s) => s.wet) ?? []
  return wet.sort((a, b) => (b.rainChance ?? -1) - (a.rainChance ?? -1) || (b.rainMm ?? 0) - (a.rainMm ?? 0))[0]
}

/** "1.2", "0.4", "0", "12": MET's amount, as a person reads it. */
export function mmFigure(mm: number): string {
  if (mm < 0.05) return "0"
  if (mm < 10) return String(Math.round(mm * 10) / 10)
  return String(Math.round(mm))
}

/**
 * How full a rain bar is, 0 to 1: full at 4 mm an hour, which is heavy rain.
 * A six-hour amount is spread over its six hours, so it isn't drawn six times as heavy.
 */
export function rainBar(w: Pick<StopWeather, "rainMm" | "hours">): number {
  return Math.min(1, (w.rainMm ?? 0) / (w.hours ?? 1) / 4)
}

/**
 * "17°, dry" for a day line. Where MET gives no chance of rain (outside its
 * Nordic area), a wet stop adds the amount it expects: "20°, rain, about 1.2 mm".
 */
export function lineWords(w: StopWeather): string {
  const amount = w.wet && w.rainChance === undefined && w.rainMm !== undefined && w.rainMm >= 0.05 ? `, about ${mmFigure(w.rainMm)} mm${w.hours === 6 ? " in 6 hours" : ""}` : ""
  return `${w.tempC}°, ${w.words}${amount}`
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The line under a stop on the weather screen: "Ljubljana, dry", "On the way, dry", or "Cloudy, still dry". */
export function placeWords(item: PlanItem, spot: StopSpot | undefined, w: StopWeather): string {
  if (item.kind === "transit") return `On the way, ${w.words}`
  if (spot && spot.own && spot.name.toLowerCase() !== shortName(item.text).toLowerCase()) return `${spot.name}, ${w.words}`
  if (spot && !spot.own) return `${spot.name}, ${w.words}`
  return capital(w.words)
}

export type Swap = { wet: PlanItem; indoor: PlanItem; kindWords: string }

/**
 * Swapping two stops dodges the rain only when the map data lists one as
 * indoors (agreed 25 December 2026) and the other gets wet: the outdoor one
 * then takes the indoor one's dry time, and the indoor one the wet time.
 */
export function swapSuggestion(plan: PlanDoc, day: string, f: DayForecast | undefined, indoor: Map<string, string>): Swap | undefined {
  if (!f) return undefined
  const items = itemsOn(plan, day)
  const byId = new Map(f.stops.map((s) => [s.itemId, s]))
  const risk = riskiest({ ...f, stops: f.stops.filter((s) => !indoor.has(s.itemId)) })
  const wet = risk && items.find((i) => i.id === risk.itemId)
  if (!wet?.time) return undefined
  for (const item of items) {
    const kind = indoor.get(item.id)
    const w = byId.get(item.id)
    if (kind && item.time && w && !w.wet && item.id !== wet.id) return { wet, indoor: item, kindWords: kind }
  }
  return undefined
}

/** Swaps two stops' times and places in the day, each as one value. */
export function swapStops(day: string, a: PlanItem, b: PlanItem): PlanChange {
  return (d) => {
    const list = itemsOn(d, day)
    const ia = list.findIndex((i) => i.id === a.id)
    const ib = list.findIndex((i) => i.id === b.id)
    if (ia < 0 || ib < 0) return
    const x = d.items[a.id]!
    const y = d.items[b.id]!
    const [xt, xu, yt, yu] = [x.time && { ...x.time }, x.until && { ...x.until }, y.time && { ...y.time }, y.until && { ...y.until }]
    setItemTime(a.id, yt ?? null)(d)
    setItemUntil(a.id, yu ?? null)(d)
    setItemTime(b.id, xt ?? null)(d)
    setItemUntil(b.id, xu ?? null)(d)
    moveToSlot(a.id, day, ib)(d)
    moveToSlot(b.id, day, ia)(d)
  }
}

/** "Clara and Jonas see it when you next sync.", or nothing on a trip of one. */
export function othersSee(plan: PlanDoc, me: string): string {
  const others = tripPeople(plan, me, { current: true })
  if (others.length === 0) return ""
  const names = others.map((p) => plan.members[p]?.name?.trim()).filter((n): n is string => !!n)
  if (names.length === others.length && names.length <= 3) return `${listWords(names)} see it when you next sync.`
  return "The others see it when you next sync."
}

/**
 * Which stops the saved maps list as indoors, and as what ("Museum"). Only
 * stops with their own place, found on a saved map within about 150 m of it
 * under its own name: never a guess (rule 2). Read from the phone only.
 */
export function useIndoor(device: Device, items: readonly PlanItem[]): Map<string, string> {
  const [found, setFound] = useState<Map<string, string>>(() => new Map())
  const key = items
    .filter((i) => i.place)
    .map((i) => `${i.id}:${i.place!.name}:${i.place!.lat}:${i.place!.lon}`)
    .join("|")
  useEffect(() => {
    const placed = items.filter((i) => i.place)
    if (placed.length === 0) {
      setFound(new Map())
      return
    }
    const abort = new AbortController()
    void import("../places/mapSearch.js").then(async (m) => {
      const { km, SAME_PLACE_KM } = await import("../places/mapMatch.js")
      const out = new Map<string, string>()
      for (const item of placed) {
        if (abort.signal.aborted) return
        const p = item.place!
        try {
          const hits = await m.searchSavedMaps(device, p.name, { near: p, limit: 3, signal: abort.signal })
          const hit = hits.find((h) => h.indoor && km(h, p) <= SAME_PLACE_KM)
          if (hit) out.set(item.id, hit.kindWords)
        } catch {
          // Not found or called off: not called indoors.
        }
      }
      if (!abort.signal.aborted) setFound(out)
    })
    return () => abort.abort()
    // The items are read through `key`: the same places don't search again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, key])
  return found
}

export type DayWeather = {
  forecast: DayForecast | undefined
  checking: boolean
  /** Why the last check didn't work, in plain words. */
  problem: ForecastUnavailable | undefined
  check: () => Promise<DayForecast | undefined>
  online: boolean
}

/**
 * The day's saved forecast, and a way to check again. With the weather
 * shown or waited for, it checks by itself, once, when the day opens or the
 * phone comes back online and the forecast is missing or over 3 hours old.
 * Never on a timer (rule 6).
 */
export function useDayWeather(device: Device, tripId: string, day: string, plan: PlanDoc | undefined, opts: { auto: boolean }): DayWeather {
  const slot = device.slot
  const forecast = useSavedForecast(slot, tripId, day)
  const choice = useWeatherChoice(slot, tripId, day)
  const network = useNetwork()
  const online = network.state === "online"
  const [checking, setChecking] = useState(false)
  const [problem, setProblem] = useState<ForecastUnavailable>()
  const planRef = useRef(plan)
  planRef.current = plan
  const running = useRef<AbortController | undefined>(undefined)

  const check = useCallback(async () => {
    const p = planRef.current
    if (!p) return undefined
    running.current?.abort()
    const abort = new AbortController()
    running.current = abort
    setChecking(true)
    setProblem(undefined)
    try {
      const f = await fetchDayForecast(tripId, day, forecastStops(p, day), abort.signal)
      saveForecast(slot, f)
      return f
    } catch (e) {
      if (abort.signal.aborted) return undefined
      setProblem(e instanceof ForecastUnavailable ? e : new ForecastUnavailable("server"))
      return undefined
    } finally {
      if (running.current === abort) {
        running.current = undefined
        setChecking(false)
      }
    }
  }, [slot, tripId, day])

  useEffect(() => () => running.current?.abort(), [])

  // Once per opening, and again each time the phone comes back online.
  const wants = opts.auto && (choice.choice === "show" || choice.choice === "wait" || choice.checkWhenOnline)
  const today = todayString()
  useEffect(() => {
    if (!wants || !online || !plan || !withinReach(day, today)) return
    if (forecast && !isStale(forecast, new Date())) return
    void check().then((f) => {
      // "Fill it in when it's ready": it's ready, so the day shows it.
      if (f && choice.choice === "wait") setWeatherChoice(slot, tripId, day, { choice: "show" })
    })
    // Only these: a new forecast or plan edit must not start another check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wants, online, day, today])

  return { forecast, checking, problem, check, online }
}

function todayString(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}
