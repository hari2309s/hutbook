import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { BUTTON, BUTTON_SECONDARY, ICON_BUTTON } from "../ui/classes.js"
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { PLAN_PICKED } from "../BottomNav.js"
import { useLyingDown } from "../lyingDown.js"
import { quick, settle } from "../motion.js"
import { goTo, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { useMyTrips } from "../sync/trips.js"
import { planWith } from "../trips/plannedDates.js"
import {
  bandPadding,
  calendarTrips,
  isoOf,
  limitFor,
  monthKey,
  monthName,
  monthWeeks,
  parts,
  pickedWords,
  short,
  soonWords,
  span,
  today,
  tripOn,
  WEEKDAY_HEADS,
  type CalTrip,
  type Day,
  type MonthKey,
  type Week,
} from "./days.js"

// Your calendar (designs 74 to 78, D45). Every trip with dates sits on its
// own days. Tap a trip for a note with "Open that trip"; tap a free day, then
// a later one, to pick days for a new trip. While the last day is picked,
// days that can't be part of it are struck through, and one line says why.
// Phones scroll the months, loading more as they near either end; a tablet
// lying down shows two months, moved one at a time by two arrows.

/** What is picked: the first day, and the last once it is tapped. */
type Pick = { a: Day | null; b: Day | null }

/** Everything a month needs to draw its days, the same for every month. */
type Look = {
  trips: readonly CalTrip[]
  now: Day
  year: number
  a: Day | null
  /** The last picked day, or the first while the last is still to come. */
  end: Day | null
  /** While the last day is being picked, the last day it can be. */
  limit: Day | null
  note: Day | null
  cell: number
  tablet: boolean
  tap: (n: Day) => void
  close: () => void
  revealNote: (el: HTMLElement) => void
}

const START = "Tap a trip to open it, or a free day to plan one."
const PICKED = "Not right? Tap a new first day to start again."

export function CalendarView({ device }: { device: Device }) {
  const list = useMyTrips(device)
  const trips = useMemo(() => (list.state === "open" ? calendarTrips(list.value) : []), [list])
  // Today when the calendar opened: nothing here runs on a timer (rule 6).
  const now = useMemo(() => today(), [])
  const year = parts(now).y
  const tablet = useLyingDown()
  const [pick, setPick] = useState<Pick>({ a: null, b: null })
  const [note, setNote] = useState<Day | null>(null)
  const [msg, setMsg] = useState("")

  const { a, b } = pick
  const picking = a !== null && b === null
  const limit = useMemo(() => (picking ? limitFor(a, trips, year) : null), [picking, a, trips, year])

  const tap = useCallback(
    (n: Day) => {
      if (tripOn(trips, n)) {
        setNote(n)
        setMsg("")
        return
      }
      setNote(null)
      if (a !== null && b === null) {
        if (n < a) return setMsg(`The last day can’t be before ${short(a, year)}. Tap Clear to pick another first day.`)
        if (limit && n > limit.end) return setMsg(limit.why)
        setMsg("")
        return setPick({ a, b: n })
      }
      setMsg("")
      setPick({ a: n, b: null })
    },
    [trips, a, b, limit, year],
  )

  const clear = useCallback(() => {
    setPick({ a: null, b: null })
    setNote(null)
    setMsg("")
  }, [])
  const close = useCallback(() => setNote(null), [])

  // "Plan a trip", here or on "+": the new trip opens with the days picked.
  const plan = useCallback(() => {
    planWith(a === null ? null : { start: isoOf(a), end: isoOf(b ?? a) })
    goTo("new")
  }, [a, b])
  useEffect(() => {
    addEventListener(PLAN_PICKED, plan)
    return () => removeEventListener(PLAN_PICKED, plan)
  }, [plan])

  const status = msg || (picking ? limit!.why : b !== null ? PICKED : trips.length === 0 ? "Tap a free day to plan a trip." : START)
  const words = pickedWords(a, b, year)
  const look = { trips, now, year, a, end: b ?? a, limit: limit?.end ?? null, note, tablet, tap, close }

  return tablet ? (
    <TabletCalendar look={look} status={status} words={words} open={a !== null} clear={clear} plan={plan} />
  ) : (
    <PhoneCalendar look={look} status={status} words={words} open={a !== null} clear={clear} plan={plan} />
  )
}

type Shared = {
  look: Omit<Look, "cell" | "revealNote">
  status: string
  words: [string, string, string]
  open: boolean
  clear: () => void
  plan: () => void
}

/** "Your calendar", at the designs' size: 54 px, the serif half 61 px. */
function Title() {
  return (
    <h1 className="headline" data-size="s" style={{ fontSize: 54, marginBottom: 0 }}>
      Your <span className="serif">calendar</span>
    </h1>
  )
}

/** The line under the headline. A new message fades in over the old one. */
function Status({ text, className }: { text: string; className: string }) {
  return (
    <div role="status" className={`relative ${className}`}>
      <AnimatePresence initial={false}>
        <motion.p
          key={text}
          className="absolute inset-x-0 top-0 m-0"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -3 }}
          transition={quick}
        >
          {text}
        </motion.p>
      </AnimatePresence>
    </div>
  )
}

