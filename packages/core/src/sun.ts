// Sunrise and sunset for a place and day, from the NOAA approximation:
// within a minute or two away from the poles. Worked out on the phone, with
// no network. Used for night colours (design 22).

export type SunTimes = { rise: Date; set: Date } | "midnight-sun" | "polar-night"

export function sunTimes(lat: number, lon: number, day: string): SunTimes {
  const [y, m, d] = day.split("-").map(Number)
  const r = Math.PI / 180
  const n = Math.round((Date.UTC(y!, m! - 1, d!) - Date.UTC(y!, 0, 1)) / 86_400_000) + 1
  const g = ((2 * Math.PI) / 365) * (n - 1)
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  const cosH = Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(decl)) - Math.tan(lat * r) * Math.tan(decl)
  if (cosH < -1) return "midnight-sun"
  if (cosH > 1) return "polar-night"
  const ha = Math.acos(cosH) / r
  const at = (minutes: number) => new Date(Date.UTC(y!, m! - 1, d!) + minutes * 60_000)
  return { rise: at(720 - 4 * (lon + ha) - eqTime), set: at(720 - 4 * (lon - ha) - eqTime) }
}

/**
 * Whether it's night at a place now, and until when that holds. The day is
 * the phone's date, which is the place's date for anyone actually there.
 */
export function nightNow(lat: number, lon: number, now: Date): { dark: boolean; until: Date } {
  const day = (offset: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  }
  const today = sunTimes(lat, lon, day(0))
  const tomorrow = sunTimes(lat, lon, day(1))
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  if (today === "midnight-sun") return { dark: false, until: midnight }
  if (today === "polar-night") return { dark: true, until: midnight }
  if (now < today.rise) return { dark: true, until: today.rise }
  if (now < today.set) return { dark: false, until: today.set }
  return { dark: true, until: typeof tomorrow === "object" ? tomorrow.rise : midnight }
}
