import { AnimatePresence, motion } from "motion/react"
import { BUTTON, ERROR_TEXT } from "../ui/classes.js"
import { useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { appear, expand, quick, settle, stagger } from "../motion.js"
import { usePlaceSearch, type FoundPlace, type Near } from "../places/findPlace.js"
import { COMMANDS, readLine, type CommandName } from "./commands.js"
import { useKeyboardInset } from "./keyboard.js"
import { deviceWord } from "../deviceWord.js"

// Screens 57, 58 and 64: a new line in the day, typed where it goes. A time
// on the left, words on the right. "\" at the start opens the commands;
// "\place" looks a place up. Anything else is a plain note, kept exactly
// as typed. On a phone a bar with "\" and Done sits on the keyboard. Under
// plain words, what it is: a note, a stay or travel ("Place" looks it up).
// The time can be cleared, for a line with no time.

export type Line = { time: string; text: string; kind?: "note" | "stay" | "transit" }

const KINDS = [
  ["note", "Note"],
  ["place", "Place"],
  ["stay", "Stay"],
  ["transit", "Travel"],
] as const

export function DayLine({
  line,
  onChange,
  onSave,
  onClose,
  onCommand,
  onPick,
  onActive,
  near,
  online,
  device,
  commands,
  wide,
}: {
  line: Line
  onChange: (l: Line) => void
  /** Keep a plain note at the line's time. Rejects if the phone couldn't store it. */
  onSave: (l: Line) => Promise<void>
  onClose: () => void
  /** \weather, \ticket or \cost, with the words after it. */
  onCommand: (name: Exclude<CommandName, "place">, rest: string) => void
  onPick: (p: FoundPlace, query: string) => void
  /** The highlighted place, for the map. */
  onActive: (p: FoundPlace | undefined) => void
  near: Near | undefined
  online: boolean
  device: Parameters<typeof usePlaceSearch>[0]
  commands: readonly CommandName[]
  /** A tablet lying down: a Done button under the day instead of the keyboard bar. */
  wide: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const [active, setActive] = useState(0)
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState("")
  const read = readLine(line.text)
  const menu = read.kind === "menu" ? read.matches.filter((c) => commands.includes(c.name)) : []
  const placing = read.kind === "command" && read.name === "place"
  const query = placing ? read.rest : ""
  const search = usePlaceSearch(device, query, near, online)
  const options = menu.length > 0 ? menu.length : placing ? search.hits.length : 0
  const current = options > 0 ? Math.min(active, options - 1) : -1
  const inset = useKeyboardInset(focused && !wide)

  // A new list starts at its first row.
  const listKey = menu.length > 0 ? `menu-${menu.map((c) => c.name).join()}` : placing ? `place-${query}` : "none"
  useEffect(() => setActive(0), [listKey])
  const activeHit = placing && current >= 0 ? search.hits[current] : undefined
  useEffect(() => onActive(activeHit), [activeHit?.name, activeHit?.lat, activeHit?.lon]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    input.current?.focus()
  }, [])
  // The bar takes the bottom menu's place while typing (styles.css).
  const barUp = focused && !wide
  useEffect(() => {
    if (!barUp) return
    document.documentElement.dataset.typing = "on"
    return () => void delete document.documentElement.dataset.typing
  }, [barUp])
  // With the keyboard up, keep the line in sight above the bar.
  useEffect(() => {
    if (focused && inset > 0) input.current?.scrollIntoView({ block: "center", behavior: "smooth" })
  }, [inset, focused])

  const choose = (name: CommandName) => {
    if (name === "place") {
      onChange({ ...line, text: "\\place " })
      input.current?.focus()
      return
    }
    onCommand(name, read.kind === "command" ? read.rest : "")
  }

  const save = async () => {
    if (!line.text.trim()) return onClose()
    setError("")
    try {
      await onSave(line)
    } catch {
      setError(`This ${deviceWord()} couldn’t store that. It wasn’t added.`)
    }
  }

  const finish = () => {
    if (read.kind === "command" && read.name !== "place") return choose(read.name)
    if (placing) return onClose()
    void save()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && options > 0) {
      e.preventDefault()
      setActive(current < options - 1 ? current + 1 : 0)
    } else if (e.key === "ArrowUp" && options > 0) {
      e.preventDefault()
      setActive(current > 0 ? current - 1 : options - 1)
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (menu.length > 0) choose(menu[current]!.name)
      else if (placing && activeHit) onPick(activeHit, query)
      else finish()
    } else if (e.key === "Escape") {
      e.preventDefault()
      onClose()
    }
  }

  const optionId = (i: number) => `${listId}-${i}`
  const backslash = () => {
    if (!line.text.startsWith("\\")) onChange({ ...line, text: `\\${line.text}` })
    input.current?.focus()
  }

  const placeNote = !placing
    ? ""
    : query.length < 2
      ? "Type a name after \\place."
      : search.hits.length === 0
        ? search.looking
          ? "Looking…"
          : "No place found. Try fewer letters, or keep it as a plain note."
        : search.offline
          ? "No internet: places on this phone only."
          : ""
  const hint =
    read.kind === "unknown"
      ? "No command called that. It stays as a plain note."
      : line.text === ""
        ? "Write anything, or type \\ for a command."
        : placeNote
  const credit = placing ? `Places: OpenStreetMap${search.usedTowns ? ", GeoNames" : ""}` : "Commands"

  return (
    <motion.div
      {...expand}
      onFocus={() => setFocused(true)}
      // Moving between the time and the words keeps the bar.
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocused(false)}
    >
      <div className="-mx-2 my-[6px] flex h-[58px] items-center gap-3 rounded border-2 border-ink bg-light px-2 focus-within:border-ink">
        <label className="contents">
          <span className="sr-only">Time</span>
          <input
            type="time"
            className="day-line-time w-[72px] flex-none border-0 bg-transparent p-0 font-serif text-[25px] font-light text-figure outline-none"
            value={line.time}
            onChange={(e) => onChange({ ...line, time: e.target.value })}
          />
        </label>
        <input
          ref={input}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 pt-nudge text-20 text-ink outline-none"
          aria-label="New line in this day"
          value={line.text}
          autoComplete="off"
          autoCapitalize="sentences"
          enterKeyHint={placing ? "search" : "done"}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={options > 0}
          aria-controls={options > 0 ? listId : undefined}
          aria-activedescendant={current >= 0 ? optionId(current) : undefined}
          onChange={(e) => {
            setError("")
            onChange({ ...line, text: e.target.value })
          }}
          onKeyDown={onKeyDown}
        />
      </div>

      <AnimatePresence initial={false} mode="popLayout">
        {menu.length > 0 && (
          <motion.ul key="menu" id={listId} role="listbox" aria-label="Commands" className="-mx-2 mb-2 mt-[6px] list-none overflow-hidden rounded border border-line p-0" {...expand}>
            {menu.map((c, i) => (
              <motion.li
                key={c.name}
                id={optionId(i)}
                role="option"
                aria-selected={i === current}
                className="relative isolate flex min-h-[48px] cursor-pointer items-center border-b border-line-soft px-[14px] pb-[2px] pt-1 last:border-b-0"
                layout="position"
                {...stagger(i)}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(c.name)}
              >
                {i === current && <motion.span className="absolute inset-0 -z-1 bg-highlight" layoutId={`${listId}-pill`} transition={settle} />}
                <span className="w-[92px] flex-none pt-nudge text-18 font-bold">\{c.name}</span>
                <span className="pt-nudge text-16 text-muted">{c.words}</span>
              </motion.li>
            ))}
          </motion.ul>
        )}
        {placing && search.hits.length > 0 && (
          <motion.ul key="places" id={listId} role="listbox" aria-label="Places" className="-mx-2 mb-2 mt-[6px] list-none overflow-hidden rounded border border-line p-0" {...expand}>
            <AnimatePresence initial={false}>
              {search.hits.map((h, i) => (
                <motion.li
                  key={`${h.from}-${h.name}-${h.lat}-${h.lon}`}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === current}
                  className="relative isolate flex min-h-[64px] cursor-pointer items-center justify-between gap-3 border-b border-line-soft px-[14px] py-2 last:border-b-0"
                  layout="position"
                  {...appear}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => onPick(h, query)}
                >
                  {i === current && <motion.span className="absolute inset-0 -z-1 bg-highlight" layoutId={`${listId}-pill`} transition={settle} />}
                  <span className="min-w-0 flex-1 pt-nudge">
                    <span className="block text-18 leading-[1.25]">{h.name}</span>
                    {h.detail && <span className="block text-14 leading-[1.3]">{h.detail}</span>}
                  </span>
                  <span className="flex-none pt-nudge text-14">{h.from}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </motion.ul>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {(read.kind === "plain" || read.kind === "unknown") && line.text !== "" && (
          <motion.div key="kinds" className="mb-1 mt-[6px] flex flex-wrap gap-2" role="group" aria-label="What is it?" {...expand}>
            {KINDS.map(([k, words]) => {
              const on = k !== "place" && (line.kind ?? "note") === k
              return (
                <motion.button
                  key={k}
                  type="button"
                  className="relative isolate min-h-touch cursor-pointer rounded border border-line bg-light px-[14px] pb-0 pt-nudge text-16 aria-pressed:border-action aria-pressed:text-on-action motion-safe:transition-colors"
                  aria-pressed={on}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    // A place is looked up, so it has a true position (rule 3).
                    if (k === "place") onChange({ ...line, text: `\\place ${line.text.replace(/^\\\S*\s*/, "")}`, kind: undefined })
                    else onChange({ ...line, kind: k })
                    input.current?.focus()
                  }}
                  whileTap={{ scale: 0.97 }}
                  transition={quick}
                >
                  {on && <motion.span className="absolute -inset-px -z-1 rounded bg-action" layoutId={`${listId}-kind`} transition={settle} />}
                  <span className="relative">{words}</span>
                </motion.button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
      <p className="sr-only" role="status">
        {hint}
      </p>
      <AnimatePresence initial={false} mode="wait">
        {hint && (
          <motion.p key={hint} className="mb-2 mt-1 text-15 leading-[1.35] text-muted" aria-hidden="true" {...appear}>
            {hint}
          </motion.p>
        )}
      </AnimatePresence>
      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}

      {wide ? (
        <div className="mt-4">
          <button type="button" className={`${BUTTON} wide`} onClick={finish}>
            Done
          </button>
        </div>
      ) : (
        <>
          {/* Room under the day, so the line can scroll up clear of the bar. */}
          <div aria-hidden="true" style={{ height: focused ? inset + 56 : 0 }} />
          {createPortal(
            <AnimatePresence>
              {focused && (
                <motion.div
                  key="bar"
                  className="fixed inset-x-0 z-50 flex h-14 items-center gap-3 border-t border-line-soft bg-keys px-2"
                  style={{ bottom: inset }}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  transition={quick}
                  // Taps on the bar keep the keyboard up: focus stays in the line.
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  <button type="button" className="flex h-11 w-14 flex-none cursor-pointer items-center justify-center rounded border-0 bg-action pt-nudge text-[22px] text-on-action" aria-label="Type a backslash command" onClick={backslash}>
                    \
                  </button>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span key={credit} className="min-w-0 flex-1 truncate pt-nudge text-15 text-muted" {...appear}>
                      {credit}
                    </motion.span>
                  </AnimatePresence>
                  <button type="button" className="min-h-touch cursor-pointer border-0 bg-transparent px-2 pt-nudge text-17 text-ink underline underline-offset-[5px]" onClick={finish}>
                    Done
                  </button>
                </motion.div>
              )}
            </AnimatePresence>,
            document.body,
          )}
        </>
      )}
    </motion.div>
  )
}

export { COMMANDS }
