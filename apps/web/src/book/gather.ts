import {
  along,
  APP_NAME,
  climbBetween,
  companions,
  coverPhoto,
  isCelebrationDay,
  itemsOn,
  bookMemoriesOn,
  photosOn,
  TAGLINE,
  tripDays,
  tripPeople,
  type DateString,
  type PhotoBook,
  type PlanDoc,
  type PlanItem,
  type PlannedTime,
} from "@hutbook/core"
import { numberWord, personName } from "../photos/photoParts.js"
import { readPhoto } from "../platform/photoStore.js"
import { readTrack, trackPieces, type SavedTrack } from "../platform/trackStore.js"
import type { Device } from "../sync/device.js"
import { listWords } from "../trips/money.js"
import { formatDayNumber, formatWeekday, planClock } from "../trips/format.js"
import type { BookContent, BookDay, BookPhoto, DayMap, Overview, PlanLine, Walk } from "./bookHtml.js"
import { contoursFor, savedWater, worldLayer } from "./layers.js"
import { fitView, kmWords1, linesIn, mapSvg, metresPerPx, polygonsIn, profileSvg, viewBounds, type LatLon, type MapPlace, type View } from "./mapSvg.js"

// Everything the book shows, read from the trip and from this phone (D52):
// the plan, the lines people wrote, photos, tracks, and the maps drawn from
// them. Photos added on another phone that haven't reached this one can't be
// in the book; the screen says how many.

const at = (d: string) => new Date(`${d}T00:00:00Z`)
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o })
const longDay = fmt({ weekday: "long", day: "numeric", month: "long" })
const dayMonthYear = fmt({ day: "numeric", month: "long", year: "numeric" })
const dayMonth = fmt({ day: "numeric", month: "long" })
const dayAlone = fmt({ day: "numeric" })
const thousands = new Intl.NumberFormat("en-GB")

/** "12 to 16 April 2027", "30 April to 2 May 2027", "28 December 2027 to 3 January 2028". */
export function bookRange(dates: PlanDoc["dates"]): string {
  if (!dates) return ""
  const { start, end } = dates
  if (start === end) return dayMonthYear.format(at(start))
  const first = start.slice(0, 4) !== end.slice(0, 4) ? dayMonthYear.format(at(start)) : start.slice(0, 7) === end.slice(0, 7) ? dayAlone.format(at(start)) : dayMonth.format(at(start))
  return `${first} to ${dayMonthYear.format(at(end))}`
}

const NIGHTS = ["", "One night", "Two nights", "Three nights", "Four nights", "Five nights", "Six nights", "Seven nights"]

