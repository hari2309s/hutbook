import { words } from "../errorWords.js"
import { along, climbBetween, dayNumber, itemsOn, naismithMinutes, nearestPoint, steepestDown, sunset, type Crossing, type PlanDoc, type TrackPoint } from "@hutbook/core"
import { motion } from "motion/react"
import { useEffect, useId, useRef, useState } from "react"
import { mapsStamp, useSavedAreas } from "../maps/areas.js"
import { clock, lastPosition, locate, useMyPosition } from "../maps/myPosition.js"
import { appear } from "../motion.js"
import { Headline } from "../Headline.js"
import { tripHref } from "../nav.js"
import { heightsAlong, HEIGHTS_SOURCE, TooFar } from "../platform/heights.js"
import { readGpx, updateTrack, useTrack, writeTrack, type SavedTrack, type TrackNote } from "../platform/trackStore.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { dayWhen, formatDay, kmWords } from "./format.js"
import { deviceWord } from "../deviceWord.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, FIELD, FIELD_LABEL, HINT, INPUT, STACK, TEXT_BUTTON_WIDE } from "../ui/classes.js"

// Design 41: the day's climb, from a GPX track someone loaded and heights
// read once while online (Terrain Tiles). The line is drawn through the real
// height samples, never smoothed. Where you are on it comes from one GPS
// reading when you tap (rule 6). Rivers and streams come from the maps saved
// on this phone, read once when the climb opens or a map changes (D58).

export function ClimbView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  const track = useTrack(device.slot, `${tripId}/${day}`)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || track === undefined) return null
  return <Climb device={device} tripId={tripId} day={day} plan={plan} track={track} />
}

/** What the saved maps say about rivers and streams along the track. */
export type Water =
  | { state: "reading" }
  | { state: "failed" }
  /** No saved map covers any of the track. */
  | { state: "none" }
  | ({ state: "read" } & NonNullable<SavedTrack["crossings"]>)

/** Notes further than this from a newly loaded track are left with the old one. */
const NOTE_KEPT_KM = 0.1

function Climb({ device, tripId, day, plan, track }: { device: Device; tripId: string; day: string; plan: PlanDoc; track: SavedTrack | null }) {
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const file = useRef<HTMLInputElement>(null)
  const key = `${tripId}/${day}`
  const areas = useSavedAreas(device)
  const stamp = areas && mapsStamp(areas)
  /** The track and maps whose crossings couldn't be read, so they aren't tried again until something changes. */
  const [unreadable, setUnreadable] = useState<string>()
  const loadedAt = track?.loadedAt
  const readStamp = track?.crossings?.stamp

  // Crossings: read once for this track and these maps (rule 6).
  useEffect(() => {
    if (!track || !areas || !stamp || readStamp === stamp || unreadable === `${track.loadedAt}|${stamp}`) return
    const stop = new AbortController()
    const { points, breaks } = track
    void import("../places/crossings.js")
      .then((m) => m.crossingsOnSavedMaps(device, areas, points, breaks, stop.signal))
      .then((r) =>
        updateTrack(device.slot, key, (t) =>
          t.loadedAt === loadedAt ? { ...t, crossings: { list: r.crossings, cover: r.cover, maps: r.maps, stamp: r.stamp, readAt: new Date().toISOString() } } : undefined,
        ),
      )
      .catch(() => {
        if (!stop.signal.aborted) setUnreadable(`${loadedAt}|${stamp}`)
      })
    return () => stop.abort()
    // The track's points change only with loadedAt; areas only with the stamp.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, key, loadedAt, stamp, readStamp, unreadable])

  const water: Water =
    stamp === undefined
      ? { state: "reading" }
      : stamp === ""
        ? { state: "none" }
        : track?.crossings && readStamp === stamp
          ? track.crossings.cover === "none"
            ? { state: "none" }
            : { state: "read", ...track.crossings }
          : unreadable === `${loadedAt}|${stamp}`
            ? { state: "failed" }
            : { state: "reading" }

  const getHeights = async (t: SavedTrack) => {
    setBusy("Reading the heights…")
    try {
      const heights = await heightsAlong(t.points)
      const heightsAt = new Date().toISOString()
      await updateTrack(device.slot, key, (now) => (now.loadedAt === t.loadedAt ? { ...now, heights, heightsAt, heightsSource: HEIGHTS_SOURCE } : undefined))
    } catch (e) {
      setError(e instanceof TooFar ? e.message : `No heights yet: ${navigator.onLine ? words(e) : "this needs internet once."}`)
    } finally {
      setBusy(undefined)
    }
  }

  const load = async (f: File) => {
    setError(undefined)
    setBusy("Loading the track…")
    try {
      const read = readGpx(await f.text())
      // Notes stay if the new track passes where they were put.
      const notes = (track?.notes ?? []).filter((n) => !n.archived && nearestPoint(read.points, n).offKm <= NOTE_KEPT_KM)
      const t: SavedTrack = { key, file: f.name, loadedAt: new Date().toISOString(), ...read, ...(notes.length ? { notes } : {}) }
      await writeTrack(device.slot, t)
      await getHeights(t)
    } catch (e) {
      setError(words(e))
      setBusy(undefined)
    }
  }

  const saveNote = async (note: TrackNote) => {
    const stored = await updateTrack(device.slot, key, (t) =>
      t.loadedAt === loadedAt ? { ...t, notes: [...(t.notes ?? []).filter((n) => n.id !== note.id), note] } : undefined,
    )
    if (!stored) throw new Error("The track changed, so the note wasn’t kept. Try again.")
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
        <p className={HINT} role="status">
          {busy}
        </p>
      )}
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
    </>
  )

  if (!track) {
    return (
      <motion.section aria-label="The climb" className="climb" {...appear}>
        <Headline text={`Day ${dayNumber(plan, day)},|the climb`} />
        <h2 className="m-0 text-ink text-24 font-normal leading-page">No track for {formatDay(day)} yet</h2>
        <p className="climb-sub">Load the day’s route as a GPX file. Most hiking sites and watches can save one. It stays on this {deviceWord()}.</p>
        <p className="climb-sub">The heights along it need internet once, so load it while you plan.</p>
        {messages}
        <div className={STACK}>
          <button type="button" className={BUTTON} disabled={!!busy} onClick={() => file.current?.click()}>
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
        <h2 className="m-0 text-ink text-24 font-normal leading-page">Heights need internet once</h2>
        <p className="climb-sub">
          The track “{track.file}” is on this {deviceWord()}, {kmWords(along(track.points, track.breaks).at(-1) ?? 0)} long. Get the heights while you have internet, and the climb works offline.
        </p>
        {messages}
        <div className={STACK}>
          <button type="button" className={BUTTON} disabled={!!busy} onClick={() => void getHeights(track)}>
            Get the heights
          </button>
        </div>
        {picker}
      </motion.section>
    )
  }

  return (
    <motion.section aria-label="The climb" className="climb" {...appear}>
      <Profile plan={plan} day={day} track={track as SavedTrack & { heights: number[] }} water={water} onNote={saveNote} />
      {messages}
      <div className={`${STACK} climb-buttons`}>
        <a className={BUTTON} href={tripHref(tripId)}>
          Back to the trip
        </a>
      </div>
      <button type="button" className={TEXT_BUTTON_WIDE} disabled={!!busy} onClick={() => file.current?.click()}>
        Load a different track
      </button>
      {picker}
    </motion.section>
  )
}

