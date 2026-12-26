import {
  addPlanItem,
  archivedPlanItems,
  itemFiles,
  itemOptions,
  itemsOn,
  moveToSlot,
  placedStops,
  setDayTitle,
  setItemArchived,
  setPick,
  tripDays,
  type ItemKind,
  type Place,
  type PlanDoc,
  type PlanItem,
} from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear, expand, press } from "../motion.js"
import type { Device } from "../sync/device.js"
import { keep, saveLine, useSaveState } from "../sync/saving.js"
import { changePlan, noteMyName, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, formatMidDay, KIND_WORDS, planClock, savedWhen, whoAdded } from "./format.js"
import { PlanTime } from "./PlanTime.js"
import { Overview } from "../maps/Overview.js"
import { addHref, costHref, hutHref, navigate, placeHref, stopHref, ticketHref, weatherHref } from "../nav.js"
import { nameOf } from "./money.js"
import { Headline } from "../Headline.js"
import { ALERT, ARCHIVED, BUTTON, BUTTON_ROW, EMPTY, ERROR_TEXT, FIELD, FIELD_LABEL, FIGURE, INLINE_FORM, INPUT, NOTICE, OUTLINE_BUTTON, OUTLINE_BUTTON_WIDE, PLAIN_LIST, SAVING, TEXT_BUTTON_LINK } from "../ui/classes.js"
import { TripTabletMap } from "../maps/TabletMap.js"
import { deviceWord } from "../deviceWord.js"
import { useLyingDown } from "../lyingDown.js"
import { ADD_LINE } from "../BottomNav.js"
import { useNetwork } from "../platform/network.js"
import { DayLine, type Line } from "./DayLine.js"
import { readLine } from "./commands.js"
import { indexForTime, suggestTime } from "./dayTimes.js"
import type { FoundPlace } from "../places/findPlace.js"
import { keepPicked, takeSearchAgain } from "../places/picked.js"
import { addTicket, FileTooBig } from "../sync/tickets.js"
import { useWeatherChoice } from "../weather/forecast.js"
import { lineWords, othersSee, riskiest, stillPlanned, swapStops, swapSuggestion, useDayWeather, useIndoor } from "../weather/dayWeather.js"

// Design 13: one day's plan, in order. Times are what people planned, never
// a live timetable. "Add a line" types a new line where it goes, with "\"
// commands (screens 57 and 58). With the weather shown (61), each line has
// its forecast, and the one most likely to get wet is highlighted.

const NO_ITEMS: PlanItem[] = []

type Row = { item: PlanItem; line?: undefined } | { line: Line; item?: undefined }

/** The day's items with the new line at its place among them. */
function withLine(items: PlanItem[], line: Line | null, at: number): Row[] {
  const rows: Row[] = items.map((item) => ({ item }))
  if (line) rows.splice(Math.max(0, Math.min(at, rows.length)), 0, { line })
  return rows
}

/** "a museum", "an aquarium". */
function article(words: string): string {
  return /^[aeiou]/i.test(words) ? "an" : "a"
}

export function DayView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  return <DayBody device={device} tripId={tripId} handle={opening.value} day={day === "none" ? null : day} />
}

