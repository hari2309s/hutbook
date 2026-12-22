import { AnimatePresence, motion } from "motion/react"
import { recheckNetwork, settled, useNetwork } from "./platform/network.js"

// Top bar: does this phone have internet right now? A green globe for yes,
// a grey one struck through for no. Tap to check again. Being offline is
// normal on a trail, so it is quiet, never red. Screen readers hear it all.

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

export function NetworkBadge() {
  const net = useNetwork()
  const last = settled(net)
  const checking = net.state === "checking"
  const online = last?.state === "online"
  const spoken = !last
    ? "Checking for internet"
    : `${online ? "Internet" : "No internet"}, checked ${time(last.at)}${checking ? ", checking again" : ""}. Tap to check again.`

  return (
    <button type="button" className={`icon-button net-badge${online ? " on" : ""}`} aria-label={spoken} title={spoken} onClick={recheckNetwork} disabled={checking}>
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12H21M12 3C14.5 5.5 15.6 8.6 15.6 12S14.5 18.5 12 21M12 3C9.5 5.5 8.4 8.6 8.4 12S9.5 18.5 12 21" />
        <AnimatePresence initial={false}>
          {last && !online && (
            <motion.path key="slash" d="M4 4L20 20" strokeWidth="2.4" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} exit={{ pathLength: 0 }} transition={{ duration: 0.25 }} />
          )}
        </AnimatePresence>
      </svg>
    </button>
  )
}
