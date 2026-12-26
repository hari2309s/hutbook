import { addPlanItem, itemsOn, straightKm, tripDays, type Place, type PlanDoc } from "@hutbook/core"
import { ALERT, BUTTON, BUTTON_SECONDARY, ERROR_TEXT, FIELD, FIELD_LABEL, HINT, INPUT, ROW_NAME, ROW_SUB } from "../ui/classes.js"
import type { TripHandle } from "../sync/trips.js"
import { useEffect, useState } from "react"
import { Headline } from "../Headline.js"
import { Tick } from "../ui/Tick.js"
import { tripHref, navigate } from "../nav.js"
import { searchTowns, type PlaceHit } from "../places/search.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { placeGuesses, readWords } from "./addWords.js"
import { formatMidDay, todayString } from "./format.js"
import { TripTabletMap } from "../maps/TabletMap.js"
import { deviceWord } from "../deviceWord.js"

// Design 14: add to the trip in your own words. The app shows what it
// recognised, each with a tick to untick if it got it wrong. The words go in
// exactly as written. Places come only from the town list on this phone.

export function AddView({ device, tripId, day }: { device: Device; tripId: string; day?: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  return <AddBody device={device} tripId={tripId} from={day} handle={opening.value} />
}

const NUMBER_WORDS = ["Nothing", "One thing", "Two things", "Three things"]

function AddBody({ device, tripId, from, handle }: { device: Device; tripId: string; from?: string; handle: TripHandle }) {
  const plan = useDoc<PlanDoc>(handle)
  const [text, setText] = useState("")
  const [place, setPlace] = useState<PlaceHit>()
  const [off, setOff] = useState<Record<string, boolean>>({})
  const [error, setError] = useState("")
  const back = from ? tripHref(tripId, from) : tripHref(tripId)

  // Look the capitalised words up in the town list on this phone.
  useEffect(() => {
    let live = true
    const guesses = placeGuesses(text)
    void (async () => {
      for (const g of guesses) {
        const [hit] = await searchTowns(g, 1)
        // Only a town whose name is these words, so "Bring" never becomes a town.
        const name = hit ? fold(hit.name.split(",")[0]!) : ""
        if (hit && (name === fold(g) || name.endsWith(` ${fold(g)}`))) {
          if (live) setPlace(hit)
          return
        }
      }
      if (live) setPlace(undefined)
    })()
    return () => {
      live = false
    }
  }, [text])

  if (!plan) return null
  const days = tripDays(plan)
  const read = readWords(text, days, todayString())
  const fromDay = from && from !== "none" ? from : undefined
  const day = read.day?.day ?? undefined
  const near = place && plan.where ? Math.round(straightKm(place, plan.where)) : undefined

  type Row = { key: string; name: string; sub: string }
  const rows: Row[] = []
  if (place)
    rows.push({
      key: "place",
      name: place.name,
      sub: [near !== undefined && near > 0 && plan.where ? `${near} km from ${plan.where.name.split(",")[0]}` : place.detail, `from the town list on this ${deviceWord()}`].filter(Boolean).join(", "),
    })
  if (day) {
    const others = itemsOn(plan, day).length
    rows.push({
      key: "day",
      name: `${formatMidDay(day)}${read.part ? `, ${read.part}` : ""}`,
      sub: others === 0 ? "Nothing else planned then" : `${others} other ${others === 1 ? "thing" : "things"} that day`,
    })
  }
  if (read.time) rows.push({ key: "time", name: `At ${read.time}`, sub: "Your plan, not a timetable" })
  const on = (k: string) => !off[k]
  const goesTo = day && on("day") ? day : fromDay ?? null

  const add = async () => {
    setError("")
    const p: Place | undefined = place && on("place") ? { name: place.name, lat: place.lat, lon: place.lon, source: place.source } : undefined
    try {
      await changePlan(
        handle,
        addPlanItem({
          id: crypto.randomUUID(),
          kind: p ? "place" : "note",
          text,
          day: goesTo,
          by: device.identity.deviceId,
          at: new Date().toISOString(),
          ...(p ? { place: p } : {}),
          ...(read.time && on("time") ? { time: { local: read.time, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } } : {}),
        }),
      )
      navigate(goesTo ? tripHref(tripId, goesTo) : tripHref(tripId))
    } catch {
      setError(`This ${deviceWord()} couldn’t store that. It wasn’t added.`)
    }
  }

  return (
    <form
      className="add-view flex flex-col gap-[14px] pb-6"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) void add()
      }}
    >
      <TripTabletMap plan={plan} />
      <Headline text="Add|to the trip" />
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Write it any way you like</span>
        <textarea className={`${INPUT} add-words`} rows={2} value={text} autoFocus onChange={(e) => setText(e.target.value)} placeholder="Castle on Thursday morning, then a swim" />
      </label>

      {text.trim() && (
        <>
          <h2 className="sync-heading">{rows.length === 0 ? "Nothing the app recognised" : `${NUMBER_WORDS[rows.length] ?? `${rows.length} things`} the app recognised`}</h2>
          <ul className="list-none m-0 p-0">
            {rows.map((r) => (
              <li key={r.key} className="border-t border-line-soft last:border-b">
                <label className="flex items-center justify-between gap-3 min-h-[62px] cursor-pointer">
                  <span>
                    <span className={ROW_NAME}>{r.name}</span>
                    <span className={ROW_SUB}>{r.sub}</span>
                  </span>
                  <span className="tick">
                    <input type="checkbox" checked={on(r.key)} onChange={(e) => setOff({ ...off, [r.key]: !e.target.checked })} aria-label={`Use ${r.name}`} />
                    <Tick on={on(r.key)} />
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className={HINT}>
            {rows.length === 0
              ? goesTo
                ? `It goes on ${formatMidDay(goesTo)}, as you wrote it.`
                : "It goes in as you wrote it, with no day yet."
              : "Your words are always kept as you wrote them. Untick anything it got wrong."}
          </p>
        </>
      )}

      {error && (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      )}
      <div className="stop-end">
        <button className={BUTTON} disabled={!text.trim()}>
          Add to trip
        </button>
        <a className={BUTTON_SECONDARY} href={back}>
          Cancel
        </a>
      </div>
    </form>
  )
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
