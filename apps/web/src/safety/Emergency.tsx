import type { CountryNumbers, PlanDoc, Position } from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { useState } from "react"
import { countryName } from "../places/search.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { USE_LABEL, useTripCountries } from "./numbers.js"
import { LocationError, phoneLocation } from "../platform/location.js"
import { recheckNetwork, useNetwork, type NetworkState } from "../platform/network.js"
import { clockTime } from "../trips/format.js"

// DRAFT. Design 46 (was 15). Rule 4: this app is not a rescue device, and
// emergency advice must not be written or changed without the owner. The
// wording below is copied from the design exactly, except the design's
// Greenland police number, left out because it is wrong for other places,
// and the design's "There is no phone signal on this trail", which the app
// can't know: it says instead whether this phone has internet, checked when.
// Shown only in draft builds (__SHOW_DRAFTS__, HUTBOOK_DRAFTS=1) until a mountain rescue
// organisation has reviewed it (open question in docs/ARCHITECTURE.md).

const STEPS: [string, string][] = [
  ["Press SOS on the beacon", "Keep it outside with a clear view of the sky."],
  ["Stay where you are", "If it’s safe. Get warm and dry, put on bright clothes."],
  ["Signal to people nearby", "Six whistles or torch flashes in a minute. Wait a minute. Repeat."],
]

const deg = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`

export function Emergency({ device, tripId }: { device: Device; tripId?: string }) {
  const [p, setP] = useState<{ state: "idle" } | { state: "looking" } | { state: "found"; at: Position } | { state: "failed"; message: string }>({ state: "idle" })
  const [copied, setCopied] = useState(false)
  const net = useNetwork()

  const update = async () => {
    // Still looking: the button stays where it is, focus and all, and waits.
    if (p.state === "looking") return
    setP({ state: "looking" })
    setCopied(false)
    recheckNetwork()
    try {
      setP({ state: "found", at: await phoneLocation.current() })
    } catch (e) {
      setP({ state: "failed", message: e instanceof LocationError ? e.message : "The phone couldn’t find its position." })
    }
  }

  const text = p.state === "found" ? `${deg(p.at.lat, "North", "South")}, ${deg(p.at.lon, "East", "West")}` : ""

  return (
    <section aria-label="Emergency" className="emergency">
      <p className="draft-flag" role="note">
        Draft: not reviewed by a rescue organisation. Not shown in the released app.
      </p>
      <h1 className="emergency-title">Use your satellite beacon</h1>
      <p className="emergency-lead" role="status">
        {netLine(net)}
      </p>

      <div className="position-box" aria-live="polite">
        {p.state === "found" ? (
          <>
            <p className="position-meta">
              Your position, {new Date(p.at.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}, within {Math.round(p.at.accuracy)} m
            </p>
            <p className="position-big">{deg(p.at.lat, "North", "South")}</p>
            <p className="position-big">{deg(p.at.lon, "East", "West")}</p>
            {/* Approved by the owner, 24 December 2026 (L8). Only for this
                phone's own location: other sources need their own wording. */}
            <p className="position-source">From this phone’s location, at {clockTime(new Date(p.at.at))}.</p>
          </>
        ) : (
          <p className="position-meta">
            {p.state === "looking"
              ? "Looking for satellites…"
              : p.state === "failed"
                ? p.message
                : "No position yet. Tap Update position."}
          </p>
        )}
      </div>

      <ol className="numbered" aria-label="What to do">
        {STEPS.map(([title, detail], i) => (
          <li key={title}>
            <span className="number" aria-hidden="true">
              {i + 1}
            </span>
            <span>
              <span className="numbered-title">{title}</span>
              <span className="numbered-detail">{detail}</span>
            </span>
          </li>
        ))}
      </ol>

      <p className="emergency-signal">If you do get phone signal: 112</p>
      <div className="stack">
        <a className="button danger emergency-call" href="tel:112">
          Call 112
        </a>
      </div>
      {tripId && <TripNumbers device={device} tripId={tripId} />}
      <div className="button-pair emergency-pair">
        <button type="button" className="button secondary" aria-disabled={p.state === "looking" || undefined} onClick={() => void update()}>
          Update position
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={!text}
          onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? "Copied" : "Copy position"}
        </button>
      </div>
      {/* Always here, so a screen reader hears the change. */}
      <p className="sr-only" role="status">
        {copied ? "Copied" : ""}
      </p>
    </section>
  )
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

function netLine(n: NetworkState): string {
  if (n.state === "checking") return "Checking whether this phone has internet…"
  if (n.state === "online") return `This phone has internet, checked ${time(n.at)}.`
  return n.why === "no-network"
    ? `This phone has no network, checked ${time(n.at)}.`
    : `This phone has no internet, checked ${time(n.at)}. A network is connected, but nothing answers.`
}

// ---------------------------------------------------------------- local numbers (D16)

function TripNumbers({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state !== "open") return null
  return <SavedNumbers handle={opening.value} />
}

function SavedNumbers({ handle }: { handle: TripHandle }) {
  const plan = useDoc<PlanDoc>(handle)
  const countries = useTripCountries(plan ?? EMPTY)
  if (!plan || !countries || countries.length === 0) return null
  return (
    <div className="local-numbers">
      {countries.map((c) => (
        <CountryBlock key={c} country={c} saved={plan.emergency?.[c]} />
      ))}
    </div>
  )
}

const EMPTY = { items: {} } as unknown as PlanDoc

function CountryBlock({ country, saved }: { country: string; saved?: CountryNumbers }) {
  const name = countryName(country)
  if (!saved) {
    return (
      <p className="hint">
        No numbers for {name} saved yet. Open this trip with internet and they’re looked up.
      </p>
    )
  }
  // One button per number, naming everything it is for.
  const byNumber = new Map<string, string[]>()
  // 112 has its own button above.
  for (const n of saved.numbers) if (n.number !== "112") byNumber.set(n.number, [...(byNumber.get(n.number) ?? []), USE_LABEL[n.use]])
  return (
    <section className="country-numbers" aria-label={`Numbers in ${name}`}>
      <p className="row-name">{name}</p>
      <ul className="number-list">
        {[...byNumber].map(([number, uses]) => (
          <li key={number}>
            <a className="outline-button number-call" href={`tel:${number.replace(/ /g, "")}`}>
              <span>{uses.map((u, i) => (i ? u.toLowerCase() : u)).join(" and ")}</span>
              <span className="number-digits">{number}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="hint">
        From {saved.source}, looked up {new Date(saved.checkedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}. Public data, not checked by a rescue organisation.
      </p>
    </section>
  )
}
