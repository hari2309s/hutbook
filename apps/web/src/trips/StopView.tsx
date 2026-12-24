import {
  addItemOption,
  itemFiles,
  itemOptions,
  itemsOn,
  moveToSlot,
  setItemArchived,
  setItemNote,
  setItemPlace,
  setItemText,
  setItemTime,
  setItemUntil,
  setOptionArchived,
  tripDays,
  type Place,
  type PlanDoc,
  type PlanItem,
} from "@hutbook/core"
import type { DocHandle } from "@automerge/automerge-repo"
import { useMemo, useState } from "react"
import { Headline } from "../Headline.js"
import { tripHref } from "../nav.js"
import { PlaceInput } from "../places/PlaceInput.js"
import type { Device } from "../sync/device.js"
import { planAt, planSteps } from "../sync/history.js"
import { addTicket, FileTooBig } from "../sync/tickets.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { describe } from "./historyWords.js"
import { nameOf } from "./money.js"
import { formatDayNumber, formatWeekday } from "./format.js"
import { TripTabletMap } from "../maps/TabletMap.js"
import { deviceWord } from "../deviceWord.js"

// Design 15: one stop, changed on its own screen. Everything is saved
// together with "Save changes". Taking a stop off archives it: it can be
// brought back from the day.

export function StopView({ device, tripId, day, itemId }: { device: Device; tripId: string; day: string; itemId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  return <StopBody device={device} tripId={tripId} back={day} handle={opening.value} itemId={itemId} />
}

function StopBody({ device, tripId, back, handle, itemId }: { device: Device; tripId: string; back: string; handle: DocHandle<PlanDoc, any>; itemId: string }) {
  const plan = useDoc<PlanDoc>(handle)
  const item = plan?.items[itemId]
  if (!plan || !item) {
    return (
      <>
        <Headline text="Change|this stop" />
        <p className="empty">This stop isn’t in the trip.</p>
      </>
    )
  }
  return <StopForm key={item.id} device={device} tripId={tripId} back={back} handle={handle} plan={plan} item={item} />
}

function StopForm({
  device,
  tripId,
  back,
  handle,
  plan,
  item,
}: {
  device: Device
  tripId: string
  back: string
  handle: DocHandle<PlanDoc, any>
  plan: PlanDoc
  item: PlanItem
}) {
  const me = device.identity.deviceId
  const [text, setText] = useState(item.text)
  const [day, setDay] = useState<string | null>(item.slot.day)
  const [from, setFrom] = useState(item.time?.local.slice(-5) ?? "")
  const [to, setTo] = useState(item.until?.local.slice(-5) ?? "")
  const [where, setWhere] = useState(item.place?.name ?? "")
  const [place, setPlace] = useState<Place | null>(item.place ?? null)
  const [note, setNote] = useState(item.note ?? "")
  const [idea, setIdea] = useState("")
  const [error, setError] = useState("")
  const [file, setFile] = useState<"idle" | "saving" | "saved" | "too big" | "failed">("idle")
  const days = tripDays(plan)
  const tz = item.time?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const backHref = back === "none" ? tripHref(tripId, "none") : tripHref(tripId, back)
  const ideas = itemOptions(item)
  const last = useLastChange(handle, plan, item.id, me)

  const leave = () => {
    location.hash = backHref
  }
  const save = async () => {
    setError("")
    try {
      await changePlan(handle, (d) => {
        setItemText(item.id, text)(d)
        if (day !== item.slot.day) moveToSlot(item.id, day, Number.MAX_SAFE_INTEGER)(d)
        setItemTime(item.id, from ? { local: from, tz } : null)(d)
        setItemUntil(item.id, to ? { local: to, tz } : null)(d)
        setItemPlace(item.id, place)(d)
        setItemNote(item.id, note.trim() ? note : "")(d)
      })
      location.hash = day === null ? tripHref(tripId, "none") : tripHref(tripId, day)
    } catch {
      setError(`This ${deviceWord()} couldn’t store that. Nothing was changed.`)
    }
  }

  const index = itemsOn(plan, item.slot.day).findIndex((i) => i.id === item.id)
  const count = itemsOn(plan, item.slot.day).length

  return (
    <form
      className="stop-form"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <TripTabletMap plan={plan} />
      <Headline text="Change|this stop" />
      <label className="field">
        <span className="field-label">What</span>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
      </label>

      <div className="field">
        <span className="field-label" id="stop-day">
          Day
        </span>
        <div className="stop-days" role="group" aria-labelledby="stop-day">
          {days.map((d) => (
            <button key={d} type="button" className="stop-day" aria-pressed={day === d} onClick={() => setDay(d)}>
              {formatWeekday(d).slice(0, 3)} {formatDayNumber(d)}
            </button>
          ))}
          {item.slot.day && !days.includes(item.slot.day) && (
            <button type="button" className="stop-day" aria-pressed={day === item.slot.day} onClick={() => setDay(item.slot.day)}>
              {formatWeekday(item.slot.day).slice(0, 3)} {formatDayNumber(item.slot.day)}
            </button>
          )}
          <button type="button" className="stop-day" aria-pressed={day === null} onClick={() => setDay(null)}>
            No day yet
          </button>
        </div>
      </div>

      <div className="stop-times">
        <label className="field">
          <span className="field-label">From</span>
          <input className="input" type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">To</span>
          <input className="input" type="time" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      <PlaceInput
        id="stop-where"
        label="Where"
        value={where}
        picked={place}
        onChange={(t) => {
          setWhere(t)
          setPlace(null)
        }}
        onPick={(hit) => {
          setWhere(hit.name)
          setPlace({ name: hit.name, lat: hit.lat, lon: hit.lon, source: hit.source })
        }}
      />
      {item.place && !place && where === "" && <p className="hint">Saving takes this stop off the map.</p>}

      <label className="field">
        <span className="field-label">Note for everyone</span>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {last && <p className="hint stop-last">{last}</p>}

      {/* Design 13: two or more ideas for this time, to pick one. */}
      <div className="field stop-ideas">
        <span className="field-label">Ideas to pick from</span>
        {ideas.map((o) => (
          <div key={o.id} className="stop-idea">
            <span>
              {o.text} <span className="row-sub">{nameOf(plan, o.by, me)}</span>
            </span>
            <button type="button" className="outline-button" onClick={() => void changePlan(handle, setOptionArchived(item.id, o.id, true))}>
              Take off
            </button>
          </div>
        ))}
        <div className="stop-idea-add">
          <input className="input" aria-label="Another idea" placeholder={ideas.length ? "Another idea" : "Fish by the harbour"} value={idea} onChange={(e) => setIdea(e.target.value)} />
          <button
            type="button"
            className="outline-button"
            disabled={!idea.trim()}
            onClick={() => {
              const t = idea.trim()
              setIdea("")
              changePlan(handle, addItemOption(item.id, { id: crypto.randomUUID(), text: t, by: me, addedAt: new Date().toISOString() })).catch(() => {
                setIdea(t)
                setError(`This ${deviceWord()} couldn’t store that idea.`)
              })
            }}
          >
            Add idea
          </button>
        </div>
        {ideas.length === 1 && <p className="hint">Add one more, and everyone can pick on the day.</p>}
      </div>

      <label className="file-pick outline">
        {file === "saving" ? `Saving the file on this ${deviceWord()}…` : itemFiles(item).length ? "Add another ticket or photo" : "Save a ticket or photo"}
        <input
          type="file"
          disabled={file === "saving"}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ""
            if (!f) return
            setFile("saving")
            try {
              await addTicket(device, handle, item.id, f)
              setFile("saved")
            } catch (err) {
              setFile(err instanceof FileTooBig ? "too big" : "failed")
            }
          }}
        />
      </label>
      <p className={file === "too big" || file === "failed" ? "error-text" : "hint"} role="status">
        {file === "saved"
          ? `Saved on this ${deviceWord()}. It opens with no internet.`
          : file === "too big"
            ? "That file is over 20 MB. Nothing was saved."
            : file === "failed"
              ? `This ${deviceWord()} couldn’t store the file. Nothing was saved.`
              : `Stays on this ${deviceWord()}. Not passports or card details.`}
      </p>

      {count > 1 && (
        <div className="button-row stop-order">
          <button type="button" className="outline-button" disabled={index <= 0} onClick={() => void changePlan(handle, moveToSlot(item.id, item.slot.day, index - 1))}>
            Earlier in the day
          </button>
          <button type="button" className="outline-button" disabled={index >= count - 1} onClick={() => void changePlan(handle, moveToSlot(item.id, item.slot.day, index + 1))}>
            Later in the day
          </button>
        </div>
      )}

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="stop-end">
        <button className="button">Save changes</button>
        <div className="button-pair">
          <button
            type="button"
            className="button secondary danger-outline"
            onClick={() => {
              changePlan(handle, setItemArchived(item.id, true)).then(leave, () => setError(`This ${deviceWord()} couldn’t store that. The stop is still there.`))
            }}
          >
            Take off the plan
          </button>
          <a className="button secondary" href={backHref}>
            Cancel
          </a>
        </div>
        <p className="hint">Taken off stops stay under Archived on the day, and can come back.</p>
      </div>
    </form>
  )
}

