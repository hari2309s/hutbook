import { archivedTrips, type PersonalDoc, type PlanDoc } from "@hutbook/core"
import { ALERT, ARCHIVED, BUTTON, ERROR_TEXT, ICON_BUTTON, OUTLINE_BUTTON, PLAIN_LIST, STACK } from "../ui/classes.js"
import { motion } from "motion/react"
import { useState } from "react"
import { appear, stagger } from "../motion.js"
import { goTo, tripHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { keep } from "../sync/saving.js"
import { useSetup } from "../platform/setup.js"
import { hrefFor } from "../nav.js"
import { archiveTrip, useDoc, useTripLists } from "../sync/trips.js"
import { formatDay, formatDayNumber, formatMonthShort, formatRange, formatWeekday, todayString, tripLine, tripWhen, type TripWhen } from "./format.js"
import { OpenTripFile, SaveAllTrips } from "./TripFiles.js"
import { Overview } from "../maps/Overview.js"
import type { OverviewPlace } from "../maps/OverviewMap.js"
import { tripPoints } from "./points.js"
import { Headline } from "../Headline.js"
import { StoredLine } from "./StoredLine.js"
import { deviceWord } from "../deviceWord.js"

// Your trips: design 09, or 08 when there are none (D31). The world map at
// the top shows every trip's places.

export function Home({ device }: { device: Device }) {
  const lists = useTripLists(device)
  const setup = useSetup()
  const personal = useDoc<PersonalDoc>(device.personal)

  if (lists.state === "opening") return null
  if (lists.state === "failed") return <p className={ALERT}>{lists.error}</p>

  const active = lists.value.trips.filter((t) => !t.archived)
  const unreadable = lists.value.unreadable.length > 0 && <UnreadableTrips count={lists.value.unreadable.length} />
  const archivedCount = personal ? archivedTrips(personal).length : 0
  // Under way and coming up first, the soonest on top; then trips with no
  // dates; past trips last, the latest on top.
  const today = todayString()
  const order: Record<TripWhen, number> = { now: 0, coming: 1, undated: 2, past: 3 }
  const sorted = active
    .map((t) => ({ ...t, timing: tripWhen(t.plan.dates, today) }))
    .sort((a, b) => {
      const s = (t: typeof a) => t.plan.dates?.start ?? ""
      if (a.timing.when !== b.timing.when) return order[a.timing.when] - order[b.timing.when]
      return a.timing.when === "past" ? s(b).localeCompare(s(a)) : s(a).localeCompare(s(b))
    })
  const next = sorted.find((t) => t.timing.when === "now") ?? sorted.find((t) => t.timing.when === "coming")
  const archivedList = archivedCount > 0 && <ArchivedTrips device={device} count={archivedCount} />


  if (active.length === 0) {
    return (
      <motion.section aria-label="Your trips" className="home empty-trips" {...appear}>
        <Overview places={[]} label="World map, no trips yet" locate={false} />
        <Headline plain="No" serif="trips yet" />
        <p className="mt-3 text-17 leading-[1.4]">Start with a place, or just a month and an idea. You can fill in the rest later.</p>
        <div className="grid gap-3 mt-8">
          <button className={BUTTON} onClick={() => goTo("new")}>
            Plan a trip
          </button>
          <OpenTripFile device={device} label="I have an invite" />
        </div>
        {unreadable}
        {archivedList}
      </motion.section>
    )
  }

  return (
    <section aria-label="Your trips" className="home">
      <Overview places={overviewPlaces(active)} label="World map with your trips" locate={false} />
      {/* Left of Settings, which has the top right corner on a phone (D45). */}
      <a className={`${ICON_BUTTON} home-search absolute z-2 top-[calc(20px+env(safe-area-inset-top))] right-[72px]`} href={hrefFor("search")} aria-label="Search">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="10" cy="10" r="6.5" />
          <path d="M15 15L19 19" />
        </svg>
      </a>
      <Headline plain="Your" serif="trips" />
      <a className="home-search-field hidden tablet:flex items-center h-12 mt-4 mb-3 pt-nudge px-[14px] border border-field-edge rounded text-16 no-underline hover:border-ink" href={hrefFor("search")}>
        Search trips, places, bookings
      </a>
      {/* One list per kind of trip, each under its own small heading (D49). */}
      {GROUPS.map(([when, heading]) => [when, heading, sorted.filter((t) => t.timing.when === when)] as const)
        .filter(([, , group]) => group.length > 0)
        .map(([when, heading, group], g) => {
          const start = sorted.indexOf(group[0]!)
          return (
            <section key={when} aria-label={heading} className={g === 0 ? "mt-[14px]" : "mt-7"}>
              <h2 className="m-0 pb-2 pt-nudge text-15 font-normal text-muted">{heading}</h2>
              {/* Going on now, the row is highlighted, so it needs no line under it. */}
              <ul className={`m-0 p-0 list-none${when === "now" ? "" : " border-b border-line-soft"}`}>
                {group.map(({ id, plan, timing }, n) => (
                  <TripRow key={id} id={id} plan={plan} label={timing.label} when={timing.when} me={device.identity.deviceId} n={start + n} />
                ))}
              </ul>
            </section>
          )
        })}
      {unreadable}
      <StoredLine className="home-saved text-14 leading-[1.35] tablet:hidden" />
      <div className={STACK}>
        <button className={BUTTON} onClick={() => goTo("new")}>
          Plan a trip
        </button>
        <OpenTripFile device={device} />
      </div>
      <SaveAllTrips device={device} />
      {archivedList}
      {next && <NextCard id={next.id} plan={next.plan} me={device.identity.deviceId} now={next.timing.when === "now"} />}
    </section>
  )
}

/**
 * Trips on this phone that fail the load check (sync/trips.ts), said in one
 * quiet line rather than left out without a word. Tapping it says what can
 * be done. The trips themselves are kept as they are: never changed or deleted.
 */
function UnreadableTrips({ count }: { count: number }) {
  const device = deviceWord()
  const words =
    count === 1
      ? {
          line: `1 trip on this ${device} can’t be read.`,
          kept: `Something in it is broken, so it’s left out rather than shown wrong. It stays on this ${device} as it is. Nothing is changed or deleted, and a new recovery file keeps it too.`,
          help: "If someone shared it with you, ask whether it opens for them, and check you both have the latest app. Once it’s put right, it comes back here by itself the next time you sync.",
        }
      : {
          line: `${count} trips on this ${device} can’t be read.`,
          kept: `Something in them is broken, so they’re left out rather than shown wrong. They stay on this ${device} as they are. Nothing is changed or deleted, and a new recovery file keeps them too.`,
          help: "If someone shared them with you, ask whether those trips open for them, and check you both have the latest app. Once they’re put right, they come back here by themselves the next time you sync.",
        }
  return (
    <details className="home-unreadable mt-2 text-muted text-15 leading-[1.4]">
      <summary className="min-h-touch flex items-center pt-nudge cursor-pointer">{words.line}</summary>
      <p>{words.kept}</p>
      <p>{words.help}</p>
    </details>
  )
}

/** Archived trips: their plans open only once the list is opened, not with the app. */
function ArchivedTrips({ device, count }: { device: Device; count: number }) {
  const [open, setOpen] = useState(false)
  return (
    <details className={ARCHIVED} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Archived trips ({count})</summary>
      {open && <ArchivedList device={device} />}
    </details>
  )
}

function ArchivedList({ device }: { device: Device }) {
  const [error, setError] = useState("")
  const lists = useTripLists(device, { archived: true })
  const personal = useDoc<PersonalDoc>(device.personal)
  if (lists.state !== "open" || !personal) return null
  const plans = new Map(lists.value.trips.map((t) => [t.id, t.plan]))
  const unreadable = new Set(lists.value.unreadable)
  const restore = (id: string) => {
    setError("")
    void keep(archiveTrip(device, id, false), setError)
  }
  return (
    <>
      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}
      <ul className={PLAIN_LIST}>
        {archivedTrips(personal).map(({ id }) => (
          <li key={id} className="archived-row">
            {/* Archived trips are quiet: the name and dates in the quieter colour (D49). */}
            <span className="text-muted">
              <span className="block">{plans.get(id)?.name ?? (unreadable.has(id) ? `A trip this ${deviceWord()} can’t read` : `A trip not on this ${deviceWord()}`)}</span>
              {plans.get(id) && <span className="block text-14 leading-[1.35]">{formatRange(plans.get(id)!.dates)}</span>}
            </span>
            <button type="button" className={OUTLINE_BUTTON} onClick={() => restore(id)}>
              Bring back
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The next trip, on a card over the map. Shown only on a tablet lying down (tablet design 09). */
function NextCard({ id, plan, me, now }: { id: string; plan: PlanDoc; me: string; now: boolean }) {
  const others = Object.entries(plan.members)
    .filter(([person]) => person !== me)
    .map(([, m]) => m.name)
    .filter(Boolean)
  const range = formatRange(plan.dates)
  return (
    <motion.aside
      className="hidden tablet:flex fixed z-1 left-[calc(var(--map-left)+24px)] right-6 bottom-[calc(24px+env(safe-area-inset-bottom))] items-center gap-6 py-[22px] px-6 rounded bg-page"
      aria-label={now ? "Under way" : "Next trip"}
      {...appear}
    >
      <div className="flex-1 min-w-0">
        <h2 className="m-0 overflow-hidden font-serif text-[38px] font-light leading-[1.1] tracking-[-0.02em] text-serif whitespace-nowrap text-ellipsis">{plan.name || "This trip"}</h2>
        <p className="home-next-line text-16 leading-[1.35]">
          {range}
          {others.length > 0 ? `, with ${peopleWords(others)}` : ""}
        </p>
      </div>
      <a className={`${BUTTON} home-next-open`} href={tripHref(id)}>
        Open
      </a>
    </motion.aside>
  )
}

/** "Clara and Jonas", "Clara, Jonas and Mia". */
export function peopleWords(names: string[]): string {
  if (names.length === 0) return "Just you"
  if (names.length === 1) return names[0]!
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

/** The kinds of trip in the list, in order, each under its heading (D49). */
const GROUPS: [TripWhen, string][] = [
  ["now", "Now"],
  ["coming", "Coming up"],
  ["undated", "No dates yet"],
  ["past", "Finished"],
]

/**
 * One trip in the list (D49). Going on now, the row is highlighted and its
 * line is in ink. Finished, it is quieter: its date and name in the quieter
 * colour, and its places outlined instead of filled.
 */
function TripRow({ id, plan, label, when, me, n }: { id: string; plan: PlanDoc; label: string; when: TripWhen; me: string; n: number }) {
  const others = Object.entries(plan.members)
    .filter(([person]) => person !== me)
    .map(([, m]) => m.name)
    .filter(Boolean)
  const sub = tripLine(when, label, peopleWords(others))
  const places = placeTags(plan)
  const now = when === "now"
  const past = when === "past"
  return (
    <motion.li layout {...stagger(n)}>
      <a
        className={`grid grid-cols-[48px_52px_minmax(0,1fr)] grid-rows-[auto_auto_auto] content-start min-h-[76px] pt-[17px] pb-2 no-underline ${
          now ? "-mx-3 px-3 pb-3 rounded bg-highlight" : "border-t border-line-soft"
        }`}
        href={tripHref(id)}
        aria-label={`${plan.name}, ${formatRange(plan.dates)}.${places.length ? ` ${places.join(", ")}.` : ""} ${sub}`}
      >
        <span className={`row-[1/span_3] pt-[3px] font-serif font-light text-40 leading-none tracking-[-0.03em] ${past ? "text-muted" : "text-figure"}`} aria-hidden="true">
          {plan.dates ? formatDayNumber(plan.dates.start) : "–"}
        </span>
        <span className="row-[1/span_3] flex flex-col pt-[3px] text-muted text-14 leading-page" aria-hidden="true">
          {plan.dates ? (
            <>
              <span>{formatWeekday(plan.dates.start)}</span>
              <span>{formatMonthShort(plan.dates.start)}</span>
            </>
          ) : (
            <span>No dates</span>
          )}
        </span>
        <span className={`col-[3] text-20 leading-[1.35] overflow-hidden text-ellipsis whitespace-nowrap ${past ? "text-muted" : "text-ink"}`}>{plan.name}</span>
        {places.length > 0 && (
          <span className="col-[3] flex flex-wrap gap-[6px] mt-[3px] mb-[5px]" aria-hidden="true">
            {places.map((p) => (
              <span
                key={p}
                className={`pt-[3px] px-2 pb-px rounded text-14 leading-[1.35] whitespace-nowrap ${
                  past ? "border border-line-soft text-muted" : now ? "bg-page text-ink" : "bg-highlight text-ink"
                }`}
              >
                {p}
              </span>
            ))}
          </span>
        )}
        <span className={`col-[3] text-14 leading-[1.35] ${now ? "text-ink" : "text-muted"}`}>{sub}</span>
      </a>
    </motion.li>
  )
}

/**
 * The towns a trip goes to, as tags under its name: its Where, then each
 * place in the plan in day order, once each. Three at most, then "+ 2 more".
 * A place already in the trip's name isn't repeated.
 */
function placeTags(plan: PlanDoc): string[] {
  const items = Object.values(plan.items)
    .filter((i) => !i.archived && i.place)
    .sort((a, b) => (a.slot.day ?? "~").localeCompare(b.slot.day ?? "~") || a.slot.order.localeCompare(b.slot.order))
  const title = plan.name.toLocaleLowerCase()
  const seen = new Set<string>()
  const names: string[] = []
  for (const full of [plan.where?.name, ...items.map((i) => i.place!.name)]) {
    const name = full?.split(",")[0]?.trim()
    const k = name?.toLocaleLowerCase()
    if (!name || !k || seen.has(k)) continue
    seen.add(k)
    if (!title.includes(k)) names.push(name)
  }
  return names.length > 3 ? [...names.slice(0, 3), `+ ${names.length - 3} more`] : names
}

/** Every trip's places, the first one named after the trip. Tapping opens it. */
function overviewPlaces(trips: { id: string; plan: PlanDoc }[]): OverviewPlace[] {
  return trips.flatMap(({ id, plan }) => tripPoints(plan).map((p, i) => ({ lat: p.lat, lon: p.lon, label: i === 0 ? plan.name : undefined, tripId: id })))
}
