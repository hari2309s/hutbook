import { useEffect, useState } from "react"
import type { Place } from "@hutbook/core"
import type { Device } from "../sync/device.js"
import { kmWords } from "../trips/format.js"
import { km } from "./mapMatch.js"
import { searchOnline, searchTowns } from "./search.js"

// `\place` (screens 58 and 64): the maps saved on this phone, the list of
// towns that comes with the app, and the internet while online. When the
// day has a place, the results are nearest to it first, whichever source
// they came from; a place found twice keeps the saved map's copy. Every
// result says where it came from. The saved-map search is loaded only when
// someone looks (it reads map tiles), so the first script stays small.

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
const SHOWN = 6 // results on screen
const distanceKm = km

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
      // Nearest first. The sort keeps the order above for places the same distance away.
      const order = near ? kept.map((p) => ({ p, d: distanceKm(p, near) })).sort((a, b) => a.d - b.d).map((x) => x.p) : kept
      const hits = order.slice(0, SHOWN)
      setResult({ hits, looking: waiting > 0, offline: !online, usedTowns: hits.some((h) => h.from === "Offline") })
    }
    const done = () => {
      waiting -= 1
      if (!abort.signal.aborted) show()
    }
    setResult((r) => ({ ...r, looking: true, offline: !online }))

    const wait = setTimeout(() => {
      // The saved maps: exact positions from OpenStreetMap, read on the phone.
      import("./mapSearch.js")
        // Each source offers up to a screenful, so the nearest six can come from any of them.
        .then((m) => m.searchSavedMaps(device, q, { near, limit: SHOWN, signal: abort.signal }))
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

      searchTowns(q, SHOWN, near)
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
              web = found.slice(0, SHOWN).map((o) => ({ ...o, detail: [o.detail.split(", ")[0], howFar(o, near)].filter(Boolean).join(", "), from: "Online" as const }))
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
