import { along, climbBetween, itemsOn, nearestPoint, steepestDown, sunset, tripDays, type PlanDoc } from "@hutbook/core"
import { motion } from "motion/react"
import { useRef, useState } from "react"
import { clock, lastPosition, locate, useMyPosition } from "../maps/myPosition.js"
import { appear } from "../motion.js"
import { Headline } from "../Headline.js"
import { tripHref } from "../nav.js"
import { heightsAlong, HEIGHTS_SOURCE, TooFar } from "../platform/heights.js"
import { readGpx, useTrack, writeTrack, type SavedTrack } from "../platform/trackStore.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { kmWords } from "./DriveView.js"
import { formatDay, todayString } from "./format.js"
import { deviceWord } from "../deviceWord.js"

// Design 41: the day's climb, from a GPX track someone loaded and heights
// read once while online (Terrain Tiles). The line is drawn through the real
// height samples, never smoothed. Where you are on it comes from one GPS
// reading when you tap (rule 6).

export function ClimbView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  const track = useTrack(device.slot, `${tripId}/${day}`)
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  if (!plan || track === undefined) return null
  return <Climb device={device} tripId={tripId} day={day} plan={plan} track={track} />
}

/** The day number in the trip: "Day 4". */
export function dayNumber(plan: PlanDoc, day: string): number {
  return tripDays(plan).indexOf(day) + 1
}

