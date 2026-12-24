import { APP_NAME } from "@hutbook/core"
import { motion } from "motion/react"
import { useEffect, useState } from "react"
import { appear } from "../motion.js"
import { storageEstimate } from "../platform/environment.js"
import type { SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { SaveFacts } from "./SaveFacts.js"
import { Squares } from "./Squares.js"
import { downloadArea, downloadOf, fetchCatalogue, isUsable, removeArea, stopDownload, useDownload, useDownloads, useSavedAreas, type AreaInfo } from "./areas.js"
import { TabletMap } from "./TabletMap.js"
import { deviceWord } from "../deviceWord.js"
import { words } from "../errorWords.js"

// Designs 35 (areas), 34, 48 and 49 (downloads): the map areas saved on this phone, and
// saving another. Progress counts only what is written to the phone.

const MB = (b: number) => `${Math.round(b / 1e6)} MB`
const builtOn = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long" })

function age(iso: string): string {
  const months = Math.floor((Date.now() - Date.parse(iso)) / (30 * 86_400_000))
  return months >= 3 ? `${months} months old` : `from ${builtOn(iso)}`
}

function Progress({ device, info, saved }: { device: Device; info: AreaInfo; saved?: SavedArea }) {
  const d = useDownload(info.id)
  const stored = d?.stored ?? saved?.stored ?? 0
  const [asked, setAsked] = useState(false)
  const free = useFreeSpace()
  const start = () => void downloadArea(device, info)
  const needed = info.bytes - stored

  // Design 36: not enough room. Read from the phone, never assumed.
  if (d?.state !== "running" && free !== undefined && free < needed) {
    return (
      <motion.div className="download" {...appear}>
        <h3 className="download-title">
          This {deviceWord()} <span className="serif-half">is full</span>
        </h3>
        <p className="download-text">
          The map needs {MB(needed)} more, but only {MB(free)} is free for this app. Don’t set off until it’s finished.
        </p>
        {stored > 0 && <p className="download-text warn">{info.name}: {MB(stored)} of {MB(info.bytes)} saved. Not ready to use offline.</p>}
        <p className="download-text">Remove a map you don’t need above, or free up space in your {deviceWord()}’s settings. Your plans and notes stay.</p>
      </motion.div>
    )
  }

  // Design 48: before a big first download, ask about Wi-Fi. Phones don't
  // tell web apps which connection they're on, so we can't check.
  if (!d && stored === 0 && info.bytes > BIG && !asked) {
    return (
      <motion.div className="download" {...appear}>
        <h3 className="download-title">
          Are you <span className="serif-half">on Wi-Fi?</span>
        </h3>
        <p className="download-text">This map is {MB(info.bytes)}. That’s a lot on mobile data, and it can cost extra abroad.</p>
        <div className="notice download-why">
          <p className="row-name">Why we ask</p>
          <p>Some phones, iPhones included, don’t tell web apps which connection they’re using. Look for the Wi-Fi sign at the top of your screen.</p>
        </div>
        <p className="download-heading">Before you start</p>
        <ol className="numbered download-steps" aria-label="Before you start">
          {BEFORE.map(([title, detail], i) => (
            <li key={title}>
              <span className="number" aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <span className="numbered-title">{title}</span>
                {detail && <span className="numbered-detail">{detail}</span>}
              </span>
            </li>
          ))}
        </ol>
        <div className="stack">
          <button className="button" onClick={() => (setAsked(true), start())}>
            Yes, download now
          </button>
        </div>
      </motion.div>
    )
  }

  const running = d?.state === "running"
  const failed = d?.state === "failed"
  return (
    <motion.div className="download" {...appear}>
      <h3 className="download-title" role="status">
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
      <p className="download-name">{info.name}</p>
      <p className="download-about">{failed || (!running && stored > 0) ? `${MB(stored)} of ${MB(info.bytes)}. What you have is safe.` : info.about}</p>
      <Squares done={stored} total={info.bytes} label="Map saved so far" running={running} />
      <p className={running ? "download-text" : "download-text warn"}>
        {running
          ? `Keep the app open. Downloads stop when your ${deviceWord()} locks.`
          : failed
            ? `${(d.error ?? "").replace(/([^.])$/, "$1.")} This map isn’t ready to use yet. Don’t leave without finishing it.`
            : "This map isn’t ready to use yet. Don’t leave without finishing it."}
      </p>
      <SaveFacts remaining={info.bytes - stored} from={`${info.source}, ${builtOn(info.builtAt)}`} />
      <div className="stack">
        {running ? (
          <button className="button" onClick={() => stopDownload(info.id)}>
            Pause
          </button>
        ) : (
          <button className="button" onClick={start}>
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
  useDownloads()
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
      <p className="areas-sub">
        {saved.length === 0 ? "No map areas saved." : `${saved.length} ${saved.length === 1 ? "area" : "areas"} saved, ${total >= 1e9 ? `${(total / 1e9).toFixed(1)} GB` : MB(total)}.`} Outside the saved outlines there is no map.
      </p>

      {saved.length > 0 && (
        <ul className="area-rows">
          {saved.map((a) => (
            <li key={a.id} className="area-row">
              <span>
                <span className="row-name">{a.name}</span>
                <span className={isUsable(a) ? "row-sub" : "row-sub warn"}>
                  {a.complete && !isUsable(a)
                    ? a.tiles?.bad
                      ? `${a.tiles.bad === 1 ? "One part is" : `${a.tiles.bad} parts are`} damaged. Open its trip to fetch ${a.tiles.bad === 1 ? "it" : "them"} again.`
                      : "Saved, not checked yet. Open its trip to check it."
                    : a.complete
                    ? a.removeAfter && a.removeAfter < new Date().toISOString().slice(0, 10)
                      ? `${MB(a.tiles ? a.stored : a.bytes)}. Trip finished on ${builtOn(a.removeAfter)}, so it can go`
                      : `${MB(a.tiles ? a.stored : a.bytes)}, ${age(a.builtAt)}`
                    : a.tiles
                      ? `Not finished, ${downloadOf(a.id)?.done ?? a.tiles.done} of ${a.tiles.total} parts. Open its trip to carry on.`
                      : `Not finished, ${MB(downloadOf(a.id)?.stored ?? a.stored)} of ${MB(a.bytes)}`}
                </span>
              </span>
              {a.complete || a.tiles ? (
                <button className="outline-button" onClick={() => void removeArea(device, a.id)}>
                  Remove
                </button>
              ) : (
                <button
                  className="outline-button"
                  onClick={() => {
                    setPicked(a.id)
                    loadCatalogue()
                  }}
                >
                  Continue
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {unfinished.length > 0 && <p className="warning-text">A map that isn’t finished and checked can’t be used offline.</p>}

      {info ? (
        <Progress device={device} info={info} saved={saved.find((a) => a.id === info.id)} />
      ) : (
        <div className="stack">
          <button className="button" onClick={loadCatalogue} disabled={catalogue === "loading"}>
            {catalogue === "loading" ? "Getting the list…" : "Save another area"}
          </button>
        </div>
      )}

      {catalogue && typeof catalogue === "object" && "error" in catalogue && (
        <p className="alert" role="alert">
          {catalogue.error}
        </p>
      )}
      {Array.isArray(catalogue) && !info && (
        <ul className="area-rows" aria-label="Areas to save">
          {catalogue.map((a) => (
            <li key={a.id}>
              <button type="button" className="area-row pick" onClick={() => setPicked(a.id)}>
                <span>
                  <span className="row-name">{a.name}</span>
                  <span className="row-sub">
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
