import { useEffect, useId, useRef, useState } from "react"
import type { Place } from "@hutbook/core"
import { searchOnline, searchTowns, warmTowns, type PlaceHit } from "./search.js"
import { AnimatePresence, motion } from "motion/react"
import { quick } from "../motion.js"
import { FIELD, FIELD_LABEL, HINT, INPUT } from "../ui/classes.js"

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
  const [closed, setClosed] = useState(false)
  const [active, setActive] = useState(-1)
  const typed = useRef(false)
  const box = useRef<HTMLDivElement>(null)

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
  const show = focused && typed.current && !closed && value.trim().length >= 2
  const open = show && hits.length > 0
  const current = open && active >= 0 && active < hits.length ? active : -1
  const optionId = (i: number) => `${listId}-${i}`
  const note =
    state === "searching"
      ? "Looking online too…"
      : state === "offline"
        ? "No internet: towns only."
        : state === "unavailable"
          ? "Online search isn’t answering. Towns only."
          : hits.length === 0
            ? "No suggestions. You can keep what you typed."
            : "Places: GeoNames, © OpenStreetMap contributors"

  const pick = (h: PlaceHit) => {
    typed.current = false
    setFocused(false)
    setActive(-1)
    onPick(h)
  }

  // The list and the field are one control (a combobox): focus moving between
  // them keeps the list open. Arrow keys move through the suggestions, Enter
  // picks one, Escape closes the list and keeps what was typed.
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && open) {
      e.preventDefault()
      setActive(current < hits.length - 1 ? current + 1 : 0)
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault()
      setActive(current > 0 ? current - 1 : hits.length - 1)
    } else if (e.key === "Enter" && current >= 0) {
      e.preventDefault()
      pick(hits[current]!)
    } else if (e.key === "Escape" && show) {
      e.preventDefault()
      setClosed(true)
      setActive(-1)
    }
  }

  return (
    <div
      className="place-input"
      ref={box}
      onBlur={(e) => {
        if (box.current?.contains(e.relatedTarget as Node | null)) return
        // Let a tap on a suggestion land before the list goes away.
        setTimeout(() => {
          if (!box.current?.contains(document.activeElement)) setFocused(false)
        }, 150)
      }}
    >
      <label className={FIELD}>
        <span className={FIELD_LABEL}>{label}</span>
        <input
          id={id}
          className={INPUT}
          value={value}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={show ? listId : undefined}
          aria-activedescendant={current >= 0 ? optionId(current) : undefined}
          onFocus={() => {
            warmTowns()
            setFocused(true)
          }}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            typed.current = true
            setClosed(false)
            setActive(-1)
            onChange(e.target.value)
          }}
        />
      </label>
      {/* After picking, only which place it is (its country or area). The
          source was shown with each suggestion while choosing. */}
      {picked && !show && picked.detail && <p className={`${HINT} place-picked text-14`}>{picked.detail}</p>}
      {/* Always here, so a screen reader hears when the search changes. */}
      <p className="sr-only" role="status">
        {show && (hits.length === 0 || state !== "idle") ? note : ""}
      </p>
      <AnimatePresence>
      {show && (
        <motion.div className="suggestions mt-[6px] border border-line rounded bg-light" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={quick}>
          <ul id={listId} role="listbox" aria-label="Suggestions" hidden={hits.length === 0} className="m-0 p-0 list-none">
            {hits.map((h, i) => (
              <motion.li
                key={`${h.source}-${h.name}-${h.lat}-${h.lon}`}
                id={optionId(i)}
                role="option"
                aria-selected={i === current}
                tabIndex={-1}
                className="block w-full min-h-[52px] pt-2 px-[14px] pb-[6px] border-0 border-b border-line-soft text-ink text-left cursor-pointer active:bg-light aria-selected:bg-highlight motion-safe:[transition:transform_0.12s_cubic-bezier(0.2,0,0,1),background-color_0.18s_ease,border-color_0.18s_ease,color_0.18s_ease]"
                layout="position"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(h)}
              >
                <span className="block text-17 font-normal">{h.name}</span>
                <span className="block text-muted text-14">
                  {h.detail ? `${h.detail} · ` : ""}
                  {h.source}
                </span>
              </motion.li>
            ))}
          </ul>
          <p className="py-2 px-[14px] text-muted text-14">{note}</p>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  )
}
