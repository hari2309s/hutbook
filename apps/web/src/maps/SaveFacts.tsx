import { useEffect, useState } from "react"
import { storageEstimate } from "../platform/environment.js"
import { FACTS } from "../ui/classes.js"

// While a map saves (design 26): the network, the room left, and where the
// map comes from. Each is read from the phone, never assumed.

/** `remaining` is how many more bytes this map still needs, if known. */
export function SaveFacts({ remaining, from }: { remaining?: number; from: string }) {
  const [space, setSpace] = useState<string>("…")
  useEffect(() => {
    void storageEstimate().then((e) => {
      if (!e?.quota || e.usage === undefined) return setSpace("Unknown")
      const left = Math.max(0, e.quota - e.usage - (remaining ?? 0))
      setSpace(`${(left / 1e9).toFixed(1)} GB${remaining !== undefined ? " after this map" : ""}`)
    })
  }, [remaining])
  const net = (navigator as Navigator & { connection?: { type?: string } }).connection
  const network = !navigator.onLine ? "None" : net?.type === "wifi" ? "Wi-Fi" : net?.type === "cellular" ? "Mobile data" : "Connected"
  return (
    <dl className={FACTS}>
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
        <dd>{from}</dd>
      </div>
    </dl>
  )
}
