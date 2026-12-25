import {
  addPlanItem,
  archivedPlanItems,
  itemFiles,
  itemOptions,
  ITEM_KINDS,
  itemsOn,
  moveToSlot,
  placedStops,
  setDayTitle,
  setItemArchived,
  setPick,
  tripDays,
  type ItemKind,
  type Place,
  type PlanDoc,
  type PlanItem,
} from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useState } from "react"
import { appear, expand, press, settle } from "../motion.js"
import type { Device } from "../sync/device.js"
import { keep, saveLine, useSaveState } from "../sync/saving.js"
import { changePlan, noteMyName, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, formatMidDay, KIND_WORDS, whoAdded } from "./format.js"
import { PlanTime } from "./PlanTime.js"
import { PlaceInput } from "../places/PlaceInput.js"
import { Overview } from "../maps/Overview.js"
import { addHref, hutHref, stopHref, ticketHref } from "../nav.js"
import { nameOf } from "./money.js"
import { Headline } from "../Headline.js"
import { TripTabletMap } from "../maps/TabletMap.js"
import { deviceWord } from "../deviceWord.js"

// Design 03-Day: one day's plan, in order. Times are what people planned,
// never a live timetable. Votes (the design's "two ideas") come with groups
// in build step 4; tickets come next.

export function DayView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  return <DayBody device={device} tripId={tripId} handle={opening.value} day={day === "none" ? null : day} />
}

