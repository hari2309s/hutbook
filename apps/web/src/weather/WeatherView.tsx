import { itemsOn, type PlanDoc, type PlanItem } from "@hutbook/core"
import { ALERT, BUTTON, OUTLINE_BUTTON_WIDE, TEXT_BUTTON_LINK } from "../ui/classes.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useState } from "react"
import { Headline } from "../Headline.js"
import { appear, expand, press, quick, stagger } from "../motion.js"
import { navigate, tripHref } from "../nav.js"
import { searchAgain } from "../places/picked.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan, type TripHandle } from "../sync/trips.js"
import { suggestTime } from "../trips/dayTimes.js"
import { planClock, savedWhen, todayString } from "../trips/format.js"
import { mmFigure, placeWords, rainBar, riskiest, stillPlanned, stopSpots, swapSuggestion, useDayWeather, useIndoor, type StopSpot } from "./dayWeather.js"
import {
  fetchClimate,
  fillsInFrom,
  ForecastUnavailable,
  isStale,
  setWeatherChoice,
  useWeatherChoice,
  withinReach,
  type Climate,
  type DayForecast,
  type StopWeather,
} from "./forecast.js"

// Screens 60, 62 and 63: the weather for one day, at each place at the time
// you'll be there. With no signal, the forecast last saved on this phone and
// its age. Too far ahead, what's usual for the place, never a made-up
// forecast. Forecasts come from MET Norway and usual weather from NASA
// POWER, both through our own server, and both are named on screen.

export function WeatherView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return <Headline text="Weather|for the day" />
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  return <WeatherBody device={device} tripId={tripId} day={day} handle={opening.value} />
}

