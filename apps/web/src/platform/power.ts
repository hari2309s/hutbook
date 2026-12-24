import type { BatteryReading, BatteryState, Power } from "@hutbook/core"
import { useSyncExternalStore } from "react"
import { isStretch } from "./stretch.js"
import { localStore } from "./local.js"

// The phone's battery (design 36), behind the Power boundary. Chrome on
// Android tells web apps the level; iPhones don't, so there people type it.
// Readings are noted when the app opens or comes back to the front, and when
// the phone reports a change: never on a timer (rule 6). They stay on this
// phone, in its own storage, and never go into a trip.

type BatteryManager = EventTarget & { level: number; charging: boolean }
type WithBattery = Navigator & { getBattery?: () => Promise<BatteryManager> }

let manager: Promise<BatteryManager | null> | undefined
function battery(): Promise<BatteryManager | null> {
  manager ??= (async () => {
    const nav = navigator as WithBattery
    if (typeof nav.getBattery !== "function") return null
    try {
      return await nav.getBattery()
    } catch {
      return null
    }
  })()
  return manager
}

const state = (b: BatteryManager): BatteryState => ({ level: Math.round(b.level * 100), charging: b.charging })

export const phonePower: Power = {
  async read() {
    const b = await battery()
    return b ? state(b) : null
  },
  onChange(cb) {
    let stop = () => {}
    let stopped = false
    void battery().then((b) => {
      if (!b || stopped) return
      const on = () => cb(state(b))
      b.addEventListener("levelchange", on)
      b.addEventListener("chargingchange", on)
      stop = () => {
        b.removeEventListener("levelchange", on)
        b.removeEventListener("chargingchange", on)
      }
    })
    return () => {
      stopped = true
      stop()
    }
  },
}

// ---------------------------------------------------------------- readings kept on this phone

const KEY = "hutbook-battery"
const MAX = 300
let readings: BatteryReading[] = load()
const listeners = new Set<() => void>()

function load(): BatteryReading[] {
  try {
    const v = JSON.parse(localStore.get(KEY) ?? "[]")
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** Notes a reading, unless it says nothing new: same level and charging, under 30 minutes since the last. */
export function noteReading(s: BatteryState, source: BatteryReading["source"]) {
  const now = new Date()
  const last = readings.at(-1)
  if (source === "phone" && last && last.level === s.level && last.charging === s.charging && now.getTime() - Date.parse(last.at) < 30 * 60_000) return
  const r: BatteryReading = { level: s.level, charging: s.charging, at: now.toISOString(), source }
  if (isStretch()) r.stretch = true
  readings = [...readings, r].slice(-MAX)
  try {
    localStore.set(KEY, JSON.stringify(readings))
  } catch {
    // Not stored: it still counts for this visit.
  }
  for (const l of [...listeners]) l()
}

export function useReadings(): BatteryReading[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => readings,
  )
}

let started = false
/** Notes the battery now, when the app comes back to the front, and when the phone reports a change. */
export function startBatteryNotes() {
  if (started) return
  started = true
  const note = () => void phonePower.read().then((s) => s && noteReading(s, "phone"))
  note()
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && note())
  phonePower.onChange((s) => noteReading(s, "phone"))
}
