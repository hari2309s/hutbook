import {
  activeKinds,
  isRemoved,
  replies,
  dayLegs,
  itemsOn,
  itemsOutsideDates,
  packItems,
  setPlanDates,
  setPlanName,
  setPlanWhere,
  setTripKind,
  TRIP_KINDS,
  tripDays,
  type PlanDoc,
  type PlanItem,
} from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear, expand } from "../motion.js"
import { batteryHref, checkInHref, climbHref, clashHref, goTo, historyHref, ideasHref, inviteHref, storyHref, driveHref, moneyHref, packingHref, peopleHref, guestsHref, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { archiveTrip, changePlan, noteMyName, useDoc, usePlan } from "../sync/trips.js"
import { couldntStore, keep } from "../sync/saving.js"
import { countLabel, formatDay, formatDayNumber, formatLongDay, formatMidDay, formatWeekday, kmWords, todayString, whoAdded } from "./format.js"
import { PlanTime } from "./PlanTime.js"
import { ShareTrip } from "./TripFiles.js"
import { TripMap } from "../maps/TripMap.js"
import { OfflineCheck } from "./OfflineCheck.js"
import { tripPoints, tripStops } from "./points.js"
import { useEmergencyLookup } from "../safety/numbers.js"
import { buttonError, checkFields, DateFields, KindChoices, NameField, tripName, useTakenDays, WhereField, type TripFields } from "./NewTrip.js"
import { Headline } from "../Headline.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, ERROR_TEXT, FIGURE, HINT, LINK_ROW, LINK_ROWS, LINK_ROW_NAME, LINK_ROW_VALUE, NOTICE, OUTLINE_BUTTON, PLAIN_LIST, ROW_NAME, STACK, TEXT_BUTTON_LINK } from "../ui/classes.js"
import { deviceWord } from "../deviceWord.js"

// Design 12 (D31): the map, the trip's name, a strip of days and the picked
// day, then Day, Money and People. The trip's other tools are listed below.
// Distances wait for real route data: nothing here is made up.

export function TripView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  return <TripBody device={device} tripId={tripId} handle={opening.value} />
}

function TripBody({ device, tripId, handle }: { device: Device; tripId: string; handle: TripHandle }) {
  const plan = useDoc<PlanDoc>(handle)
  useEffect(() => noteMyName(device, handle), [device, handle])
  if (!plan) return null
  return <TripContent device={device} tripId={tripId} handle={handle} plan={plan} />
}

