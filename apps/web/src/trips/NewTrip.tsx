import { TRIP_KINDS, type Place, type TripKind } from "@hutbook/core"
import { useState } from "react"
import { goToTrip } from "../nav.js"
import type { Device } from "../sync/device.js"
import { createTrip } from "../sync/trips.js"
import { PlaceInput } from "../places/PlaceInput.js"
import { deviceWord } from "../deviceWord.js"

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

/** Short words for a kind, on the labels in Your trips. */
export const KIND_TAGS: Record<TripKind, string> = {
  remote: "Far from roads",
  train: "Train",
  car: "Car",
  family: "Family",
  celebration: "Celebration",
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
    <label className="field">
      <span className="field-label">Trip name</span>
      <input
        className="input"
        value={f.name}
        maxLength={80}
        placeholder={f.place.trim().split(",")[0] || "Summer in the Alps"}
        onChange={(e) => set({ ...f, name: e.target.value })}
      />
      <span className="hint field-hint">Leave it empty to call it after the place.</span>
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

/** Checks the fields. Returns words for the person, or the dates to store. */
export function checkFields(f: TripFields): { error: string } | { dates: { start: string; end: string } | null } {
  if (!tripName(f)) return { error: "Add where, or when, to start." }
  if (!f.start && !f.end) return { dates: null }
  const start = f.start || f.end
  const end = f.end || f.start
  if (end < start) return { error: "The last day is before the first day." }
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1
  if (days > 366) return { error: "A trip can be at most a year long." }
  return { dates: { start, end } }
}

/** "When": the first and last day, side by side under one label. */
export function DateFields({ f, set }: { f: TripFields; set: (f: TripFields) => void }) {
  return (
    <div className="field when-field" role="group" aria-labelledby="when-label">
      <span className="field-label" id="when-label">
        When
      </span>
      <div className="date-pair">
        <input className="input" type="date" aria-label="First day" value={f.start} onChange={(e) => set({ ...f, start: e.target.value })} />
        <span className="date-to" aria-hidden="true">
          to
        </span>
        <input className="input" type="date" aria-label="Last day" value={f.end} min={f.start || undefined} onChange={(e) => set({ ...f, end: e.target.value })} />
      </div>
    </div>
  )
}

export function KindChoices({ f, set }: { f: TripFields; set: (f: TripFields) => void }) {
  const toggle = (k: TripKind) => set({ ...f, kinds: f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k] })
  return (
    <fieldset className="kinds">
      <legend className="kinds-title">What kind of trip is it?</legend>
      <p className="kinds-sub">Pick any that fit. Each one adds its tools.</p>
      <div className="kinds-list">
        {TRIP_KINDS.map((k) => (
          <button key={k} type="button" role="checkbox" aria-checked={f.kinds.includes(k)} className="tick-row" onClick={() => toggle(k)}>
            <span>
              <span className="tick-row-name">{KIND_LABELS[k]}</span>
              <span className="tick-row-sub">{KIND_DETAILS[k]}</span>
            </span>
            <TickBox on={f.kinds.includes(k)} />
          </button>
        ))}
      </div>
      <p className="kinds-sum" aria-live="polite">
        {f.kinds.length === 0 ? "Nothing chosen: you get a plain plan" : `${f.kinds.length} ${f.kinds.length === 1 ? "kind" : "kinds"} chosen`}. You can change this at any time.
      </p>
    </fieldset>
  )
}

/** The square tick box from the designs: ink when ticked, with a light tick. */
export function TickBox({ on }: { on: boolean }) {
  return (
    <span className={`tick-box${on ? " on" : ""}`} aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9.5L7.5 14L15 4.5" />
      </svg>
    </span>
  )
}

export function NewTrip({ device }: { device: Device }) {
  const [f, set] = useState<TripFields>(emptyFields)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const checked = checkFields(f)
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
      <DateFields f={f} set={set} />
      <KindChoices f={f} set={set} />
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="stack">
        <button className="button" disabled={busy}>
          {busy ? "Storing…" : "Start planning"}
        </button>
      </div>
    </form>
  )
}
