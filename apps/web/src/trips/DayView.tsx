import {
  addPlanItem,
  archivedPlanItems,
  itemFiles,
  ITEM_KINDS,
  itemsOn,
  moveToSlot,
  placedStops,
  setDayTitle,
  setItemArchived,
  setItemText,
  setItemTime,
  tripDays,
  type ItemKind,
  type Place,
  type PlanDoc,
  type PlanItem,
} from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useState } from "react"
import { appear, expand, press, settle } from "../motion.js"
import type { Device } from "../sync/device.js"
import { useSavesPending } from "../sync/saving.js"
import { changePlan, noteMyName, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, KIND_WORDS, whoAdded } from "./format.js"
import { PlaceInput } from "../places/PlaceInput.js"
import { Overview } from "../maps/Overview.js"
import { hutHref, ticketHref } from "../nav.js"
import { addTicket, FileTooBig } from "../sync/tickets.js"
import { Headline } from "../Headline.js"

// Design 03-Day: one day's plan, in order. Times are what people planned,
// never a live timetable. Votes (the design's "two ideas") come with groups
// in build step 4; tickets come next.

export function DayView({ device, tripId, day }: { device: Device; tripId: string; day: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  return <DayBody device={device} tripId={tripId} handle={opening.value} day={day === "none" ? null : day} />
}

function DayBody({ device, tripId, handle, day }: { device: Device; tripId: string; handle: DocHandle<PlanDoc, any>; day: string | null }) {
  const plan = useDoc<PlanDoc>(handle)
  useEffect(() => noteMyName(device, handle), [device, handle])
  const [openId, setOpenId] = useState<string | null>(null)
  const saving = useSavesPending()
  if (!plan) return null

  const items = itemsOn(plan, day)
  const stops = day ? placedStops(plan, day) : []
  const archived = archivedPlanItems(plan).filter((i) => i.slot.day === day)
  const me = device.identity.deviceId
  const change = (fn: (d: PlanDoc) => void) => void changePlan(handle, fn)
  const outside = day !== null && !tripDays(plan).includes(day)

  return (
    <section aria-label={day ? formatDay(day) : "Not on a day yet"}>
      {/* Design 03: the day's places on the world map, joined by straight lines in their order (rule 3). */}
      {day && stops.length > 0 && (
        <Overview
          places={stops.map((i) => ({ lat: i.place!.lat, lon: i.place!.lon, label: (i.text || i.place!.name).split(",")[0]! }))}
          stops={stops.map((i) => [i.place!.lon, i.place!.lat] as [number, number])}
          label={`Map of the places on ${formatDay(day)}`}
        />
      )}
      <Headline text={day ? formatDay(day) : "Not on a day yet"} />
      {day && <DayTitle title={plan.dayTitles[day] ?? ""} onSave={(t) => change(setDayTitle(day, t))} />}
      <p className="subtitle">Times are your plan, not a live timetable</p>
      {outside && (
        <p className="notice" role="note">
          This day is no longer part of the trip. Everything on it is kept. Move it to another day.
        </p>
      )}

      {items.length === 0 ? (
        <p className="empty">Nothing planned for this day yet.</p>
      ) : (
        <motion.ul className="plan-items" layout aria-label="Planned">
          <AnimatePresence initial={false}>
            {items.map((item, i) => (
              <motion.li key={item.id} layout {...appear} className="plan-item">
                {/* Design 03: planned time on the left, each item in a box, who on the right. */}
                <div className="plan-item-row">
                  <span className="plan-item-time">{item.time?.local.slice(-5) ?? ""}</span>
                  <span className={`plan-item-box${item.by === me ? " mine" : ""}${itemFiles(item).length > 0 ? " ticket" : ""}`}>
                    <span className="plan-item-main">
                      <span className="plan-item-text">{item.text || "(no words)"}</span>
                      {item.kind !== "note" && <span className="plan-item-meta">{KIND_WORDS[item.kind]}</span>}
                    </span>
                    {itemFiles(item).length > 0 ? (
                      <a className="ticket-link" href={ticketHref(tripId, item.id)}>
                        Open ticket
                      </a>
                    ) : item.kind === "stay" && (plan.kinds.remote || plan.huts?.[item.id]) ? (
                      <a className="ticket-link" href={hutHref(tripId, item.id)}>
                        Hut details
                      </a>
                    ) : (
                      <span className="plan-item-who">{whoAdded(plan, item, me)}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="icon-button more"
                    aria-label={`More for ${item.text || "this item"}`}
                    aria-expanded={openId === item.id}
                    onClick={() => setOpenId(openId === item.id ? null : item.id)}
                  >
                    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="currentColor">
                      <circle cx="5" cy="11" r="1.8" />
                      <circle cx="11" cy="11" r="1.8" />
                      <circle cx="17" cy="11" r="1.8" />
                    </svg>
                  </button>
                </div>
                <AnimatePresence initial={false}>
                {openId === item.id && (
                  <ItemTools key="tools"
                    plan={plan}
                    item={item}
                    index={i}
                    count={items.length}
                    change={change}
                    attach={(file) => addTicket(device, handle, item.id, file)}
                    done={() => setOpenId(null)}
                  />
                )}
                </AnimatePresence>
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
      <p className="saving" aria-live="polite">
        {saving ? "Saving on this phone…" : ""}
      </p>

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
      <div className="day-title-row">
        <h2 className="title">{title || "No title yet"}</h2>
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

function ItemTools({
  plan,
  item,
  index,
  count,
  change,
  attach,
  done,
}: {
  plan: PlanDoc
  item: PlanItem
  index: number
  count: number
  change: (fn: (d: PlanDoc) => void) => void
  attach: (file: File) => Promise<void>
  done: () => void
}) {
  const [fileState, setFileState] = useState<"idle" | "saving" | "saved" | "too big" | "failed">("idle")
  const [text, setText] = useState(item.text)
  const [time, setTime] = useState(item.time?.local ?? "")
  const day = item.slot.day
  const days = tripDays(plan)
  const tz = item.time?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone

  return (
    <motion.form
      className="item-tools"
      {...expand}
      style={{ overflow: "hidden" }}
      onSubmit={(e) => {
        e.preventDefault()
        change((d) => {
          setItemText(item.id, text)(d)
          setItemTime(item.id, time ? { local: time, tz } : null)(d)
        })
        done()
      }}
    >
      <label className="field">
        <span className="field-label">Words</span>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">Planned time (optional)</span>
        <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      {item.place && (
        <p className="hint">
          Position from {item.place.source}: {item.place.lat}, {item.place.lon}
        </p>
      )}
      <p className="hint">Times are in this phone’s time zone when first set ({tz.replaceAll("_", " ")}).</p>
      <div className="button-row">
        <button className="button">Save</button>
        <button type="button" className="outline-button" disabled={index === 0} onClick={() => change(moveToSlot(item.id, day, index - 1))}>
          Up
        </button>
        <button type="button" className="outline-button" disabled={index === count - 1} onClick={() => change(moveToSlot(item.id, day, index + 1))}>
          Down
        </button>
      </div>
      <label className="field">
        <span className="field-label">Move to</span>
        <select
          className="input"
          value={day ?? "none"}
          onChange={(e) => {
            const to = e.target.value === "none" ? null : e.target.value
            change(moveToSlot(item.id, to, Number.MAX_SAFE_INTEGER))
            done()
          }}
        >
          {days.map((d) => (
            <option key={d} value={d}>
              {formatDay(d)}
              {plan.dayTitles[d] ? `: ${plan.dayTitles[d]}` : ""}
            </option>
          ))}
          {day && !days.includes(day) && <option value={day}>{formatDay(day)} (no longer in the trip)</option>}
          <option value="none">Not on a day yet</option>
        </select>
      </label>
      <label className="file-pick outline">
        {fileState === "saving" ? "Saving the file on this phone…" : "Save a ticket or photo"}
        {/* No `accept` filter: iPhones grey out file types they don't know. */}
        <input
          type="file"
          disabled={fileState === "saving"}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ""
            if (!f) return
            setFileState("saving")
            try {
              await attach(f)
              setFileState("saved")
            } catch (err) {
              setFileState(err instanceof FileTooBig ? "too big" : "failed")
            }
          }}
        />
      </label>
      <p className={fileState === "too big" || fileState === "failed" ? "error-text" : "hint"} role="status">
        {fileState === "saved"
          ? "Saved on this phone. It opens with no internet."
          : fileState === "too big"
            ? "That file is over 20 MB. Nothing was saved."
            : fileState === "failed"
              ? "This phone couldn’t store the file. Nothing was saved."
              : "Stays on this phone. Not passports or card details."}
      </p>
      <button
        type="button"
        className="outline-button"
        onClick={() => {
          change(setItemArchived(item.id, true))
          done()
        }}
      >
        Archive
      </button>
    </motion.form>
  )
}

function AddPlanItem({ onAdd }: { onAdd: (text: string, kind: ItemKind, place: Place | null) => Promise<unknown> }) {
  const [text, setText] = useState("")
  const [place, setPlace] = useState<Place | null>(null)
  const [kind, setKind] = useState<ItemKind>("note")
  const [error, setError] = useState("")
  return (
    <form
      className="add-form"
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
          setError("This phone couldn’t store that. It wasn’t added.")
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
      <div className="kind-pick" role="group" aria-label="What is it?">
        {ITEM_KINDS.map((k) => (
          <motion.button key={k} type="button" className="kind-chip" aria-pressed={kind === k} onClick={() => setKind(k)} {...press}>
            {kind === k && <motion.span className="kind-pill" layoutId="kind-pill" transition={settle} />}
            <span className="kind-chip-label">{KIND_WORDS[k]}</span>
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
