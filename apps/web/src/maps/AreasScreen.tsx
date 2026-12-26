import { APP_NAME } from "@hutbook/core"
import { motion } from "motion/react"
import { useEffect, useState } from "react"
import { appear } from "../motion.js"
import { storageEstimate } from "../platform/environment.js"
import type { SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { SaveFacts } from "./SaveFacts.js"
import { Squares } from "./Squares.js"
import { fetchCatalogue, isUsable, useSavedAreas, type AreaInfo } from "./areas.js"
import { isActive } from "./jobs/machine.js"
import { mapJobs } from "./jobs/runner.js"
import { useMapJob, useMapJobs } from "./jobs/state.js"
import { endingWords, lineAction, lineWords } from "./jobs/words.js"
import { TabletMap } from "./TabletMap.js"
import { deviceWord } from "../deviceWord.js"
import { ALERT, BUTTON, DOWNLOAD_ABOUT, DOWNLOAD_HEADING, DOWNLOAD_NAME, DOWNLOAD_TEXT, NOTICE, NUMBER, NUMBERED, NUMBERED_DETAIL, NUMBERED_TITLE, OUTLINE_BUTTON, ROW_NAME, ROW_SUB, STACK, WARNING_TEXT } from "../ui/classes.js"
import { words } from "../errorWords.js"

// Designs 35 (areas), 34, 48 and 49 (downloads): the map areas saved on this phone, and
// saving another. Progress counts only what is written to the phone.

const MB = (b: number) => `${Math.round(b / 1e6)} MB`

/** The download's headline: thin Overpass, the serif half after it. */
const TITLE = "m-0 text-40 leading-[1.08] font-light tracking-[-0.03em] text-ink"
/** A saved area, or one to pick. Tests find it by "area-row". */
const ROW = "area-row flex min-h-16 w-full items-center justify-between gap-3 border-0 border-b border-line-soft bg-transparent px-0 py-2 text-left text-ink"
const ROWS = "mx-0 mt-4 mb-0 list-none border-t border-line-soft p-0"
const builtOn = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long" })

function age(iso: string): string {
  const months = Math.floor((Date.now() - Date.parse(iso)) / (30 * 86_400_000))
  return months >= 3 ? `${months} months old` : `from ${builtOn(iso)}`
}

function Progress({ device, info, saved }: { device: Device; info: AreaInfo; saved?: SavedArea }) {
  const job = useMapJob(device.slot, info.id)
  const stored = job?.progress?.stored ?? saved?.stored ?? 0
  const [asked, setAsked] = useState(false)
  const free = useFreeSpace()
  const start = () => void mapJobs(device).enqueueAreaFile(info)
  const needed = info.bytes - stored
  const state = job?.state
  const running = state === "running" || state === "preparing"

  // Design 36: not enough room. Read from the phone, never assumed.
  if (!running && free !== undefined && free < needed) {
    return (
      <motion.div className="mt-6" {...appear}>
        <h3 className={TITLE}>
          This {deviceWord()} <span className="serif-half">is full</span>
        </h3>
        <p className={DOWNLOAD_TEXT}>
          The map needs {MB(needed)} more, but only {MB(free)} is free for this app. Don’t set off until it’s finished.
        </p>
        {stored > 0 && <p className={`${DOWNLOAD_TEXT} text-red`}>{info.name}: {MB(stored)} of {MB(info.bytes)} saved. Not ready to use offline.</p>}
        <p className={DOWNLOAD_TEXT}>Remove a map you don’t need above, or free up space in your {deviceWord()}’s settings. Your plans and notes stay.</p>
      </motion.div>
    )
  }

  // Design 48: before a big first download, ask about Wi-Fi. Phones don't
  // tell web apps which connection they're on, so we can't check.
  if (!job && stored === 0 && info.bytes > BIG && !asked) {
    return (
      <motion.div className="mt-6" {...appear}>
        <h3 className={TITLE}>
          Are you <span className="serif-half">on Wi-Fi?</span>
        </h3>
        <p className={DOWNLOAD_TEXT}>This map is {MB(info.bytes)}. That’s a lot on mobile data, and it can cost extra abroad.</p>
        <div className={`${NOTICE} download-why`}>
          <p className={ROW_NAME}>Why we ask</p>
          <p>Some phones, iPhones included, don’t tell web apps which connection they’re using. Look for the Wi-Fi sign at the top of your screen.</p>
        </div>
        <p className={DOWNLOAD_HEADING}>Before you start</p>
        <ol className={`${NUMBERED} download-steps`} aria-label="Before you start">
          {BEFORE.map(([title, detail], i) => (
            <li key={title}>
              <span className={NUMBER} aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <span className={NUMBERED_TITLE}>{title}</span>
                {detail && <span className={NUMBERED_DETAIL}>{detail}</span>}
              </span>
            </li>
          ))}
        </ol>
        <div className={STACK}>
          <button className={BUTTON} onClick={() => (setAsked(true), start())}>
            Yes, download now
          </button>
        </div>
      </motion.div>
    )
  }

  const failed = state === "failed"
  // Waiting its turn, or for something to pass: it carries on by itself.
  const waiting = !!job && !running && !failed && state !== "done" && state !== "full" && state !== "paused" && lineAction(job) !== "carryOn"
  return (
    <motion.div className="mt-6" {...appear}>
      <h3 className={TITLE} role="status">
        {failed ? (
          <>
            Connection <span className="serif-half">lost</span>
          </>
        ) : !running && stored > 0 ? (
          <>
            Stopped at <span className="serif-half">{MB(stored)}</span>
          </>
        ) : (
          <>
            {Math.round(stored / 1e6)} of <span className="serif-half">{MB(info.bytes)}</span>
          </>
        )}
      </h3>
      <p className={DOWNLOAD_NAME}>{info.name}</p>
      <p className={DOWNLOAD_ABOUT}>{failed || (!running && stored > 0) ? `${MB(stored)} of ${MB(info.bytes)}. What you have is safe.` : info.about}</p>
      <Squares done={stored} total={info.bytes} label="Map saved so far" running={running} />
      <p className={`${DOWNLOAD_TEXT}${running || waiting ? "" : " text-red"}`}>
        {running
          ? `Keep the app open. Downloads stop when your ${deviceWord()} locks.`
          : job && waiting
            ? lineWords(job)
            : failed
              ? `${job?.words ? `${job.words} ` : ""}This map isn’t ready to use yet. Don’t leave without finishing it.`
              : "This map isn’t ready to use yet. Don’t leave without finishing it."}
      </p>
      <SaveFacts remaining={info.bytes - stored} from={`${info.source}, ${builtOn(info.builtAt)}`} />
      <div className={STACK}>
        {running || waiting ? (
          <button className={BUTTON} onClick={() => void mapJobs(device).pause(info.id)}>
            Pause
          </button>
        ) : (
          <button className={BUTTON} onClick={start}>
            {failed ? "Try again now" : stored > 0 ? "Carry on" : "Download"}
          </button>
        )}
      </div>
    </motion.div>
  )
}

/** Bytes this app may still store, as the phone reports it. */
function useFreeSpace(): number | undefined {
  const [free, setFree] = useState<number>()
  useEffect(() => {
    let live = true
    void storageEstimate().then((e) => live && e?.quota !== undefined && e.usage !== undefined && setFree(Math.max(0, e.quota - e.usage)))
    return () => {
      live = false
    }
  }, [])
  return free
}

/** Over this, the first download asks about Wi-Fi first (design 48). */
const BIG = 100e6

const BEFORE: [string, string?][] = [
  ["Plug in, or have plenty of battery"],
  [`Keep ${APP_NAME} open until it’s done`, `Downloads stop when your ${deviceWord()} locks.`],
  ["Do it at home, not at the trailhead"],
]

export function Areas({ device }: { device: Device }) {
  const saved = useSavedAreas(device)
  // Parts saved so far come from the download as they arrive, not from storage.
  const jobs = useMapJobs(device.slot)
  const [catalogue, setCatalogue] = useState<AreaInfo[] | "loading" | { error: string }>()
  const [picked, setPicked] = useState<string>()

  const loadCatalogue = () => {
    setCatalogue("loading")
    fetchCatalogue().then(setCatalogue, (e: unknown) => setCatalogue({ error: words(e) }))
  }

  if (!saved) return null
  const total = saved.reduce((n, a) => n + a.stored, 0)
  const unfinished = saved.filter((a) => !isUsable(a))
  const info = Array.isArray(catalogue) ? catalogue.find((a) => a.id === picked) : undefined

  return (
    <section aria-label="Offline maps">
      <TabletMap places={saved.map((a) => ({ lat: (a.bounds[1] + a.bounds[3]) / 2, lon: (a.bounds[0] + a.bounds[2]) / 2, label: a.name }))} label="Map of the saved areas" />
      <p className="text-14 leading-[1.4] text-muted">
        {saved.length === 0 ? "No map areas saved." : `${saved.length} ${saved.length === 1 ? "area" : "areas"} saved, ${total >= 1e9 ? `${(total / 1e9).toFixed(1)} GB` : MB(total)}.`} Outside the saved outlines there is no map.
      </p>

      {saved.length > 0 && (
        <ul className={ROWS}>
          {saved.map((a) => {
            const job = jobs.find((j) => j.id === a.id)
            // A download under way, or waiting to carry on: the manager's own words.
            const live = job && (job.state === "queued" || isActive(job.state) || job.state === "held" || job.state === "offline" || job.state === "paused" || job.state === "failed" || job.state === "full")
            const progress = job?.progress
            const carry = !a.complete && (!job || job.state === "paused" || job.state === "failed" || job.state === "full" || lineAction(job) === "carryOn")
            return (
              <li key={a.id} className={ROW}>
                <span>
                  <span className={ROW_NAME}>{a.name}</span>
                  <span className={isUsable(a) || (live && job.state !== "failed" && job.state !== "full") ? ROW_SUB : `${ROW_SUB} warn`}>
                    {live
                      ? job.state === "failed" || job.state === "full"
                        ? endingWords(job)
                        : lineWords(job)
                      : a.complete && !isUsable(a)
                        ? a.tiles?.bad
                          ? `${a.tiles.bad === 1 ? "One part is" : `${a.tiles.bad} parts are`} damaged. Open its trip to fetch ${a.tiles.bad === 1 ? "it" : "them"} again.`
                          : "Saved, not checked yet. Open its trip to check it."
                        : a.complete
                          ? a.removeAfter && a.removeAfter < new Date().toISOString().slice(0, 10)
                            ? `${MB(a.tiles ? a.stored : a.bytes)}. Trip finished on ${builtOn(a.removeAfter)}, so it can go`
                            : `${MB(a.tiles ? a.stored : a.bytes)}, ${age(a.builtAt)}`
                          : a.tiles
                            ? `Not finished, ${progress?.done ?? a.tiles.done} of ${a.tiles.total} parts.`
                            : `Not finished, ${MB(progress?.stored ?? a.stored)} of ${MB(a.bytes)}`}
                  </span>
                </span>
                <span className="flex flex-none flex-wrap justify-end gap-2">
                  {carry && (
                    <button
                      className={OUTLINE_BUTTON}
                      onClick={() =>
                        void mapJobs(device)
                          .carryOn(a.id)
                          .then((queued) => {
                            // An area file the manager can't carry on by itself needs the list again.
                            if (!queued) {
                              setPicked(a.id)
                              loadCatalogue()
                            }
                          })
                      }
                    >
                      Carry on
                    </button>
                  )}
                  {(a.complete || a.tiles) && (
                    <button className={OUTLINE_BUTTON} onClick={() => void mapJobs(device).removeMap(a.id)}>
                      Remove
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {unfinished.length > 0 && <p className={WARNING_TEXT}>A map that isn’t finished and checked can’t be used offline.</p>}

      {info ? (
        <Progress device={device} info={info} saved={saved.find((a) => a.id === info.id)} />
      ) : (
        <div className={STACK}>
          <button className={BUTTON} onClick={loadCatalogue} disabled={catalogue === "loading"}>
            {catalogue === "loading" ? "Getting the list…" : "Save another area"}
          </button>
        </div>
      )}

      {catalogue && typeof catalogue === "object" && "error" in catalogue && (
        <p className={ALERT} role="alert">
          {catalogue.error}
        </p>
      )}
      {Array.isArray(catalogue) && !info && (
        <ul className={ROWS} aria-label="Areas to save">
          {catalogue.map((a) => (
            <li key={a.id}>
              <button type="button" className={`${ROW} cursor-pointer`} onClick={() => setPicked(a.id)}>
                <span>
                  <span className={ROW_NAME}>{a.name}</span>
                  <span className={ROW_SUB}>
                    {a.about}. {MB(a.bytes)}, built {builtOn(a.builtAt)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
