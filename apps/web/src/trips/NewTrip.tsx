import { TRIP_KINDS, type Place, type TripKind } from "@hutbook/core"
import { BUTTON, ERROR_TEXT, FIELD, FIELD_LABEL, HINT, INPUT, STACK, TICK_ROW, TICK_ROW_NAME, TICK_ROW_SUB } from "../ui/classes.js"
import { useEffect, useMemo, useState } from "react"
import { goToTrip } from "../nav.js"
import { clearPlanned, plannedDates } from "./plannedDates.js"
import type { Device } from "../sync/device.js"
import { createTrip, useMyTrips, type TripSummary } from "../sync/trips.js"
import { formatRange } from "./format.js"
import { PlaceInput } from "../places/PlaceInput.js"
import { deviceWord } from "../deviceWord.js"
import { TickBox } from "../ui/Tick.js"

// Design 11 (D31): where, when and what kind. "When" is two date boxes side
// by side, so the phone's own date picker does the work and the days can be
// listed. A name is asked for first; left empty, the trip is named after its place.

/** What each kind adds, in the words of design 08. Some tools are still to come. */
const KIND_DETAILS: Record<TripKind, string> = {
  remote: "Offline check, true maps, trusted contact",
  train: "Legs, connections, stays",
  car: "Drive legs, driver swaps, charging stops",
  family: "Packing lists, shorter days",
  celebration: "Guest page and replies",
}

export const KIND_LABELS: Record<TripKind, string> = {
  remote: "Far from roads",
  train: "By train",
  car: "By car",
  family: "With kids or grandparents",
  celebration: "A celebration",
}

/** `place` is the text in the Where field; `where` is set once a suggestion is picked. */
export type TripFields = { name: string; place: string; start: string; end: string; kinds: TripKind[]; where: Place | null }

export const emptyFields: TripFields = { name: "", place: "", start: "", end: "", kinds: [], where: null }

/** The trip's own name. Empty means "use the place". */
export function NameField({ f, set }: { f: TripFields; set: (f: TripFields) => void }) {
  return (
    <label className={FIELD}>
      <span className={FIELD_LABEL}>Trip name</span>
      <input
        className={INPUT}
        value={f.name}
        maxLength={80}
        placeholder={f.place.trim().split(",")[0] || "Summer in the Alps"}
        onChange={(e) => set({ ...f, name: e.target.value })}
      />
      <span className={`${HINT} field-hint in-[.new-trip]:mb-[10px]`}>Leave it empty to call it after the place.</span>
    </label>
  )
}

/** "Where", with place suggestions. Typing after a pick drops the picked place. */
export function WhereField({ f, set }: { f: TripFields; set: (f: TripFields) => void }) {
  return (
    <PlaceInput
      label="Where"
      value={f.place}
      picked={f.where}
      onChange={(place) => set({ ...f, place, where: null })}
      onPick={(hit) => set({ ...f, place: hit.name, where: hit })}
    />
  )
}

/** The name to store: the one typed, else the place, else the month. */
export function tripName(f: TripFields): string {
  const start = f.start || f.end
  const month = start ? new Date(`${start}T12:00:00`).toLocaleDateString("en-GB", { month: "long" }) : ""
  return f.name.trim() || f.place.trim() || (month ? `A trip in ${month}` : "")
}

/** Another trip's days. A day belongs to one trip only. */
export type TakenDays = { name: string; start: string; end: string }

/** The days your other trips have. Archived trips, and `except` (the trip being changed), take none. */
export function takenDays(trips: readonly TripSummary[], except?: string): TakenDays[] {
  const taken: TakenDays[] = []
  for (const t of trips) if (t.id !== except && !t.archived && t.plan.dates) taken.push({ name: t.plan.name || "Another trip", ...t.plan.dates })
  return taken
}

/** Your other trips, for the date checks. None until the list has opened. */
export function useTakenDays(device: Device, except?: string): TakenDays[] {
  const trips = useMyTrips(device)
  return useMemo(() => (trips.state === "open" ? takenDays(trips.value, except) : []), [trips, except])
}

const dayBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/** What's wrong with the days, in words, or "" if nothing. One day alone is a one-day trip. */
export function datesProblem(f: Pick<TripFields, "start" | "end">, taken: readonly TakenDays[] = []): string {
  if (!f.start && !f.end) return ""
  const start = f.start || f.end
  const end = f.end || f.start
  if (end < start) return "The last day is before the first day."
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1
  if (days > 366) return "A trip can be at most a year long."
  const other = taken.find((t) => t.start <= end && t.end >= start)
  if (other) return `“${other.name}” already has ${formatRange(other)}. A day can be part of only one trip.`
  return ""
}