/** "Clara: Moved Swim from 17:00 to 16:00, today 14:10", from the trip's history. */
function useLastChange(handle: DocHandle<PlanDoc, any>, plan: PlanDoc, itemId: string, me: string): string | undefined {
  return useMemo(() => {
    const steps = planSteps(handle).sort((a, b) => b.time - a.time)
    for (const s of steps.slice(0, 200)) {
      const before = planAt(handle, s.deps)
      const after = planAt(handle, [s.hash])
      if (JSON.stringify(before.items?.[itemId] ?? null) === JSON.stringify(after.items?.[itemId] ?? null)) continue
      // Only this stop, so words about the rest of the trip don't show here.
      const only = { schemaVersion: after.schemaVersion, items: after.items?.[itemId] ? { [itemId]: after.items[itemId]! } : {} }
      const was = { schemaVersion: before.schemaVersion ?? after.schemaVersion, items: before.items?.[itemId] ? { [itemId]: before.items[itemId]! } : {} }
      const words = describe(was, only, (id) => nameOf(plan, id, me))
      if (!words[0]) return undefined
      const who = s.by ? nameOf(plan, s.by, me) : "Someone"
      return `${who} ${words[0].charAt(0).toLowerCase()}${words[0].slice(1)}, ${when(s.time)}.`
    }
    return undefined
  }, [handle, plan, itemId, me])
}

function when(ms: number) {
  const d = new Date(ms)
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
  return new Date().toDateString() === d.toDateString() ? `today ${time}` : `${d.getDate()}/${d.getMonth() + 1} ${time}`
}

