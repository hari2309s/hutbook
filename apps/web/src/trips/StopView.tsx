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
import type { TripHandle } from "../sync/trips.js"
import { useMemo, useState } from "react"
import { Headline } from "../Headline.js"
import { ALERT, BUTTON, BUTTON_ROW, BUTTON_SECONDARY, EMPTY, ERROR_TEXT, FIELD, FIELD_LABEL, FILE_PICK, HINT, INPUT, OUTLINE_BUTTON, ROW_SUB } from "../ui/classes.js"
import { tripHref, navigate } from "../nav.js"
import { PlaceInput } from "../places/PlaceInput.js"
import type { Device } from "../sync/device.js"
import { lastItemChange } from "../sync/history.js"
import { addTicket, FileTooBig } from "../sync/tickets.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { keep } from "../sync/saving.js"
import { describe } from "./historyWords.js"
import { nameOf } from "./money.js"
import { formatDayNumber, formatWeekday, rowWhen } from "./format.js"
import { TripTabletMap } from "../maps/TabletMap.js"
import { deviceWord } from "../deviceWord.js"

// Design 15: one stop, changed on its own screen. Everything is saved
// together with "Save changes". Taking a stop off archives it: it can be
// brought back from the day.

export function StopView({ device, tripId, day, itemId }: { device: Device; tripId: string; day: string; itemId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  return <StopBody device={device} tripId={tripId} back={day} handle={opening.value} itemId={itemId} />
}

function StopBody({ device, tripId, back, handle, itemId }: { device: Device; tripId: string; back: string; handle: TripHandle; itemId: string }) {
  const plan = useDoc<PlanDoc>(handle)
  const item = plan?.items[itemId]
  if (!plan || !item) {
    return (
      <>
        <Headline text="Change|this stop" />
        <p className={EMPTY}>This stop isn’t in the trip.</p>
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
  handle: TripHandle
  plan: PlanDoc
  item: PlanItem
}) {
  const me = device.identity.deviceId
  // The stop as it was when this screen opened. Saving compares against it.
  const [opened] = useState(() => ({
    text: item.text,
    day: item.slot.day,
    from: item.time?.local.slice(-5) ?? "",
    to: item.until?.local.slice(-5) ?? "",
    place: item.place ?? null,
    note: item.note ?? "",
  }))
  const [text, setText] = useState(opened.text)
  const [day, setDay] = useState<string | null>(opened.day)
  const [from, setFrom] = useState(opened.from)
  const [to, setTo] = useState(opened.to)
  const [where, setWhere] = useState(item.place?.name ?? "")
  const [place, setPlace] = useState<Place | null>(opened.place)
  const [note, setNote] = useState(opened.note)
  const [idea, setIdea] = useState("")
  const [error, setError] = useState("")
  const [file, setFile] = useState<"idle" | "saving" | "saved" | "too big" | "failed">("idle")
  const days = tripDays(plan)
  const tz = item.time?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const backHref = back === "none" ? tripHref(tripId, "none") : tripHref(tripId, back)
  const ideas = itemOptions(item)
  const last = useLastChange(handle, plan, item.id, me)

  const leave = () => {
    navigate(backHref)
  }
  const save = async () => {
    setError("")
    // Write only what was changed here, against the stop as it was when this
    // screen opened. Else someone else's change made meanwhile (say the time,
    // when only the note was changed here) would be quietly put back.
    const was = opened
    try {
      await changePlan(handle, (d) => {
        if (text !== was.text) setItemText(item.id, text)(d)
        if (day !== was.day && day !== d.items[item.id]?.slot.day) moveToSlot(item.id, day, Number.MAX_SAFE_INTEGER)(d)
        if (from !== was.from) setItemTime(item.id, from ? { local: from, tz } : null)(d)
        if (to !== was.to) setItemUntil(item.id, to ? { local: to, tz } : null)(d)
        if (JSON.stringify(place) !== JSON.stringify(was.place)) setItemPlace(item.id, place)(d)
        if (note !== was.note) setItemNote(item.id, note.trim() ? note : "")(d)
      })
      navigate(day === null ? tripHref(tripId, "none") : tripHref(tripId, day))
    } catch {
      setError(`This ${deviceWord()} couldn’t store that. Nothing was changed.`)
    }
  }

  // One-tap changes outside "Save changes": stored at once, or said why not.
  const tap = (fn: (d: PlanDoc) => void) => {
    setError("")
    void keep(changePlan(handle, fn), setError)
  }

  const index = itemsOn(plan, item.slot.day).findIndex((i) => i.id === item.id)
  const count = itemsOn(plan, item.slot.day).length

  return (
    <form
      className="stop-form flex flex-col gap-[14px] pb-6"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <TripTabletMap plan={plan} />
      <Headline text="Change|this stop" />
      <label className={FIELD}>
        <span className={FIELD_LABEL}>What</span>
        <input className={INPUT} value={text} onChange={(e) => setText(e.target.value)} />
      </label>

      <div className={FIELD}>
        <span className={FIELD_LABEL} id="stop-day">
          Day
        </span>
        <div className="flex gap-2 overflow-x-auto pb-0.5" role="group" aria-labelledby="stop-day">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              className="stop-day flex-[1_0_auto] min-w-[88px] min-h-touch pt-nudge px-3 pb-0 border border-line rounded bg-page cursor-pointer aria-pressed:border-action aria-pressed:bg-action"
              aria-pressed={day === d}
              onClick={() => setDay(d)}
            >
              {formatWeekday(d).slice(0, 3)} {formatDayNumber(d)}
            </button>
          ))}
          {item.slot.day && !days.includes(item.slot.day) && (
            <button
              type="button"
              className="stop-day flex-[1_0_auto] min-w-[88px] min-h-touch pt-nudge px-3 pb-0 border border-line rounded bg-page cursor-pointer aria-pressed:border-action aria-pressed:bg-action"
              aria-pressed={day === item.slot.day}
              onClick={() => setDay(item.slot.day)}
            >
              {formatWeekday(item.slot.day).slice(0, 3)} {formatDayNumber(item.slot.day)}
            </button>
          )}
          <button
            type="button"
            className="stop-day flex-[1_0_auto] min-w-[88px] min-h-touch pt-nudge px-3 pb-0 border border-line rounded bg-page cursor-pointer aria-pressed:border-action aria-pressed:bg-action"
            aria-pressed={day === null}
            onClick={() => setDay(null)}
          >
            No day yet
          </button>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_1fr] gap-3">
        <label className={FIELD}>
          <span className={FIELD_LABEL}>From</span>
          <input className={INPUT} type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className={FIELD}>
          <span className={FIELD_LABEL}>To</span>
          <input className={INPUT} type="time" value={to} onChange={(e) => setTo(e.target.value)} />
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
      {item.place && !place && where === "" && <p className={HINT}>Saving takes this stop off the map.</p>}

      <label className={FIELD}>
        <span className={FIELD_LABEL}>Note for everyone</span>
        <input className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {last && <p className={`${HINT} stop-last`}>{last}</p>}

      {/* Design 13: two or more ideas for this time, to pick one. */}
      <div className={`${FIELD} stop-ideas`}>
        <span className={FIELD_LABEL}>Ideas to pick from</span>
        {ideas.map((o) => (
          <div key={o.id} className="stop-idea flex items-center justify-between gap-[10px] min-h-touch border-b border-line-soft text-16">
            <span>
              {o.text} <span className={`${ROW_SUB} ml-[6px]`}>{nameOf(plan, o.by, me)}</span>
            </span>
            <button type="button" className={OUTLINE_BUTTON} onClick={() => tap(setOptionArchived(item.id, o.id, true))}>
              Take off
            </button>
          </div>
        ))}
        <div className="stop-idea-add">
          <input className={INPUT} aria-label="Another idea" placeholder={ideas.length ? "Another idea" : "Fish by the harbour"} value={idea} onChange={(e) => setIdea(e.target.value)} />
          <button
            type="button"
            className={OUTLINE_BUTTON}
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
        {ideas.length === 1 && <p className={HINT}>Add one more, and everyone can pick on the day.</p>}
      </div>

      <label className={`${FILE_PICK} outline`}>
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
      <p className={file === "too big" || file === "failed" ? ERROR_TEXT : HINT} role="status">
        {file === "saved"
          ? `Saved on this ${deviceWord()}. It opens with no internet.`
          : file === "too big"
            ? "That file is over 20 MB. Nothing was saved."
            : file === "failed"
              ? `This ${deviceWord()} couldn’t store the file. Nothing was saved.`
              : `Stays on this ${deviceWord()}. Not passports or card details.`}
      </p>

      {count > 1 && (
        <div className={`${BUTTON_ROW} stop-order`}>
          <button type="button" className={OUTLINE_BUTTON} disabled={index <= 0} onClick={() => tap(moveToSlot(item.id, item.slot.day, index - 1))}>
            Earlier in the day
          </button>
          <button type="button" className={OUTLINE_BUTTON} disabled={index >= count - 1} onClick={() => tap(moveToSlot(item.id, item.slot.day, index + 1))}>
            Later in the day
          </button>
        </div>
      )}

      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}
      <div className="stop-end">
        <button className={BUTTON}>Save changes</button>
        <div className="button-pair">
          <button
            type="button"
            className={`${BUTTON_SECONDARY} danger-outline`}
            onClick={() => {
              changePlan(handle, setItemArchived(item.id, true)).then(leave, () => setError(`This ${deviceWord()} couldn’t store that. The stop is still there.`))
            }}
          >
            Take off the plan
          </button>
          <a className={BUTTON_SECONDARY} href={backHref}>
            Cancel
          </a>
        </div>
        <p className={HINT}>Taken off stops stay under Archived on the day, and can come back.</p>
      </div>
    </form>
  )
}

/** "Clara: Moved Swim from 17:00 to 16:00, today 14:10", from the trip's history. */
function useLastChange(handle: TripHandle, plan: PlanDoc, itemId: string, me: string): string | undefined {
  return useMemo(() => {
    // Looks only at changes that touched this stop, newest first (sync/history.ts).
    const last = lastItemChange(handle, itemId, 200)
    if (!last) return undefined
    const { step: s, diff } = last
    const { before, after } = diff
    // Only this stop, so words about the rest of the trip don't show here.
    const only = { schemaVersion: after.schemaVersion, items: after.items?.[itemId] ? { [itemId]: after.items[itemId]! } : {} }
    const was = { schemaVersion: before.schemaVersion ?? after.schemaVersion, items: before.items?.[itemId] ? { [itemId]: before.items[itemId]! } : {} }
    const words = describe(was, only, (id) => nameOf(plan, id, me))
    if (!words[0]) return undefined
    const who = s.by ? nameOf(plan, s.by, me) : "Someone"
    return `${who} ${words[0].charAt(0).toLowerCase()}${words[0].slice(1)}, ${rowWhen(s.time)}.`
  }, [handle, plan, itemId, me])
}


