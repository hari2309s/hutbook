import { useSyncExternalStore } from "react"
import { localStore } from "../platform/local.js"
import { slotName } from "../platform/slot.js"
import { addDaysTo } from "./time.js"
import { describe, pickEntry, skyOf, type SeriesEntry, type Sky } from "./reading.js"

// The weather in a day (agreed 25 December 2026). Forecasts come from MET
// Norway and usual weather from NASA POWER, both through our own server.
// Only positions leave the phone, rounded to 2 decimals (about 1 km), and
// only when someone asks. Forecasts, climate figures and the weather choice
// are kept on this phone only: never in Automerge, never in a trip.

export const FORECAST_DAYS = 9 // "Forecasts reach about nine days ahead"
export const WEATHER_SOURCE = "MET Norway"

export type ForecastStop = { itemId: string; lat: number; lon: number; at: Date }

export type StopWeather = {
  itemId: string
  at?: string // ISO instant the stop was planned for when checked: a stop moved since has no weather shown
  time: string // ISO instant the numbers are for
  tempC: number // rounded to whole degrees
  rainChance?: number // 0-100, only when MET gave one
  rainMm?: number // rain expected over `hours`, as MET gives it
  hours?: 1 | 6 // the period the chance and amount are for: one hour for about 2½ days ahead, then six
  sky: Sky
  wet: boolean // rain or snow is likely at that time
  words: string // short plain words for a day line. Never claims more than the data says.
}

export type DayForecast = {
  tripId: string
  day: string
  checkedAt: string // ISO, when our server answered
  updatedAt?: string // MET's model time (the oldest, if the points differ)
  source: string
  stops: StopWeather[]
}

type Reason = "offline" | "too early" | "server" | "past"

const WORDS: Record<Reason, string> = {
  offline: "No internet right now. The weather can be checked once you’re back online.",
  "too early": "This day is too far ahead for a forecast. Forecasts reach about nine days ahead.",
  server: "The weather service didn’t answer properly. Try again later.",
  past: "This day has passed, so there’s no forecast for it.",
}

export class ForecastUnavailable extends Error {
  reason: Reason
  constructor(reason: Reason, message: string = WORDS[reason]) {
    super(message)
    this.name = "ForecastUnavailable"
    this.reason = reason
  }
}

