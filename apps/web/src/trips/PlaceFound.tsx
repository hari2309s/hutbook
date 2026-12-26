import { addPlanItem, itemsOn, moveToSlot, setVote, type PlanDoc, type PlanItem } from "@hutbook/core"
import { ALERT, BUTTON, ERROR_TEXT, OUTLINE_BUTTON_WIDE } from "../ui/classes.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useState } from "react"
import { Headline } from "../Headline.js"
import { deviceWord } from "../deviceWord.js"
import { useLyingDown } from "../lyingDown.js"
import { Overview } from "../maps/Overview.js"
import { TabletMap } from "../maps/TabletMap.js"
import { appear, press, settle, stagger } from "../motion.js"
import { ideasHref, navigate, tripHref } from "../nav.js"
import { pickedPlace, searchAgain, takeSearchAgain, type PickedPlace } from "../places/picked.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan, type TripHandle } from "../sync/trips.js"
import { durationWords, indexForTime, localOf, minutesOf, suggestTime, timeOptions, windowAt, type FreeWindow } from "./dayTimes.js"
import { planClock } from "./format.js"

// Screen 59: a place picked with \place, before it goes in the day. What it
// is, where the day has room for it, and whether the saved map has it.
// Opening hours only when a source gives them: none of ours does yet, so
// that row isn't shown (rule 2).

export function PlaceFound({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  const [picked] = useState(() => pickedPlace(tripId, day))
  // Back, by the button or the browser, opens the search again (58).
  useEffect(() => {
    if (picked) searchAgain(tripId, day, picked.time, picked.query)
  }, [picked, tripId, day])
  if (opening.state === "opening") return <Headline text={picked?.place.name ?? "Place|found"} />
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!picked) {
    return (
      <section aria-label="Place found">
        <Headline text="No place|picked" />
        <p className="mt-3 text-17 leading-[1.4]">Go back to the day and look the place up again.</p>
        <a className={`${BUTTON} wide mt-6`} href={tripHref(tripId, day)}>
          Back to the day
        </a>
      </section>
    )
  }
  return <Found device={device} tripId={tripId} day={day} handle={opening.value} picked={picked} />
}