function DayBody({ device, tripId, handle, day }: { device: Device; tripId: string; handle: TripHandle; day: string | null }) {
  const plan = useDoc<PlanDoc>(handle)
  useEffect(() => noteMyName(device, handle), [device, handle])
  const saving = useSaveState()
  const [error, setError] = useState("")
  if (!plan) return null

  const items = itemsOn(plan, day)
  const stops = day ? placedStops(plan, day) : []
  const archived = archivedPlanItems(plan).filter((i) => i.slot.day === day)
  const me = device.identity.deviceId
  const change = (fn: (d: PlanDoc) => void) => {
    setError("")
    void keep(changePlan(handle, fn), setError)
  }
  const outside = day !== null && !tripDays(plan).includes(day)

  return (
    <section aria-label={day ? formatDay(day) : "Not on a day yet"} className="day-view">
      {/* Design 03: the day's places on the world map, joined by straight lines in their order (rule 3). */}
      {day && stops.length > 0 && (
        <Overview
          places={stops.map((i) => ({ lat: i.place!.lat, lon: i.place!.lon, label: (i.text || i.place!.name).split(",")[0]! }))}
          stops={stops.map((i) => [i.place!.lon, i.place!.lat] as [number, number])}
          label={`Map of the places on ${formatDay(day)}`}
        />
      )}
      {!(day && stops.length > 0) && <TripTabletMap plan={plan} />}
      <Headline text={day ? formatMidDay(day).replace(" ", ", ") : "Not on a day yet"} />
      {day && <DayTitle title={plan.dayTitles[day] ?? ""} onSave={(t) => change(setDayTitle(day, t))} />}
      {outside && (
        <p className="notice" role="note">
          This day is no longer part of the trip. Everything on it is kept. Move it to another day.
        </p>
      )}

      {items.length === 0 ? (
        <p className="empty">Nothing planned for this day yet.</p>
      ) : (
        <motion.ul className="mt-[14px] mb-0 p-0 list-none border-b border-line-soft" layout aria-label="Planned">
          <AnimatePresence initial={false}>
            {items.map((item, i) => (
              <motion.li key={item.id} layout {...appear} className="border-t border-line-soft">
                {/* Design 03: planned time on the left, each item in a box, who on the right. */}
                <div className="grid grid-cols-[70px_minmax(0,1fr)] items-center gap-0 min-h-[68px] py-1">
                  <span className="figure self-start pt-[21px] text-26">{item.time && <PlanTime local={item.time.local} />}</span>
                  {/* A ticket sits in a highlighted box, a little wider (design 13). */}
                  <span className={`flex items-center justify-between gap-3 pt-nudge rounded ${itemFiles(item).length > 0 ? "min-h-[80px] my-2 px-4 bg-highlight" : "min-h-[68px] ml-4"}`}>
                    <span className="block flex-1 min-w-0">
                      <span className="block text-19 font-normal leading-page wrap-anywhere">{item.text || "(no words)"}</span>
                      <span className="block text-muted text-15">{[item.kind !== "note" ? KIND_WORDS[item.kind] : "", whoAdded(plan, item, me)].filter(Boolean).join(", ")}</span>
                    </span>
                    {itemFiles(item).length > 0 ? (
                      <a className="inline-flex items-center justify-center flex-none min-w-touch min-h-touch pt-nudge text-15 font-normal underline-offset-[3px]" href={ticketHref(tripId, item.id)}>
                        Ticket
                      </a>
                    ) : item.kind === "stay" && (plan.kinds.remote || plan.huts?.[item.id]) ? (
                      <a className="inline-flex items-center justify-center flex-none min-w-touch min-h-touch pt-nudge text-15 font-normal underline-offset-[3px]" href={hutHref(tripId, item.id)}>
                        Hut
                      </a>
                    ) : null}
                    <a className="inline-flex items-center flex-none min-h-touch pt-nudge text-15 underline-offset-[3px] cursor-pointer" aria-label={`Change ${item.text || "this item"}`} href={stopHref(tripId, day, item.id)}>
                      Change
                    </a>
                  </span>
                </div>
                {itemOptions(item).length > 0 && <Choice plan={plan} item={item} me={me} pick={(o) => change(setPick(item.id, me, o))} />}
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}

      <AddPlanItem
        onAdd={(text, kind, place) =>
          changePlan(
            handle,
            addPlanItem({
              id: crypto.randomUUID(),
              kind,
              text,
              day,
              by: me,
              at: new Date().toISOString(),
              ...(place ? { place } : {}),
            }),
          )
        }
      />
      <a className="text-button wide underline" href={addHref(tripId, day)}>
        Or write it any way you like
      </a>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <p className={saving.failedAt ? "saving error-text" : "saving"} aria-live="polite">
        {saving.failedAt || saving.pending > 0 ? saveLine(saving) : ""}
      </p>
      <p className="day-note text-muted text-14 leading-[1.35]">Times are your plan, not a live timetable.</p>

      {archived.length > 0 && (
        <details className="archived">
          <summary>Archived ({archived.length})</summary>
          <ul className="plain-list">
            {archived.map((item) => (
              <li key={item.id} className="archived-row">
                <span>{item.text || "(no words)"}</span>
                <button type="button" className="outline-button" onClick={() => change(setItemArchived(item.id, false))}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function DayTitle({ title, onSave }: { title: string; onSave: (t: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(title)
  if (!editing) {
    return (
      <div className="flex items-center justify-between gap-3 mt-2">
        <h2 className="m-0 text-muted text-17 font-normal leading-page">{title || "No title yet"}</h2>
        <button
          type="button"
          className="outline-button"
          onClick={() => {
            setDraft(title)
            setEditing(true)
          }}
        >
          {title ? "Change" : "Add a title"}
        </button>
      </div>
    )
  }
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(draft.trim())
        setEditing(false)
      }}
    >
      <label className="field">
        <span className="field-label">Title for this day</span>
        <input className="input" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ljubljana to Trieste" />
      </label>
      <div className="button-row">
        <button className="button">Save title</button>
        <button type="button" className="outline-button" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function AddPlanItem({ onAdd }: { onAdd: (text: string, kind: ItemKind, place: Place | null) => Promise<unknown> }) {
  const [text, setText] = useState("")
  const [place, setPlace] = useState<Place | null>(null)
  const [kind, setKind] = useState<ItemKind>("note")
  const [error, setError] = useState("")
  return (
    <form
      className="mt-5"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!text.trim()) return
        const keep = text
        const keepPlace = place
        setText("")
        setPlace(null)
        setError("")
        try {
          await onAdd(keep, kind, keepPlace)
        } catch {
          setText(keep)
          setPlace(keepPlace)
          setError(`This ${deviceWord()} couldn’t store that. It wasn’t added.`)
        }
      }}
    >
      {kind === "place" || kind === "stay" ? (
        <PlaceInput
          id="new-plan-item"
          label="Add to this day"
          value={text}
          picked={place}
          onChange={(t) => {
            setText(t)
            setPlace(null)
          }}
          onPick={(hit) => {
            setText(hit.name)
            setPlace({ name: hit.name, lat: hit.lat, lon: hit.lon, source: hit.source })
          }}
        />
      ) : (
        <label className="field">
          <span className="field-label">Add to this day</span>
          <input id="new-plan-item" className="input" value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
        </label>
      )}
      <div className="flex flex-wrap gap-2 mt-[10px] mb-3" role="group" aria-label="What is it?">
        {ITEM_KINDS.map((k) => (
          <motion.button
            key={k}
            type="button"
            className="kind-chip relative isolate min-h-touch pt-nudge px-[14px] pb-0 border border-line rounded bg-light cursor-pointer aria-pressed:border-action"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            {...press}
          >
            {kind === k && <motion.span className="absolute -inset-px -z-1 rounded bg-action" layoutId="kind-pill" transition={settle} />}
            <span className="relative">{KIND_WORDS[k]}</span>
          </motion.button>
        ))}
      </div>
      <button className="button">Add</button>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}

/**
 * Design 13: two or more ideas for one time. Each person picks one; the
 * picks show under each idea. Nothing is decided for anyone.
 */
function Choice({ plan, item, me, pick }: { plan: PlanDoc; item: PlanItem; me: string; pick: (optionId: string | null) => void }) {
  const ideas = itemOptions(item)
  const mine = item.picks?.[me]
  return (
    <div className="mb-3 ml-[86px]" role="group" aria-label={`Pick one for ${item.text}`}>
      <p className="pick-one-lead text-16">{ideas.length === 1 ? "One idea so far." : `${ideas.length === 2 ? "Two" : ideas.length} ideas. Pick one.`}</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-[10px]">
        {ideas.map((o) => {
          const who = Object.entries(item.picks ?? {})
            .filter(([, id]) => id === o.id)
            .map(([p]) => nameOf(plan, p, me))
          return (
            <button
              key={o.id}
              type="button"
              className="pick-one-option grid gap-0.5 justify-items-center min-h-[56px] pt-[calc(8px+var(--nudge))] px-[10px] pb-2 border border-line rounded bg-page cursor-pointer aria-pressed:border-action aria-pressed:bg-action"
              aria-pressed={mine === o.id}
              onClick={() => pick(mine === o.id ? null : o.id)}
            >
              <span className="text-16">{o.text}</span>
              <span className="text-14 opacity-85">{nameOf(plan, o.by, me)}</span>
              {who.length > 0 && <span className="text-14 opacity-85">Picked: {who.join(", ")}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