/** "Fri 17 Sep to Sun 19 Sep, 3 days": the dates in the serif. */
function Picked({ words }: { words: [string, string, string] }) {
  return (
    <p className="m-0 min-h-8 text-17 leading-8 text-ink whitespace-nowrap overflow-hidden text-ellipsis" aria-live="polite">
      {words[0]}
      <span className="font-serif font-light text-[25px] tracking-[-0.02em] text-figure">{words[1]}</span>
      {words[2]}
    </p>
  )
}

function Buttons({ clear, plan, className = "" }: { clear: () => void; plan: () => void; className?: string }) {
  return (
    <div className={`flex gap-2.5 ${className}`}>
      <button type="button" className={BUTTON_SECONDARY} style={{ width: 104, minHeight: 54, flex: "none" }} onClick={clear}>
        Clear
      </button>
      <button type="button" className={BUTTON} style={{ flex: 1, width: "auto" }} onClick={plan}>
        Plan a trip
      </button>
    </div>
  )
}

/** Moves the box so `el` shows, gently unless motion is reduced. */
function bringIntoBox(box: HTMLElement | null, el: Element | null, still: boolean, room = 12) {
  if (!box || !el) return
  const r = el.getBoundingClientRect()
  const q = box.getBoundingClientRect()
  const by = r.bottom > q.bottom ? r.bottom - q.bottom + room : r.top < q.top ? r.top - q.top - room : 0
  if (by) box.scrollBy({ top: by, behavior: still ? "auto" : "smooth" })
}

/** A column's width, measured as the box changes size, never on a timer. */
function useCell(box: React.RefObject<HTMLElement | null>, fallback: number, months = 1, gap = 0) {
  const [cell, setCell] = useState(fallback)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver !== "function") return
    const measure = () => {
      const w = (el.clientWidth - gap * (months - 1)) / months / 7
      if (w > 0) setCell((old) => (Math.abs(old - w) < 0.5 ? old : w))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [box, months, gap])
  return cell
}

// ---------------------------------------------------------------- phone

/** Months to add when the list nears an end. */
const MORE_BEFORE = 6
const MORE_AFTER = 12

