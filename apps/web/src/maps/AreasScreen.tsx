import { motion } from "motion/react"
import { useEffect, useState } from "react"
import { appear } from "../motion.js"
import type { SavedArea } from "../platform/mapStore.js"
import type { Device } from "../sync/device.js"
import { downloadArea, fetchCatalogue, removeArea, stopDownload, useDownload, useSavedAreas, type AreaInfo } from "./areas.js"

// Designs 30-Areas and 26-Download: the map areas saved on this phone, and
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
  const [space, setSpace] = useState<string>("…")
  useEffect(() => {
    navigator.storage?.estimate?.().then(
      (e) => setSpace(e.quota && e.usage !== undefined ? `${(Math.max(0, e.quota - e.usage - (info.bytes - stored)) / 1e9).toFixed(1)} GB after this map` : "Unknown"),
      () => setSpace("Unknown"),
    )
  }, [info.bytes, stored])
  const net = (navigator as Navigator & { connection?: { type?: string; effectiveType?: string } }).connection
  const network = !navigator.onLine ? "None" : net?.type === "wifi" ? "Wi-Fi" : net?.type === "cellular" ? "Mobile data" : "Connected"

  return (
    <motion.div className="download" {...appear}>
      <h3 className="title">{info.name}</h3>
      <p className="subtitle">{info.about}</p>
      <p className="download-count" role="status" aria-label="Download progress">
        {d?.state === "stopped" || (d?.state !== "running" && stored > 0) ? `Stopped at ${MB(stored)}` : `${MB(stored)} of ${MB(info.bytes)}`}
      </p>
      <div className="bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (stored / info.bytes) * 100)}%` }} />
      </div>
      <p className={d?.state === "running" ? "hint" : "warning-text"}>
        {d?.state === "running"
          ? "Keep the app open. Downloads stop when your phone locks."
          : d?.state === "failed"
            ? `${d.error} What you have is safe.`
            : "What you have is safe, but this map isn’t ready to use. Don’t leave without finishing it."}
      </p>
      <dl className="facts">
        <div>
          <dt>Network</dt>
          <dd>{network}</dd>
        </div>
        <div>
          <dt>Space left</dt>
          <dd>{space}</dd>
        </div>
        <div>
          <dt>Map from</dt>
          <dd>
            {info.source}, {builtOn(info.builtAt)}
          </dd>
        </div>
      </dl>
      <div className="stack">
        {d?.state === "running" ? (
          <button className="button secondary" onClick={() => stopDownload(info.id)}>
            Stop
          </button>
        ) : (
          <button className="button" onClick={() => void downloadArea(device, info)}>
            {stored > 0 ? "Carry on" : "Download"}
          </button>
        )}
      </div>
    </motion.div>
  )
}

export function Areas({ device }: { device: Device }) {
  const saved = useSavedAreas(device)
  const [catalogue, setCatalogue] = useState<AreaInfo[] | "loading" | { error: string }>()
  const [picked, setPicked] = useState<string>()

  const loadCatalogue = () => {
    setCatalogue("loading")
    fetchCatalogue().then(setCatalogue, (e: unknown) => setCatalogue({ error: e instanceof Error ? e.message : String(e) }))
  }

  if (!saved) return null
  const total = saved.reduce((n, a) => n + a.stored, 0)
  const unfinished = saved.filter((a) => !a.complete)
  const info = Array.isArray(catalogue) ? catalogue.find((a) => a.id === picked) : undefined

  return (
    <section aria-label="Offline maps">
      <h2 className="title">
        {saved.length === 0 ? "No map areas saved" : `${saved.length} ${saved.length === 1 ? "area" : "areas"} saved, ${total >= 1e9 ? `${(total / 1e9).toFixed(1)} GB` : MB(total)}`}
      </h2>
      <p className="subtitle">Outside the saved outlines there is no map.</p>

      {saved.length > 0 && (
        <ul className="area-rows">
          {saved.map((a) => (
            <li key={a.id} className="area-row">
              <span>
                <span className="row-name">{a.name}</span>
                <span className="row-sub">
                  {a.complete
                    ? `${MB(a.tiles ? a.stored : a.bytes)}, ${age(a.builtAt)}`
                    : a.tiles
                      ? `Not finished, ${a.tiles.done} of ${a.tiles.total} parts. Open its trip to carry on.`
                      : `Not finished, ${MB(a.stored)} of ${MB(a.bytes)}`}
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
      {unfinished.length > 0 && <p className="warning-text">An unfinished map can’t be used offline.</p>}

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
