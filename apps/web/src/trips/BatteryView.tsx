import { drainPerHour, eveningLevels, placedStops, tripDays, type BatteryState, type PlanDoc } from "@hutbook/core"
import { motion } from "motion/react"
import { useEffect, useState } from "react"
import { appear, stagger } from "../motion.js"
import { Switch } from "../PairPanel.js"
import { noteReading, phonePower, useReadings } from "../platform/power.js"
import { setStretch, useStretch } from "../platform/stretch.js"
import { setOnlyWhenTapped, useOnlyWhenTapped } from "../platform/track.js"
import { Headline } from "../Headline.js"
import type { Device } from "../sync/device.js"
import { useDoc, usePlan } from "../sync/trips.js"
import { formatDay, formatDayNumber, formatWeekday, todayString } from "./format.js"
import { deviceWord } from "../deviceWord.js"

// Design 37: will the battery last the trip? The level comes from the phone
// where it tells web apps (Chrome on Android), or from the person (iPhones).
// How fast it goes down is measured from this phone's own readings, never
// assumed, so there's no estimate until there are a few hours of them.

export function BatteryView({ device, tripId }: { device: Device; tripId?: string }) {
  return tripId ? <TripBattery device={device} tripId={tripId} /> : <Battery />
}

function TripBattery({ device, tripId }: { device: Device; tripId: string }) {
  const opening = usePlan(device, tripId)
  const plan = useDoc<PlanDoc>(opening.state === "open" ? opening.value : undefined)
  if (opening.state === "failed") return <p className="alert">{opening.error}</p>
  if (!plan) return null
  return <Battery plan={plan} />
}

/** Where the trip ends: its last stop with a place, else its main place. */
function endName(plan: PlanDoc): string | undefined {
  const days = tripDays(plan)
  for (const d of [...days].reverse()) {
    const last = placedStops(plan, d).at(-1)
    if (last) return (last.text || last.place?.name || "").split(",")[0]
  }
  return plan.where?.name.split(",")[0]
}