const W = 358
const H = 230
const PAD = { left: 44, right: 14, top: 40, bottom: 34 }

/** A note this close to a crossing shows on the crossing's row. */
const NOTE_AT_CROSSING_KM = 0.2
/** At most this many crossings are listed; the rest are counted. */
const CROSSINGS_LISTED = 5

const CROSSING_WORDS: Record<string, string> = { river: "River crossing", stream: "Stream crossing", canal: "Canal crossing" }

/** The point `atKm` along the track, between the two points either side of it. */
export function pointAtKm(points: TrackPoint[], km: number[], atKm: number): TrackPoint {
  let n = 0
  while (n + 1 < km.length && km[n + 1]! < atKm) n++
  const a = points[n]!
  const b = points[n + 1] ?? a
  const span = (km[n + 1] ?? km[n]!) - km[n]!
  const t = span > 0 ? Math.min(1, Math.max(0, (atKm - km[n]!) / span)) : 0
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t }
}

/** "40 minutes", "3 hours", "3 hours 20 minutes": to the nearest 10 minutes, as an estimate should be. */
export function walkWords(minutes: number): string {
  const m = Math.max(10, Math.round(minutes / 10) * 10)
  const h = Math.floor(m / 60)
  const r = m % 60
  const hours = h === 1 ? "1 hour" : `${h} hours`
  return h === 0 ? `${r} minutes` : r === 0 ? hours : `${hours} ${r} minutes`
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const mapDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })

type Editing = { id?: string; atKm: number; text: string }

