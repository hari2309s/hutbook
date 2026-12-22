import type { Position } from "@hutbook/core"
import { useState } from "react"
import { LocationError, phoneLocation } from "../platform/location.js"
import { recheckNetwork, useNetwork, type NetworkState } from "../platform/network.js"

// DRAFT. Design 15-Emergency. Rule 4: this app is not a rescue device, and
// emergency advice must not be written or changed without the owner. The
// wording below is copied from the design exactly, except the design's
// Greenland police number, left out because it is wrong for other places,
// and the design's "There is no phone signal on this trail", which the app
// can't know: it says instead whether this phone has internet, checked when.
// Shown only outside production (__SHOW_DRAFTS__) until a mountain rescue
// organisation has reviewed it (open question in docs/ARCHITECTURE.md).

const STEPS: [string, string][] = [
  ["Press SOS on the beacon", "Keep it outside with a clear view of the sky."],
  ["Stay where you are", "If it’s safe. Get warm and dry, put on bright clothes."],
  ["Signal to people nearby", "Six whistles or torch flashes in a minute. Wait a minute. Repeat."],
]

const deg = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`

export function Emergency() {
  const [p, setP] = useState<{ state: "idle" } | { state: "looking" } | { state: "found"; at: Position } | { state: "failed"; message: string }>({ state: "idle" })
  const [copied, setCopied] = useState(false)
  const net = useNetwork()

  const update = async () => {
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
      <h2 className="title welcome">Use your satellite beacon</h2>
      <p className="lead" role="status" aria-label="Internet">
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

      <p className="heading">If you do get phone signal: 112</p>
      <div className="stack">
        <a className="button danger" href="tel:112">
          Call 112
        </a>
      </div>
      <div className="button-row">
        <button type="button" className="outline-button" disabled={p.state === "looking"} onClick={() => void update()}>
          Update position
        </button>
        <button
          type="button"
          className="outline-button"
          disabled={!text}
          onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? "Copied" : "Copy position"}
        </button>
      </div>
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