/** The words by the button. A problem with the days is already said under them, so point there. */
export function buttonError(error: string, f: TripFields, taken: readonly TakenDays[]): string {
  return error && error === datesProblem(f, taken) ? "Check the days under “When”." : error
}

/** Checks the fields. Returns words for the person, or the dates to store. */
export function checkFields(f: TripFields, taken: readonly TakenDays[] = []): { error: string } | { dates: { start: string; end: string } | null } {
  if (!tripName(f)) return { error: "Add where, or when, to start." }
  const problem = datesProblem(f, taken)
  if (problem) return { error: problem }
  if (!f.start && !f.end) return { dates: null }
  return { dates: { start: f.start || f.end, end: f.end || f.start } }
}

/**
 * "When": the first and last day, side by side under one label. The phone's
 * own picker can't grey out single days, so a day another trip has is
 * caught as soon as it's picked, and said under the boxes. The last day
 * can't go before the first, or past the day before the next trip.
 */
export function DateFields({ f, set, taken = [] }: { f: TripFields; set: (f: TripFields) => void; taken?: readonly TakenDays[] }) {
  const next = f.start ? taken.filter((t) => t.start > f.start).sort((a, b) => (a.start < b.start ? -1 : 1))[0] : undefined
  const problem = datesProblem(f, taken)
  return (
    <div className={`${FIELD} in-[.new-trip]:mt-[13px]`} role="group" aria-labelledby="when-label">
      <span className={FIELD_LABEL} id="when-label">
        When
      </span>
      <div className="date-pair grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <input
          className={INPUT}
          type="date"
          aria-label="First day"
          value={f.start}
          max={!f.start && f.end ? f.end : undefined}
          // A last day now before the first is cleared, to be picked again.
          onChange={(e) => set({ ...f, start: e.target.value, end: e.target.value && f.end && f.end < e.target.value ? "" : f.end })}
        />
        <span className="text-muted text-15" aria-hidden="true">
          to
        </span>
        <input
          className={INPUT}
          type="date"
          aria-label="Last day"
          value={f.end}
          min={f.start || undefined}
          max={next ? dayBefore(next.start) : undefined}
          onChange={(e) => set({ ...f, end: e.target.value })}
        />
      </div>
      <p className={`${ERROR_TEXT} text-14 leading-[1.35] mt-1.5 empty:hidden`} aria-live="polite">
        {problem}
      </p>
    </div>
  )
}

export function KindChoices({ f, set }: { f: TripFields; set: (f: TripFields) => void }) {
  const toggle = (k: TripKind) => set({ ...f, kinds: f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k] })
  return (
    <fieldset className="mt-6 mx-0 mb-0 p-0 border-0 in-[.new-trip]:mt-[21px]">
      <legend className="p-0 text-20 leading-[1.35]">What kind of trip is it?</legend>
      <p className="text-muted text-14 leading-[1.35]">Pick any that fit. Each one adds its tools.</p>
      <div className="kinds-list">
        {TRIP_KINDS.map((k) => (
          <button key={k} type="button" role="checkbox" aria-checked={f.kinds.includes(k)} className={TICK_ROW} onClick={() => toggle(k)}>
            <span>
              <span className={TICK_ROW_NAME}>{KIND_LABELS[k]}</span>
              <span className={TICK_ROW_SUB}>{KIND_DETAILS[k]}</span>
            </span>
            <TickBox on={f.kinds.includes(k)} />
          </button>
        ))}
      </div>
      <p className="mt-[13px] text-muted text-14 leading-[1.35]" aria-live="polite">
        {f.kinds.length === 0 ? "Nothing chosen: you get a plain plan" : `${f.kinds.length} ${f.kinds.length === 1 ? "kind" : "kinds"} chosen`}. You can change this at any time.
      </p>
    </fieldset>
  )
}

export function NewTrip({ device }: { device: Device }) {
  // Days picked on the calendar come in already filled (D45).
  const [f, set] = useState<TripFields>(() => {
    const picked = plannedDates()
    return picked ? { ...emptyFields, ...picked } : emptyFields
  })
  useEffect(clearPlanned, [])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const taken = useTakenDays(device)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const checked = checkFields(f, taken)
    if ("error" in checked) return setError(checked.error)
    setError("")
    setBusy(true)
    try {
      const id = await createTrip(device, { name: tripName(f), dates: checked.dates, kinds: f.kinds, ...(f.where ? { where: f.where } : {}) })
      goToTrip(id)
    } catch {
      setError(`This ${deviceWord()} couldn’t store the trip. Nothing was saved. Try again.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form aria-label="Plan a trip" className="new-trip" onSubmit={submit} noValidate>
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
        <button className={BUTTON} disabled={busy}>
          {busy ? "Storing…" : "Start planning"}
        </button>
      </div>
    </form>
  )
}
