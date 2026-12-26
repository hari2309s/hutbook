import { tripDays, type PlanDoc } from "@hutbook/core"
import { APP_NAME } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useId, useMemo, useState } from "react"
import { Headline } from "../Headline.js"
import { Switch } from "../ui/Switch.js"
import { appear, expand } from "../motion.js"
import { tripHref } from "../nav.js"
import { readTrack } from "../platform/trackStore.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { mapLegs, mapPlaces, tripMapPlaces, WHERE_KEY, type MapPlace } from "../trips/points.js"
import { formatDay } from "../trips/format.js"
import { TickBox } from "../ui/Tick.js"
import { useSavedAreas } from "./areas.js"
import { isActive, isEnded } from "./jobs/machine.js"
import { mapJobs } from "./jobs/runner.js"
import { useMapJob } from "./jobs/state.js"
import { lineAction, lineWords } from "./jobs/words.js"
import { Overview } from "./Overview.js"
import { SaveFacts } from "./SaveFacts.js"
import { Squares } from "./Squares.js"
import { AreaTooBig, MAX_TILES, planArea, setRemoveAfter, type AreaPlan } from "./tripArea.js"
import { deviceWord } from "../deviceWord.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, DOWNLOAD_ABOUT, DOWNLOAD_HEADING, DOWNLOAD_NAME, DOWNLOAD_TEXT, FACTS, FIGURE, NOTICE, NUMBER, NUMBERED, NUMBERED_DETAIL, NUMBERED_TITLE, ROW_NAME, ROW_SUB, TICK_ROW_NAME, TICK_ROW_SHORT, TICK_ROW_SUB } from "../ui/classes.js"
import { words } from "../errorWords.js"

// Designs 47 to 52: saving a trip's map. Choose how much (47), a word about
// Wi-Fi before a big one (48), the download (34, 49), then every part is
// read back from this phone and compared with what arrived (50). Damaged
// parts are fetched again (52); a checked map is ready (51). Sizes before
// saving are estimates and say so; everything after is measured.
//
// The download manager (`jobs/runner.ts`, D37) does the work, the check
// included, so leaving this screen stops nothing and skips nothing. This
// screen shows the saved map and the job, and passes taps on.