function Found({ device, tripId, day, handle, picked }: { device: Device; tripId: string; day: string; handle: TripHandle; picked: PickedPlace }) {
  const plan = useDoc<PlanDoc>(handle)
  const wide = useLyingDown()
  const p = picked.place
  const [onMap, setOnMap] = useState<boolean | undefined>(p.from === "Offline map" ? true : undefined)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (p.from === "Offline map") return
    let stale = false
    void import("../places/mapSearch.js")
      .then((m) => m.onSavedMap(device, p.lat, p.lon))
      .then(
        (yes) => !stale && setOnMap(yes),
        () => !stale && setOnMap(false),
      )
    return () => void (stale = true)
  }, [device, p.from, p.lat, p.lon])

  const items = plan ? itemsOn(plan, day) : []
  // The line's own time first, then the day's free times; with neither, an hour after the last plan.
  const found = uniqueTimes([picked.time, ...timeOptions(items, 2).map((o) => o.local)]).slice(0, 2)
  const options = found.length > 0 ? found : [suggestTime(items)]
  const [chosen, setChosen] = useState(picked.time)
  const time = options.includes(chosen) ? chosen : options[0]!
  if (!plan) return null

  const me = device.identity.deviceId
  const tz = items.find((i) => i.time)?.time?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const place = { name: p.name, lat: p.lat, lon: p.lon, source: p.source }
  const window = windowAt(items, time)
  const stops = items.filter((i) => i.place)

  const add = async (asIdea: boolean) => {
    setBusy(true)
    setError("")
    const id = crypto.randomUUID()
    try {
      await changePlan(handle, (d) => {
        if (asIdea) {
          addPlanItem({ id, kind: "place", text: p.name, day: null, by: me, at: new Date().toISOString(), place })(d)
          setVote(id, me, 1)(d)
          return
        }
        const index = indexForTime(itemsOn(d, day), time)
        addPlanItem({ id, kind: "place", text: p.name, day, by: me, at: new Date().toISOString(), time: { local: time, tz }, place })(d)
        moveToSlot(id, day, index)(d)
      })
      // Done with the search: the day opens as it is.
      takeSearchAgain(tripId, day)
      navigate(asIdea ? ideasHref(tripId) : tripHref(tripId, day))
    } catch {
      setBusy(false)
      setError(`This ${deviceWord()} couldn’t store that. It wasn’t added.`)
    }
  }

  const mapPlaces = [{ lat: p.lat, lon: p.lon, label: p.name }, ...stops.map((i) => ({ lat: i.place!.lat, lon: i.place!.lon, label: (i.text || i.place!.name).split(",")[0]! }))]
  const rows: [string, string][] = [
    ["Your day", dayWords(items, time, window)],
    ["Offline", onMap === undefined ? "Looking at your saved maps…" : onMap ? "Already on your saved map" : "Not on a saved map yet"],
  ]

  return (
    <section aria-label={p.name} className="place-found">
      {wide ? <TabletMap places={mapPlaces} label={`Map of ${p.name}`} /> : <Overview places={mapPlaces} label={`Map of ${p.name}`} locate={false} />}
      <Headline text={p.name} scroll />
      {p.detail && <p className="mt-3 text-17 leading-[1.4]">{p.detail}.</p>}

      <dl className="m-0 mt-5 border-b border-line-soft">
        {rows.map(([label, value], i) => (
          <motion.div key={label} className="grid grid-cols-[104px_minmax(0,1fr)] gap-3 border-t border-line-soft pb-[7px] pt-3" {...stagger(i)}>
            <dt className="text-15 text-muted">{label}</dt>
            <dd className="m-0 text-16 leading-[1.35]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={value} className="block" {...appear}>
                  {value}
                </motion.span>
              </AnimatePresence>
            </dd>
          </motion.div>
        ))}
      </dl>

      <h2 className="mb-0 mt-6 text-19 font-normal">When do you want to go?</h2>
      <div className="mt-3 grid grid-cols-2 gap-[10px]" role="group" aria-label="Time">
        {options.map((t) => (
          <motion.button
            key={t}
            type="button"
            className="relative isolate min-h-12 cursor-pointer rounded border border-line bg-light pt-nudge text-17 aria-pressed:border-action aria-pressed:text-on-action motion-safe:transition-colors"
            aria-pressed={t === time}
            onClick={() => setChosen(t)}
            {...press}
          >
            {t === time && <motion.span className="absolute -inset-px -z-1 rounded bg-action" layoutId="place-time" transition={settle} />}
            <span className="relative">{planClock(t)}</span>
          </motion.button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={time} className="mt-3 text-15 leading-[1.35] text-muted" role="status" {...appear}>
          {spareWords(items, time, window)}
        </motion.p>
      </AnimatePresence>

      <motion.button type="button" className={`${BUTTON} wide mt-8`} disabled={busy} onClick={() => void add(false)} {...press}>
        Add at {planClock(time)}
      </motion.button>
      <motion.button type="button" className={`${OUTLINE_BUTTON_WIDE} mt-[10px]`} disabled={busy} onClick={() => void add(true)} {...press}>
        Keep it as an idea instead
      </motion.button>
      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}
      <p className="mt-5 text-14 leading-[1.35] text-muted">
        {p.from === "Online" ? "Found online. " : "Found on this phone. "}Place: {p.source === "GeoNames" ? "GeoNames" : "OpenStreetMap"}.
      </p>
    </section>
  )
}

function uniqueTimes(times: string[]): string[] {
  return [...new Set(times.filter((t) => minutesOf(t) !== undefined))].sort((a, b) => minutesOf(a)! - minutesOf(b)!)
}

const name = (item: PlanItem) => item.text || "the next plan"

/** "Free from 13:30 until 16:00, then Swim", or what is planned at that time. */
function dayWords(items: PlanItem[], time: string, w: FreeWindow | undefined): string {
  if (!w) {
    const clash = items.find((i) => i.time?.local === time)
    return clash ? `${name(clash)} is planned at ${planClock(time)}` : `Something else is planned around ${planClock(time)}`
  }
  const from = w.from <= 7 * 60 ? "" : `from ${planClock(localOf(w.from))} `
  if (!w.next) return items.some((i) => i.time) ? `Free ${from}for the rest of the day` : "Nothing planned yet"
  return `Free ${from}until ${planClock(w.next.time!.local)}, then ${name(w.next)}`
}

/** "Before Swim, with two hours to spare." */
function spareWords(items: PlanItem[], time: string, w: FreeWindow | undefined): string {
  if (!w) return "That’s when something else is planned. Both stay in the day."
  if (!w.next) return items.some((i) => i.time) ? "After everything else planned that day." : "The first thing in the day."
  return `Before ${name(w.next)}, with ${durationWords(w.until - minutesOf(time)!)} to spare.`
}
