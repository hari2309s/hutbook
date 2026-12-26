import {
  addGuest,
  archivedGuests,
  guestPage,
  guestParts,
  guests,
  itemsOn,
  partsFor,
  readReplyCode,
  replies,
  setForGuests,
  setGuestArchived,
  setGuestReply,
  tripDays,
  type Guest,
  type PlanDoc,
} from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { useId, useRef, useState } from "react"
import { Headline } from "../Headline.js"
import { ALERT, ARCHIVED, BUTTON, BUTTON_SECONDARY, ERROR_TEXT, FIGURE, HINT, INPUT, NOTICE, OUTLINE_BUTTON, PLAIN_LIST, ROW_NAME, ROW_SUB, TEXT_BUTTON_LINK } from "../ui/classes.js"
import { drawMap } from "../safety/latePage.js"
import type { Device } from "../sync/device.js"
import { sendFile, sendText } from "../sync/tripFile.js"
import { keep } from "../sync/saving.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { formatDay, formatLongDay, planClock, rowWhen } from "./format.js"
import { deviceWord } from "../deviceWord.js"

// Design 28: wedding replies, for the hosts. With no server (D34): each guest
// gets a page file, and pastes back the reply it makes. Counts are always
// worked out from the replies, never stored, and say when the last reply
// was put in.

export function GuestsView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  if (opening.state === "opening") return null
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  return <Guests device={device} tripId={tripId} handle={opening.value} />
}

const FOOD = { all: "Eats everything", vegetarian: "Vegetarian", vegan: "Vegan" } as const

const HEADING = "mt-5.5 mb-1.5 text-17 font-normal"
const LIST = "mt-3 mb-0 p-0 list-none"
/** A line of a list: the words, then a count or buttons on the right. */
const ROW = "flex items-center justify-between gap-3 min-h-12 border-t border-line-soft text-16"

