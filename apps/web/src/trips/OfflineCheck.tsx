import { itemFiles, type PlanDoc } from "@hutbook/core"
import { BUTTON, HINT, ROW_NAME, ROW_SUB } from "../ui/classes.js"
import { APP_NAME } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useState } from "react"
import { stagger } from "../motion.js"
import { coverage, isUsable, useSavedAreas } from "../maps/areas.js"
import { emergencyHref } from "../nav.js"
import type { Device } from "../sync/device.js"
import { fileStore } from "../sync/tickets.js"
import { mapPlaces } from "./points.js"
import { countryName } from "../places/search.js"
import { useTripCountries } from "../safety/numbers.js"
import { deviceWord } from "../deviceWord.js"

// Design 06: is this trip ready to use with no signal? Every line is checked
// on this phone just now, never assumed. Things Hutbook can't check yet are
// named, so "ready" is never read as more than it is.

type Line = { name: string; ok: boolean; detail: string; action?: { label: string; run: () => void } }

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" })

export function OfflineCheck({ device, tripId, plan }: { device: Device; tripId: string; plan: PlanDoc }) {
  const areas = useSavedAreas(device)
  const files = Object.values(plan.items)
    .filter((i) => !i.archived)
    .flatMap((i) => itemFiles(i).filter((f) => !f.archived))
  const fileIds = files.map((f) => f.id).join(",")
  const [stored, setStored] = useState<number>()
  const countries = useTripCountries(plan)

  useEffect(() => {
    let stale = false
    const ids = fileIds ? fileIds.split(",") : []
    const store = fileStore(device)
    void Promise.all(ids.map((id) => store.get(id).then((b) => !!b, () => false))).then((found) => {
      if (!stale) setStored(found.filter(Boolean).length)
    })
    return () => {
      stale = true
    }
  }, [device, fileIds])

  if (!areas || stored === undefined) return null

  const lines: Line[] = [{ name: "The plan", ok: true, detail: `Stored on this ${deviceWord()}` }]

  // The places a saved trip map covers: trains and flights aren't part of it (D47).
  const points = mapPlaces(plan)
  const { covered, area } = coverage(areas, points)
  // This trip's own map, saved but not yet read back, or with damaged parts.
  const unchecked = areas.find((a) => a.id === `trip-${tripId}` && a.complete && !isUsable(a))
  const toMap = () => document.getElementById("trip-map")?.scrollIntoView({ behavior: "smooth", block: "start" })
  if (points.length === 0) {
    lines.push({ name: "Map", ok: false, detail: "No places yet. Pick a place for Where or on a day." })
  } else if (covered === points.length && area) {
    lines.push({ name: "Map", ok: true, detail: `Saved ${shortDate(area.savedAt)}, from ${area.source}, built ${shortDate(area.builtAt)}. Covers ${points.length === 1 ? "the place" : `all ${points.length} places`}` })
  } else {
    lines.push({
      name: "Map",
      ok: false,
      detail: unchecked
        ? unchecked.tiles?.bad
          ? `Saved, but ${unchecked.tiles.bad === 1 ? "one part is" : `${unchecked.tiles.bad} parts are`} damaged. Fetch ${unchecked.tiles.bad === 1 ? "it" : "them"} again with internet.`
          : "Saved, but not checked yet. Open the map to check it."
        : covered
          ? `Covers ${covered} of ${points.length} places. Save the rest with internet.`
          : "Missing. Save it while you have internet.",
      action: { label: "Go to the map", run: toMap },
    })
  }

  if (files.length > 0) {
    lines.push({
      name: "Tickets and photos",
      ok: stored === files.length,
      detail: stored === files.length ? `${files.length === 1 ? "1 file" : `All ${files.length} files`} on this ${deviceWord()}` : `${stored} of ${files.length} on this ${deviceWord()}. Add the others again here.`,
    })
  }

  // Draft with the emergency page (D15, D16): not in the released app.
  if (__SHOW_DRAFTS__ && countries && countries.length > 0) {
    const missing = countries.filter((c) => !plan.emergency?.[c])
    const names = (cs: string[]) => cs.map(countryName).join(", ")
    lines.push(
      missing.length === 0
        ? { name: "Emergency numbers", ok: true, detail: `Saved for ${names(countries)}, from ${plan.emergency![countries[0]!]!.source}` }
        : { name: "Emergency numbers", ok: false, detail: `Not saved for ${names(missing)} yet. Open this trip with internet.` },
    )
  }

  const allOk = lines.every((l) => l.ok)
  const action = lines.find((l) => l.action)?.action

  return (
    <section className="mt-8" aria-labelledby="offline-check-title">
      <h2 id="offline-check-title" className={`m-0 text-17 font-normal leading-[1.35] ${allOk ? "text-ink" : "text-red"}`}>
        {allOk ? "Ready to go offline" : "Not ready to go offline yet"}
      </h2>
      <p className="mt-0.5 text-muted text-14">Checked just now, from this {deviceWord()}’s storage only.</p>
      <ul className="check-lines">
        {lines.map((l, n) => (
          <motion.li key={l.name} {...stagger(n)}>
            <span>
              <span className={ROW_NAME}>{l.name}</span>
              <span className={l.ok ? ROW_SUB : `${ROW_SUB} warn`}>{l.detail}</span>
            </span>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={l.ok ? "ok" : "warn"}
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.6, opacity: 0 }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
              >
                {l.ok ? <Done /> : <Warn />}
              </motion.span>
            </AnimatePresence>
          </motion.li>
        ))}
        {__SHOW_DRAFTS__ && (
          <li>
            <a className="check-link" href={emergencyHref(tripId)}>
              <span className={ROW_NAME}>Emergency page</span>
              <span className={ROW_SUB}>Draft, not reviewed. Not in the released app.</span>
            </a>
          </li>
        )}
      </ul>
      <p className={HINT}>
        {APP_NAME} can’t check these yet: satellite beacon, {__SHOW_DRAFTS__ ? "" : "emergency numbers, "}someone who expects you back, weather.
      </p>
      {action && (
        <button type="button" className={`${BUTTON} mt-4`} onClick={action.run}>
          {action.label}
        </button>
      )}
    </section>
  )
}

function Done() {
  return (
    <svg className="check-icon" role="img" aria-label="Ready" width="26" height="26" viewBox="0 0 26 26">
      <rect x="2" y="2" width="22" height="22" rx="3" style={{ fill: "var(--day-picked)" }} />
      <path d="M7.5 13.5l3.5 3.5 7-8" fill="none" style={{ stroke: "var(--on-day-picked)" }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Warn() {
  return (
    <svg className="check-icon" role="img" aria-label="Not ready" width="26" height="26" viewBox="0 0 26 26">
      <path d="M13 2.5L25 23.5H1z" style={{ fill: "var(--red-strong)" }} />
      <path d="M13 10v6" style={{ stroke: "#F7F2EC" }} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="13" cy="19.6" r="1.5" style={{ fill: "#F7F2EC" }} />
    </svg>
  )
}