/** "Wed 8 September". */
function dayWords(day: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`))
}

function WeatherBody({ device, tripId, day, handle }: { device: Device; tripId: string; day: string; handle: TripHandle }) {
  const plan = useDoc<PlanDoc>(handle)
  const weather = useDayWeather(device, tripId, day, plan ?? undefined, { auto: false })
  const choice = useWeatherChoice(device.slot, tripId, day)
  const today = todayString()
  const reach = withinReach(day, today)
  const shown = plan ? stillPlanned(weather.forecast, plan, day) : undefined
  const indoor = useIndoor(device, plan && shown ? itemsOn(plan, day) : NO_ITEMS)

  // Opening this screen is asking: check now, if online and the saved forecast is missing or over 3 hours old.
  useEffect(() => {
    if (!plan || !reach || !weather.online) return
    if (weather.forecast && !isStale(weather.forecast, new Date())) return
    void weather.check()
    // Once when the screen opens, and again when the phone comes back online.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!plan, reach, weather.online])

  if (!plan) return null
  if (day < today) {
    return (
      <section aria-label="Weather">
        <Headline text="Weather|for the day" />
        <p className="mt-3 text-17 leading-[1.4]">This day has passed, so there’s no forecast for it.</p>
      </section>
    )
  }
  if (!reach) return <TooEarly device={device} tripId={tripId} day={day} plan={plan} choice={choice.choice} />

  const items = itemsOn(plan, day)
  const spots = stopSpots(plan, day)
  const swap = swapSuggestion(plan, day, shown, indoor)
  const showInDay = () => {
    setWeatherChoice(device.slot, tripId, day, { choice: "show" })
    navigate(tripHref(tripId, day))
  }

  if (!weather.online) {
    return (
      <section aria-label="Weather, no signal">
        <Headline text="No signal,|still useful" />
        {/* Screen 62: what still works with no signal. */}
        <div className="mt-5 grid grid-cols-2 gap-[10px]" role="group" aria-label="Commands">
          <button type="button" className="min-h-12 rounded border border-action bg-action pt-nudge text-17 text-on-action" aria-pressed="true">
            \weather
          </button>
          <motion.button
            type="button"
            className="min-h-12 cursor-pointer rounded border border-line bg-light pt-nudge text-17"
            aria-pressed="false"
            {...press}
            onClick={() => {
              searchAgain(tripId, day, suggestTime(items), "")
              navigate(tripHref(tripId, day))
            }}
          >
            \place
          </motion.button>
        </div>
        {shown ? (
          <>
            <p className="mb-0 mt-6 text-20 leading-page">Forecast from {savedWhen(shown.checkedAt)}</p>
            <p className="mt-1 text-16 text-muted">Saved on this phone. It may have changed since.</p>
            <Rows items={items} spots={spots} forecast={shown} riskId={undefined} />
          </>
        ) : (
          <p className="mt-6 text-17 leading-[1.4]">There’s no forecast for this day saved on this phone yet. It can be checked once you’re back online.</p>
        )}
        <CheckWhenOnline on={choice.checkWhenOnline} onChange={(on) => setWeatherChoice(device.slot, tripId, day, { checkWhenOnline: on })} />
        {shown && <p className="mt-4 text-14 text-muted">Source: {shown.source}.</p>}
        {shown && (
          <motion.button type="button" className={`${BUTTON} wide mt-8`} {...press} onClick={showInDay}>
            Use the saved forecast
          </motion.button>
        )}
      </section>
    )
  }

  const risk = riskiest(shown)
  const riskItem = risk && items.find((i) => i.id === risk.itemId)
  const headline = !shown || shown.stops.length === 0 ? "Weather|for the day" : riskItem?.time ? `${fallingWord(risk!)}|at ${planClock(riskItem.time.local)}` : "No rain|likely at your stops"

  return (
    <section aria-label="Weather">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={headline} {...appear}>
          <Headline text={headline} />
        </motion.div>
      </AnimatePresence>
      <p className="mt-4 text-16 text-muted">{dayWords(day)}, in the places you’ll be</p>
      {weather.checking && !shown && <p className="mt-6 text-17">Checking the forecast…</p>}
      {shown && <Rows items={items} spots={spots} forecast={shown} riskId={risk?.itemId} />}
      {shown && shown.stops.length === 0 && <p className="mt-4 text-17 leading-[1.4]">Give the day’s lines a time and a place, and their weather shows here.</p>}
      <AnimatePresence initial={false}>
        {swap && swap.wet.time && (
          <motion.p key="swap" className="mt-5 text-17 leading-[1.4]" {...expand}>
            {swap.indoor.text} is listed as {/^[aeiou]/i.test(swap.kindWords) ? "an" : "a"} {swap.kindWords.toLowerCase()}, so it’s indoors. You could do {swap.wet.text} first and go there at{" "}
            {planClock(swap.wet.time.local)}.
          </motion.p>
        )}
      </AnimatePresence>
      {weather.problem && (
        <p className="mt-4 text-15 leading-[1.4]" role="alert">
          {weather.problem.message}
        </p>
      )}
      {shown && (
        <p className="mt-4 text-14 leading-[1.4] text-muted">
          Source: {shown.source}, checked {savedWhen(shown.checkedAt)}.
        </p>
      )}
      <motion.button type="button" className={`${BUTTON} wide mt-8`} disabled={!shown} {...press} onClick={showInDay}>
        {choice.choice === "show" ? "Back to the day" : "Show it in the day"}
      </motion.button>
      <motion.button type="button" className={`${OUTLINE_BUTTON_WIDE} mt-[10px]`} disabled={weather.checking} {...press} onClick={() => void weather.check()}>
        {weather.checking ? "Checking…" : "Check again"}
      </motion.button>
      {choice.choice === "show" && (
        <button
          type="button"
          className={TEXT_BUTTON_LINK}
          onClick={() => {
            setWeatherChoice(device.slot, tripId, day, { choice: "off" })
            navigate(tripHref(tripId, day))
          }}
        >
          Leave the weather out of the day
        </button>
      )}
    </section>
  )
}

const NO_ITEMS: PlanItem[] = []

function fallingWord(w: StopWeather): string {
  if (w.sky === "snow" || w.sky === "sleet") return "Snow"
  if (w.sky === "thunder") return "Thunder"
  return "Rain"
}

/**
 * What the rain column holds: the chance where MET gives one (its Nordic
 * area), else the amount it expects, over the hour or six hours it gives.
 */
function rainColumn(stops: StopWeather[]): { heading: string; sixMarked: boolean } | undefined {
  const chance = stops.filter((s) => s.rainChance !== undefined)
  const amount = stops.filter((s) => s.rainChance === undefined && s.rainMm !== undefined)
  if (chance.length === 0 && amount.length === 0) return undefined
  if (amount.length === 0) return { heading: "Chance of rain", sixMarked: false }
  const six = amount.filter((s) => s.hours === 6).length
  // One length of time for every amount: the heading says it. Mixed: each six-hour amount says so itself.
  if (chance.length === 0 && six === 0) return { heading: "Rain in that hour", sixMarked: false }
  if (chance.length === 0 && six === amount.length) return { heading: "Rain in the next 6 hours", sixMarked: false }
  return { heading: chance.length === 0 ? "Rain in that hour" : "Rain", sixMarked: six > 0 }
}

/** The day's lines with their weather (screens 60 and 62). The chance of rain only where MET gives one; elsewhere the amount. */
function Rows({ items, spots, forecast, riskId }: { items: PlanItem[]; spots: Map<string, StopSpot>; forecast: DayForecast; riskId: string | undefined }) {
  const byItem = new Map(forecast.stops.map((s) => [s.itemId, s]))
  const timed = items.filter((i) => i.time)
  const column = rainColumn(forecast.stops)
  const chances = !!column
  if (timed.length === 0) return null
  return (
    <>
      {column && <p className="mb-2 mt-3 pr-[62px] text-right text-14">{column.heading}</p>}
      <ul className={`m-0 list-none border-b border-line-soft p-0 ${chances ? "" : "mt-5"}`} aria-label="Weather at each stop">
        {timed.map((item, i) => {
          const w = byItem.get(item.id)
          const risky = item.id === riskId
          return (
            <motion.li
              key={item.id}
              className={`grid min-h-[68px] grid-cols-[62px_minmax(0,1fr)_auto_46px] items-center gap-3 rounded border-t border-line-soft py-2 ${risky ? "-mx-2 bg-highlight px-2" : ""}`}
              {...stagger(i)}
            >
              <span className="font-serif text-[25px] font-light text-figure">{planClock(item.time!.local)}</span>
              <span className="min-w-0 pt-nudge">
                <span className="block truncate text-17">{item.text || "(no words)"}</span>
                <span className="block text-14">{w ? placeWords(item, spots.get(item.id), w) : "No forecast for this time"}</span>
              </span>
              {chances ? (
                <span className="block min-w-[62px] text-right">
                  {w && (w.rainChance !== undefined || w.rainMm !== undefined) && (
                    <>
                      <span className="block whitespace-nowrap text-14">
                        {w.rainChance !== undefined ? `${w.rainChance}%` : `${mmFigure(w.rainMm!)} mm${column?.sixMarked && w.hours === 6 ? " in 6 h" : ""}`}
                      </span>
                      <span className="ml-auto mt-[2px] block h-2 w-[62px] overflow-hidden rounded border border-line" aria-hidden="true">
                        <motion.span
                          className="block h-full bg-action"
                          initial={{ width: 0 }}
                          animate={{ width: `${w.rainChance !== undefined ? w.rainChance : Math.round(rainBar(w) * 100)}%` }}
                          transition={{ ...quick, duration: 0.5, delay: 0.1 + i * 0.04 }}
                        />
                      </span>
                    </>
                  )}
                </span>
              ) : (
                <span />
              )}
              <span className="text-right font-serif text-[32px] font-light leading-none text-figure">{w ? `${w.tempC}°` : ""}</span>
            </motion.li>
          )
        })}
      </ul>
    </>
  )
}

function CheckWhenOnline({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="-mx-2 mt-6 flex w-[calc(100%+16px)] cursor-pointer items-center justify-between gap-4 rounded border-0 bg-highlight px-[14px] py-4 text-left text-ink"
      onClick={() => onChange(!on)}
    >
      <span className="pt-nudge">
        <span className="block text-18">Check again once I’m online</span>
        <span className="block text-16 text-muted">Updates the day by itself</span>
      </span>
      <span className={`relative h-7 w-[50px] flex-none rounded border-2 border-action ${on ? "bg-action" : "bg-light"}`} aria-hidden="true">
        <motion.span className={`absolute top-[3px] h-[18px] w-[18px] rounded-[2px] ${on ? "bg-light" : "bg-action"}`} animate={{ left: on ? 25 : 3 }} transition={quick} />
      </span>
    </button>
  )
}

// ---------------------------------------------------------------- screen 63

function awayWords(day: string, today: string): string {
  const days = Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000)
  const WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"]
  if (days < 14) return `${days} days`
  if (days < 60) return `${WORDS[Math.round(days / 7)]} weeks`
  if (days < 365) return `${WORDS[Math.round(days / 30)] ?? Math.round(days / 30)} months`
  return "over a year"
}

/** "early September". */
function partOfMonth(day: string): string {
  const d = Number(day.slice(8, 10))
  const month = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`))
  return `${d <= 10 ? "early" : d <= 20 ? "mid" : "late"} ${month}`
}