const MB = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`)
/** Over this estimate, ask about Wi-Fi first (design 48). */
const BIG = 100e6

export function SaveTripMap({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan) return null
  return <Flow device={device} tripId={tripId} plan={plan} />
}

function Flow({ device, tripId, plan }: { device: Device; tripId: string; plan: PlanDoc }) {
  const id = `trip-${tripId}`
  const areas = useSavedAreas(device)
  const area = areas?.find((a) => a.id === id)
  const job = useMapJob(device.slot, id)
  // Which places the map covers (D47): every place but journeys, unless the
  // person ticks or unticks one. Only what they changed is kept, so a place
  // added to the trip meanwhile takes the usual choice.
  const allPlaces = useMemo(() => tripMapPlaces(plan), [plan])
  const [changed, setChanged] = useState<Record<string, boolean>>({})
  const keys = useMemo(() => new Set(allPlaces.filter((p) => changed[p.key] ?? !p.journey).map((p) => p.key)), [allPlaces, changed])
  const points = useMemo(() => mapPlaces(plan, keys), [plan, keys])
  const legs = useMemo(() => mapLegs(plan, keys), [plan, keys])
  const [tracks, setTracks] = useState<{ lat: number; lon: number }[][]>()
  const [kind, setKind] = useState<"strip" | "area">("strip")
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string>()

  // The day tracks loaded from GPX files, read once from this phone, and
  // again only if the trip's days change. If they can't be read, the strip
  // follows the lines between stops, and the screen says so.
  const days = tripDays(plan).join(",")
  const [tracksFailed, setTracksFailed] = useState(false)
  useEffect(() => {
    let live = true
    const list = days ? days.split(",") : []
    Promise.all(list.map((day) => readTrack(device.slot, `${tripId}/${day}`))).then(
      (ts) => {
        if (!live) return
        setTracksFailed(false)
        setTracks(ts.filter((t) => !!t).map((t) => t!.points))
      },
      () => {
        if (!live) return
        setTracksFailed(true)
        setTracks([])
      },
    )
    return () => {
      live = false
    }
  }, [device.slot, tripId, days])

  const plans = useMemo(
    () => (tracks && points.length > 0 ? { strip: planArea("strip", points, tracks, legs), area: planArea("area", points, tracks, legs) } : undefined),
    [tracks, points, legs],
  )

  // Saved in full but never checked (an older version, or the app closed in
  // between): the download manager checks it. Asking twice changes nothing.
  const unchecked = !!area?.complete && !area.tiles?.checkedAt && !area.tiles?.bad
  useEffect(() => {
    if (unchecked) void mapJobs(device).ensureChecked(tripId, plan.name)
  }, [unchecked, device, tripId, plan.name])

  if (!areas || !tracks) return null

  const run = async (go: () => Promise<void>) => {
    setError(undefined)
    try {
      await go()
    } catch (e) {
      setError(e instanceof AreaTooBig ? "That’s too big for one map. Choose the strip, or save areas from Offline maps." : words(e))
    }
  }
  const errorLine = error && (
    <p className={ALERT} role="alert">
      {error}
    </p>
  )
  const overview = <Overview places={points.map((p) => ({ lat: p.lat, lon: p.lon, label: p.label }))} stops={[]} label={`World map with the places in ${plan.name}`} locate={false} />

  // ---------------------------------------------------------------- 51: ready
  if (area?.complete && area.tiles?.checkedAt) {
    const end = plan.dates?.end
    return (
      <motion.section aria-label="Map is ready" className="flex flex-col" {...appear}>
        {overview}
        <Headline text="Map|is ready" />
        <Squares done={1} total={1} label="Map saved" />
        <p className={DOWNLOAD_TEXT}>Every part read back from this {deviceWord()} and matched what arrived, {when(area.tiles.checkedAt)}.</p>
        <dl className={`${FACTS} savemap-facts`}>
          <div>
            <dt>Covers</dt>
            <dd>{area.about}</dd>
          </div>
          <div>
            <dt>Map from</dt>
            <dd>
              {area.source}, {new Date(area.builtAt).toLocaleDateString(undefined, { day: "numeric", month: "long" })}
            </dd>
          </div>
          <div>
            <dt>Uses</dt>
            <dd>{MB(area.bytes)}</dd>
          </div>
        </dl>
        {end && (
          <div className="switch-block savemap-remind">
            <label className="toggle-row">
              <span>
                <span className={ROW_NAME}>Remind me to remove it</span>
                <span className={ROW_SUB}>After the trip, in Offline maps, to free up space</span>
              </span>
              <input type="checkbox" role="switch" checked={area.removeAfter === end} onChange={(e) => void setRemoveAfter(device, id, e.target.checked ? end : undefined)} />
              <Switch on={area.removeAfter === end} />
            </label>
          </div>
        )}
        <div className="mt-7 grid gap-2">
          <a className={BUTTON} href={tripHref(tripId)}>
            Back to the trip
          </a>
        </div>
      </motion.section>
    )
  }

  // ---------------------------------------------------------------- 52: damaged
  const fixing = !!job && (job.state === "queued" || isActive(job.state))
  if (area?.complete && area.tiles?.bad && !fixing) {
    const n = area.tiles.bad
    const total = area.tiles.total
    return (
      <motion.section aria-label="Damaged parts" className="flex flex-col" {...appear}>
        <Headline text={n === 1 ? "One part\nis damaged" : `${n} parts\nare damaged`} />
        <p className={DOWNLOAD_TEXT}>
          The rest of the map is fine. {n === 1 ? "This one didn’t" : "These didn’t"} survive the download, or changed on this {deviceWord()} since.
        </p>
        <Squares done={total - n} total={total} label="Parts that are fine" />
        <p className={`${DOWNLOAD_TEXT} text-red`}>Don’t set off yet. The map has {n === 1 ? "a hole" : "holes"} where {n === 1 ? "that part is" : "those parts are"}.</p>
        {errorLine}
        <div className="mt-7 grid gap-2">
          <button type="button" className={BUTTON} onClick={() => void run(() => mapJobs(device).fixDamaged(id))}>
            Fetch {n === 1 ? "that one" : `those ${n}`} again
          </button>
          <a className={BUTTON_SECONDARY} href={tripHref(tripId)}>
            Finish later
          </a>
        </div>
      </motion.section>
    )
  }

  // ---------------------------------------------------------------- 50: checking
  if (area?.complete) {
    const checking = job?.state === "checking"
    const total = area.tiles?.total ?? 0
    const done = checking ? (job.progress?.done ?? 0) : 0
    const waiting = job && !checking && !isEnded(job.state) && job.state !== "queued" && job.state !== "preparing"
    return (
      <motion.section aria-label="Checking the map" className="flex flex-col" {...appear}>
        <Headline text="Checking|the map" />
        <p className={DOWNLOAD_TEXT}>Everything arrived. Now every part is read back from this {deviceWord()} and compared with what arrived.</p>
        <Squares done={done} total={total || 1} label="Parts checked" running={checking} />
        <ul className="check-lines savemap-checks">
          <li>
            <span>
              <span className={ROW_NAME}>All {total} parts arrived</span>
              <span className={ROW_SUB}>{MB(area.bytes)}</span>
            </span>
            <Tick on />
          </li>
          <li>
            <span>
              <span className={ROW_NAME}>No part is damaged</span>
              <span className={ROW_SUB}>
                {done} of {total} compared with the original
              </span>
            </span>
            <Tick on={false} />
          </li>
        </ul>
        {waiting ? <p className={DOWNLOAD_TEXT}>{lineWords(job)}</p> : <p className={DOWNLOAD_TEXT}>Keep {APP_NAME} open. If you close it, this check starts again next time.</p>}
        {job?.state === "failed" && job.words && <p className={`${DOWNLOAD_TEXT} text-red`}>{job.words}</p>}
        {errorLine}
        {job && (lineAction(job) === "carryOn" || job.state === "failed") && (
          <div className="mt-7 grid gap-2">
            <button type="button" className={BUTTON} onClick={() => void run(() => mapJobs(device).carryOn(id).then(() => undefined))}>
              {job.state === "failed" ? "Try again now" : "Carry on"}
            </button>
          </div>
        )}
      </motion.section>
    )
  }

  // ---------------------------------------------------------------- 34 and 49: saving
  if (area && !area.complete) {
    const state = job?.state
    const running = state === "running" || state === "preparing"
    const failed = state === "failed"
    const full = state === "full"
    // Waiting its turn, or for something to pass: it carries on by itself.
    const waiting = !!job && !running && !failed && !full && state !== "paused" && lineAction(job) !== "carryOn"
    const done = job?.progress?.done ?? area.tiles?.done ?? 0
    const total = job?.progress?.total ?? area.tiles?.total ?? 0
    const stored = job?.progress?.stored ?? area.stored
    const canPause = !!job && !isEnded(job.state) && state !== "paused" && lineAction(job) !== "carryOn"
    return (
      <motion.section aria-label="Saving the map" className="flex flex-col" {...appear}>
        <Headline text={full ? `This ${deviceWord()}|is full` : failed ? "Connection|lost" : running ? `${done} of|${total} parts` : "Map not|finished"} />
        <p className={DOWNLOAD_NAME}>{plan.name}</p>
        <p className={DOWNLOAD_ABOUT}>
          {stored > 0 ? `${MB(stored)} so far.` : "Nothing saved yet."} {running ? area.about : "Nothing you have is lost."}
        </p>
        <Squares done={done} total={total} label="Map saved so far" running={running} />
        <p className={`${DOWNLOAD_TEXT}${running || waiting ? "" : " text-red"}`}>
          {running
            ? `Keep the app open. Downloads stop when your ${deviceWord()} locks.`
            : job && waiting
              ? lineWords(job)
              : "This map isn’t ready to use yet. Don’t leave without finishing it."}
        </p>
        {failed && job?.words && <p className={DOWNLOAD_TEXT}>{job.words}</p>}
        {!running && (
          <ul className="check-lines savemap-checks">
            <li>
              <span>
                <span className={ROW_NAME}>Never from zero</span>
                <span className={ROW_SUB}>Only the {total - done} missing parts are fetched.</span>
              </span>
            </li>
            <li>
              <span>
                <span className={ROW_NAME}>With {APP_NAME} closed or locked</span>
                <span className={ROW_SUB}>It waits, and carries on when you open {APP_NAME} again.</span>
              </span>
            </li>
          </ul>
        )}
        {running && <SaveFacts from={`OpenStreetMap, ${new Date(area.builtAt).toLocaleDateString(undefined, { day: "numeric", month: "long" })}`} />}
        {errorLine}
        <div className="mt-7 grid gap-2">
          {canPause ? (
            <button type="button" className={BUTTON} onClick={() => void mapJobs(device).pause(id)}>
              Pause
            </button>
          ) : (
            <button type="button" className={BUTTON} onClick={() => void run(() => mapJobs(device).carryOn(id).then(() => undefined))}>
              {failed ? "Try again now" : "Carry on"}
            </button>
          )}
          <a className={BUTTON_SECONDARY} href={tripHref(tripId)}>
            Finish later
          </a>
        </div>
      </motion.section>
    )
  }

  // ---------------------------------------------------------------- 47 and 48: choose
  if (allPlaces.length === 0) {
    return (
      <motion.section aria-label="Choose an area" className="flex flex-col" {...appear}>
        <Headline text="Choose|an area" />
        <p className={DOWNLOAD_TEXT}>Pick a place from the suggestions for Where, or add a Place to a day, and the trip can have an offline map.</p>
      </motion.section>
    )
  }
  // Nothing to save while every place is unticked.
  const picked: AreaPlan | undefined = plans?.[kind]
  const tooBig = !!picked && picked.tiles.length > MAX_TILES
  const start = () => (picked ? run(() => mapJobs(device).enqueueTripMap(tripId, plan.name, picked)) : Promise.resolve())

  if (asking && picked) {
    return (
      <motion.section aria-label="Before a big download" className="flex flex-col" {...appear}>
        <Headline text="Are you|on Wi-Fi?" />
        <p className={DOWNLOAD_TEXT}>This map is about {MB(picked.estimate)}. That’s a lot on mobile data, and it can cost extra abroad.</p>
        <div className={`${NOTICE} download-why`}>
          <p className={ROW_NAME}>Why we ask</p>
          <p>Some phones, iPhones included, don’t tell web apps which connection they’re using. Look for the Wi-Fi sign at the top of your screen.</p>
        </div>
        <p className={DOWNLOAD_HEADING}>Before you start</p>
        <ol className={`${NUMBERED} download-steps`} aria-label="Before you start">
          {BEFORE.map(([title, detail], i) => (
            <li key={title}>
              <span className={NUMBER} aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <span className={NUMBERED_TITLE}>{title}</span>
                {detail && <span className={NUMBERED_DETAIL}>{detail}</span>}
              </span>
            </li>
          ))}
        </ol>
        {errorLine}
        <div className="mt-7 grid gap-2">
          <button type="button" className={BUTTON} onClick={() => void start()}>
            Yes, download now
          </button>
          <button type="button" className={BUTTON_SECONDARY} onClick={() => setAsking(false)}>
            Not now
          </button>
        </div>
      </motion.section>
    )
  }

  return (
    <motion.section aria-label="Choose an area" className="flex flex-col" {...appear}>
      {overview}
      <Headline text="Choose|an area" />
      <p className={DOWNLOAD_TEXT}>{plan.name}. The map works offline only inside what you save.</p>
      {tracksFailed && <p className={`${DOWNLOAD_TEXT} text-red`}>The day tracks on this {deviceWord()} couldn’t be read, so the strip follows the straight lines between stops.</p>}
      <div role="radiogroup" aria-label="How much map">
        {(["strip", "area"] as const).map((k) => (
          // A real radio button inside each card: one tab stop, arrow keys move between them.
          <label key={k} className="choice savemap-choice">
            <input type="radio" className="choice-input" name="how-much-map" value={k} checked={kind === k} onChange={() => setKind(k)} />
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
              <circle className="choice-ring" cx="12" cy="12" r="10" />
              <circle className="choice-dot" cx="12" cy="12" r="5.5" />
            </svg>
            <span>
              <span className="choice-name">{k === "strip" ? (tracks.length > 0 ? "Along the trail" : "Along the route") : "The whole area"}</span>
              <span className="choice-sub">{k === "strip" ? (tracks.length > 0 ? "A strip either side of your tracks" : "A strip either side of the line between stops") : "Room for a detour"}</span>
            </span>
            <span className={`${FIGURE} text-19 whitespace-nowrap`}>{!plans ? "" : plans[k].tiles.length > MAX_TILES ? "Too big" : `about ${MB(plans[k].estimate)}`}</span>
          </label>
        ))}
      </div>
      <PlacesOnMap
        places={allPlaces}
        keys={keys}
        // Back to the usual choice, the change is forgotten.
        set={(p, on) =>
          setChanged((c) => {
            const next = { ...c }
            if (on === !p.journey) delete next[p.key]
            else next[p.key] = on
            return next
          })
        }
      />
      <p className={DOWNLOAD_HEADING}>In both</p>
      <dl className={`${FACTS} savemap-facts`}>
        <div>
          <dt>Included</dt>
          <dd>Roads, paths, water and places, from OpenStreetMap</dd>
        </div>
        <div>
          <dt>Sizes</dt>
          <dd>Estimates until saved</dd>
        </div>
      </dl>
      <SaveFacts remaining={picked?.estimate ?? 0} from="OpenStreetMap" />
      {errorLine}
      <div className="mt-7 grid gap-2">
        <button type="button" className={BUTTON} disabled={!picked || tooBig} onClick={() => (picked && picked.estimate > BIG ? setAsking(true) : void start())}>
          {!picked ? "Tick a place to save its map" : tooBig ? "Too big for one map" : `Download about ${MB(picked.estimate)}`}
        </button>
      </div>
    </motion.section>
  )
}

/**
 * Which places the map covers (D47), closed until someone wants to change
 * it. Every place starts ticked except travel: a train or a flight is at a
 * station or an airport on the way, often at home, not where the trip goes.
 * The sizes above follow each tick at once.
 */
function PlacesOnMap({ places, keys, set }: { places: MapPlace[]; keys: ReadonlySet<string>; set: (p: MapPlace, on: boolean) => void }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const on = places.filter((p) => keys.has(p.key)).length
  const travelLeftOut = places.some((p) => p.journey && !keys.has(p.key))
  return (
    <div className="mt-4 border-y border-line-soft">
      <button
        type="button"
        className="w-full min-h-touch flex items-center justify-between gap-3 py-3 px-0 border-0 bg-transparent text-left text-ink cursor-pointer"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span>
          <span className="block pt-nudge text-17">Places on the map</span>
          <span className="block text-14 leading-[1.35] text-muted">
            {on} of {places.length} {places.length === 1 ? "place" : "places"}
            {travelLeftOut ? ". Trains, flights and other travel are left out." : ""}
          </span>
        </span>
        <span className="flex-none pt-nudge text-15 underline underline-offset-4">{open ? "Done" : "Change"}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="places" id={id} role="group" aria-label="Places on the map" className="overflow-hidden" {...expand}>
            {places.map((p) => (
              <button key={p.key} type="button" role="checkbox" aria-checked={keys.has(p.key)} className={TICK_ROW_SHORT} onClick={() => set(p, !keys.has(p.key))}>
                <span>
                  <span className={TICK_ROW_NAME}>{p.label}</span>
                  <span className={TICK_ROW_SUB}>{placeWords(p)}</span>
                </span>
                <TickBox on={keys.has(p.key)} />
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** "Travel, Wed 23 Dec, Zell am See station", or "Fri 25 Dec, Schmittenhöhe". */
function placeWords(p: MapPlace): string {
  const when = p.key === WHERE_KEY ? "Where the trip is" : p.day ? formatDay(p.day) : "Not on a day"
  const at = p.label === p.name ? "" : `, ${p.name}`
  return p.journey ? `Travel, ${when}${at}` : `${when}${at}`
}

const BEFORE: [string, string?][] = [
  ["Plug in, or have plenty of battery"],
  [`Keep ${APP_NAME} open until it’s done`, `Downloads stop when your ${deviceWord()} locks.`],
  ["Do it at home, not at the trailhead"],
]

function when(iso: string): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  return d.toDateString() === new Date().toDateString() ? `today at ${time}` : `on ${d.toLocaleDateString(undefined, { day: "numeric", month: "long" })}`
}

function Tick({ on }: { on: boolean }) {
  return (
    <svg className="check-icon" role="img" aria-label={on ? "Done" : "Checking"} width="26" height="26" viewBox="0 0 26 26">
      {on ? (
        <>
          <rect x="2" y="2" width="22" height="22" rx="3" style={{ fill: "var(--day-picked)" }} />
          <path d="M7.5 13.5l3.5 3.5 7-8" fill="none" style={{ stroke: "var(--on-day-picked)" }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <rect x="2.5" y="2.5" width="21" height="21" rx="3" fill="none" style={{ stroke: "var(--ink)" }} strokeDasharray="3 3" />
      )}
    </svg>
  )
}