function PhoneCalendar({ look, status, words, open, clear, plan }: Shared) {
  const box = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const still = useReducedMotion() ?? false
  const here = monthKey(look.now)
  // The month before this one sits above it, as in design 74.
  const [range, setRange] = useState({ from: here - 1, to: here + 14 })
  const cell = useCell(box, 50)

  // Opens on this month.
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-month="${here}"]`)
    if (box.current && el) box.current.scrollTop = el.offsetTop
  }, [here])

  // Months added above would push the ones showing down: keep them in place.
  const before = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || before.current === null) return
    el.scrollTop += el.scrollHeight - before.current
    before.current = null
  }, [range.from])

  // More months as either end comes near. The browser says when; nothing polls.
  useEffect(() => {
    const el = box.current
    if (!el || typeof IntersectionObserver !== "function") return
    const watch = new IntersectionObserver(
      (seen) => {
        for (const s of seen) {
          if (!s.isIntersecting) continue
          if (s.target === top.current) {
            before.current = el.scrollHeight
            setRange((r) => ({ ...r, from: r.from - MORE_BEFORE }))
          } else setRange((r) => ({ ...r, to: r.to + MORE_AFTER }))
        }
      },
      { root: el, rootMargin: "240px 0px" },
    )
    if (top.current) watch.observe(top.current)
    if (bottom.current) watch.observe(bottom.current)
    return () => watch.disconnect()
  }, [])

  const revealNote = useCallback((el: HTMLElement) => bringIntoBox(box.current, el, still), [still])
  const full: Look = { ...look, cell, revealNote }
  const months: MonthKey[] = []
  for (let k = range.from; k < range.to; k += 1) months.push(k)

  // Once the panel is up, the first day picked still shows above it.
  const showPicked = () => bringIntoBox(box.current, look.a === null ? null : box.current?.querySelector(`[data-day="${look.a}"]`) ?? null, still, 8)

  return (
    // The screen's height, less the menu below: the months scroll inside.
    <section aria-label="Your calendar" className="flex flex-col -mt-1.5 h-[calc(100dvh-156px-env(safe-area-inset-top)-env(safe-area-inset-bottom)-var(--notice-room,0px))] min-h-[420px]">
      <Title />
      <Status text={status} className="flex-none mt-3 h-[46px] text-16 leading-[1.4] text-ink" />
      <div aria-hidden="true" className="flex-none grid grid-cols-7 mt-0.5 h-[27px] border-b border-line-soft text-14 text-muted text-center">
        {WEEKDAY_HEADS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div ref={box} className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div ref={top} aria-hidden="true" className="h-px" />
        {months.map((k) => (
          <Month key={k} k={k} look={full} />
        ))}
        <div ref={bottom} aria-hidden="true" className="h-px" />
      </div>
      {/* Rises from the bottom when a day is picked, and the months make room. */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="picked"
            className="flex-none overflow-hidden -mx-gutter px-gutter border-t border-line-soft bg-page"
            initial={{ height: 0 }}
            animate={{ height: 116 }}
            exit={{ height: 0 }}
            transition={settle}
            onAnimationComplete={(def) => (def as { height?: number }).height === 116 && showPicked()}
          >
            <motion.div className="flex flex-col gap-2 pt-2.5" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={quick}>
              <Picked words={words} />
              <Buttons clear={clear} plan={plan} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

// ---------------------------------------------------------------- tablet

function TabletCalendar({ look, status, words, open, clear, plan }: Shared) {
  const box = useRef<HTMLDivElement>(null)
  const still = useReducedMotion() ?? false
  const [first, setFirst] = useState(() => monthKey(look.now))
  const [way, setWay] = useState(1)
  const cell = useCell(box, 62, 2, 36)
  const revealNote = useCallback((el: HTMLElement) => bringIntoBox(box.current, el, still), [still])
  const full: Look = { ...look, cell, revealNote }
  const { close } = look
  const move = (by: number) => {
    setWay(by)
    setFirst((k) => k + by)
    close()
  }
  const soon = soonWords(look.trips, look.now)

  return (
    <section aria-label="Your calendar" className="relative flex flex-col h-[calc(100dvh-22px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[560px]">
      <Title />
      <div className="absolute top-2 right-0 flex gap-2">
        <button type="button" className={ICON_BUTTON} style={OUTLINED} aria-label="Earlier months" onClick={() => move(-1)}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 4L7 11L14 18" />
          </svg>
        </button>
        <button type="button" className={ICON_BUTTON} style={OUTLINED} aria-label="Later months" onClick={() => move(1)}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 4L15 11L8 18" />
          </svg>
        </button>
      </div>
      <Status text={status} className="flex-none mt-2.5 h-6 text-17 leading-[1.4] text-ink" />
      <div ref={box} className="relative flex-1 min-h-0 mt-3.5 overflow-y-auto overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* The two months slide along by one, the way the arrow points. */}
        <AnimatePresence initial={false} mode="popLayout" custom={way}>
          <motion.div
            key={first}
            custom={way}
            className="grid grid-cols-2 gap-9 items-start"
            variants={{
              enter: (w: number) => ({ x: w * 48, opacity: 0 }),
              shown: { x: 0, opacity: 1 },
              gone: (w: number) => ({ x: w * -48, opacity: 0 }),
            }}
            initial="enter"
            animate="shown"
            exit="gone"
            transition={settle}
          >
            <Month k={first} look={full} heads />
            <Month k={first + 1} look={full} heads />
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="flex-none flex items-center gap-5 mt-2 mb-7 pt-7 h-[84px] border-t border-line-soft">
        <AnimatePresence initial={false} mode="wait">
          {open ? (
            <motion.div key="picked" className="flex-1 flex items-center gap-5" {...fade}>
              <div className="flex-1 min-w-0">
                <Picked words={words} />
              </div>
              <Buttons clear={clear} plan={plan} className="w-[340px] flex-none" />
            </motion.div>
          ) : (
            <motion.p key="soon" className="flex-1 m-0 text-17" {...fade}>
              {soon}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}

/** The square buttons' outline: the shared icon button rule has none, and beats a utility. */
const OUTLINED: CSSProperties = { border: "1px solid var(--line)" }

const fade = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: quick }

// ---------------------------------------------------------------- a month

const Month = memo(function Month({ k, look, heads }: { k: MonthKey; look: Look; heads?: boolean }) {
  const weeks = useMemo(() => monthWeeks(k, look.trips, look.cell), [k, look.trips, look.cell])
  return (
    <section data-month={k} aria-label={monthName(k)} className="pb-5">
      <h2 className="m-0 h-[50px] pt-[14px] font-serif font-light text-[29px] leading-none tracking-[-0.02em] text-figure">{monthName(k)}</h2>
      {heads && (
        <div aria-hidden="true" className="grid grid-cols-7 h-[26px] border-b border-line-soft text-14 text-muted text-center">
          {WEEKDAY_HEADS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
      )}
      {weeks.map((w) => (
        <WeekRow key={w.mon} w={w} look={look} />
      ))}
    </section>
  )
})

function WeekRow({ w, look }: { w: Week; look: Look }) {
  const hasToday = look.now >= w.a && look.now <= w.b
  // A week with today is taller, for the word "Today" under it. A tablet has room for it in every week.
  const h = look.tablet || hasToday ? 64 : 46
  const noteTrip = look.note !== null && look.note >= w.a && look.note <= w.b ? tripOn(look.trips, look.note) : undefined
  const days: React.ReactNode[] = []
  for (let n = w.a; n <= w.b; n += 1) days.push(<DayCell key={n} n={n} col={n - w.mon + 1} h={h} w={w} look={look} />)
  return (
    <div>
      <div className="grid grid-cols-7" style={{ height: h }}>
        {w.bands.map((b) => (
          <span
            key={b.id}
            aria-hidden="true"
            className="row-start-1 self-start h-10 mt-[3px] mx-0.5 border border-line rounded bg-trip-band text-ink flex items-center justify-center overflow-hidden"
            style={{ gridColumn: `${b.from} / ${b.to}`, borderLeftWidth: b.start ? 1 : 0, borderRightWidth: b.end ? 1 : 0, padding: bandPadding(b) }}
          >
            <span
              className="tracking-[-0.015em] leading-4 text-center text-balance [overflow-wrap:anywhere] overflow-hidden [display:-webkit-box] [-webkit-box-orient:vertical]"
              style={{ fontSize: b.oneLine ? 16 : 14, maxHeight: b.days === 1 ? 16 : 32, WebkitLineClamp: b.days === 1 ? 1 : 2 }}
            >
              {b.name}
            </span>
          </span>
        ))}
        {days}
      </div>
      {/* The trip's note opens under the week of the day tapped, its arrow at that day. */}
      <AnimatePresence initial={false}>
        {noteTrip && look.note !== null && (
          <TripNote key="note" trip={noteTrip} x={(look.note - w.mon) * look.cell + look.cell / 2 - 7} lift={look.tablet && !hasToday} look={look} />
        )}
      </AnimatePresence>
    </div>
  )
}

function TripNote({ trip, x, lift, look }: { trip: CalTrip; x: number; lift: boolean; look: Look }) {
  const ref = useRef<HTMLDivElement>(null)
  // 8 px of the gap above is room for the arrow, inside the part that grows.
  const marginTop = lift ? -17 : 0
  return (
    <motion.div
      ref={ref}
      className="overflow-hidden"
      initial={{ height: 0, opacity: 0, marginTop: 0 }}
      animate={{ height: "auto", opacity: 1, marginTop }}
      exit={{ height: 0, opacity: 0, marginTop: 0 }}
      transition={settle}
      onAnimationComplete={(def) => (def as { opacity?: number }).opacity === 1 && ref.current && look.revealNote(ref.current)}
    >
      <div className="pt-2 pb-3">
        <div role="status" className="relative border-[1.5px] border-ink rounded bg-page pt-3 pr-3 pb-3 pl-3.5">
          {/* Slides to the day tapped. The turn is on the square inside: turned
              with the slide, it would slide at a slant. */}
          <motion.span aria-hidden="true" className="absolute -top-2 left-0 w-[13px] h-[13px]" initial={false} animate={{ x }} transition={settle}>
            <span className="block size-full border-l-[1.5px] border-t-[1.5px] border-ink bg-page rotate-45" />
          </motion.span>
          <p className="m-0 mb-2.5 text-17 leading-[1.35]">
            {span(trip.a, trip.b)} is {trip.name}
          </p>
          <div className="flex gap-2">
            <a className={BUTTON} href={tripHref(trip.id)} style={{ flex: 1, width: "auto", minHeight: 44, fontSize: 16 }}>
              Open that trip
            </a>
            <button type="button" className={BUTTON_SECONDARY} style={{ width: 92, minHeight: 44, flex: "none" }} onClick={look.close}>
              Close
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

function DayCell({ n, col, h, w, look }: { n: Day; col: number; h: number; w: Week; look: Look }) {
  const { a, end, limit, now, year } = look
  const trip = tripOn(look.trips, n)
  const seen = trip ? (w.seen.get(n) ?? "") : "mid"
  const off = !trip && limit !== null && a !== null && (n < a || n > limit)
  const chosen = a !== null && end !== null && n >= a && n <= end
  const edge = a !== null && (n === a || n === end)
  const past = n < now
  const isToday = n === now
  // The fill between the first and last day sweeps along from the first.
  const filled = chosen && a !== end
  const label = `${short(n, year)}${isToday ? ", today" : ""}${trip ? `, taken by ${trip.name}` : off ? ", can’t be picked" : chosen ? ", chosen" : ", free"}`
  const colour = trip && !seen ? "transparent" : edge ? "var(--on-day-picked)" : off ? "var(--line)" : (past || trip) && !chosen ? "var(--muted)" : "var(--ink)"
  const box: CSSProperties = {
    // Inside a trip the bar covers the day: the frame would cross its name, so only "Today" shows under it.
    borderColor: isToday && !edge && !trip ? "var(--ink)" : "transparent",
    background: edge ? "var(--day-picked)" : "transparent",
    color: colour,
    fontSize: trip ? 14 : 18,
    fontWeight: edge ? 700 : (past && !chosen) || off ? 300 : 400,
    textDecoration: off ? "line-through" : "none",
    alignItems: seen === "top" ? "flex-start" : "center",
    justifyContent: seen === "left" ? "flex-start" : seen === "right" ? "flex-end" : "center",
    padding: seen === "top" ? "1px 0 0" : seen === "left" || seen === "right" ? "3px 1px 0" : "3px 0 0",
  }
  return (
    <button
      type="button"
      data-day={n}
      className="group relative row-start-1 p-0 border-0 rounded bg-transparent font-sans cursor-pointer"
      style={{ gridColumn: col, height: h }}
      aria-label={label}
      aria-pressed={trip ? undefined : chosen}
      aria-disabled={off || undefined}
      onClick={() => look.tap(n)}
    >
      <span
        aria-hidden="true"
        className="absolute top-[3px] h-10 bg-highlight origin-left transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{ left: n === a ? "50%" : 0, right: n === end ? "50%" : 0, transform: filled ? "scaleX(1)" : "scaleX(0)", transitionDelay: filled ? `${Math.min((n - (a ?? n)) * 14, 360)}ms` : "0ms" }}
      />
      <span
        aria-hidden="true"
        className={`absolute top-[3px] inset-x-0 mx-auto w-11 h-10 flex border-[1.5px] rounded transition-[background-color,color,border-color,transform] duration-150 ease-out motion-reduce:transition-none ${off ? "" : "group-active:scale-[0.92]"} ${edge ? "cal-pop" : ""}`}
        style={box}
      >
        {parts(n).d}
      </span>
      {isToday && <span className="absolute inset-x-0 top-11 text-center text-14 leading-[18px] text-ink">Today</span>}
    </button>
  )
}