function Battery({ plan }: { plan?: PlanDoc }) {
  const readings = useReadings()
  const stretch = useStretch()
  const tapOnly = useOnlyWhenTapped()
  // Undefined while asking the phone; null when it won't say.
  const [phone, setPhone] = useState<BatteryState | null>()
  const [typed, setTyped] = useState<number>(() => readings.filter((r) => r.source === "you").at(-1)?.level ?? 50)
  const [noted, setNoted] = useState(false)

  useEffect(() => {
    let live = true
    void phonePower.read().then((s) => live && setPhone(s))
    const stop = phonePower.onChange((s) => setPhone(s))
    return () => {
      live = false
      stop()
    }
  }, [])

  if (phone === undefined) return null
  const now = new Date()
  // The level the estimate starts from, and when: the phone's own reading now,
  // or the last level someone noted (never the number still being typed).
  const lastNoted = readings.filter((r) => r.source === "you").at(-1)
  const base = phone ? { level: phone.level, at: now } : lastNoted ? { level: lastNoted.level, at: new Date(lastNoted.at) } : undefined
  const level = phone ? phone.level : typed
  // The rate for the mode the phone is in now, else from every reading.
  const drain = drainPerHour(readings, now, stretch) ?? drainPerHour(readings, now)
  const days = plan ? tripDays(plan).filter((d) => d >= todayString(now)) : []
  const evenings = drain && base ? eveningLevels(base.level, drain.perHour, base.at, days) : []
  const last = evenings.at(-1)
  const end = plan ? endName(plan) : undefined
  const enough = last ? last.level >= 10 : undefined
  const flat = evenings.find((e) => e.level < 10)

  const withStretch = drainPerHour(readings, now, true)
  const without = drainPerHour(readings, now, false)

  const step = (by: number) => {
    setNoted(false)
    setTyped((t) => Math.min(100, Math.max(0, Math.round((t + by) / 5) * 5)))
  }

  return (
    <motion.section aria-label="Battery plan" className="battery" {...appear}>
      <div className="battery-top">
        <Headline text={`${level}%|now`} />
        {!phone && (
          <span className="battery-steps">
            <button type="button" className="battery-step" aria-label="Lower by 5 percent" disabled={typed <= 0} onClick={() => step(-5)}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M4 11H18" />
              </svg>
            </button>
            <button type="button" className="battery-step" aria-label="Raise by 5 percent" disabled={typed >= 100} onClick={() => step(5)}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M4 11H18M11 4V18" />
              </svg>
            </button>
          </span>
        )}
      </div>
      <p className="battery-ask" aria-live="polite">
        {phone ? (phone.charging ? `Battery plan. Your ${deviceWord()} is charging now.` : `Battery plan. Read from this ${deviceWord()} just now.`) : `Battery plan. Set what your ${deviceWord()} says now.`}
      </p>

      {!phone && !lastNoted ? (
        <>
          <p className="battery-verdict">No estimate yet</p>
          <p className="battery-why">Set the level your {deviceWord()} shows and note it. Note it again in a few hours, and the plan can work out how fast it goes down.</p>
        </>
      ) : !drain ? (
        <>
          <p className="battery-verdict">No estimate yet</p>
          <p className="battery-why">
            {phone
              ? "It needs a few hours of readings first. The app notes the battery each time you open it."
              : "Note the level now, and again in a few hours. Then the plan can work out how fast it goes down."}
          </p>
        </>
      ) : !plan || evenings.length === 0 ? (
        <>
          <p className="battery-verdict">About {Math.max(1, Math.round(drain.perHour * 10) / 10)}% an hour</p>
          <p className="battery-why">
            At that rate, about {Math.round((base?.level ?? level) / drain.perHour)} hours left. Open a trip’s battery plan to see each evening.
          </p>
        </>
      ) : (
        <>
          <p className={enough ? "battery-verdict" : "battery-verdict warn"}>
            {enough ? "Enough" : "Not enough"} to reach {end ?? "the end of the trip"}
          </p>
          <p className="battery-why">
            {enough
              ? `About ${last!.level}% left on the evening of ${formatDay(last!.day)}.`
              : `Below 10% by the evening of ${formatDay(flat!.day)}. Charge it, or try stretch mode.`}
          </p>
          <p className="battery-label">
            Battery left each evening{!phone && lastNoted ? `, from the ${lastNoted.level}% you noted ${notedWhen(lastNoted.at)}` : ""}
          </p>
          <ol className="battery-days" style={{ gridTemplateColumns: `repeat(${Math.min(evenings.length, 7)}, minmax(0, 1fr))` }}>
            {evenings.slice(0, 7).map((e, n) => (
              <motion.li key={e.day} className={e.level < 10 ? "battery-day low" : "battery-day"} {...stagger(n)}>
                <span className="battery-day-name">
                  {formatWeekday(e.day)} {formatDayNumber(e.day)}
                </span>
                <span className="battery-day-level">{e.level}%</span>
              </motion.li>
            ))}
          </ol>
          {evenings.length > 7 && <p className="battery-more">And {evenings.length - 7} more evenings after these.</p>}
        </>
      )}

      <div className="switch-block">
        <label className="toggle-row">
          <span>
            <span className="row-name">Stretch mode</span>
            <span className="row-sub">{stretchWords(withStretch?.perHour, without?.perHour)}</span>
          </span>
          <input type="checkbox" role="switch" checked={stretch} onChange={(e) => setStretch(e.target.checked)} />
          <Switch on={stretch} />
        </label>
      </div>
      <div className="switch-block">
        <label className="toggle-row">
          <span>
            <span className="row-name">Location only when I tap</span>
            <span className="row-sub">{tapOnly ? "Off records a track while the app is open" : "Recording a track while the app is open"}</span>
          </span>
          <input type="checkbox" role="switch" checked={tapOnly} onChange={(e) => setOnlyWhenTapped(e.target.checked)} />
          <Switch on={tapOnly} />
        </label>
      </div>

      <p className="battery-beacon">Your beacon has its own battery. Check it separately, and never rely on this {deviceWord()} for help.</p>
      <p className="battery-note">
        {phone
          ? `An estimate from this ${deviceWord()}’s own readings over the last few days.`
          : "An estimate from the levels you note. iPhones don’t tell web apps their battery level, so we ask you."}
      </p>

      {!phone && (
        <div className="battery-end">
          <button type="button" className="button" disabled={noted} onClick={() => (noteReading({ level: typed, charging: false }, "you"), setNoted(true))}>
            {noted ? `Noted ${typed}%` : "Note this level"}
          </button>
        </div>
      )}
    </motion.section>
  )
}

/** The stretch line, with a measured figure once there is one for both modes. */
function stretchWords(on?: number, off?: number): string {
  const pct = (n: number) => `${Math.max(1, Math.round(n * 10) / 10)}%`
  if (on !== undefined && off !== undefined) {
    if (on < off) return `Black screen, no sync. Measured here: ${pct(on)} an hour, against ${pct(off)} without`
    return `Black screen, no sync. Measured here: ${pct(on)} an hour, about the same as without`
  }
  return "Black screen, no sync. After a few hours with it on and off, this shows how much it saves"
}

/** "at 14:05", or "on Tue 22 Dec at 14:05". */
function notedWhen(iso: string): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  return d.toDateString() === new Date().toDateString() ? `at ${time}` : `on ${formatDay(todayString(d))} at ${time}`
}