/** This phone's own date, "YYYY-MM-DD". */
function today(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

/** Is the day today or within the next FORECAST_DAYS - 1 days? */
export function withinReach(day: string, today: string): boolean {
  return day >= today && day <= addDaysTo(today, FORECAST_DAYS - 1)
}

/** The first date the forecast will reach this day. */
export function fillsInFrom(day: string): string {
  return addDaysTo(day, -(FORECAST_DAYS - 1))
}

function longDate(day: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${day}T12:00:00Z`),
  )
}

const round2 = (n: number) => {
  const r = Math.round(n * 100) / 100
  return r === 0 ? 0 : r // no "-0.00"
}
const pointKey = (lat: number, lon: number) => `${round2(lat).toFixed(2)},${round2(lon).toFixed(2)}`

/** The caller's signal and a time limit, where the phone can join them. */
function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const limit = AbortSignal.timeout(ms)
  if (!signal) return limit
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, limit]) : signal
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

function readEntry(v: unknown): SeriesEntry | undefined {
  if (!v || typeof v !== "object") return undefined
  const e = v as Record<string, unknown>
  if (typeof e.time !== "string" || !Number.isFinite(Date.parse(e.time))) return undefined
  if ((e.hours !== 1 && e.hours !== 6) || !isNum(e.tempC)) return undefined
  const out: SeriesEntry = { time: e.time, hours: e.hours, tempC: e.tempC }
  if (isNum(e.rainChance) && e.rainChance >= 0 && e.rainChance <= 100) out.rainChance = e.rainChance
  if (isNum(e.rainMm) && e.rainMm >= 0) out.rainMm = e.rainMm
  if (typeof e.symbol === "string") out.symbol = e.symbol
  return out
}

/**
 * Asks our server for the weather at each stop's planned time. Stops without
 * a matching entry, or with a sky MET's symbol doesn't tell, are left out.
 * Throws ForecastUnavailable; an abort by the caller's own signal is passed on as it came.
 * Doesn't keep the answer: call saveForecast for that.
 */
export async function fetchDayForecast(tripId: string, day: string, stops: ForecastStop[], signal?: AbortSignal): Promise<DayForecast> {
  const now = today()
  if (day < now) throw new ForecastUnavailable("past")
  if (!withinReach(day, now)) {
    throw new ForecastUnavailable("too early", `Forecasts reach about nine days ahead. This day fills in from ${longDate(fillsInFrom(day))}.`)
  }
  const usable = stops.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon) && Number.isFinite(s.at.getTime()))
  // Nothing to ask about: nothing leaves the phone.
  if (usable.length === 0) return { tripId, day, checkedAt: new Date().toISOString(), source: WEATHER_SOURCE, stops: [] }
  if (isOffline()) throw new ForecastUnavailable("offline")

  // Sorted, so the same day asks the same question and the edge can answer it.
  const keys = [...new Set(usable.map((s) => pointKey(s.lat, s.lon)))].sort()
  if (keys.length > 12) throw new ForecastUnavailable("server", "This day has too many places to check at once.")

  let r: Response
  try {
    r = await fetch(`/api/weather?points=${encodeURIComponent(keys.join(";"))}`, { signal: withTimeout(signal, 12_000) })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ForecastUnavailable("offline")
  }
  if (!r.ok) throw new ForecastUnavailable("server")
  let body: unknown
  try {
    body = await r.json()
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ForecastUnavailable("server")
  }
  const checkedAt = new Date().toISOString()

  const points = (body as { points?: unknown })?.points
  if (!Array.isArray(points)) throw new ForecastUnavailable("server")
  const byKey = new Map<string, SeriesEntry[]>()
  const updated: string[] = []
  for (const p of points as Record<string, unknown>[]) {
    if (!p || !isNum(p.lat) || !isNum(p.lon) || !Array.isArray(p.series)) continue
    byKey.set(pointKey(p.lat, p.lon), p.series.map(readEntry).filter((e): e is SeriesEntry => !!e))
    if (typeof p.updatedAt === "string" && Number.isFinite(Date.parse(p.updatedAt))) updated.push(p.updatedAt)
  }
  if (keys.some((k) => !byKey.has(k))) throw new ForecastUnavailable("server")

  const out: StopWeather[] = []
  for (const s of usable) {
    const entry = pickEntry(byKey.get(pointKey(s.lat, s.lon)) ?? [], s.at)
    const w = entry && stopWeather(s.itemId, entry)
    if (w) out.push({ ...w, at: s.at.toISOString() })
  }
  // The oldest model time, so the screen never makes it look newer than it is.
  const updatedAt = updated.sort((a, b) => Date.parse(a) - Date.parse(b))[0]
  const source = typeof (body as { source?: unknown }).source === "string" ? (body as { source: string }).source : WEATHER_SOURCE
  return { tripId, day, checkedAt, ...(updatedAt ? { updatedAt } : {}), source, stops: out }
}

function stopWeather(itemId: string, e: SeriesEntry): StopWeather | undefined {
  const sky = skyOf(e.symbol)
  if (!sky) return undefined
  const { wet, words } = describe(sky, e.rainChance, e.rainMm, e.tempC)
  const w: StopWeather = { itemId, time: new Date(e.time).toISOString(), tempC: Math.round(e.tempC) || 0, hours: e.hours, sky, wet, words }
  if (e.rainChance !== undefined) w.rainChance = e.rainChance
  if (e.rainMm !== undefined) w.rainMm = e.rainMm
  return w
}

const STALE_MS = 3 * 3_600_000

/** Older than 3 hours since our server answered. */
export function isStale(f: DayForecast, now: Date): boolean {
  const t = Date.parse(f.checkedAt)
  return !Number.isFinite(t) || now.getTime() - t > STALE_MS
}

// ---- Kept on this phone ----------------------------------------------------
// One small value per slot for forecasts and one for choices, each a map from
// "trip|day". Old days are dropped as new ones are saved.

const listeners = new Set<() => void>()
const maps = new Map<string, Record<string, unknown>>()

function notify() {
  for (const l of [...listeners]) l()
}

// Another tab of the app on this phone saved something: read again.
function onStorage() {
  maps.clear()
  notify()
}

function subscribe(cb: () => void) {
  if (listeners.size === 0 && typeof addEventListener === "function") addEventListener("storage", onStorage)
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0 && typeof removeEventListener === "function") removeEventListener("storage", onStorage)
  }
}

function readMap(storeKey: string): Record<string, unknown> {
  let m = maps.get(storeKey)
  if (!m) {
    try {
      const v: unknown = JSON.parse(localStore.get(storeKey) ?? "{}")
      m = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
    } catch {
      m = {}
    }
    maps.set(storeKey, m)
  }
  return m
}

/** Keeps the new map. If the phone refuses (full), it still holds until the app closes. */
function writeMap(storeKey: string, m: Record<string, unknown>) {
  maps.set(storeKey, m)
  try {
    localStore.set(storeKey, JSON.stringify(m))
  } catch {
    // Not kept past this session; nothing on screen says it was.
  }
  notify()
}

const entryKey = (tripId: string, day: string) => `${tripId}|${day}`
const forecastStore = (slot: string | undefined) => slotName("hutbook-forecasts", slot)
const choiceStore = (slot: string | undefined) => slotName("hutbook-weather-choices", slot)

/** Drops entries for days more than `keepDays` before today. */
function pruned(m: Record<string, unknown>, keepDays: number): Record<string, unknown> {
  const oldest = addDaysTo(today(), -keepDays)
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(m)) {
    const day = k.slice(k.lastIndexOf("|") + 1)
    if (day >= oldest) out[k] = v
  }
  return out
}

function isForecast(v: unknown): v is DayForecast {
  const f = v as DayForecast | undefined
  return !!f && typeof f.checkedAt === "string" && typeof f.source === "string" && Array.isArray(f.stops)
}

export function savedForecast(slot: string | undefined, tripId: string, day: string): DayForecast | undefined {
  const v = readMap(forecastStore(slot))[entryKey(tripId, day)]
  return isForecast(v) ? v : undefined
}

export function saveForecast(slot: string | undefined, f: DayForecast): void {
  const k = forecastStore(slot)
  writeMap(k, { ...pruned(readMap(k), 2), [entryKey(f.tripId, f.day)]: f })
}

export function useSavedForecast(slot: string | undefined, tripId: string, day: string): DayForecast | undefined {
  return useSyncExternalStore(subscribe, () => savedForecast(slot, tripId, day))
}

export type WeatherChoice = "show" | "wait" | "off" // show in the day; fill it in when ready; leave the weather out

type ChoiceState = { choice?: WeatherChoice; checkWhenOnline: boolean }
const NO_CHOICE: ChoiceState = Object.freeze({ checkWhenOnline: false })
const CHOICES: ReadonlySet<unknown> = new Set(["show", "wait", "off"])

export function weatherChoice(slot: string | undefined, tripId: string, day: string): ChoiceState {
  const v = readMap(choiceStore(slot))[entryKey(tripId, day)] as Partial<ChoiceState> | undefined
  if (!v || typeof v !== "object") return NO_CHOICE
  // Stored values are already in this shape (see setWeatherChoice), so the same object comes back each time.
  const fits = (CHOICES.has(v.choice) || v.choice === undefined) && typeof v.checkWhenOnline === "boolean"
  return fits ? (v as ChoiceState) : NO_CHOICE
}

export function setWeatherChoice(
  slot: string | undefined,
  tripId: string,
  day: string,
  c: { choice?: WeatherChoice; checkWhenOnline?: boolean },
): void {
  const k = choiceStore(slot)
  const was = weatherChoice(slot, tripId, day)
  const choice = "choice" in c ? c.choice : was.choice
  const next: ChoiceState = { ...(choice ? { choice } : {}), checkWhenOnline: c.checkWhenOnline ?? was.checkWhenOnline }
  writeMap(k, { ...pruned(readMap(k), 30), [entryKey(tripId, day)]: next })
}

export function useWeatherChoice(slot: string | undefined, tripId: string, day: string): ChoiceState {
  return useSyncExternalStore(subscribe, () => weatherChoice(slot, tripId, day))
}

// ---- Usual weather ---------------------------------------------------------

export type Climate = { month: number; dayC: number; nightC: number; rainMmPerDay: number; source: string; years?: string }

const CLIMATE_STORE = "hutbook-climate"
const CLIMATE_KEEP_MS = 365 * 86_400_000

function isClimate(v: unknown): v is Climate {
  const c = v as Climate | undefined
  return !!c && isNum(c.month) && isNum(c.dayC) && isNum(c.nightC) && isNum(c.rainMmPerDay) && typeof c.source === "string"
}

/**
 * The usual day and night temperature and rain for a month near a point,
 * from NASA POWER (rough figures for squares of about 50 km). Kept on this
 * phone per rounded point and month, so it works offline once fetched.
 * Throws ForecastUnavailable("offline" | "server").
 */
export async function fetchClimate(lat: number, lon: number, month: number, signal?: AbortSignal): Promise<Climate> {
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new ForecastUnavailable("server", "There’s no usual weather for that place or month.")
  }
  const point = pointKey(lat, lon)
  const k = `${point},${month}`
  const kept = readMap(CLIMATE_STORE)[k] as { at?: string; c?: unknown } | undefined
  if (kept && isClimate(kept.c) && typeof kept.at === "string" && Date.now() - Date.parse(kept.at) < CLIMATE_KEEP_MS) return kept.c
  if (isOffline()) throw new ForecastUnavailable("offline")

  const [la, lo] = point.split(",")
  let r: Response
  try {
    r = await fetch(`/api/climate?lat=${la}&lon=${lo}&month=${month}`, { signal: withTimeout(signal, 15_000) })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ForecastUnavailable("offline")
  }
  if (!r.ok) throw new ForecastUnavailable("server")
  let body: unknown
  try {
    body = await r.json()
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ForecastUnavailable("server")
  }
  if (!isClimate(body) || body.month !== month) throw new ForecastUnavailable("server")
  const b = body as Climate
  const c: Climate = { month, dayC: b.dayC, nightC: b.nightC, rainMmPerDay: b.rainMmPerDay, source: b.source, ...(typeof b.years === "string" ? { years: b.years } : {}) }
  writeMap(CLIMATE_STORE, { ...readMap(CLIMATE_STORE), [k]: { at: new Date().toISOString(), c } })
  return c
}
