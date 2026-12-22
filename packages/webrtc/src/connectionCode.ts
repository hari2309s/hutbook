// The connection details one phone shows the other, cut down from a full
// session description (about 1–2 KB) to the few fields a data channel needs
// (about 100 bytes), so they fit one small QR code or a short paste.
//
// Only host candidates over UDP are kept: with no STUN or TURN server there
// are no others, and a phone on a hotspot reaches the other directly.

export type Role = "offer" | "answer"
export type Setup = "actpass" | "active" | "passive"

export type Candidate = {
  /** IPv4 or IPv6 literal, or an mDNS name such as `<uuid>.local`. */
  address: string
  port: number
}

export type ConnectionDetails = {
  role: Role
  setup: Setup
  mid: string
  ufrag: string
  pwd: string
  /** SHA-256 DTLS certificate fingerprint, 32 bytes. */
  fingerprint: Uint8Array
  candidates: Candidate[]
}

export type CandidateKind = "ipv4" | "ipv6" | "mdns" | "other"

export class ConnectionCodeError extends Error {
  override name = "ConnectionCodeError"
}

const VERSION = 1
const ROLES: Role[] = ["offer", "answer"]
const SETUPS: Setup[] = ["actpass", "active", "passive"]
const KIND_IPV4 = 4
const KIND_IPV6 = 6
const KIND_MDNS_UUID = 0x4d
const KIND_NAME = 0x4e

// ---------------------------------------------------------------- parsing

/** Reads the details out of a local description once ICE gathering is complete. */
export function detailsFromSdp(sdp: string, role: Role): ConnectionDetails {
  const lines = sdp.split(/\r?\n/)
  const value = (prefix: string) => lines.find((l) => l.startsWith(prefix))?.slice(prefix.length).trim()

  const ufrag = value("a=ice-ufrag:")
  const pwd = value("a=ice-pwd:")
  const fp = value("a=fingerprint:")
  const setup = value("a=setup:")
  const mid = value("a=mid:")
  if (!ufrag || !pwd || !fp || !setup || mid === undefined) {
    throw new ConnectionCodeError("The browser's connection description is missing a field")
  }
  const [algorithm, hex] = fp.split(" ")
  if (algorithm?.toLowerCase() !== "sha-256" || !hex) {
    throw new ConnectionCodeError(`Unsupported certificate fingerprint: ${algorithm ?? "none"}`)
  }
  if (!SETUPS.includes(setup as Setup)) throw new ConnectionCodeError(`Unknown setup role: ${setup}`)

  const candidates: Candidate[] = []
  for (const line of lines) {
    if (!line.startsWith("a=candidate:")) continue
    const c = parseCandidate(line.slice("a=".length))
    if (c && c.component === "1" && c.protocol === "udp" && c.type === "host") {
      if (!candidates.some((x) => x.address === c.address && x.port === c.port)) {
        candidates.push({ address: c.address, port: c.port })
      }
    }
  }

  return {
    role,
    setup: setup as Setup,
    mid,
    ufrag,
    pwd,
    fingerprint: hexToBytes(hex.replaceAll(":", "")),
    candidates,
  }
}

export type ParsedCandidate = {
  component: string
  protocol: string
  address: string
  port: number
  type: string
}

/** Parses `candidate:...` as found in SDP or `RTCIceCandidate.candidate`. */
export function parseCandidate(candidate: string): ParsedCandidate | undefined {
  const parts = candidate.replace(/^candidate:/, "").trim().split(/\s+/)
  // foundation component protocol priority address port "typ" type ...
  if (parts.length < 8 || parts[6] !== "typ") return undefined
  const port = Number(parts[5])
  if (!Number.isInteger(port)) return undefined
  return {
    component: parts[1]!,
    protocol: parts[2]!.toLowerCase(),
    address: parts[4]!,
    port,
    type: parts[7]!,
  }
}

export function candidateKind(address: string): CandidateKind {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(address)) return "ipv4"
  if (address.includes(":")) return "ipv6"
  if (address.toLowerCase().endsWith(".local")) return "mdns"
  return "other"
}

// ---------------------------------------------------------------- building