function Profile({ plan, day, track, water, onNote }: { plan: PlanDoc; day: string; track: SavedTrack & { heights: number[] }; water: Water; onNote: (n: TrackNote) => Promise<void> }) {
  const pos = useMyPosition()
  const here = lastPosition(pos)
  const { points, heights } = track
  const km = along(points, track.breaks)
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
  const [editing, setEditing] = useState<Editing>()
  const [noteError, setNoteError] = useState<string>()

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
  /** The height drawn at a distance along: the sample at or just after it. */
  const heightAt = (k: number) => heights[Math.max(0, km.findIndex((v) => v >= k))] ?? heights[last]!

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

  // Where things are: "in 1.5 km" from you once you're on the track, else "at 3.2 km" from the start.
  const start = km[from]!
  const where = (k: number) => (onTrack !== undefined ? `in ${kmWords(Math.max(0, k - start))}` : `at ${kmWords(k)}`)
  const isAhead = (k: number) => onTrack === undefined || k >= start - 0.05

  const notes = (track.notes ?? [])
    .filter((n) => !n.archived)
    .map((n) => {
      const at = nearestPoint(points, n)
      return { ...n, atKm: km[at.index]!, offKm: at.offKm }
    })
    .filter((n) => n.offKm <= NOTE_KEPT_KM)
  const crossings = water.state === "read" ? water.list : []
  const crossingsAhead = crossings.filter((c) => isAhead(c.atKm))
  const listed = crossingsAhead.slice(0, CROSSINGS_LISTED)
  const noteFor = (c: Crossing) => notes.filter((n) => Math.abs(n.atKm - c.atKm) <= NOTE_AT_CROSSING_KM)
  const onRows = new Set(listed.flatMap((c) => noteFor(c).map((n) => n.id)))
  const otherNotes = notes.filter((n) => !onRows.has(n.id) && isAhead(n.atKm)).sort((a, b) => a.atKm - b.atKm)

  const walking = naismithMinutes(left, ahead.up)
  const usedMaps = water.state === "read" ? [...new Map(water.maps.map((m) => [`${m.source}|${m.builtAt}`, m])).values()] : []

  const noteButton = (n: { id?: string; atKm: number; text?: string }, label: string) => (
    <button
      type="button"
      className="climb-note-button"
      onClick={() => {
        setNoteError(undefined)
        setEditing({ ...(n.id ? { id: n.id } : {}), atKm: Math.round(n.atKm * 10) / 10, text: n.text ?? "" })
      }}
    >
      {label}
    </button>
  )

  const keep = async (e: Editing, archive = false) => {
    const text = e.text.trim()
    if (!archive && !text) {
      setNoteError("Write the note first.")
      return
    }
    if (!Number.isFinite(e.atKm)) {
      setNoteError("Say how far along the track it is, in km.")
      return
    }
    const atKm = Math.min(total, Math.max(0, e.atKm))
    const at = pointAtKm(points, km, atKm)
    const old = e.id ? track.notes?.find((n) => n.id === e.id) : undefined
    try {
      await onNote({
        id: e.id ?? crypto.randomUUID(),
        lat: at.lat,
        lon: at.lon,
        text: archive ? (old?.text ?? text) : text,
        at: new Date().toISOString(),
        ...(archive ? { archived: true as const } : {}),
      })
      setEditing(undefined)
    } catch (err) {
      setNoteError(words(err))
    }
  }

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
        {crossings.map((c, i) => (
          <line key={`w${i}`} className="climb-water" x1={x(c.atKm)} x2={x(c.atKm)} y1={y(lo)} y2={y(heightAt(c.atKm))} />
        ))}
        {onTrack !== undefined && onTrack > 0 && <polyline className="climb-done" points={line(0, onTrack)} />}
        <polyline className="climb-line" points={line(from, last)} />
        {notes.map((n) => (
          <rect key={n.id} className="climb-mark" x={x(n.atKm) - 4} y={y(heightAt(n.atKm)) - 4} width={8} height={8} />
        ))}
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
          <dt>Walking time</dt>
          <dd>
            About {walkWords(walking)} {onTrack !== undefined ? "from here" : "for the whole track"}, without stops
          </dd>
        </div>
        {listed.map((c, i) => (
          <div className="climb-row" key={`c${i}`}>
            <dt>{CROSSING_WORDS[c.kind] ?? "Water crossing"}</dt>
            <dd>
              {capital(`${c.name ? `${c.name}, ` : ""}${where(c.atKm)}`)}.
              {noteFor(c).map((n) => (
                <span key={n.id} className="climb-your-note">
                  Your note: {n.text} {noteButton(n, "Change")}
                </span>
              ))}
              {noteFor(c).length === 0 && <> {noteButton({ atKm: c.atKm }, "Add a note")}</>}
            </dd>
          </div>
        ))}
        {crossingsAhead.length > listed.length && (
          <div className="climb-row">
            <dt>More crossings</dt>
            <dd>{crossingsAhead.length - listed.length} more further on</dd>
          </div>
        )}
        {crossingsAhead.length === 0 && (
          <div className="climb-row">
            <dt>Rivers and streams</dt>
            <dd>
              {water.state === "reading"
                ? "Looking on the saved map…"
                : water.state === "failed"
                  ? "The saved map couldn’t be read"
                  : water.state === "none"
                    ? "Not known: no saved map covers this track"
                    : water.cover === "part"
                      ? `None where the saved map covers the track${onTrack !== undefined ? " ahead" : ""}`
                      : `None on the saved map${onTrack !== undefined ? " ahead" : ""}`}
            </dd>
          </div>
        )}
        {otherNotes.map((n) => (
          <div className="climb-row" key={n.id}>
            <dt>Your note</dt>
            <dd>
              {capital(where(n.atKm))}: {n.text} {noteButton(n, "Change")}
            </dd>
          </div>
        ))}
        <div className="climb-row">
          <dt>Sunset</dt>
          <dd>{set === "none" ? "The sun doesn’t set" : set === "never-up" ? "The sun doesn’t rise" : `About ${clock(set.toISOString())}, by this ${deviceWord()}’s clock`}</dd>
        </div>
      </dl>

      {editing ? (
        <NoteForm editing={editing} total={total} error={noteError} onChange={setEditing} onKeep={(e) => void keep(e)} onArchive={(e) => void keep(e, true)} onCancel={() => setEditing(undefined)} />
      ) : (
        <button type="button" className={TEXT_BUTTON_WIDE} onClick={() => { setNoteError(undefined); setEditing({ atKm: Math.round(start * 10) / 10, text: "" }) }}>
          Add a note to the track
        </button>
      )}

      <div className={`${STACK} climb-locate`}>
        <button type="button" className={BUTTON_SECONDARY} disabled={pos.state === "looking"} onClick={() => void locate()}>
          {pos.state === "looking" ? "Finding where you are…" : here ? `Find again (last at ${clock(here.at)})` : "Find where I am"}
        </button>
      </div>
      {pos.state === "failed" && <p className={HINT}>{pos.message}</p>}

      <p className="climb-note">
        Track “{track.file}”, loaded {when(track.loadedAt)}. Heights from {track.heightsSource ?? HEIGHTS_SOURCE}, read {when(track.heightsAt ?? track.loadedAt)}. Heights and distances are estimates, so trust the ground over the screen.
      </p>
      <p className="climb-note">Walking time counts 5 km an hour and an hour more for each 600 m up (Naismith’s rule). People, loads and ground differ.</p>
      {usedMaps.length > 0 && (
        <p className="climb-note">
          Rivers and streams from the map saved on this {deviceWord()} ({usedMaps.map((m) => `${m.source}, built ${mapDate(m.builtAt)}`).join("; ")}).
          {water.state === "read" && water.cover === "part" ? " It covers only part of the track, so there may be more." : ""} The map doesn’t say whether there’s a bridge or how deep the water is.
        </p>
      )}
      {(notes.length > 0 || editing) && <p className="climb-note">Your notes stay on this {deviceWord()}. They aren’t part of the trip, so nobody else sees them.</p>}
    </>
  )
}

