import type { CandidateCounts, PairingStep } from "@hutbook/webrtc"

// The test page's report, as plain text someone can paste into a message.
// It never contains a network address: only the kinds of address found.

export const STEP_WORDS: Record<PairingStep, string> = {
  preparing: "Getting ready",
  gathering: "Finding this phone on the network",
  "code-ready": "Code ready to show",
  "code-received": "Read the other phone's code",
  connecting: "Connecting to the other phone",
  open: "Direct link open",
  disconnected: "Link interrupted",
  closed: "Link closed",
  failed: "Could not connect",
}

export type AttemptSummary = {
  number: number
  role: "start" | "join"
  cameraFirst: boolean
  steps: { step: PairingStep; afterMs: number; detail?: string }[]
  local?: CandidateCounts
  remote?: CandidateCounts
  linkMs?: number
  syncMs?: number
  bytesSent?: number
  bytesReceived?: number
  status: string
  error?: string
}

export type PeerSummary = { name: string; listVersion: string; build: string; secondsAgo: number }

export type ReportInput = {
  createdAt: Date
  appName: string
  build: string
  deviceId: string
  name: string
  slot?: string
  browser: string
  installed: boolean
  online: boolean
  serviceWorker: boolean
  persistence: string
  storageUsedMb?: number
  listVersion: string
  itemCount: number
  peers: PeerSummary[]
  attempts: AttemptSummary[]
}

const IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g
const IPV6 = /\b(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}\b/gi
const MDNS = /\b[0-9a-f-]{8,}\.local\b/gi

/** Hides anything that looks like a network address. */
export function redact(text: string): string {
  return text.replace(MDNS, "[hidden name]").replace(IPV4, "[address]").replace(IPV6, "[address]")
}

export function formatCounts(c: CandidateCounts | undefined): string {
  if (!c) return "not known"
  const words: Record<string, string> = { ipv4: "IPv4", ipv6: "IPv6", mdns: "hidden (.local)", other: "other" }
  const parts = Object.entries(c)
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `${n} ${words[kind] ?? kind}`)
  return parts.length ? parts.join(", ") : "none"
}

const seconds = (ms: number | undefined) => (ms === undefined ? "–" : `${(ms / 1000).toFixed(1)} s`)

export function sameVersion(input: Pick<ReportInput, "listVersion" | "build" | "peers">): string {
  if (input.peers.length === 0) return "No other phone heard from yet"
  return input.peers
    .map((p) => {
      const list = p.listVersion === input.listVersion ? "same list" : "DIFFERENT list"
      const app = p.build === input.build ? "same app" : "different app build"
      return `${p.name || "Other phone"}: ${list} (${p.listVersion}), ${app}`
    })
    .join("; ")
}

export function buildReport(r: ReportInput): string {
  const lines = [
    `${r.appName} sync test report`,
    `Made: ${r.createdAt.toISOString()}`,
    "",
    "This phone",
    `  Name: ${r.name || "(none)"}${r.slot ? `   Test slot: ${r.slot}` : ""}`,
    `  Device: ${r.deviceId.slice(0, 8)}`,
    `  App build: ${r.build}`,
    `  Browser: ${r.browser}`,
    `  Installed to home screen: ${r.installed ? "yes" : "no"}`,
    `  Online: ${r.online ? "yes" : "no"}   Works offline: ${r.serviceWorker ? "yes" : "not yet"}`,
    `  Storage kept: ${r.persistence}${r.storageUsedMb !== undefined ? `   Using ${r.storageUsedMb.toFixed(1)} MB` : ""}`,
    "",
    "The list",
    `  Version: ${r.listVersion}   Items: ${r.itemCount}`,
    `  Other phones: ${sameVersion(r)}`,
    ...r.peers.map((p) => `    ${p.name || "Other phone"} last heard ${p.secondsAgo} s ago, app build ${p.build}`),
    "",
    `Connection attempts: ${r.attempts.length}`,
  ]
  for (const a of r.attempts) {
    lines.push(
      "",
      `#${a.number} ${a.role === "start" ? "Started here" : "Joined"}, camera on while finding addresses: ${a.cameraFirst ? "yes" : "no"}`,
      `  Result: ${a.status}`,
      `  Addresses found here: ${formatCounts(a.local)}`,
      `  Addresses from the other phone: ${formatCounts(a.remote)}`,
      `  Time to direct link: ${seconds(a.linkMs)}   Time until syncing: ${seconds(a.syncMs)}`,
      `  Sent: ${a.bytesSent ?? 0} bytes   Received: ${a.bytesReceived ?? 0} bytes`,
    )
    if (a.error) lines.push(`  Last error: ${redact(a.error)}`)
    lines.push("  Steps:")
    for (const s of a.steps) {
      lines.push(`    +${(s.afterMs / 1000).toFixed(2)} s  ${STEP_WORDS[s.step]}${s.detail ? ` (${redact(s.detail)})` : ""}`)
    }
  }
  return lines.join("\n")
}