/** Builds a session description the browser accepts as the remote side. */
export function sdpFromDetails(d: ConnectionDetails): string {
  const fingerprint = [...d.fingerprint].map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":")
  const lines = [
    "v=0",
    "o=- 1 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    `a=group:BUNDLE ${d.mid}`,
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    `a=ice-ufrag:${d.ufrag}`,
    `a=ice-pwd:${d.pwd}`,
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${d.setup}`,
    `a=mid:${d.mid}`,
    "a=sctp-port:5000",
    "a=max-message-size:262144",
    ...d.candidates.map(
      (c, i) => `a=candidate:${i + 1} 1 udp ${2122260223 - i} ${c.address} ${c.port} typ host generation 0`,
    ),
    "a=end-of-candidates",
  ]
  return lines.join("\r\n") + "\r\n"
}

// ---------------------------------------------------------------- bytes

export function encodeDetails(d: ConnectionDetails): Uint8Array {
  const out: number[] = [VERSION, (ROLES.indexOf(d.role) << 4) | SETUPS.indexOf(d.setup)]
  const ascii = (s: string) => {
    const bytes = new TextEncoder().encode(s)
    if (bytes.length > 255) throw new ConnectionCodeError("Field too long")
    out.push(bytes.length, ...bytes)
  }
  ascii(d.mid)
  ascii(d.ufrag)
  ascii(d.pwd)
  if (d.fingerprint.length !== 32) throw new ConnectionCodeError("Fingerprint must be 32 bytes")
  out.push(...d.fingerprint)
  if (d.candidates.length > 255) throw new ConnectionCodeError("Too many candidates")
  out.push(d.candidates.length)
  for (const c of d.candidates) {
    const kind = candidateKind(c.address)
    const uuid = kind === "mdns" ? mdnsUuidBytes(c.address) : undefined
    if (kind === "ipv4") out.push(KIND_IPV4, ...c.address.split(".").map(Number))
    else if (kind === "ipv6") out.push(KIND_IPV6, ...ipv6ToBytes(c.address))
    else if (uuid) out.push(KIND_MDNS_UUID, ...uuid)
    else {
      out.push(KIND_NAME)
      ascii(c.address)
    }
    out.push(c.port >> 8, c.port & 0xff)
  }
  const check = checksum(out)
  out.push(check >> 8, check & 0xff)
  return Uint8Array.from(out)
}

/** 16-bit FNV-1a, folded. Catches typos and cut-off pastes, not tampering. */
function checksum(bytes: ArrayLike<number>): number {
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]!
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return ((h >>> 16) ^ h) & 0xffff
}

export function decodeDetails(input: Uint8Array): ConnectionDetails {
  if (input.length < 3) throw new ConnectionCodeError("The code is cut short")
  const bytes = input.subarray(0, input.length - 2)
  const stored = (input[input.length - 2]! << 8) | input[input.length - 1]!
  if (checksum(bytes) !== stored) throw new ConnectionCodeError("The code is damaged. Copy or scan it again.")
  let i = 0
  const need = (n: number) => {
    if (i + n > bytes.length) throw new ConnectionCodeError("The code is cut short")
  }
  const byte = () => {
    need(1)
    return bytes[i++]!
  }
  const take = (n: number) => {
    need(n)
    const slice = bytes.slice(i, i + n)
    i += n
    return slice
  }
  const ascii = () => new TextDecoder().decode(take(byte()))

  if (byte() !== VERSION) throw new ConnectionCodeError("This code comes from a different version of the app")
  const flags = byte()
  const role = ROLES[flags >> 4]
  const setup = SETUPS[flags & 0x0f]
  if (!role || !setup) throw new ConnectionCodeError("The code is damaged")
  const mid = ascii()
  const ufrag = ascii()
  const pwd = ascii()
  const fingerprint = take(32)
  const count = byte()
  const candidates: Candidate[] = []
  for (let n = 0; n < count; n++) {
    const kind = byte()
    let address: string
    if (kind === KIND_IPV4) address = [...take(4)].join(".")
    else if (kind === KIND_IPV6) address = bytesToIpv6(take(16))
    else if (kind === KIND_MDNS_UUID) address = `${bytesToUuid(take(16))}.local`
    else if (kind === KIND_NAME) address = ascii()
    else throw new ConnectionCodeError("The code is damaged")
    const port = (byte() << 8) | byte()
    candidates.push({ address, port })
  }
  if (i !== bytes.length) throw new ConnectionCodeError("The code has extra data")
  if (!ufrag || !pwd) throw new ConnectionCodeError("The code is damaged")
  return { role, setup, mid, ufrag, pwd, fingerprint, candidates }
}

// ---------------------------------------------------------------- text

/** Text form for copy and paste: URL-safe base64, whitespace ignored on read. */
export function detailsToText(d: ConnectionDetails): string {
  let binary = ""
  for (const b of encodeDetails(d)) binary += String.fromCharCode(b)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

export function detailsFromText(text: string): ConnectionDetails {
  const clean = text.replace(/\s+/g, "")
  if (!clean) throw new ConnectionCodeError("The code is empty")
  if (!/^[A-Za-z0-9_-]+$/.test(clean)) throw new ConnectionCodeError("The code has characters that don't belong")
  let binary: string
  try {
    binary = atob(clean.replaceAll("-", "+").replaceAll("_", "/"))
  } catch {
    throw new ConnectionCodeError("The code is damaged")
  }
  return decodeDetails(Uint8Array.from(binary, (ch) => ch.charCodeAt(0)))
}

// ---------------------------------------------------------------- helpers

function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2) throw new ConnectionCodeError("Bad fingerprint")
  return Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16))
}

function mdnsUuidBytes(name: string): number[] | undefined {
  const m = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/.exec(name)
  if (!m) return undefined
  return [...hexToBytes(m.slice(1).join(""))]
}

function bytesToUuid(b: Uint8Array): string {
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

function ipv6ToBytes(address: string): number[] {
  const [head = "", tail] = address.split("%")[0]!.split("::")
  const parse = (s: string) => (s ? s.split(":") : [])
  const left = parse(head)
  const right = tail === undefined ? [] : parse(tail)
  const fill = tail === undefined ? 0 : 8 - left.length - right.length
  const groups = [...left, ...Array(fill).fill("0"), ...right]
  if (groups.length !== 8) throw new ConnectionCodeError(`Bad IPv6 address`)
  return groups.flatMap((g) => {
    const n = parseInt(g, 16)
    return [n >> 8, n & 0xff]
  })
}

function bytesToIpv6(b: Uint8Array): string {
  const groups: string[] = []
  for (let i = 0; i < 16; i += 2) groups.push(((b[i]! << 8) | b[i + 1]!).toString(16))
  // Shorten the longest run of two or more zero groups to "::".
  let best = { start: -1, length: 1 }
  for (let s = 0; s < 8; s++) {
    let e = s
    while (e < 8 && groups[e] === "0") e++
    if (e - s > best.length) best = { start: s, length: e - s }
  }
  if (best.start < 0) return groups.join(":")
  const left = groups.slice(0, best.start).join(":")
  const right = groups.slice(best.start + best.length).join(":")
  return `${left}::${right}`
}