function Guests({ device, tripId, handle }: { device: Device; tripId: string; handle: TripHandle }) {
  const plan = useDoc<PlanDoc>(handle)
  const me = device.identity.deviceId
  const [name, setName] = useState("")
  const [pasted, setPasted] = useState("")
  const [said, setSaid] = useState("")
  const [error, setError] = useState("")
  /** Where the last message shows: beside what was tapped, so it's seen. */
  const [at, setAt] = useState<"top" | "paste">("top")
  const [show, setShow] = useState<"none" | "names" | "parts">("none")
  // Set when the error is about what was pasted, so a screen reader reads
  // it with the paste field, and focus can go back there.
  const [pasteWrong, setPasteWrong] = useState(false)
  const errorId = useId()
  const pasteRef = useRef<HTMLTextAreaElement>(null)
  if (!plan) return null

  const r = replies(plan)
  const parts = guestParts(plan)
  const list = guests(plan)
  const archived = archivedGuests(plan)
  const first = parts[0]?.slot.day
  const host = device.identity.displayName || "the hosts"
  const fail = (what: string) => () => {
    setPasteWrong(false)
    setError(`This ${deviceWord()} couldn’t store that. ${what}`)
  }

  const sendPage = async (g: Guest) => {
    setSaid("")
    setError("")
    setAt("top")
    const mine = partsFor(plan, g)
    const stops = mine.filter((i) => i.place).map((i) => ({ lat: i.place!.lat, lon: i.place!.lon, label: (i.text || i.place!.name).split(",")[0]! }))
    let map: string | undefined
    try {
      map = stops.length ? await drawMap(stops, undefined, "Straight lines between places, not the roads") : undefined
    } catch {
      map = undefined
    }
    const where = (mine.find((i) => i.place)?.place?.name ?? plan.where?.name ?? "").split(",")[0]
    const html = guestPage({
      trip: tripId,
      guest: g.id,
      guestName: g.name,
      title: plan.name || "Our celebration",
      when: [first ? formatLongDay(first).replace(/^(\w{3})\w*/, "$1") : "", where].filter(Boolean).join(", "),
      parts: mine.map((i) => ({ id: i.id, day: i.slot.day!, time: i.time?.local.slice(-5), name: i.text, note: i.note })),
      all: !g.invited,
      host,
      madeAt: new Date().toISOString(),
      map,
    })
    const file = new File([html], `${(plan.name || "invite").replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-${g.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.html`, { type: "text/html" })
    const result = await sendFile(file)
    setSaid(result === "shared" ? `Passed on. Check with ${g.name} that it arrived.` : result === "downloading" ? `Saving ${file.name}. Send it to ${g.name} from your files.` : "Not sent.")
  }

  const putReply = () => {
    setSaid("")
    setError("")
    setAt("paste")
    setPasteWrong(false)
    const wrong = (text: string) => {
      setPasteWrong(true)
      setError(text)
      pasteRef.current?.focus()
    }
    const code = readReplyCode(pasted)
    if (!code) return wrong("That isn’t a reply from a guest page. Paste the whole message they sent.")
    if (code.trip !== tripId) return wrong("That reply is for another trip.")
    const g = plan.guests?.[code.guest]
    if (!g) return wrong("That guest isn’t on this trip’s list.")
    changePlan(handle, setGuestReply(g.id, { answers: code.answers, food: code.food, cantEat: code.cantEat, madeAt: code.madeAt, arrivedAt: new Date().toISOString() })).then(() => {
      setPasted("")
      setSaid(`${g.name}’s reply is in.`)
    }, fail("The reply wasn’t put in."))
  }

  // Archived, never deleted: a guest taken off waits under Archived guests.
  const archive = (g: Guest, on: boolean) => {
    setSaid("")
    setError("")
    setAt("top")
    void keep(changePlan(handle, setGuestArchived(g.id, on)), setError)
  }

  const remind = async () => {
    setAt("top")
    const names = r.noReply.map((g) => g.name).join(", ")
    const text = `Hello! We’d love to know if you can come to ${plan.name || "our celebration"}. Open the page we sent you and tap Send my reply. Thank you!`
    const result = await sendText(text)
    setSaid(
      result === "shared"
        ? `Passed on. Still waiting for: ${names}.`
        : result === "copied"
          ? `Copied. Send it to: ${names}.`
          : "Not sent.",
    )
  }

  const kitchen = async () => {
    setAt("top")
    const text = [
      `${plan.name || "Celebration"}: for the kitchen`,
      ...Object.entries(FOOD).map(([k, label]) => `${label}: ${r.food[k as keyof typeof FOOD]}`),
      ...(r.cantEat.length ? ["", "Can’t eat:", ...r.cantEat.map((c) => `${c.name}: ${c.what}`)] : []),
      "",
      `From ${r.coming + r.cantCome} replies of ${r.invited} invited${r.lastArrived ? `, the last put in ${new Date(r.lastArrived).toLocaleString()}` : ""}.`,
    ].join("\n")
    const result = await sendText(text)
    setSaid(result === "shared" ? "Passed on." : result === "copied" ? "Copied the kitchen list." : "Not sent.")
  }

  const messages = (
    <>
      {said && (
        <p className={NOTICE} role="status">
          {said}
        </p>
      )}
      {error && (
        <p className={ERROR_TEXT} role="alert" id={errorId}>
          {error}
        </p>
      )}
    </>
  )

  return (
    <section className="guests" aria-label="Wedding replies">
      <Headline text="Wedding|replies" />
      <p className="mb-3.5 text-muted text-15">
        {[plan.name, first ? formatLongDay(first).replace(/^(\w{3})\w*/, "$1") : ""].filter(Boolean).join(", ")}. {r.invited} invited
      </p>

      <div className="guests-stats grid grid-cols-[repeat(3,1fr)] gap-2 pt-3.5 px-3 pb-3 rounded bg-highlight" role="group" aria-label="Replies so far">
        <p className="text-14">
          <span className={FIGURE}>{r.coming}</span> Coming
        </p>
        <p className="text-14">
          <span className={FIGURE}>{r.cantCome}</span> Can’t come
        </p>
        <p className="text-14">
          <span className={FIGURE}>{r.noReply.length}</span> No reply yet
        </p>
      </div>

      {parts.length > 0 && (
        <>
          <h2 className={HEADING}>Who comes to what</h2>
          <ul className={LIST}>
            {r.perPart.map((p) => (
              <li key={p.item.id} className={ROW}>
                <span>
                  {p.item.text}
                  {p.item.time ? `, ${planClock(p.item.time.local)}` : ""}
                </span>
                <span className={`${FIGURE} text-26`}>{p.yes}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className={HEADING}>For the kitchen</h2>
      <ul className={LIST}>
        {(Object.keys(FOOD) as (keyof typeof FOOD)[]).map((k) => (
          <li key={k} className={ROW}>
            <span>{FOOD[k]}</span>
            <span className={`${FIGURE} text-26`}>{r.food[k]}</span>
          </li>
        ))}
      </ul>
      {r.cantEat.length > 0 && (
        <p className={HINT}>
          {r.cantEat.length === 1 ? "One of them" : `${r.cantEat.length} of them`} can’t eat something: {r.cantEat.map((c) => `${c.name} (${c.what})`).join(", ")}.
        </p>
      )}
      <p className={HINT}>{r.lastArrived ? `Last reply put in ${rowWhen(r.lastArrived, " at ")}.` : "No replies put in yet."} Counts come from the replies pasted here.</p>

      {at === "top" && messages}

      <div className="stop-end">
        {r.noReply.length > 0 && (
          <button type="button" className={BUTTON} onClick={() => void remind()}>
            Remind the {r.noReply.length} without a reply
          </button>
        )}
        <div className="button-pair">
          <button type="button" className={BUTTON_SECONDARY} onClick={() => void kitchen()}>
            Kitchen list
          </button>
          <button type="button" className={BUTTON_SECONDARY} aria-expanded={show === "names"} onClick={() => setShow(show === "names" ? "none" : "names")}>
            Everyone by name
          </button>
        </div>
      </div>

      {show === "names" && (
        <ul className={LIST}>
          {list.map((g) => (
            <li key={g.id} className={ROW}>
              <span>
                <span className={ROW_NAME}>{g.name}</span>
                <span className={ROW_SUB}>{answerWords(plan, g)}</span>
              </span>
              <span className="flex flex-none gap-2">
                <button type="button" className={`${OUTLINE_BUTTON} flex-none whitespace-nowrap`} disabled={parts.length === 0} onClick={() => void sendPage(g)}>
                  Send page
                </button>
                <button type="button" className={`${OUTLINE_BUTTON} flex-none whitespace-nowrap`} onClick={() => archive(g, true)}>
                  Archive
                </button>
              </span>
            </li>
          ))}
          {list.length === 0 && <li className={`${HINT} ${ROW}`}>No guests yet.</li>}
        </ul>
      )}
      {show === "names" && archived.length > 0 && (
        <details className={ARCHIVED}>
          <summary>Archived guests ({archived.length})</summary>
          <ul className={PLAIN_LIST}>
            {archived.map((g) => (
              <li key={g.id} className="archived-row">
                <span>{g.name}</span>
                <button type="button" className={OUTLINE_BUTTON} onClick={() => archive(g, false)}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <h2 className={HEADING}>Paste a reply</h2>
      <textarea
        ref={pasteRef}
        className={`${INPUT} guests-paste`}
        rows={3}
        aria-label="Paste a reply"
        placeholder="The message a guest sent you"
        value={pasted}
        aria-invalid={(pasteWrong && !!error && at === "paste") || undefined}
        aria-describedby={pasteWrong && error && at === "paste" ? errorId : undefined}
        onChange={(e) => setPasted(e.target.value)}
      />
      <button type="button" className={BUTTON_SECONDARY} disabled={!pasted.trim()} onClick={putReply}>
        Put the reply in
      </button>
      {at === "paste" && messages}

      <h2 className={HEADING}>Add a guest</h2>
      <form
        className="stop-idea-add"
        onSubmit={(e) => {
          e.preventDefault()
          const n = name.trim()
          if (!n) return
          setName("")
          changePlan(handle, addGuest({ id: crypto.randomUUID(), name: n, by: me, at: new Date().toISOString() })).catch(() => {
            setName(n)
            fail("The guest wasn’t added.")()
          })
        }}
      >
        <input className={INPUT} aria-label="Guest’s name" placeholder="Nora" value={name} onChange={(e) => setName(e.target.value)} />
        <button className={OUTLINE_BUTTON} disabled={!name.trim()}>
          Add
        </button>
      </form>

      <button type="button" className={TEXT_BUTTON_LINK} aria-expanded={show === "parts"} onClick={() => setShow(show === "parts" ? "none" : "parts")}>
        Which parts guests are invited to
      </button>
      {show === "parts" && (
        <ul className={LIST}>
          {tripDays(plan).flatMap((d) =>
            itemsOn(plan, d).map((i) => (
              <li key={i.id} className={ROW}>
                <label className="flex items-center gap-3 min-h-13 w-full cursor-pointer">
                  <input type="checkbox" className="w-[22px] h-[22px] accent-action" checked={!!i.forGuests} onChange={(e) => void changePlan(handle, setForGuests(i.id, e.target.checked)).catch(fail("Nothing changed."))} />
                  <span>
                    <span className={ROW_NAME}>{i.text}</span>
                    <span className={ROW_SUB}>
                      {formatDay(d)}
                      {i.time ? `, ${planClock(i.time.local)}` : ""}
                    </span>
                  </span>
                </label>
              </li>
            )),
          )}
        </ul>
      )}
    </section>
  )
}

function answerWords(plan: PlanDoc, g: Guest): string {
  if (!g.reply) return "No reply yet"
  const a = partsFor(plan, g).map((p) => `${p.text} ${g.reply!.answers[p.id] === "yes" ? "yes" : g.reply!.answers[p.id] === "no" ? "no" : "not answered"}`)
  return [a.join(", "), g.reply.food && g.reply.food !== "all" ? FOOD[g.reply.food] : ""].filter(Boolean).join(". ")
}

