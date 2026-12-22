import { useEffect, useId, useRef, useState } from "react"
import type { Place } from "@hutbook/core"
import { searchOnline, searchTowns, warmTowns, type PlaceHit } from "./search.js"
import { AnimatePresence, motion } from "motion/react"
import { quick } from "../motion.js"

// A text field that suggests places as you type. The text stays exactly as
// typed unless a suggestion is picked. Towns come from the phone; other
// places only while online. Each suggestion says where it came from.

const ONLINE_PAUSE_MS = 350

export function PlaceInput({
  id,
  label,
  value,
  onChange,
  onPick,
  picked,
}: {
  id?: string
  label: string
  value: string
  onChange: (text: string) => void
  onPick: (hit: PlaceHit) => void
  picked?: (Place & { detail?: string }) | null
}) {
  const listId = useId()
  const [towns, setTowns] = useState<PlaceHit[]>([])
  const [online, setOnline] = useState<PlaceHit[]>([])
  const [state, setState] = useState<"idle" | "searching" | "offline" | "unavailable">("idle")
  const [focused, setFocused] = useState(false)
  const typed = useRef(false)

  useEffect(() => {
    if (!typed.current || !focused) return
    let stale = false
    searchTowns(value).then(
      (hits) => !stale && setTowns(hits),
      () => !stale && setTowns([]),
    )

    setOnline([])
    if (value.trim().length < 2) {
      setState("idle")
      return () => void (stale = true)
    }
    if (!navigator.onLine) {
      setState("offline")
      return () => void (stale = true)
    }
    // Wait for a pause in typing before asking the network: one request per pause, not per key.
    const abort = new AbortController()
    setState("searching")
    const wait = setTimeout(() => {
      searchOnline(value, abort.signal).then(
        (hits) => {
          if (stale) return
          setOnline(hits)
          setState("idle")
        },
        () => !stale && setState(abort.signal.aborted ? "idle" : "unavailable"),
      )
    }, ONLINE_PAUSE_MS)
    return () => {
      stale = true
      clearTimeout(wait)
      abort.abort()
    }
  }, [value, focused])

  // An online answer for a town already listed (same name, within about 5 km) adds nothing.
  const near = (a: PlaceHit, b: PlaceHit) => Math.abs(a.lat - b.lat) < 0.05 && Math.abs(a.lon - b.lon) < 0.05
  const hits = [...towns, ...online.filter((o) => !towns.some((t) => t.name === o.name && near(t, o)))]
  const show = focused && typed.current && value.trim().length >= 2

  return (
    <div className="place-input">
      <label className="field">
        <span className="field-label">{label}</span>
        <input
          id={id}
          className="input"
          value={value}
          autoComplete="off"
          aria-describedby={show ? listId : undefined}
          onFocus={() => {
            warmTowns()
            setFocused(true)
          }}
          // Let a tap on a suggestion land before the list goes away.
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onChange={(e) => {
            typed.current = true
            onChange(e.target.value)
          }}
        />
      </label>
      {/* After picking, only which place it is (its country or area). The
          source was shown with each suggestion while choosing. */}
      {picked && !show && picked.detail && <p className="hint place-picked">{picked.detail}</p>}
      <AnimatePresence>
      {show && (
        <motion.div id={listId} className="suggestions" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={quick}>
          {hits.length > 0 && (
            <ul aria-label="Suggestions">
              {hits.map((h) => (
                <li key={`${h.source}-${h.name}-${h.lat}-${h.lon}`}>
                  <motion.button
                    type="button"
                    className="suggestion"
                    layout="position"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      typed.current = false
                      setFocused(false)
                      onPick(h)
                    }}
                  >
                    <span className="suggestion-name">{h.name}</span>
                    <span className="suggestion-detail">
                      {h.detail ? `${h.detail} · ` : ""}
                      {h.source}
                    </span>
                  </motion.button>
                </li>
              ))}
            </ul>
          )}
          <p className="suggestions-note" aria-live="polite">
            {state === "searching"
              ? "Looking online too…"
              : state === "offline"
                ? "No internet: towns only."
                : state === "unavailable"
                  ? "Online search isn’t answering. Towns only."
                  : hits.length === 0
                    ? "No suggestions. You can keep what you typed."
                    : "Places: GeoNames, © OpenStreetMap contributors"}
          </p>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  )
}
