import { useSyncExternalStore } from "react"
import { isStretch, subscribeStretch } from "./stretch.js"
import { localStore } from "./local.js"

// Light or dark (D22). Follows the phone's own setting unless someone picks
// one in Settings. Listens for the phone's change; never polls (rule 6).

export type ThemeChoice = "phone" | "light" | "dark"
export type Theme = "light" | "dark"

const KEY = "hutbook-theme"
const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : undefined

function readChoice(): ThemeChoice {
  try {
    const v = localStore.get(KEY)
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
    return localStore.get(NIGHT_KEY) === "on"
  } catch {
    return false
  }
}

function readNight(): typeof night {
  try {
    const v = JSON.parse(localStore.get(NIGHT_NOW_KEY) ?? "null")
    return v && typeof v.until === "number" && v.until > Date.now() ? v : null
  } catch {
    return null
  }
}

export function setNightColours(on: boolean) {
  nightOn = on
  try {
    if (on) localStore.set(NIGHT_KEY, "on")
    else localStore.remove(NIGHT_KEY)
  } catch {
    // Not stored: it still applies for this visit.
  }
  apply()
}

/** Records whether it's night now where the trip is. Null when no place is known. */
export function setNightNow(next: typeof night) {
  night = next
  try {
    if (next) localStore.set(NIGHT_NOW_KEY, JSON.stringify(next))
    else localStore.remove(NIGHT_NOW_KEY)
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

// The browser's bar (theme-color) takes the colour at the very top of the
// app, where the fade starts: --fade-start in styles.css. index.html's two
// tags follow the phone's setting, and before-start.js sets them before the
// first paint; from here one tag follows the app's own choice. These are
// only for when the styles haven't loaded yet.
const TOP = { light: "#C79F8B", dark: "#8A604C", stretch: "#3A2A22" }

function paintBar() {
  const fromStyles = getComputedStyle(document.documentElement).getPropertyValue("--fade-start").trim()
  const colour = fromStyles || (isStretch() ? TOP.stretch : TOP[theme])
  const tags = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  const tag = tags[0] ?? document.head.appendChild(Object.assign(document.createElement("meta"), { name: "theme-color" }))
  for (const extra of [...tags].slice(1)) extra.remove()
  tag.removeAttribute("media")
  if (tag.content !== colour) tag.content = colour
}

function apply() {
  theme = resolve()
  document.documentElement.dataset.theme = theme
  if (isStretch()) document.documentElement.dataset.stretch = "on"
  else delete document.documentElement.dataset.stretch
  paintBar()
  for (const l of listeners) l()
}

apply()
subscribeStretch(apply)
media?.addEventListener("change", () => choice === "phone" && apply())

export function setThemeChoice(next: ThemeChoice) {
  choice = next
  try {
    if (next === "phone") localStore.remove(KEY)
    else localStore.set(KEY, next)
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
