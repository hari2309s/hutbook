import type { Place } from "@hutbook/core"
import { km } from "./mapMatch.js"

// Place suggestions (decision D9). Towns come from a list bundled with the
// app (GeoNames), so they work with no signal. When the phone is online, our
// own /api/places also asks OpenStreetMap for streets and smaller places.

export type PlaceHit = Place & { detail: string }

type Row = { name: string; ascii: string; key: string; asciiKey: string; country: string; lat: number; lon: number }

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()

let rows: Promise<Row[]> | undefined

function loadTowns(): Promise<Row[]> {
  rows ??= fetch("/places.txt")
    .then((r) => {
      if (!r.ok) throw new Error("No town list")
      return r.text()
    })
    .then((text) =>
      text
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const [name = "", ascii = "", country = "", lat = "0", lon = "0"] = line.split("|")
          return { name, ascii, key: fold(name), asciiKey: fold(ascii), country, lat: Number(lat), lon: Number(lon) }
        }),
    )
  // A failed load may work next time (the cache was still filling).
  rows.catch(() => (rows = undefined))
  return rows
}

/** Starts loading the town list, so the first search is quick. */
export function warmTowns() {
  void loadTowns().catch(() => undefined)
}

let regionNames: Intl.DisplayNames | undefined
export function countryName(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" })
    return regionNames.of(code) ?? code
  } catch {
    return code
  }
}

/**
 * The country of the nearest town in the list on this phone: works offline.
 * Near a border it can be the neighbour, so the country is always named
 * where it is used.
 */
export async function countryAt(lat: number, lon: number): Promise<string | undefined> {
  const towns = await loadTowns()
  const k = Math.cos((lat * Math.PI) / 180) ** 2
  let best: Row | undefined
  let bestD = Infinity
  for (const t of towns) {
    let dLon = Math.abs(t.lon - lon)
    if (dLon > 180) dLon = 360 - dLon
    const d = (t.lat - lat) ** 2 + k * dLon ** 2
    if (d < bestD) {
      bestD = d
      best = t
    }
  }
  return best?.country || undefined
}

/**
 * Towns whose name, or a word in it, starts with the text. Biggest first; with
 * `near`, the nearest of all that match, so a small town close by beats a city
 * far away.
 */
export async function searchTowns(text: string, limit = 5, near?: { lat: number; lon: number }): Promise<PlaceHit[]> {
  const q = fold(text.trim())
  if (q.length < 2) return []
  const towns = await loadTowns()
  const starts: Row[] = []
  const words: Row[] = []
  for (const r of towns) {
    if (r.key.startsWith(q) || r.asciiKey.startsWith(q)) starts.push(r)
    else if (r.key.includes(` ${q}`) || r.key.includes(`-${q}`)) words.push(r)
    // Biggest first needs only the first few; nearest first looks at them all.
    if (!near && starts.length >= limit) break
  }
  const matched = near
    ? [...starts, ...words]
        .map((r) => ({ r, d: km(r, near) }))
        .sort((a, b) => a.d - b.d)
        .map((m) => m.r)
    : [...starts, ...words]
  return matched.slice(0, limit).map((r) => ({
    name: r.name,
    detail: countryName(r.country),
    lat: r.lat,
    lon: r.lon,
    source: "GeoNames",
  }))
}

/** Asks OpenStreetMap, through our own server. Only when online; empty on any failure. */
export async function searchOnline(text: string, signal: AbortSignal): Promise<PlaceHit[]> {
  const q = text.trim()
  if (q.length < 2 || !navigator.onLine) return []
  const lang = navigator.language.slice(0, 2)
  const r = await fetch(`/api/places?q=${encodeURIComponent(q)}&lang=${lang}`, { signal })
  if (!r.ok) return []
  const body = (await r.json()) as { places?: PlaceHit[] }
  return (body.places ?? []).filter(
    (p) => typeof p.name === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lon),
  )
}