function DayBody({ device, tripId, handle, day }: { device: Device; tripId: string; handle: TripHandle; day: string | null }) {
  const plan = useDoc<PlanDoc>(handle)
  useEffect(() => noteMyName(device, handle), [device, handle])
  const saving = useSaveState()
  const [error, setError] = useState("")
  const wide = useLyingDown()
  const network = useNetwork()
  const online = network.state === "online"
  // The new line being typed (screen 57), and the place highlighted in its results (58).
  const [line, setLine] = useState<Line | null>(null)
  const [activeHit, setActiveHit] = useState<FoundPlace>()
  const ticketInput = useRef<HTMLInputElement>(null)
  const ticketFor = useRef<{ time: string; text: string } | null>(null)
  const weather = useDayWeather(device, tripId, day ?? "none", plan ?? undefined, { auto: day !== null })
  const choice = useWeatherChoice(device.slot, tripId, day ?? "none")
  const showWeather = day !== null && choice.choice === "show" && !!weather.forecast && !!plan
  const shown = showWeather ? stillPlanned(weather.forecast, plan!, day!) : undefined
  const indoor = useIndoor(device, showWeather && plan ? itemsOn(plan, day) : NO_ITEMS)

  // Back from Place found (59): the search opens again where it was.
  useEffect(() => {
    if (!day) return
    const again = takeSearchAgain(tripId, day)
    if (again) setLine({ time: again.time, text: `\\place ${again.query}` })
  }, [tripId, day])

  // "+" in the menu (or Add beside it on a tablet) opens a new line.
  const openRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    const open = () => openRef.current()
    addEventListener(ADD_LINE, open)
    return () => removeEventListener(ADD_LINE, open)
  }, [])

  if (!plan) return null

  const items = itemsOn(plan, day)
  const stops = day ? placedStops(plan, day) : []
  const archived = archivedPlanItems(plan).filter((i) => i.slot.day === day)
  const me = device.identity.deviceId
  const change = (fn: (d: PlanDoc) => void) => {
    setError("")
    void keep(changePlan(handle, fn), setError)
  }
  const outside = day !== null && !tripDays(plan).includes(day)
  const tz = items.find((i) => i.time)?.time?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone

  const read = line ? readLine(line.text) : undefined
  const placing = read?.kind === "command" && read.name === "place"
  // On a phone, looking a place up takes the screen (58); a tablet keeps the day beside it (64).
  const finding = placing && !wide
  const lineAt = line ? indexForTime(items, line.time) : -1

  const byItem = new Map((shown?.stops ?? []).map((s) => [s.itemId, s]))
  const risk = riskiest(shown)
  const swap = day ? swapSuggestion(plan, day, shown, indoor) : undefined

  // Where the day is, for "7 km from Trieste": the last placed stop before the line, else the first, else the trip's place.
  const before = items.slice(0, Math.max(0, lineAt)).reverse().find((i) => i.place)?.place
  const nearPlace = before ?? stops[0]?.place ?? plan.where
  const near = nearPlace ? { lat: nearPlace.lat, lon: nearPlace.lon, name: nearPlace.name.split(",")[0]! } : undefined

  const addAt = async (text: string, time: string, extra: { kind?: ItemKind; place?: Place } = {}) => {
    const id = crypto.randomUUID()
    await changePlan(handle, (d) => {
      // A line with no time goes at the end of the day.
      const index = time ? indexForTime(itemsOn(d, day), time) : itemsOn(d, day).length
      addPlanItem({ id, kind: extra.kind ?? "note", text, day, by: me, at: new Date().toISOString(), ...(time ? { time: { local: time, tz } } : {}), ...(extra.place ? { place: extra.place } : {}) })(d)
      moveToSlot(id, day, index)(d)
    })
    return id
  }

  const openLine = () => {
    setActiveHit(undefined)
    // Already open: back to it, as it was.
    setLine((l) => l ?? { time: suggestTime(items), text: "" })
  }
  openRef.current = openLine

  const onCommand = (name: "weather" | "ticket" | "cost", rest: string) => {
    if (name === "weather" && day) {
      setLine(null)
      navigate(weatherHref(tripId, day))
    } else if (name === "cost") {
      setLine(null)
      navigate(costHref(tripId))
    } else if (name === "ticket" && line) {
      // Choosing the file is the next step: the line becomes the ticket's stop once there is one.
      ticketFor.current = { time: line.time, text: rest }
      ticketInput.current?.click()
    }
  }

  const onTicketFile = async (file: File | undefined) => {
    const want = ticketFor.current
    ticketFor.current = null
    if (!file || !want) return
    setError("")
    try {
      const id = await addAt(want.text || file.name.replace(/\.[a-z0-9]+$/i, "") || "Ticket", want.time)
      await addTicket(device, handle, id, file)
      setLine(null)
      navigate(ticketHref(tripId, id))
    } catch (e) {
      setError(e instanceof FileTooBig ? "That file is over 20 MB. Try a smaller one." : `This ${deviceWord()} couldn’t store that ticket.`)
    }
  }

  const mapPlaces = finding || (placing && activeHit)
    ? [
        ...(activeHit ? [{ lat: activeHit.lat, lon: activeHit.lon, label: activeHit.name }] : []),
        ...stops.map((i) => ({ lat: i.place!.lat, lon: i.place!.lon, label: (i.text || i.place!.name).split(",")[0]! })),
      ]
    : stops.map((i) => ({ lat: i.place!.lat, lon: i.place!.lon, label: (i.text || i.place!.name).split(",")[0]! }))

  return (
    <section aria-label={day ? formatDay(day) : "Not on a day yet"} className="day-view">
      {/* Design 03: the day's places on the world map, joined by straight lines in their order (rule 3). */}
      {day && mapPlaces.length > 0 && (
        <Overview
          places={mapPlaces}
          stops={finding ? [] : stops.map((i) => [i.place!.lon, i.place!.lat] as [number, number])}
          label={finding ? "Map of the places found" : `Map of the places on ${formatDay(day)}`}
        />
      )}
      {!(day && mapPlaces.length > 0) && <TripTabletMap plan={plan} />}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={finding ? "find" : "day"} {...appear}>
          <Headline text={finding ? "Find|a place" : day ? formatMidDay(day).replace(" ", ", ") : "Not on a day yet"} />
        </motion.div>
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {!finding && (
          <motion.div key="top" {...expand}>
            {day && <DayTitle title={plan.dayTitles[day] ?? ""} onSave={(t) => change(setDayTitle(day, t))} />}
            {outside && (
              <p className={NOTICE} role="note">
                This day is no longer part of the trip. Everything on it is kept. Move it to another day.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {items.length === 0 && !line ? (
        <p className={EMPTY}>Nothing planned for this day yet.</p>
      ) : (
        <motion.ul className={`mt-[14px] mb-0 p-0 list-none ${finding ? "" : "border-b border-line-soft"}`} layout aria-label="Planned">
          <AnimatePresence initial={false}>
            {withLine(items, line, lineAt).map((row) => {
                if ("line" in row && row.line) {
                  return (
                    <motion.li key="new-line" layout className={finding ? "" : "border-t border-line-soft"}>
                      <DayLine
                        line={row.line}
                        onChange={setLine}
                        onSave={async (l) => {
                          await addAt(l.text, l.time, { kind: l.kind ?? "note" })
                          setLine(null)
                        }}
                        onClose={() => {
                          setLine(null)
                          setActiveHit(undefined)
                        }}
                        onCommand={onCommand}
                        onPick={(p, query) => {
                          if (!day) return
                          keepPicked({ tripId, day, time: row.line!.time, query, place: p })
                          setLine(null)
                          navigate(placeHref(tripId, day))
                        }}
                        onActive={setActiveHit}
                        near={near}
                        online={online}
                        device={device}
                        commands={day ? ["place", "weather", "ticket", "cost"] : ["ticket", "cost"]}
                        wide={wide}
                      />
                    </motion.li>
                  )
                }
                const item = row.item!
                if (finding) return null
                const w = byItem.get(item.id)
                const risky = !!w && w.itemId === risk?.itemId
                const weatherLine = w ? `${lineWords(w)}${indoor.has(item.id) ? ". Indoors" : ""}` : ""
                return (
              <motion.li key={item.id} layout {...appear} className="border-t border-line-soft">
                {/* Design 03: planned time on the left, each item in a box, who on the right. Design 61: the row most likely to get wet is highlighted. */}
                <div className={`grid grid-cols-[70px_minmax(0,1fr)] items-center gap-0 min-h-[68px] py-1 rounded motion-safe:transition-[background-color,margin,padding] motion-safe:duration-300 ${risky ? "-mx-2 px-2 bg-highlight" : ""}`}>
                  <span className={`${FIGURE} self-start pt-[21px] text-26`}>{item.time && <PlanTime local={item.time.local} />}</span>
                  {/* A ticket sits in a highlighted box, a little wider (design 13). */}
                  <span className={`flex items-center justify-between gap-3 pt-nudge rounded ${itemFiles(item).length > 0 && !risky ? "min-h-[80px] my-2 px-4 bg-highlight" : "min-h-[68px] ml-4"}`}>
                    <span className="block flex-1 min-w-0">
                      <span className="block text-19 font-normal leading-page wrap-anywhere">{item.text || "(no words)"}</span>
                      {/* Design 61: with the weather shown, it takes the line under the name on a phone. A tablet has it on the right (64). */}
                      <AnimatePresence initial={false} mode="popLayout">
                        {weatherLine ? (
                          <motion.span key="weather" className="block text-15 tablet:hidden" {...appear}>
                            {weatherLine}
                          </motion.span>
                        ) : null}
                      </AnimatePresence>
                      <span className={`block text-muted text-15 ${weatherLine ? "hidden tablet:block" : ""}`}>{[item.kind !== "note" ? KIND_WORDS[item.kind] : "", whoAdded(plan, item, me)].filter(Boolean).join(", ")}</span>
                    </span>
                    {weatherLine && <span className="hidden flex-none text-16 tablet:block">{weatherLine}</span>}
                    {itemFiles(item).length > 0 ? (
                      <a className="inline-flex items-center justify-center flex-none min-w-touch min-h-touch pt-nudge text-15 font-normal underline-offset-[3px]" href={ticketHref(tripId, item.id)}>
                        Ticket
                      </a>
                    ) : item.kind === "stay" && (plan.kinds.remote || Object.keys(plan.huts?.[item.id] ?? {}).length > 0) ? (
                      <a className="inline-flex items-center justify-center flex-none min-w-touch min-h-touch pt-nudge text-15 font-normal underline-offset-[3px]" href={hutHref(tripId, item.id)}>
                        Hut
                      </a>
                    ) : null}
                    <a className="inline-flex items-center flex-none min-h-touch pt-nudge text-15 underline-offset-[3px] cursor-pointer" aria-label={`Change ${item.text || "this item"}`} href={stopHref(tripId, day, item.id)}>
                      Change
                    </a>
                  </span>
                </div>
                {itemOptions(item).length > 0 && <Choice plan={plan} item={item} me={me} pick={(o) => change(setPick(item.id, me, o))} />}
              </motion.li>
                )
              })}
          </AnimatePresence>
        </motion.ul>
      )}
      {/* \ticket: the phone's own file chooser, then the ticket screen (16). */}
      <input ref={ticketInput} type="file" accept="application/pdf,image/*" hidden onChange={(e) => {
        void onTicketFile(e.target.files?.[0])
        e.target.value = ""
      }} />

      <AnimatePresence initial={false}>
        {!finding && swap && day && (
          <motion.div key="swap" className="mt-6" {...expand}>
            {/* Design 61: only when the saved map lists one stop as indoors (agreed 25 December 2026). */}
            <h2 className="m-0 text-22 font-normal leading-page">{swap.wet.text || "This"} before the rain?</h2>
            <p className="mt-2 text-17 leading-[1.4]">
              {swap.indoor.text || "The other stop"} is listed as {article(swap.kindWords)} {swap.kindWords.toLowerCase()}, so it’s indoors. Swap them to do {swap.wet.text || "this"} at {planClock(swap.indoor.time!.local)}. {othersSee(plan, me)}
            </p>
            <motion.button
              type="button"
              className={`${BUTTON} wide mt-4`}
              {...press}
              onClick={() => {
                change(swapStops(day, swap.wet, swap.indoor))
                // The weather was for the old times: check the new ones while online.
                if (online) void weather.check()
              }}
            >
              Swap them
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {!finding && showWeather && weather.forecast && day && (
          <motion.p key="weather-source" className="mt-4 text-15 leading-[1.4] text-muted" {...appear}>
            Forecast: {weather.forecast.source}, checked {savedWhen(weather.forecast.checkedAt)}.{" "}
            <a className="text-ink underline underline-offset-[3px]" href={weatherHref(tripId, day)}>
              See more
            </a>
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {!line && (
          <motion.div key="add-line" {...expand}>
            <motion.button type="button" className={`${OUTLINE_BUTTON_WIDE} mt-6`} {...press} onClick={openLine}>
              Add a line
            </motion.button>
            <a className={TEXT_BUTTON_LINK} href={addHref(tripId, day)}>
              Or write it any way you like
            </a>
          </motion.div>
        )}
      </AnimatePresence>
      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}
      <p className={saving.failedAt ? "saving error-text min-h-5 mt-2 text-red text-15 font-normal" : SAVING} aria-live="polite">
        {saving.failedAt || saving.pending > 0 ? saveLine(saving) : ""}
      </p>
      {!finding && <p className="mt-[18px] text-muted text-14 leading-[1.35]">Times are your plan, not a live timetable.</p>}

      {archived.length > 0 && (
        <details className={ARCHIVED}>
          <summary>Archived ({archived.length})</summary>
          <ul className={PLAIN_LIST}>
            {archived.map((item) => (
              <li key={item.id} className="archived-row">
                <span>{item.text || "(no words)"}</span>
                <button type="button" className={OUTLINE_BUTTON} onClick={() => change(setItemArchived(item.id, false))}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function DayTitle({ title, onSave }: { title: string; onSave: (t: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(title)
  if (!editing) {
    return (
      <div className="flex items-center justify-between gap-3 mt-2">
        <h2 className="m-0 text-muted text-17 font-normal leading-page">{title || "No title yet"}</h2>
        <button
          type="button"
          className={OUTLINE_BUTTON}
          onClick={() => {
            setDraft(title)
            setEditing(true)
          }}
        >
          {title ? "Change" : "Add a title"}
        </button>
      </div>
    )
  }
  return (
    <form
      className={INLINE_FORM}
      onSubmit={(e) => {
        e.preventDefault()
        onSave(draft.trim())
        setEditing(false)
      }}
    >
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Title for this day</span>
        <input className={INPUT} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ljubljana to Trieste" />
      </label>
      <div className={BUTTON_ROW}>
        <button className={BUTTON}>Save title</button>
        <button type="button" className={OUTLINE_BUTTON} onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/**
 * Design 13: two or more ideas for one time. Each person picks one; the
 * picks show under each idea. Nothing is decided for anyone.
 */
function Choice({ plan, item, me, pick }: { plan: PlanDoc; item: PlanItem; me: string; pick: (optionId: string | null) => void }) {
  const ideas = itemOptions(item)
  const mine = item.picks?.[me]
  return (
    <div className="mb-3 ml-[86px]" role="group" aria-label={`Pick one for ${item.text}`}>
      <p className="mb-2 text-16">{ideas.length === 1 ? "One idea so far." : `${ideas.length === 2 ? "Two" : ideas.length} ideas. Pick one.`}</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-[10px]">
        {ideas.map((o) => {
          const who = Object.entries(item.picks ?? {})
            .filter(([, id]) => id === o.id)
            .map(([p]) => nameOf(plan, p, me))
          return (
            <button
              key={o.id}
              type="button"
              className="pick-one-option grid gap-0.5 justify-items-center min-h-[56px] pt-[calc(8px+var(--nudge))] px-[10px] pb-2 border border-line rounded bg-page cursor-pointer aria-pressed:border-action aria-pressed:bg-action"
              aria-pressed={mine === o.id}
              onClick={() => pick(mine === o.id ? null : o.id)}
            >
              <span className="text-16">{o.text}</span>
              <span className="text-14 opacity-85">{nameOf(plan, o.by, me)}</span>
              {who.length > 0 && <span className="text-14 opacity-85">Picked: {who.join(", ")}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
