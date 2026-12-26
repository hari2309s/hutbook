import { crossingsAlong, type Crossing, type TrackPoint, type Waterway } from "@hutbook/core"
import { areaTiles, mapsStamp, mapStore, tileX, tileY, usableAt } from "../maps/areas.js"
import type { SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { tileBytes, waterwaysInTile } from "./mapTiles.js"

// Where a day's track crosses rivers, streams and canals on the maps saved
// on this phone (design 35, D58). Loaded only by the climb, once the track
// and the saved maps are known (`import("./places/crossings.js")`), so the
// first script carries no vector tile code. Only the tiles the track runs
// through are read, once, when the climb opens or a map changes: never on a
// timer (rule 6). Nothing is guessed where no saved map covers the track:
// those stretches are simply not looked at, and the screen says how much
// was (rule 2).

export type TrackCrossings = {
  crossings: Crossing[]
  /** How much of the track the saved maps cover: every stretch, some, or none. */
  cover: "all" | "part" | "none"
  /** The saved maps that were read: where they come from and when they were built. */
  maps: { source: string; builtAt: string }[]
  /** Changes when the maps on the phone change, so the reading is done again. */
  stamp: string
}

/** Gives the page a turn to draw and take taps between tiles. No timer is left running. */
async function yieldToPage(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  if (s?.yield) await s.yield()
  else await Promise.resolve()
}

/**
 * The crossings along the track, from the saved maps in `areas` (as
 * `useSavedAreas` read them, so a strip already knows its tiles). Each
 * stretch between two points is looked at only if one usable map covers
 * both ends, and only in that map. A tile that can't be read leaves its
 * stretches unlooked at, and they count as not covered.
 */
export async function crossingsOnSavedMaps(device: Device, areas: SavedArea[], points: TrackPoint[], breaks: readonly number[] = [], signal?: AbortSignal): Promise<TrackCrossings> {
  const stamp = mapsStamp(areas)
  const gap = new Set(breaks)
  const store = mapStore(device)
  // Which map each stretch is read from.
  const mapOf: (SavedArea | undefined)[] = []
  for (let n = 0; n + 1 < points.length; n++) {
    if (gap.has(n + 1)) continue
    const a = points[n]!
    const b = points[n + 1]!
    const area = usableAt(areas, a.lat, a.lon)
    mapOf[n] = area && usableAt([area], b.lat, b.lon) ? area : undefined
  }

  // The tiles each map needs: the ones the stretch's ends and middle fall
  // in, and both corners when it passes diagonally between tiles.
  const zooms = new Map<string, number>()
  const wanted = new Map<string, Set<string>>()
  const readers = new Map<string, ReturnType<typeof areaTiles>>()
  for (let n = 0; n < mapOf.length; n++) {
    const area = mapOf[n]
    if (!area) continue
    let z = zooms.get(area.id)
    if (z === undefined) {
      if (area.tiles) z = area.tiles.maxzoom
      else {
        const reader = areaTiles(device, area.id)
        readers.set(area.id, reader)
        try {
          z = (await reader.getHeader()).maxZoom
        } catch {
          z = -1
        }
      }
      zooms.set(area.id, z)
    }
    if (z < 0) {
      mapOf[n] = undefined
      continue
    }
    const a = points[n]!
    const b = points[n + 1]!
    const set = wanted.get(area.id) ?? wanted.set(area.id, new Set()).get(area.id)!
    const ax = tileX(a.lon, z)
    const ay = tileY(a.lat, z)
    const bx = tileX(b.lon, z)
    const by = tileY(b.lat, z)
    for (const [x, y] of [
      [ax, ay],
      [bx, by],
      [tileX((a.lon + b.lon) / 2, z), tileY((a.lat + b.lat) / 2, z)],
      [ax, by],
      [bx, ay],
    ] as const)
      set.add(`${x}/${y}`)
  }

  const waterways: Waterway[] = []
  const unread = new Set<string>()
  for (const [id, tiles] of wanted) {
    const z = zooms.get(id)!
    const reader = readers.get(id)
    for (const t of tiles) {
      signal?.throwIfAborted()
      const [x, y] = t.split("/").map(Number) as [number, number]
      try {
        const data = reader ? (await reader.getZxy(z, x, y))?.data : await store.tile(id, z, x, y)
        // A tile the map has nothing in has no water.
        if (data) waterways.push(...waterwaysInTile(await tileBytes(data), z, x, y))
      } catch {
        unread.add(`${id}|${t}`)
      }
      await yieldToPage()
    }
  }
  // A stretch whose end lies in a tile that couldn't be read isn't looked at.
  if (unread.size) {
    for (let n = 0; n < mapOf.length; n++) {
      const area = mapOf[n]
      if (!area) continue
      const z = zooms.get(area.id)!
      const ends = [points[n]!, points[n + 1]!]
      if (ends.some((p) => unread.has(`${area.id}|${tileX(p.lon, z)}/${tileY(p.lat, z)}`))) mapOf[n] = undefined
    }
  }

  let stretches = 0
  let covered = 0
  for (let n = 0; n + 1 < points.length; n++) {
    if (gap.has(n + 1)) continue
    stretches++
    if (mapOf[n]) covered++
  }
  const used = [...new Set(mapOf.filter((a): a is SavedArea => !!a))]
  return {
    crossings: covered ? crossingsAlong(points, breaks, waterways, (n) => !!mapOf[n]) : [],
    cover: covered === 0 ? "none" : covered === stretches ? "all" : "part",
    maps: used.map((a) => ({ source: a.source, builtAt: a.builtAt })),
    stamp,
  }
}
