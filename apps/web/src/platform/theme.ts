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

let choice = readChoice()
let theme: Theme = resolve()
const listeners = new Set<() => void>()

function resolve(): Theme {
  if (isStretch()) return "dark"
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
  light: { action: "#464E57", onAction: "#F7F2EC", muted: "#464E57", card: "#F7F2EC", waiting: "#8E857C", ink: "#24282D" },
  dark: { action: "#B88E78", onAction: "#1C140F", muted: "#D8C8BB", card: "#3A2A22", waiting: "#AB8874", ink: "#F7F2EC" },
} as const

export function usePalette() {
  return PALETTE[useTheme()]
}
