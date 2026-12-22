import { TRIP_KINDS, type Place, type TripKind } from "@hutbook/core"
import { useState } from "react"
import { goToTrip } from "../nav.js"
import type { Device } from "../sync/device.js"
import { createTrip } from "../sync/trips.js"
import { PlaceInput } from "../places/PlaceInput.js"

// Design 08-New. "When" is two date fields, so the phone's own date picker
// does the work and the days can be listed.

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

export type TripFields = { name: string; start: string; end: string; kinds: TripKind[]; where: Place | null }

/** "Where", with place suggestions. Typing after a pick drops the picked place. */
export function WhereField({ f, set }: { f: TripFields; set: (f: TripFields) => void }) {
  return (
    <PlaceInput
      label="Where"
      value={f.name}
      picked={f.where}
      onChange={(name) => set({ ...f, name, where: null })}
      onPick={(hit) => set({ ...f, name: hit.name, where: hit })}
    />
  )
}

/** Checks the fields. Returns words for the person, or the dates to store. */
export function checkFields(f: TripFields): { error: string } | { dates: { start: string; end: string } | null } {
  if (!f.name.trim()) return { error: "Give the trip a name or a place." }
  if (!f.start && !f.end) return { dates: null }
  const start = f.start || f.end
  const end = f.end || f.start
  if (end < start) return { error: "The last day is before the first day." }
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1
  if (days > 366) return { error: "A trip can be at most a year long." }
  return { dates: { start, end } }
}

export function DateFields({ f, set }: { f: TripFields; set: (f: TripFields) => void }) {
  return (
    <div className="date-pair">
      <label className="field">
        <span className="field-label">First day</span>
        <input className="input" type="date" value={f.start} onChange={(e) => set({ ...f, start: e.target.value })} />
      </label>
      <label className="field">
        <span className="field-label">Last day</span>
        <input className="input" type="date" value={f.end} min={f.start || undefined} onChange={(e) => set({ ...f, end: e.target.value })} />
      </label>
    </div>
  )
}

export function KindChoices({ f, set }: { f: TripFields; set: (f: TripFields) => void }) {
  const toggle = (k: TripKind) => set({ ...f, kinds: f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k] })
  return (
    <fieldset className="kinds">
      <legend className="heading">What kind of trip is it?</legend>
      <p className="subtitle">Pick any that fit. Each one adds its tools.</p>
      <div className="rows">
        {TRIP_KINDS.map((k) => (
          <label key={k} className="row choice box-first">
            <input type="checkbox" checked={f.kinds.includes(k)} onChange={() => toggle(k)} />
            <span className="check-box" aria-hidden="true" />
            <span>
              <span className="row-name">{KIND_LABELS[k]}</span>
              <span className="row-sub">{KIND_DETAILS[k]}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="hint" aria-live="polite">
        {f.kinds.length === 0 ? "Nothing chosen: you get a plain plan" : `${f.kinds.length} ${f.kinds.length === 1 ? "kind" : "kinds"} chosen`}.
        {" "}You can change this at any time.
      </p>
    </fieldset>
  )
}

export function NewTrip({ device }: { device: Device }) {
  const [f, set] = useState<TripFields>({ name: "", start: "", end: "", kinds: [], where: null })
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const checked = checkFields(f)
    if ("error" in checked) return setError(checked.error)
    setError("")
    setBusy(true)
    try {
      const id = await createTrip(device, { name: f.name.trim(), dates: checked.dates, kinds: f.kinds, ...(f.where ? { where: f.where } : {}) })
      goToTrip(id)
    } catch {
      setError("This phone couldn’t store the trip. Nothing was saved. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form aria-label="Plan a trip" onSubmit={submit} noValidate>
      <WhereField f={f} set={set} />
      <p className="group-label spaced-top">When (you can leave this for later)</p>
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
