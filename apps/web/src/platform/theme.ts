import { useSyncExternalStore } from "react"
import { isStretch, subscribeStretch } from "./stretch.js"

// Light or dark (D22). Follows the phone's own setting unless someone picks
// one in Settings. Listens for the phone's change; never polls (rule 6).

export type ThemeChoice = "phone" | "light" | "dark"
export type Theme = "light" | "dark"

const KEY = "hutbook-theme"
const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : undefined

function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY)
    return v === "light" || v === "dark" ? v : "phone"
  } catch {
    return "phone"
  }
}

// ---------------------------------------------------------------- night colours (design 22)

const NIGHT_KEY = "hutbook-night"
const NIGHT_NOW_KEY = "hutbook-night-now"

/** Night colours: dark from sunset to sunrise where the trip is. Kept on the phone. */
let nightOn = readNightOn()
/** Whether it's night now, worked out by NightColours, and until when that holds. */
let night: { dark: boolean; until: number; place: string } | null = readNight()

function readNightOn(): boolean {
  try {
    return localStorage.getItem(NIGHT_KEY) === "on"
  } catch {
    return false
  }
}

function readNight(): typeof night {
  try {
    const v = JSON.parse(localStorage.getItem(NIGHT_NOW_KEY) ?? "null")
    return v && typeof v.until === "number" && v.until > Date.now() ? v : null
  } catch {
    return null
  }
}

export function setNightColours(on: boolean) {
  nightOn = on
  try {
    if (on) localStorage.setItem(NIGHT_KEY, "on")
    else localStorage.removeItem(NIGHT_KEY)
  } catch {
    // Not stored: it still applies for this visit.
  }
  apply()
}

/** Records whether it's night now where the trip is. Null when no place is known. */
export function setNightNow(next: typeof night) {
  night = next
  try {
    if (next) localStorage.setItem(NIGHT_NOW_KEY, JSON.stringify(next))
    else localStorage.removeItem(NIGHT_NOW_KEY)
  } catch {
    // Not stored: the next visit works it out again.
  }
  apply()
}

export function useNightColours(): { on: boolean; now: typeof night } {
  const on = useSyncExternalStore(subscribe, () => nightOn)
  const now = useSyncExternalStore(subscribe, () => night)
  return { on, now }
}

let choice = readChoice()
let theme: Theme = resolve()
const listeners = new Set<() => void>()

function resolve(): Theme {
  if (isStretch()) return "dark"
  if (nightOn && night && night.until > Date.now() && night.dark) return "dark"
  return choice === "phone" ? (media?.matches ? "dark" : "light") : choice
}

function apply() {
  theme = resolve()
  document.documentElement.dataset.theme = theme
  if (isStretch()) document.documentElement.dataset.stretch = "on"
  else delete document.documentElement.dataset.stretch
  for (const l of listeners) l()
}

apply()
subscribeStretch(apply)
media?.addEventListener("change", () => choice === "phone" && apply())

export function setThemeChoice(next: ThemeChoice) {
  choice = next
  try {
    if (next === "phone") localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
  } catch {
    // Not stored: it still applies for this visit.
  }
  apply()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => theme)
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => choice)
}

/** Colours for drawings that can't read CSS (maps, animated SVG). */
export const PALETTE = {
  light: { action: "#24282D", onAction: "#FCFAF7", muted: "#464E57", card: "#FCFAF7", waiting: "#6B7179", ink: "#24282D" },
  dark: { action: "#C99A82", onAction: "#1C140F", muted: "#D8C8BB", card: "#261B16", waiting: "#AB8874", ink: "#F7F2EC" },
} as const

export function usePalette() {
  return PALETTE[useTheme()]
}