/** How long a plan line lasts: "1 h 10 min", "45 min", or "Four nights" for a stay. Undefined if it doesn't say. */
export function lasts(time: PlannedTime | undefined, until: PlannedTime | undefined): string | undefined {
  if (!time || !until) return undefined
  const parse = (local: string) => {
    const m = /^(?:(\d{4}-\d{2}-\d{2})T)?(\d{1,2}):(\d{2})$/.exec(local)
    return m ? { day: m[1], min: Number(m[2]) * 60 + Number(m[3]) } : undefined
  }
  const a = parse(time.local)
  const b = parse(until.local)
  if (!a || !b) return undefined
  const days = a.day && b.day ? Math.round((at(b.day).getTime() - at(a.day).getTime()) / 86_400_000) : 0
  if (days >= 1) return NIGHTS[days] ?? `${days} nights`
  const min = b.min - a.min
  if (min <= 0) return undefined
  const h = Math.floor(min / 60)
  const m = min % 60
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`
}

/** A track's file name without its ending, and the part in brackets at its end, if any. */
function nameParts(file: string): { name: string; source?: string } {
  const bare = file.replace(/\.[a-z0-9]{2,5}$/i, "").trim()
  const open = bare.indexOf(" (")
  if (open > 0 && bare.endsWith(")")) return { name: bare.slice(0, open).trim(), source: bare.slice(open + 2, -1).trim() }
  return { name: bare }
}

/** "Schmittenweg" from "Schmittenweg (OpenStreetMap contributors, relation 2245615 (ODbL))". */
export function walkName(file: string): string {
  return nameParts(file).name.replace(/_+/g, " ").trim() || "The walk"
}

/** Where a track came from, if its name says: "OpenStreetMap contributors, relation 2245615 (ODbL)". */
export const trackSource = (file: string) => nameParts(file).source || undefined

/** A walk in a few words: "4.3 km, 599 m up", "17.1 km, 1,781 to 2,060 m", "11 km, flat". */
export function walkSummary(km: number, heights: number[] | undefined): string {
  const dist = `${kmWords1(km)} km`
  if (!heights?.length) return dist
  const { up, down } = climbBetween(heights)
  if (up < 40 && down < 40) return `${dist}, flat`
  const net = heights[heights.length - 1]! - heights[0]!
  if (net >= 0.6 * up) return `${dist}, ${thousands.format(Math.round(up))} m up`
  if (-net >= 0.6 * down) return `${dist}, ${thousands.format(Math.round(down))} m down`
  return `${dist}, ${thousands.format(Math.min(...heights))} to ${thousands.format(Math.max(...heights))} m`
}

const metres = (a: LatLon, b: LatLon) => {
  const k = Math.PI / 180
  const x = (b.lon - a.lon) * k * Math.cos(((a.lat + b.lat) / 2) * k)
  const y = (b.lat - a.lat) * k
  return Math.sqrt(x * x + y * y) * 6_371_000
}

const label = (i: PlanItem) => i.text.trim() || i.place?.name || ""
/** On a map, a place goes by its own name, short: "München Hbf", not "Train Berlin Hbf to München Hbf". */
const mapName = (i: PlanItem) => i.place?.name.split(",")[0]?.trim() || label(i)

/** The world's land, lakes and borders near a view. */
async function worldNear(v: View, borders: boolean) {
  const b = viewBounds(v, 0.1)
  const [land, lakes, lines] = await Promise.all([worldLayer("land"), worldLayer("lakes"), borders ? worldLayer("borders") : Promise.resolve([])])
  return { land: polygonsIn(land, b), lakes: polygonsIn(lakes, b), borders: borders ? linesIn(lines, b) : [] }
}

/** The ground a map stands on: a saved map's water if it covers the view, otherwise Natural Earth. */
async function ground(device: Device, v: View) {
  const water = await savedWater(device, v)
  if (water) return { parts: { sea: false, water }, osm: true }
  const w = await worldNear(v, false)
  return { parts: { sea: true, land: w.land, lakes: w.lakes }, osm: false }
}

type Size = { w: number; h: number }
/** A map drawn twice: for paper, and narrower for a phone. */
async function bothSizes(paper: Size, phone: Size, draw: (s: Size) => Promise<string>): Promise<{ p: string; f: string }> {
  return { p: await draw(paper), f: await draw(phone) }
}

export type Gathered = { content: BookContent; missing: number; urls: string[] }

/**
 * The book's content: the trip's plan and words, with this phone's own
 * photos (D52). `photoSrc` turns a stored photo into what the page links: a
 * data URL in the file, a short-lived link in the app's preview.
 */
export async function gatherBook(device: Device, tripId: string, plan: PlanDoc, book: PhotoBook, photoSrc: (blob: Blob) => Promise<string>, now = new Date()): Promise<Gathered> {
  const me = device.identity.deviceId
  const days = tripDays(plan)
  let missing = 0
  const urls: string[] = []

  const loaded = new Map<string, BookPhoto>()
  const photoFor = async (id: string): Promise<BookPhoto | undefined> => {
    if (loaded.has(id)) return loaded.get(id)
    const meta = book.photos[id]
    const stored = meta ? await readPhoto(device.slot, id).catch(() => undefined) : undefined
    if (!meta || !stored) return undefined
    const src = await photoSrc(stored.full)
    urls.push(src)
    const p: BookPhoto = { id, src, width: meta.width, height: meta.height, ...(meta.caption?.trim() ? { caption: meta.caption.trim() } : {}), by: personName(plan, meta.by) }
    loaded.set(id, p)
    return p
  }

  const tracks = new Map<DateString, SavedTrack>()
  for (const d of days) {
    const t = await readTrack(device.slot, `${tripId}/${d}`).catch(() => undefined)
    if (t && t.points.length > 1) tracks.set(d, t)
  }

  // ---- the places, and the overview's two maps
  const dayPlaces = days.flatMap((d) => itemsOn(plan, d).filter((i) => i.place))
  const home = dayPlaces.filter((i) => i.kind !== "transit")
  const centreFrom: LatLon[] = home.length ? home.map((i) => i.place!) : plan.where ? [plan.where] : dayPlaces.map((i) => i.place!)
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0
  const centre: LatLon | undefined = centreFrom.length ? { lat: median(centreFrom.map((p) => p.lat)), lon: median(centreFrom.map((p) => p.lon)) } : undefined
  const FAR = 80_000
  const far = centre ? dayPlaces.filter((i) => i.kind === "transit" && metres(i.place!, centre) > FAR) : []
  const farIds = new Set(far.map((i) => i.id))
  const near = dayPlaces.filter((i) => !farIds.has(i.id))
  const trackLines = [...tracks.values()].flatMap((t) => trackPieces(t))

  let overview: Overview | undefined
  let areaSpan = 0
  if (days.length) {
    const heading = `${numberWord(days.length)} ${days.length === 1 ? "day" : "days"}, one trip`
    let farMap: { p: string; f: string } | undefined
    let areaMap: { p: string; f: string } | undefined
    let pair = false
    let osm = false
    let straight = false
    const centreName = plan.where?.name.split(",")[0]?.trim() || (home[0] ? mapName(home[0]) : "")
    if (far.length && centre) {
      const pts: LatLon[] = [...far.map((i) => i.place!), centre]
      const xs = pts.map((p) => p.lon)
      const ys = pts.map((p) => p.lat)
      const dx = (Math.max(...xs) - Math.min(...xs)) * Math.cos((centre.lat * Math.PI) / 180)
      const dy = Math.max(...ys) - Math.min(...ys)
      pair = dy > dx
      const paper = pair ? { w: 250, h: 330 } : { w: 688, h: Math.round(Math.max(114, Math.min(200, (688 * dy) / Math.max(dx, 1e-6) + 70))) }
      const phone = pair ? { w: 350, h: 300 } : { w: 350, h: 190 }
      // Each faraway place once, by name.
      const seen = new Set<string>()
      const farPlaces: MapPlace[] = []
      for (const i of far) {
        const k = `${i.place!.lat.toFixed(3)},${i.place!.lon.toFixed(3)}`
        if (!seen.has(k)) farPlaces.push({ ...i.place!, label: mapName(i) })
        seen.add(k)
      }
      farMap = await bothSizes(paper, phone, async (s) => {
        const v = fitView(pts, s.w, s.h, 36, 50_000)
        const w = await worldNear(v, true)
        return mapSvg({ view: v, label: `Map from ${farPlaces.map((p) => p.label).join(" and ")} to ${centreName || "the trip"}`, sea: true, land: w.land, lakes: w.lakes, borders: w.borders, straight: farPlaces.map((p) => [p, centre]), places: [...farPlaces, { ...centre, label: centreName }] })
      })
      straight = true
    }
    if (near.length || trackLines.length) {
      const places: MapPlace[] = []
      for (const i of near) places.push({ ...i.place!, label: mapName(i) })
      const pts: LatLon[] = [...places, ...trackLines.flat()]
      // Straight lines between the stops, in the order of the days: never the way anyone went.
      const stops = near.map((i) => i.place!)
      const lines: LatLon[][] = []
      for (let k = 1; k < stops.length; k++) if (metres(stops[k - 1]!, stops[k]!) > 50) lines.push([stops[k - 1]!, stops[k]!])
      if (lines.length) straight = true
      const xs = pts.map((p) => p.lon)
      const ys = pts.map((p) => p.lat)
      const mid = pts.reduce((s, p) => s + p.lat, 0) / pts.length
      const dx = (Math.max(...xs) - Math.min(...xs)) * Math.cos((mid * Math.PI) / 180)
      const dy = Math.max(...ys) - Math.min(...ys)
      const paper = pair && farMap ? { w: 424, h: 330 } : { w: 688, h: Math.round(Math.max(280, Math.min(farMap ? 412 : 460, (688 * dy) / Math.max(dx, 1e-6) + 80))) }
      const phone = { w: 350, h: 320 }
      areaMap = await bothSizes(paper, phone, async (s) => {
        const v = fitView(pts, s.w, s.h, 40, 3000)
        if (s.w === paper.w) areaSpan = metresPerPx(v) * v.w
        const g = await ground(device, v)
        osm ||= g.osm
        return mapSvg({ view: v, label: `Map of ${plan.name || "the trip"}`, ...g.parts, tracks: trackLines, straight: lines, places })
      })
    }
    const credit = [
      `Maps: Natural Earth${osm ? ", and OpenStreetMap contributors" : ""}.`,
      trackLines.length ? "The walks are drawn from their track files." : "",
      straight ? "Lines between stops are straight. They aren’t the way you went." : "",
    ]
      .filter(Boolean)
      .join(" ")
    overview = { heading, ...(farMap ? { far: farMap } : {}), ...(areaMap ? { area: areaMap } : {}), pair: pair && !!farMap && !!areaMap, farWidth: 250, credit }
  }

  // ---- the days
  const bookDays: BookDay[] = []
  for (const d of days) {
    const items = itemsOn(plan, d)
    const lines: PlanLine[] = items.map((i) => {
      const right = i.note?.trim() || lasts(i.time, i.until)
      return { ...(i.time ? { time: planClock(i.time.local) } : {}), text: label(i) || "Something planned", ...(right ? { right } : {}) }
    })
    const says = bookMemoriesOn(plan, d)
      .filter((m) => m.text.trim())
      .map((m) => ({ text: m.text.trim(), by: personName(plan, m.person) }))
    const photos: BookPhoto[] = []
    for (const p of photosOn(plan, book, d)) {
      const got = await photoFor(p.id)
      if (got) photos.push(got)
      else missing++
    }
    const track = tracks.get(d)
    let walk: Walk | undefined
    let extra: string | undefined
    if (track) {
      const pieces = trackPieces(track)
      const km = along(track.points, track.breaks ?? [])
      const total = km[km.length - 1] ?? 0
      const heights = track.heights?.length === track.points.length ? track.heights : undefined
      const name = walkName(track.file)
      const summary = walkSummary(total, heights)
      extra = summary
      const first = track.points[0]!
      const last = track.points[track.points.length - 1]!
      const height = (i: number) => (heights ? `, ${thousands.format(Math.round(heights[i]!))} m` : "")
      const loop = metres(first, last) < 200
      const endPlace = items.filter((i) => i.place).find((i) => metres(i.place!, last) < 1000)
      const marks: MapPlace[] = loop
        ? [{ ...first, label: `Start and end${height(0)}` }]
        : [
            { ...first, label: `Start${height(0)}` },
            { ...last, label: endPlace ? mapName(endPlace) : `End${height(track.points.length - 1)}` },
          ]
      let contoured = false
      let osm = false
      const maps = await bothSizes({ w: 688, h: 260 }, { w: 350, h: 250 }, async (s) => {
        const v = fitView(track.points, s.w, s.h, 30, 1500)
        const [g, contours] = await Promise.all([ground(device, v), contoursFor(v)])
        if (contours) contoured = true
        osm ||= g.osm
        return mapSvg({ view: v, label: `Map of the walk: ${name}`, ...g.parts, ...(contours ? { contours } : {}), tracks: pieces, places: marks })
      })
      const profLabel = `Climb profile of the ${name}: ${summary}`
      const source = trackSource(track.file)
      walk = {
        name,
        summary,
        mapP: maps.p,
        mapF: maps.f,
        ...(heights ? { profP: profileSvg(km, heights, 688, 140, profLabel), profF: profileSvg(km, heights, 350, 160, profLabel) } : {}),
        credit: [
          source ? `Track: ${source}.` : `Track: from the file ${track.file}.`,
          `Map: ${osm ? "OpenStreetMap contributors" : "Natural Earth"}.`,
          contoured || heights ? "Heights: Terrain Tiles." : "",
        ]
          .filter(Boolean)
          .join(" "),
      }
    } else if (isCelebrationDay(plan, d)) extra = "Celebration"

    // A day whose places sit too close together to tell apart on the trip's map gets its own.
    let map: DayMap | undefined
    const own = items.filter((i) => i.place && !farIds.has(i.id))
    // At least three separate spots: two dots alone don't make a map worth a page's space.
    const spots: LatLon[] = []
    for (const i of own) if (!spots.some((s) => metres(s, i.place!) < 50)) spots.push(i.place!)
    if (!track && spots.length >= 3 && areaSpan > 0) {
      const pts = own.map((i) => i.place!)
      let span = 0
      for (const a of pts) for (const b of pts) span = Math.max(span, metres(a, b))
      if (span > 150 && span < areaSpan / 8) {
        const stay = days
          .filter((x) => x <= d)
          .flatMap((x) => itemsOn(plan, x))
          .filter((i) => i.kind === "stay" && i.place)
          .at(-1)
        // Where they slept is the filled dot.
        const places: MapPlace[] = own.map((i) => ({ ...i.place!, label: mapName(i), filled: i.id === stay?.id }))
        if (stay && !own.some((i) => i.id === stay.id) && metres(stay.place!, pts[0]!) < 20_000) places.push({ ...stay.place!, label: mapName(stay), filled: true })
        let osm = false
        const m = await bothSizes({ w: 688, h: 360 }, { w: 350, h: 330 }, async (s) => {
          const v = fitView(places, s.w, s.h, 40, 1500)
          const g = await ground(device, v)
          osm ||= g.osm
          return mapSvg({ view: v, label: "Map of this day’s places", ...g.parts, places })
        })
        map = { ...m, credit: `Map: ${osm ? "OpenStreetMap contributors" : "Natural Earth"}.` }
      }
    }

    const first = items[0]
    const title = plan.dayTitles[d]?.trim() || (first ? label(first) : "") || longDay.format(at(d))
    bookDays.push({
      date: d,
      number: formatDayNumber(d),
      long: longDay.format(at(d)),
      short: formatWeekday(d),
      title,
      lines,
      says,
      ...(walk ? { walk } : {}),
      ...(map ? { map } : {}),
      photos,
      hike: !!track,
      glance: plan.dayTitles[d]?.trim() || (first ? label(first) : ""),
      ...(extra ? { extra } : {}),
    })
  }

  const coverId = coverPhoto(book)?.id
  const cover = coverId ? await photoFor(coverId) : undefined
  const people = listWords([...tripPeople(plan, me).map((p) => personName(plan, p)), ...companions(plan).map((c) => c.name.trim()).filter(Boolean)])

  return {
    content: {
      name: plan.name.trim() || "Our trip",
      ...(cover ? { cover } : {}),
      dates: bookRange(plan.dates),
      people,
      ...(overview ? { overview } : {}),
      days: bookDays,
      // "Saturday 17 April 2027", built from its parts: some browsers put a comma after the weekday.
      madeOn: `${longDay.format(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())))} ${now.getFullYear()}`,
      appName: APP_NAME,
      tagline: TAGLINE,
    },
    missing,
    urls,
  }
}
