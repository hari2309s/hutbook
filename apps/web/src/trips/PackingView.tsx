import { words } from "../errorWords.js"
import { ALERT, ARCHIVED, BUTTON, FIELD, FIELD_LABEL, HINT, INPUT, OUTLINE_BUTTON, PLAIN_LIST, STACK, TEXT_BUTTON_LINK } from "../ui/classes.js"
import { addCompanion, addPackItem, tripPeople, companions, packItems, setPackArchived, setPacked, type PackItem, type PlanChange, type PlanDoc } from "@hutbook/core"
import type { TripHandle } from "../sync/trips.js"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, expand, quick } from "../motion.js"
import { usePalette } from "../platform/theme.js"
import type { Device } from "../sync/device.js"
import { changePlan, useDoc, usePlan } from "../sync/trips.js"
import { formatDay } from "./format.js"
import { listWords, nameOf } from "./money.js"
import { Headline } from "../Headline.js"

// Design 12: what to pack, grouped by who brings it. Someone without a phone
// (a child, say) has their own group, and anyone can tick their things.

export function PackingView({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className={ALERT}>{opening.error}</p>
  if (!plan || opening.state !== "open") return null
  return <Packing device={device} plan={plan} handle={opening.value} />
}

type Group = { who: string; label: string; items: PackItem[] }

function Packing({ device, plan, handle }: { device: Device; plan: PlanDoc; handle: TripHandle }) {
  const me = device.identity.deviceId
  const [error, setError] = useState<string>()
  const [adding, setAdding] = useState(false)
  const [tidying, setTidying] = useState(false)
  const items = packItems(plan)
  const archived = packItems(plan, true)
  const people = tripPeople(plan, me)
  const others = companions(plan)
  const packed = items.filter((i) => i.packed).length

  const run = (fn: PlanChange) => {
    setError(undefined)
    changePlan(handle, fn).catch((e) => setError(`Not changed: ${words(e)}`))
  }

  // You first, then the others with phones, then those without, then things nobody has taken yet.
  const groups: Group[] = [
    ...people.map((p) => ({ who: p, label: nameOf(plan, p, me) })),
    ...others.map((c) => ({ who: c.id, label: c.name })),
    { who: "", label: "Nobody yet" },
  ]
    .map((g) => ({ ...g, items: items.filter((i) => i.who === g.who) }))
    .filter((g) => g.items.length > 0)
  // Things whose person is no longer known still show, under "Nobody yet".
  const known = new Set(groups.map((g) => g.who))
  const lost = items.filter((i) => !known.has(i.who))
  if (lost.length) {
    const nobody = groups.find((g) => g.who === "")
    if (nobody) nobody.items.push(...lost)
    else groups.push({ who: "", label: "Nobody yet", items: lost })
  }

  const noPhone = others.filter((c) => items.some((i) => i.who === c.id))
  const phones = people.map((p) => nameOf(plan, p, me))
  const otherPhones = people.filter((p) => p !== me).map((p) => nameOf(plan, p, me))
  const start = plan.dates?.start

  return (
    <motion.section aria-label="Packing" className="packing" {...appear}>
      <Headline text={items.length === 0 ? "Nothing to pack|yet" : `${packed} of ${items.length}|packed`} />
      <p className="mt-1 text-muted text-15 leading-[1.35]">
        {plan.name}
        {start ? `, ${formatDay(start)}` : ""}
      </p>

      {groups.map((g) => (
        <div key={g.who || "nobody"} role="group" aria-label={g.label}>
          <h3 className="m-0 pt-3.5 pb-2 text-ink text-18 font-normal">{g.label}</h3>
          {g.items.map((i) => (
            <div key={i.id} className="flex items-center gap-2 border-t border-line-soft">
              <button
                type="button"
                className="grid flex-1 grid-cols-[38px_minmax(0,1fr)] items-center min-h-[54px] p-0 border-0 bg-transparent text-ink leading-[1.25] text-left cursor-pointer"
                aria-pressed={!!i.packed}
                onClick={() => run(setPacked(i.id, i.packed ? null : { by: me, at: new Date().toISOString() }))}
              >
                <PackTick on={!!i.packed} />
                <span>
                  <span className="block text-17 font-normal">{i.text || "(no words)"}</span>
                  {i.note && <span className="block text-muted text-15">{i.note}</span>}
                </span>
              </button>
              {tidying && (
                <button type="button" className={OUTLINE_BUTTON} onClick={() => run(setPackArchived(i.id, true))}>
                  Take off
                </button>
              )}
            </div>
          ))}
        </div>
      ))}

      {noPhone.length > 0 && (
        <p className="mt-[22px] text-muted text-15 leading-page">
          {listWords(noPhone.map((c) => c.name))} {noPhone.length === 1 ? "has" : "have"} no phone.{" "}
          {phones.length > 1 ? `${phones.join(" or ")} tick` : "You tick"} their things.
        </p>
      )}

      <AnimatePresence>
        {error && (
          <motion.p key="error" className={ALERT} role="alert" {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false} mode="wait">
        {adding ? (
          <AddThing key="form" plan={plan} me={me} people={people} onDone={() => setAdding(false)} run={run} />
        ) : (
          <motion.div key="button" className={STACK} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={quick}>
            <button type="button" className={BUTTON} onClick={() => setAdding(true)}>
              Add something to pack
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <p className="mt-[18px] text-muted text-15 leading-page text-center">
        Works offline.{" "}
        {otherPhones.length > 0 ? `Ticks reach ${listWords(otherPhones)} when you next sync.` : "Ticks reach the others when you next sync."}
      </p>

      {items.length > 0 && (
        <button type="button" className={TEXT_BUTTON_LINK} onClick={() => setTidying((t) => !t)}>
          {tidying ? "Done taking things off" : "Take things off the list"}
        </button>
      )}
      {archived.length > 0 && (
        <details className={ARCHIVED}>
          <summary>Taken off the list ({archived.length})</summary>
          <ul className={PLAIN_LIST}>
            {archived.map((i) => (
              <li key={i.id} className="archived-row">
                <span>{i.text || "(no words)"}</span>
                <button type="button" className={OUTLINE_BUTTON} onClick={() => run(setPackArchived(i.id, false))}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </motion.section>
  )
}

function AddThing({ plan, me, people, onDone, run }: { plan: PlanDoc; me: string; people: string[]; onDone: () => void; run: (fn: PlanChange) => void }) {
  const others = companions(plan)
  const [text, setText] = useState("")
  const [note, setNote] = useState("")
  const [who, setWho] = useState<string>(me)
  const [newName, setNewName] = useState("")
  const [error, setError] = useState<string>()
  const NEW = "new-person"

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return setError("Say what to pack.")
    if (who === NEW && !newName.trim()) return setError("Type the name of who brings it.")
    const at = new Date().toISOString()
    const personId = who === NEW ? `c-${crypto.randomUUID()}` : who
    const item = addPackItem({ id: crypto.randomUUID(), text: text.trim(), note: note.trim() || undefined, who: personId, by: me, at })
    run(
      who === NEW
        ? (d) => {
            addCompanion({ id: personId, name: newName.trim(), by: me, at })(d)
            item(d)
          }
        : item,
    )
    setText("")
    setNote("")
    setError(undefined)
    if (who === NEW) {
      setWho(personId)
      setNewName("")
    }
    document.getElementById("new-pack-item")?.focus()
  }

  const choices = [
    ...people.map((p) => ({ id: p, label: nameOf(plan, p, me) })),
    ...others.map((c) => ({ id: c.id, label: c.name })),
    { id: "", label: "Nobody yet" },
    { id: NEW, label: "Someone without a phone" },
  ]

  return (
    <motion.form className="packing-add" aria-label="Add something to pack" onSubmit={add} noValidate {...expand} style={{ overflow: "hidden" }}>
      <label className={`${FIELD} spaced-top`}>
        <span className={FIELD_LABEL}>What to pack</span>
        <input id="new-pack-item" className={INPUT} value={text} placeholder="Head torches" onChange={(e) => setText(e.target.value)} autoFocus enterKeyHint="done" />
      </label>
      <label className={`${FIELD} spaced-top`}>
        <span className={FIELD_LABEL}>A note, if you like</span>
        <input className={INPUT} value={note} placeholder="Spare batteries too" onChange={(e) => setNote(e.target.value)} />
      </label>
      <fieldset className="mt-6 mb-0 mx-0 p-0 border-0">
        <legend className="heading p-0">Who brings it?</legend>
        <div className="pick-row grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-2 mt-px">
          {choices.map((c) => (
            <button key={c.id || "nobody"} type="button" aria-pressed={who === c.id} onClick={() => setWho(c.id)}>
              <span className="segment-label">{c.label}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {who === NEW && (
        <label className={`${FIELD} spaced-top`}>
          <span className={FIELD_LABEL}>Their name</span>
          <input className={INPUT} value={newName} placeholder="Lotte" onChange={(e) => setNewName(e.target.value)} />
          <span className={`${HINT} field-hint`}>Anyone on the trip can tick their things.</span>
        </label>
      )}
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
      <div className={STACK}>
        <button className={BUTTON}>Add to the list</button>
      </div>
      <button type="button" className={TEXT_BUTTON_LINK} onClick={onDone}>
        Done adding
      </button>
    </motion.form>
  )
}

/** The tick box from design 12: filled when packed. */
function PackTick({ on }: { on: boolean }) {
  const c = usePalette()
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
      <motion.rect x="2" y="2" width="20" height="20" rx="3" stroke={c.muted} strokeWidth="2" initial={false} animate={{ fill: on ? c.action : c.onAction }} transition={quick} />
      <motion.path
        d="M7 12.5L10.5 16L17 8.5"
        fill="none"
        stroke={c.onAction}
        strokeWidth="2.6"
        initial={false}
        animate={{ pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }}
        transition={quick}
      />
    </svg>
  )
}