function rainWords(mm: number): string {
  const n = mm < 1 ? mm.toFixed(1) : String(Math.round(mm))
  const word = mm < 1 ? "Little rain" : mm < 3 ? "Some rain" : mm < 6 ? "Quite a lot of rain" : "A lot of rain"
  return `${word}, about ${n} mm a day on average`
}

function TooEarly({ device, tripId, day, plan, choice }: { device: Device; tripId: string; day: string; plan: PlanDoc; choice: string | undefined }) {
  const today = todayString()
  const spots = stopSpots(plan, day)
  const first = itemsOn(plan, day).map((i) => spots.get(i.id)).find((s) => s?.own) ?? (plan.where ? { lat: plan.where.lat, lon: plan.where.lon, name: plan.where.name.split(",")[0]! } : undefined)
  const [climate, setClimate] = useState<{ state: "looking" } | { state: "here"; c: Climate } | { state: "none"; why: string }>({ state: "looking" })
  const month = Number(day.slice(5, 7))

  useEffect(() => {
    if (!first) return
    const abort = new AbortController()
    fetchClimate(first.lat, first.lon, month, abort.signal).then(
      (c) => setClimate({ state: "here", c }),
      (e) => {
        if (abort.signal.aborted) return
        const offline = e instanceof ForecastUnavailable && e.reason === "offline"
        setClimate({ state: "none", why: offline ? "What’s usual here can be looked up once you’re online." : "What’s usual here isn’t available right now." })
      },
    )
    return () => abort.abort()
  }, [first?.lat, first?.lon, month]) // eslint-disable-line react-hooks/exhaustive-deps

  const leave = (c: "wait" | "off") => {
    setWeatherChoice(device.slot, tripId, day, { choice: c })
    navigate(tripHref(tripId, day))
  }
  const from = fillsInFrom(day)

  return (
    <section aria-label="Too early for a forecast">
      <Headline text="Too early|to know" />
      <p className="mt-4 text-18 leading-[1.4]">
        Forecasts reach about nine days ahead. {dayWords(day)} is {awayWords(day, today)} away.
      </p>
      <motion.div className="-mx-2 mt-5 rounded bg-highlight px-4 py-4" {...appear}>
        <p className="m-0 text-20 leading-page">Filled in from {dayWords(from)}</p>
        <p className="mt-1 text-16 leading-[1.4]">The day shows the forecast as soon as there is one and you’re online.</p>
      </motion.div>

      {first && (
        <>
          <h2 className="mb-0 mt-7 text-20 font-normal">
            A usual {partOfMonth(day)} in {first.name}
          </h2>
          <AnimatePresence mode="wait" initial={false}>
            {climate.state === "here" ? (
              <motion.div key="here" {...appear}>
                <dl className="m-0 mt-3 border-b border-line-soft">
                  {(
                    [
                      ["Daytime", `About ${Math.round(climate.c.dayC)}°`],
                      ["Night", `About ${Math.round(climate.c.nightC)}°`],
                      ["Rain", rainWords(climate.c.rainMmPerDay)],
                    ] as const
                  ).map(([label, value], i) => (
                    <motion.div key={label} className="grid grid-cols-[104px_minmax(0,1fr)] gap-3 border-t border-line-soft pb-3 pt-3" {...stagger(i)}>
                      <dt className="text-16 text-muted">{label}</dt>
                      <dd className="m-0 text-17 leading-[1.35]">{value}</dd>
                    </motion.div>
                  ))}
                </dl>
                <p className="mt-3 text-15 leading-[1.4] text-muted">
                  This is what’s normal, not a forecast. Rough figures for the area around {first.name}, from {climate.c.source}
                  {climate.c.years ? ` (${climate.c.years})` : ""}.
                </p>
              </motion.div>
            ) : (
              <motion.p key={climate.state} className="mt-3 text-16 leading-[1.4] text-muted" {...appear}>
                {climate.state === "looking" ? "Looking up what’s usual…" : climate.why}
              </motion.p>
            )}
          </AnimatePresence>
        </>
      )}

      <motion.button type="button" className={`${BUTTON} wide mt-8`} {...press} onClick={() => leave("wait")}>
        Fill it in when it’s ready
      </motion.button>
      <motion.button type="button" className={`${OUTLINE_BUTTON_WIDE} mt-[10px]`} {...press} onClick={() => leave("off")}>
        Leave the weather out
      </motion.button>
    </section>
  )
}