function NoteForm({
  editing,
  total,
  error,
  onChange,
  onKeep,
  onArchive,
  onCancel,
}: {
  editing: Editing
  total: number
  error: string | undefined
  onChange: (e: Editing) => void
  onKeep: (e: Editing) => void
  onArchive: (e: Editing) => void
  onCancel: () => void
}) {
  const errorId = useId()
  return (
    <form
      className="climb-form"
      aria-label={editing.id ? "Change the note" : "Add a note"}
      onSubmit={(e) => {
        e.preventDefault()
        onKeep(editing)
      }}
    >
      <label className={FIELD}>
        <span className={FIELD_LABEL}>How far along, in km (0 to {kmWords(total).replace(" km", "")})</span>
        <input
          className={INPUT}
          type="number"
          inputMode="decimal"
          min={0}
          max={Math.ceil(total * 10) / 10}
          step={0.1}
          value={Number.isFinite(editing.atKm) ? editing.atKm : ""}
          onChange={(e) => onChange({ ...editing, atKm: e.target.valueAsNumber })}
        />
      </label>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Note</span>
        <input
          className={INPUT}
          value={editing.text}
          maxLength={200}
          placeholder="Cross early, before the snow melts"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => onChange({ ...editing, text: e.target.value })}
        />
      </label>
      {error && (
        <p className={ALERT} role="alert" id={errorId}>
          {error}
        </p>
      )}
      <div className={STACK}>
        <button className={BUTTON}>Keep the note</button>
      </div>
      {editing.id && (
        <button type="button" className={TEXT_BUTTON_WIDE} onClick={() => onArchive(editing)}>
          Take the note off the track
        </button>
      )}
      <button type="button" className={TEXT_BUTTON_WIDE} onClick={onCancel}>
        Cancel
      </button>
    </form>
  )
}

/** "today", or "on Mon 9 Aug". */
function when(iso: string): string {
  const day = dayWhen(iso)
  return day === "today" ? day : `on ${day}`
}
