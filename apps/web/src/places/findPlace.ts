import { useEffect, useState } from "react"
import type { Place } from "@hutbook/core"
import type { Device } from "../sync/device.js"
import { kmWords } from "../trips/format.js"
import { searchOnline, searchTowns } from "./search.js"

// `\place` (screens 58 and 64): the maps saved on this phone first, then the
// list of towns that comes with the app, then the internet while online.
// Every result says where it came from. The saved-map search is loaded only
// when someone looks (it reads map tiles), so the first script stays small.

export type FoundPlace = Place & {
  /** "Castle, 7 km from Trieste", "Slovenia", "Part of Rimini, about 200 km away". */
  detail: string
  /** Where it came from, as the screen says it. */
  from: "Offline map" | "Offline" | "Online"
  /** The saved map's own kind ("museum"), only for saved-map places. */
  kind?: string
  kindWords?: string
  indoor?: boolean
}

export type Near = { lat: number; lon: number; name: string }

export type PlaceSearch = {
  hits: FoundPlace[]
  /** Still looking somewhere. */
  looking: boolean
  /** The internet wasn't there to ask. */
  offline: boolean
  /** Names came from the town list, so it is credited too. */
  usedTowns: boolean
}

const PAUSE_MS = 250 // one search per pause in typing, not one per key

function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180
  const dLat = (b.lat - a.lat) * r
  const dLon = (b.lon - a.lon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

const samePlace = (a: Place, b: Place) => a.name.toLowerCase() === b.name.toLowerCase() && distanceKm(a, b) < 5

/** "7 km from Trieste", or "about 200 km away" when far. */
function howFar(p: { lat: number; lon: number }, near: Near | undefined): string {
  if (!near) return ""
  const d = distanceKm(p, near)
  if (d < 1) return `in ${near.name}`
  if (d <= 40) return `${kmWords(d)} from ${near.name}`
  return `about ${kmWords(d)} away`
}

const EMPTY: PlaceSearch = { hits: [], looking: false, offline: false, usedTowns: false }

export function usePlaceSearch(device: Device, query: string, near: Near | undefined, online: boolean): PlaceSearch {
  const [result, setResult] = useState<PlaceSearch>(EMPTY)
  const q = query.trim()
  const nearKey = near ? `${near.lat},${near.lon},${near.name}` : ""

  useEffect(() => {
    if (q.length < 2) {
      setResult(EMPTY)
      return
    }
    const abort = new AbortController()
    let map: FoundPlace[] = []
    let towns: FoundPlace[] = []
    let web: FoundPlace[] = []
    let waiting = online ? 3 : 2
    const show = () => {
      const kept = [...map]
      for (const t of towns) if (!kept.some((k) => samePlace(k, t))) kept.push(t)
      for (const o of web) if (!kept.some((k) => samePlace(k, o))) kept.push(o)
      setResult({ hits: kept.slice(0, 6), looking: waiting > 0, offline: !online, usedTowns: towns.length > 0 })
    }
    const done = () => {
      waiting -= 1
      if (!abort.signal.aborted) show()
    }
    setResult((r) => ({ ...r, looking: true, offline: !online }))

    const wait = setTimeout(() => {
      // The saved maps: exact positions from OpenStreetMap, read on the phone.
      import("./mapSearch.js")
        .then((m) => m.searchSavedMaps(device, q, { near, limit: 3, signal: abort.signal }))
        .then(
          (found) => {
            map = found.map((p) => ({
              name: p.name,
              lat: p.lat,
              lon: p.lon,
              source: p.source,
              detail: [p.kindWords, howFar(p, near)].filter(Boolean).join(", "),
              from: "Offline map" as const,
              kind: p.kind,
              kindWords: p.kindWords,
              indoor: p.indoor,
            }))
          },
          () => undefined,
        )
        .finally(done)

      searchTowns(q, 3)
        .then(
          (found) => {
            towns = found.map((t) => ({ ...t, detail: [t.detail, near && distanceKm(t, near) > 40 ? howFar(t, near) : ""].filter(Boolean).join(", "), from: "Offline" as const }))
          },
          () => undefined,
        )
        .finally(done)

      if (online) {
        searchOnline(q, abort.signal)
          .then(
            (found) => {
              web = found.slice(0, 3).map((o) => ({ ...o, detail: [o.detail.split(", ")[0], howFar(o, near)].filter(Boolean).join(", "), from: "Online" as const }))
            },
            () => undefined,
          )
          .finally(done)
      }
    }, PAUSE_MS)

    return () => {
      clearTimeout(wait)
      abort.abort()
    }
    // `near` is read through nearKey, so a new object with the same place doesn't search again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, q, nearKey, online])

  return result
}

export { distanceKm }
