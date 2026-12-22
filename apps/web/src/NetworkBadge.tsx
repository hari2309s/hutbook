import { recheckNetwork, settled, useNetwork } from "./platform/network.js"

// Top bar: does this phone have internet right now? A filled green dot for
// yes, an empty one for no. Tap to check again. Being offline is normal on a
// trail, so it is quiet, never red.

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

export function NetworkBadge() {
  const net = useNetwork()
  const last = settled(net)
  const checking = net.state === "checking"
  const online = last?.state === "online"
  const label = !last ? "Checking…" : online ? "Internet" : "No internet"
  const spoken = !last
    ? "Checking for internet"
    : `${online ? "Internet" : "No internet"}, checked ${time(last.at)}${checking ? ", checking again" : ""}. Tap to check again.`

  return (
    <button type="button" className={`net-badge${online ? " on" : ""}`} aria-label={spoken} title={spoken} onClick={recheckNetwork} disabled={checking}>
      <span className="net-dot" aria-hidden="true" />
      <span className="net-label">{label}</span>
    </button>
  )
}