function Climb({ device, tripId, day, plan, track }: { device: Device; tripId: string; day: string; plan: PlanDoc; track: SavedTrack | null }) {
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const file = useRef<HTMLInputElement>(null)
  const key = `${tripId}/${day}`

  const getHeights = async (t: SavedTrack) => {
    setBusy("Reading the heights…")
    try {
      const heights = await heightsAlong(t.points)
      await writeTrack(device.slot, { ...t, heights, heightsAt: new Date().toISOString(), heightsSource: HEIGHTS_SOURCE })
    } catch (e) {
      setError(e instanceof TooFar ? e.message : `No heights yet: ${navigator.onLine ? (e instanceof Error ? e.message : String(e)) : "this needs internet once."}`)
    } finally {
      setBusy(undefined)
    }
  }

  const load = async (f: File) => {
    setError(undefined)
    setBusy("Loading the track…")
    try {
      const points = readGpx(await f.text())
      const t: SavedTrack = { key, file: f.name, loadedAt: new Date().toISOString(), points }
      await writeTrack(device.slot, t)
      await getHeights(t)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(undefined)
    }
  }

  const picker = (
    <input
      ref={file}
      type="file"
      accept=".gpx,application/gpx+xml,application/xml,text/xml"
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0]
        e.target.value = ""
        if (f) void load(f)
      }}
    />
  )

  const messages = (
    <>
      {busy && (
        <p className="hint" role="status">
          {busy}
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </>
  )

  if (!track) {
    return (
      <motion.section aria-label="The climb" className="climb" {...appear}>
        <Headline text={`Day ${dayNumber(plan, day)},|the climb`} />
        <h2 className="climb-title">No track for {formatDay(day)} yet</h2>
        <p className="climb-sub">Load the day’s route as a GPX file. Most hiking sites and watches can save one. It stays on this {deviceWord()}.</p>
        <p className="climb-sub">The heights along it need internet once, so load it while you plan.</p>
        {messages}
        <div className="stack">
          <button type="button" className="button" disabled={!!busy} onClick={() => file.current?.click()}>
            Load a GPX file
          </button>
        </div>
        {picker}
      </motion.section>
    )
  }

  if (!track.heights) {
    return (
      <motion.section aria-label="The climb" className="climb" {...appear}>
        <Headline text={`Day ${dayNumber(plan, day)},|the climb`} />
        <h2 className="climb-title">Heights need internet once</h2>
        <p className="climb-sub">
          The track “{track.file}” is on this {deviceWord()}, {kmWords(along(track.points).at(-1) ?? 0)} long. Get the heights while you have internet, and the climb works offline.
        </p>
        {messages}
        <div className="stack">
          <button type="button" className="button" disabled={!!busy} onClick={() => void getHeights(track)}>
            Get the heights
          </button>
        </div>
        {picker}
      </motion.section>
    )
  }

  return (
    <motion.section aria-label="The climb" className="climb" {...appear}>
      <Profile plan={plan} day={day} track={track as SavedTrack & { heights: number[] }} />
      {messages}
      <div className="stack climb-buttons">
        <a className="button" href={tripHref(tripId)}>
          Back to the trip
        </a>
      </div>
      <button type="button" className="text-button wide" disabled={!!busy} onClick={() => file.current?.click()}>
        Load a different track
      </button>
      {picker}
    </motion.section>
  )
}

const W = 358
const H = 230
const PAD = { left: 44, right: 14, top: 40, bottom: 34 }

function Profile({ plan, day, track }: { plan: PlanDoc; day: string; track: SavedTrack & { heights: number[] } }) {
  const pos = useMyPosition()
  const here = lastPosition(pos)
  const { points, heights } = track
  const km = along(points)
  const total = km.at(-1) ?? 0
  const near = here ? nearestPoint(points, here) : undefined
  const onTrack = near && near.offKm <= 0.5 ? near.index : undefined
  const from = onTrack ?? 0
  const ahead = climbBetween(heights, from)
  const behind = onTrack !== undefined ? climbBetween(heights, 0, onTrack) : undefined
  const steep = steepestDown(heights, km, from)
  const left = total - km[from]!
  const end = points.at(-1)!
  const set = sunset(end.lat, end.lon, day)
  const stay = itemsOn(plan, day).filter((i) => i.kind === "stay").at(-1)
  const endLabel = (stay?.text || "End").split(",")[0]!

  // Scales: heights rounded out to whole 100 m, so the axis labels are real values.
  const lo = Math.floor(Math.min(...heights) / 100) * 100
  const hi = Math.max(lo + 100, Math.ceil(Math.max(...heights) / 100) * 100)
  const x = (k: number) => PAD.left + (total ? (k / total) * (W - PAD.left - PAD.right) : 0)
  const y = (h: number) => PAD.top + (1 - (h - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom)
  const step = hi - lo > 800 ? 400 : hi - lo > 400 ? 200 : 100
  const ticks: number[] = []
  for (let t = lo; t <= hi; t += step) ticks.push(t)
  const line = (a: number, b: number) => points.slice(a, b + 1).map((_, n) => `${x(km[a + n]!).toFixed(1)},${y(heights[a + n]!).toFixed(1)}`).join(" ")
  const last = points.length - 1

  const mostly = ahead.down > ahead.up * 1.5 ? "mostly down" : ahead.up > ahead.down * 1.5 ? "mostly up" : "up and down"
  const title =
    onTrack === undefined
      ? `${kmWords(total)}, ${ahead.up} m up`
      : ahead.up < 5
        ? "No more climbing\ntoday"
        : behind && ahead.up * 2 <= behind.up
          ? "The big climb\nis behind you"
          : behind && ahead.up < behind.up
            ? "More than half the climb\nis behind you"
            : "Most of the climb\nis still ahead"
  const sub =
    onTrack === undefined
      ? near
        ? `You’re ${kmWords(near.offKm)} from the track, so this shows all of it.`
        : "Find where you are to see what’s left."
      : `Day ${dayNumber(plan, day)}. ${kmWords(left)} left, ${mostly}`

  return (
    <>
      <Headline text={title} />
      <p className="climb-sub">{sub}</p>

      <svg className="climb-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Height along the track: ${lo} to ${hi} m over ${kmWords(total)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="climb-grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text className="climb-axis" x={PAD.left - 8} y={y(t) + 5} textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        <polygon className="climb-fill" points={`${x(km[from]!)},${y(lo)} ${line(from, last)} ${x(total)},${y(lo)}`} />
        {onTrack !== undefined && onTrack > 0 && <polyline className="climb-done" points={line(0, onTrack)} />}
        <polyline className="climb-line" points={line(from, last)} />
        {onTrack !== undefined && (
          <g>
            <line className="climb-pin" x1={x(km[onTrack]!)} x2={x(km[onTrack]!)} y1={y(heights[onTrack]!) - 9} y2={PAD.top - 12} />
            <circle className="climb-dot" cx={x(km[onTrack]!)} cy={y(heights[onTrack]!)} r={8} />
            <text className="climb-label" x={Math.min(W - 80, Math.max(PAD.left + 40, x(km[onTrack]!)))} y={PAD.top - 18} textAnchor="middle">
              You, {heights[onTrack]} m
            </text>
          </g>
        )}
        <line className="climb-pin" x1={x(total)} x2={x(total)} y1={y(heights[last]!) - 9} y2={y(heights[last]!) - 40} />
        <circle className="climb-dot" cx={x(total)} cy={y(heights[last]!)} r={6} />
        <text className="climb-label" x={W - 2} y={y(heights[last]!) - 48} textAnchor="end">
          {endLabel}
        </text>
        <text className="climb-axis" x={PAD.left} y={H - 8}>
          0 km
        </text>
        {onTrack !== undefined && km[onTrack]! > total * 0.15 && km[onTrack]! < total * 0.85 && (
          <text className="climb-axis" x={x(km[onTrack]!)} y={H - 8} textAnchor="middle">
            {kmWords(km[onTrack]!).replace(" km", "")}
          </text>
        )}
        <text className="climb-axis" x={W - PAD.right} y={H - 8} textAnchor="end">
          {kmWords(total)}
        </text>
      </svg>

      <dl className="climb-table">
        <div className="climb-row">
          <dt>Still to climb</dt>
          <dd>{ahead.up} m</dd>
        </div>
        <div className="climb-row">
          <dt>Still to descend</dt>
          <dd>
            {ahead.down} m{steep && steep.dropM >= 30 ? `, steepest after ${kmWords(steep.atKm)}` : ""}
          </dd>
        </div>
        <div className="climb-row">
          <dt>Sunset</dt>
          <dd>{set === "none" ? "The sun doesn’t set" : set === "never-up" ? "The sun doesn’t rise" : `About ${clock(set.toISOString())}, by this ${deviceWord()}’s clock`}</dd>
        </div>
      </dl>

      <div className="stack climb-locate">
        <button type="button" className="button secondary" disabled={pos.state === "looking"} onClick={() => void locate()}>
          {pos.state === "looking" ? "Finding where you are…" : here ? `Find again (last at ${clock(here.at)})` : "Find where I am"}
        </button>
      </div>
      {pos.state === "failed" && <p className="hint">{pos.message}</p>}

      <p className="climb-note">
        Track “{track.file}”, loaded {when(track.loadedAt)}. Heights from {track.heightsSource ?? HEIGHTS_SOURCE}, read {when(track.heightsAt ?? track.loadedAt)}. Heights and distances are estimates, so trust the ground over the screen.
      </p>
    </>
  )
}

function when(iso: string): string {
  const d = new Date(iso)
  return todayString(d) === todayString() ? "today" : `on ${formatDay(todayString(d))}`
}