function TripContent({ device, tripId, handle, plan }: { device: Device; tripId: string; handle: TripHandle; plan: PlanDoc }) {
  useEmergencyLookup(tripId, handle, plan)

  const days = tripDays(plan)
  const loose = itemsOn(plan, null)
  const outside = itemsOutsideDates(plan)
  const me = device.identity.deviceId
  const [picked, pick] = usePickedDay(tripId, days)


  const packed = packItems(plan)
  const legs = days.length > 0 ? dayLegs(plan, picked) : []
  const more: [string, string, string][] = [
    [ideasHref(tripId), "Ideas", loose.length === 0 ? "None yet" : `${loose.length} not on a day`],
    ...(plan.kinds.family || packed.length > 0 ? [[packingHref(tripId), "Packing", packed.length === 0 ? "Nothing yet" : `${packed.filter((i) => i.packed).length} of ${packed.length} packed`] as [string, string, string]] : []),
    ...(plan.kinds.remote && days.length > 0 ? [[climbHref(tripId, picked), "The climb", formatDay(picked)] as [string, string, string]] : []),
    ...(plan.kinds.car && legs.length > 0 ? [[driveHref(tripId, picked), "The drive", `About ${kmWords(legs.reduce((s, l) => s + l.km, 0))}`] as [string, string, string]] : []),
    ...(plan.kinds.celebration ? [[guestsHref(tripId), "Wedding replies", guestLine(plan)] as [string, string, string]] : []),
    ...(plan.kinds.remote ? [[checkInHref(tripId), "Check in", "Tell someone you’re OK"] as [string, string, string]] : []),
    ...(plan.kinds.remote ? [[batteryHref(tripId), "Battery plan", `Will this ${deviceWord()} last?`] as [string, string, string]] : []),
    [historyHref(tripId), "What changed", "And who changed it"],
    ...(plan.dates && plan.dates.end <= todayString() ? [[storyHref(tripId), "The finished trip", "A book to print"] as [string, string, string]] : []),
  ]

  const between = (
    <>
      <Headline text={plan.name || "This trip"} scroll />
      {isRemoved(plan, me) && (
        <p className="mt-3 text-15 leading-page">
          You left this trip. <a href={peopleHref(tripId)}>See People</a>
        </p>
      )}
      {days.length > 0 ? <DayStrip days={days} picked={picked} onPick={pick} titles={plan.dayTitles} /> : <p className="mt-3 text-muted text-15">No dates yet</p>}
      <DayPanel tripId={tripId} plan={plan} me={me} day={days.length > 0 ? picked : null} />
      <ul className={`${LINK_ROWS} trip-more`} aria-label="More for this trip">
        {more.map(([href, name, value]) => (
          <li key={name}>
            <a className={LINK_ROW} href={href}>
              <span className={LINK_ROW_NAME}>{name}</span>
              <span className={LINK_ROW_VALUE}>{value}</span>
              <Chevron />
            </a>
          </li>
        ))}
      </ul>
    </>
  )

  return (
    <section aria-label={plan.name} className="trip-view">
      <div id="trip-map">
        <TripMap device={device} tripId={tripId} name={plan.name} points={tripPoints(plan)} stops={tripStops(plan)} between={between} />
      </div>

      {outside.length > 0 && (
        <div className={NOTICE} role="note">
          <p className={ROW_NAME}>Outside the trip dates</p>
          <p>
            {outside.length === 1 ? "1 thing is" : `${outside.length} things are`} on days no longer in this trip. They’re kept. Open one to move it.
          </p>
          <ul className={PLAIN_LIST}>
            {outside.map((i) => (
              <li key={i.id}>
                <a href={tripHref(tripId, i.slot.day!)}>
                  {formatDay(i.slot.day!)}: {i.text || "(no words)"}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <OfflineCheck device={device} tripId={tripId} plan={plan} />

      <div id="trip-people">
        <ShareTrip device={device} tripId={tripId} plan={plan} />
      </div>

      <TripDetails device={device} tripId={tripId} handle={handle} plan={plan} />
    </section>
  )
}

// ---------------------------------------------------------------- design 12: the days and the picked day

/** The picked day, kept while you open a day and come back. Today if it's a trip day, else the first. */
const pickedDays = new Map<string, string>()
function usePickedDay(tripId: string, days: string[]): [string, (d: string) => void] {
  const [, rerender] = useState(0)
  const kept = pickedDays.get(tripId)
  const today = todayString()
  const day = kept && days.includes(kept) ? kept : days.includes(today) ? today : days[0] ?? ""
  return [
    day,
    (d) => {
      pickedDays.set(tripId, d)
      rerender((n) => n + 1)
    },
  ]
}

export function Chevron() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 4L12 9L7 14" />
    </svg>
  )
}

/** Every day of the trip as a square, its weekday above. Longer trips scroll sideways. */
/** On a tablet lying down the squares become rows, with the weekday and the day's name inside (tablet design 12). */
function DayStrip({ days, picked, onPick, titles }: { days: string[]; picked: string; onPick: (d: string) => void; titles: Record<string, string> }) {
  const strip = useRef<HTMLDivElement>(null)
  // Bring the picked day into view when the screen opens.
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div
      className="day-strip-row flex gap-1 mt-[14px] -mx-gutter pr-gutter pl-[22px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      ref={strip}
      role="group"
      aria-label="Days of the trip"
    >
      {days.map((d) => (
        <div key={d} className="day-strip-day flex-none w-[46px] grid justify-items-center tablet-portrait:flex-[1_0_72px] tablet-portrait:w-auto">
          <span className="day-strip-week h-[22px] text-muted text-14 leading-[1.35]" aria-hidden="true">
            {formatWeekday(d)}
          </span>
          <button
            type="button"
            className="day-square group w-[46px] h-[46px] pt-nudge px-0 pb-0 border-0 rounded bg-clay cursor-pointer [transition:background_0.15s,color_0.15s] aria-pressed:bg-day-picked tablet-portrait:w-full tablet-portrait:h-[86px]"
            aria-pressed={d === picked}
            aria-label={formatLongDay(d)}
            onClick={() => onPick(d)}
          >
            <span className="leading-[1.2] group-aria-pressed:border-b-[1.5px] group-aria-pressed:border-current">{formatDayNumber(d)}</span>
            <span className="day-square-week hidden leading-[1.2]" aria-hidden="true">
              {formatWeekday(d)}
            </span>
            <span className="day-square-title hidden leading-[1.2]" aria-hidden="true">
              {titles[d] ?? ""}
            </span>
          </button>
        </div>
      ))}
    </div>
  )
}

/** The picked day: its title, what's planned, the stay, and where to go next. */
function DayPanel({ tripId, plan, me, day }: { tripId: string; plan: PlanDoc; me: string; day: string | null }) {
  const items = itemsOn(plan, day)
  const stays = items.filter((i) => i.kind === "stay")
  // One line, as in the design: the last idea or note of the day. The day has the rest.
  const notes = items.filter((i) => i.kind !== "stay").slice(-1)
  const title = day ? plan.dayTitles[day] || formatMidDay(day) : "Not on a day yet"
  const sub = day && plan.dayTitles[day] ? `${formatMidDay(day)}. ${countLabel(items.length)}` : countLabel(items.length)

  return (
    <div className="day-panel mt-5 pt-[15px] border-t border-line-soft">
      <motion.div key={day ?? "none"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
        <h2 className="day-panel-title m-0 text-[25px] font-light leading-[1.35]">{title}</h2>
        <p className="mt-[3px] text-muted text-15 leading-[1.35]">{sub}</p>
        {notes.map((i) => (
          <p key={i.id} className="mt-[3px] text-muted text-15 leading-[1.35]">
            {whoAdded(plan, i, me)}: {i.text || i.place?.name || "(no words)"}
          </p>
        ))}
        {stays.length > 0 && <p className="mt-[3px] text-15 leading-[1.35]">{stayWords(plan, stays, me, tripId, day)}</p>}
        {/* The whole day, shown only on a tablet lying down (tablet design 12). */}
        {items.length > 0 && (
          <ul className="day-panel-items hidden" aria-label="The whole day">
            {items.map((i) => (
              <li key={i.id}>
                <span className={`day-panel-time ${FIGURE}`}>{i.time && <PlanTime local={i.time.local} />}</span>
                <span className="day-panel-what">{i.text || i.place?.name || "(no words)"}</span>
              </li>
            ))}
          </ul>
        )}
      </motion.div>
      <nav className="day-buttons grid grid-cols-3 gap-[13px] mt-3 pt-6 border-t border-line-soft" aria-label="This day and trip">
        <a className={BUTTON_SECONDARY} href={tripHref(tripId, day ?? "none")}>
          Day
        </a>
        <a className={BUTTON_SECONDARY} href={moneyHref(tripId)}>
          Money
        </a>
        <a className={BUTTON_SECONDARY} href={peopleHref(tripId)}>
          People
        </a>
      </nav>
    </div>
  )
}

/** "Rooms in Vienna, booked by Jonas", or a warning when two are booked. */
function stayWords(plan: PlanDoc, stays: PlanItem[], me: string, tripId: string, day: string | null): React.ReactNode {
  const name = (id: string) => (id === me ? "you" : plan.members[id]?.name || "someone")
  const booked = stays.filter((s) => Object.values(s.claims).includes("booked"))
  if (booked.length >= 2) {
    return (
      <a className="day-clash inline-flex items-center min-h-touch text-16 underline-offset-[3px]" href={clashHref(tripId, day ?? "none")}>
        Two bookings, pick one
      </a>
    )
  }
  if (stays.length >= 2 && booked.length === 0) return `${stays.length} ideas, none booked yet`
  const s = booked[0] ?? stays[0]!
  const what = s.text || s.place?.name || "A place to stay"
  const bookedBy = Object.entries(s.claims).find(([, c]) => c === "booked")?.[0]
  const booking = Object.entries(s.claims).find(([, c]) => c === "booking")?.[0]
  if (bookedBy) return `${what}, booked by ${name(bookedBy)}`
  if (booking) return `${what}, ${name(booking)} ${booking === me ? "are" : "is"} booking it`
  return `${what}, not booked yet`
}

function TripDetails({ device, tripId, handle, plan }: { device: Device; tripId: string; handle: TripHandle; plan: PlanDoc }) {
  const [open, setOpen] = useState(false)
  const [f, set] = useState<TripFields>(() => fromPlan(plan))
  const [error, setError] = useState("")
  // The details as they were when the form opened. Saving writes only what
  // changed since, so someone else's change made meanwhile isn't put back.
  const opened = useRef<TripFields>(f)
  // Its own days aren't taken: they are the ones being changed. Other trips
  // count only once the dates change, so a trip that already shares days
  // (from before this check, or a friend's change) can still be renamed.
  const others = useTakenDays(device, tripId)
  const taken = f.start !== opened.current.start || f.end !== opened.current.end ? others : []

  useEffect(() => {
    if (!open) return
    const now = fromPlan(plan)
    opened.current = now
    set(now)
    // Fill the form when it opens, not on every remote change while typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const checked = checkFields(f, taken)
    if ("error" in checked) return setError(checked.error)
    setError("")
    const was = opened.current
    // Close only once it is stored: the error shows only while it is open.
    void keep(
      changePlan(handle, (d) => {
        if (tripName(f) !== tripName(was)) setPlanName(tripName(f))(d)
        if (f.start !== was.start || f.end !== was.end) setPlanDates(checked.dates)(d)
        if (JSON.stringify(f.where) !== JSON.stringify(was.where)) setPlanWhere(f.where)(d)
        for (const k of TRIP_KINDS) if (f.kinds.includes(k) !== was.kinds.includes(k)) setTripKind(k, f.kinds.includes(k))(d)
      }),
      setError,
      `${couldntStore()} Nothing was changed.`,
    ).then((ok) => ok && setOpen(false))
  }

  return (
    <details className="trip-details mt-6" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className={`${OUTLINE_BUTTON} list-none w-full flex items-center justify-center select-none [&::-webkit-details-marker]:hidden`}>Change trip details</summary>
      {open && (
        <motion.form className="mt-4" onSubmit={save} noValidate {...expand} style={{ overflow: "hidden" }}>
          <NameField f={f} set={set} />
          <WhereField f={f} set={set} />
          <DateFields f={f} set={set} taken={taken} />
          <KindChoices f={f} set={set} />
          {error && (
            <p className={ERROR_TEXT} role="alert">
              {buttonError(error, f, taken)}
            </p>
          )}
          <div className={STACK}>
            <button className={BUTTON}>Save changes</button>
          </div>
          <button
            type="button"
            className={TEXT_BUTTON_LINK}
            onClick={async () => {
              setError("")
              if (await keep(archiveTrip(device, tripId, true), setError, `${couldntStore()} The trip is still in your list.`)) goTo("trips")
            }}
          >
            Archive this trip
          </button>
          <p className={HINT}>Archiving hides it from your trips. Nothing is deleted.</p>
        </motion.form>
      )}
    </details>
  )
}

/** A trip named after its place starts with an empty name, so it follows a new place. */
function fromPlan(plan: PlanDoc): TripFields {
  return { name: plan.name === plan.where?.name ? "" : plan.name, place: plan.where?.name ?? "", start: plan.dates?.start ?? "", end: plan.dates?.end ?? "", kinds: activeKinds(plan), where: plan.where ?? null }
}

/** The trip's place and every item's place, exactly as picked. */

/** "12 of 48 replied", or how to start. */
function guestLine(plan: PlanDoc): string {
  const r = replies(plan)
  if (r.invited === 0) return "Add guests and send their pages"
  return `${r.invited - r.noReply.length} of ${r.invited} replied`
}
