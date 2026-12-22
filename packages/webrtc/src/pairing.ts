import {
  ConnectionCodeError,
  candidateKind,
  detailsFromSdp,
  detailsFromText,
  detailsToText,
  sdpFromDetails,
  type CandidateKind,
  type ConnectionDetails,
} from "./connectionCode.js"

export type PairingStep =
  | "preparing"
  | "gathering"
  | "code-ready"
  | "code-received"
  | "connecting"
  | "open"
  | "disconnected"
  | "closed"
  | "failed"

export type PairingEvent = { step: PairingStep; at: number; detail?: string }

export type CandidateCounts = Record<CandidateKind, number>

const GATHER_TIMEOUT_MS = 10_000

function countKinds(details: ConnectionDetails): CandidateCounts {
  const counts: CandidateCounts = { ipv4: 0, ipv6: 0, mdns: 0, other: 0 }
  for (const c of details.candidates) counts[candidateKind(c.address)]++
  return counts
}

/**
 * One attempt to connect two devices directly. No STUN, TURN or signaling
 * server: each side shows a code (later a QR code) and the other enters it.
 */
export class PeerLink {
  readonly pc: RTCPeerConnection
  readonly channel: RTCDataChannel
  readonly startedAt = Date.now()
  readonly log: PairingEvent[] = []
  localCandidates: CandidateCounts | undefined
  remoteCandidates: CandidateCounts | undefined
  /** Resolves with the open channel; rejects if the attempt fails or is closed first. */
  readonly opened: Promise<RTCDataChannel>
  #listeners = new Set<(event: PairingEvent) => void>()
  #ended = false

  constructor() {
    this.pc = new RTCPeerConnection({ iceServers: [] })
    // Negotiated with a fixed id on both sides: no in-band setup message needed.
    this.channel = this.pc.createDataChannel("hutbook", { negotiated: true, id: 0, ordered: true })
    this.channel.binaryType = "arraybuffer"
    this.opened = new Promise((resolve, reject) => {
      this.channel.addEventListener("open", () => {
        this.emit("open")
        resolve(this.channel)
      })
      const fail = (detail: string) => {
        if (this.#ended) return
        this.#ended = true
        this.emit("failed", detail)
        reject(new Error(detail))
      }
      this.pc.addEventListener("connectionstatechange", () => {
        const state = this.pc.connectionState
        if (state === "failed") fail("The phones could not reach each other")
        if (state === "disconnected") this.emit("disconnected", "Connection interrupted")
      })
      this.channel.addEventListener("close", () => {
        if (this.channel.readyState === "closed" && !this.#ended) {
          this.#ended = true
          this.emit("closed")
          reject(new Error("The connection closed"))
        }
      })
    })
    // Nobody may be awaiting `opened` yet; don't report an unhandled rejection.
    this.opened.catch(() => undefined)
    this.emit("preparing")
  }

  onEvent(callback: (event: PairingEvent) => void): () => void {
    for (const e of this.log) callback(e)
    this.#listeners.add(callback)
    return () => this.#listeners.delete(callback)
  }

  /** Milliseconds from start until the channel opened, if it has. */
  get timeToOpenMs(): number | undefined {
    const open = this.log.find((e) => e.step === "open")
    return open ? open.at - this.startedAt : undefined
  }

  close() {
    this.channel.close()
    this.pc.close()
    if (!this.#ended) {
      this.#ended = true
      this.emit("closed")
    }
  }

  emit(step: PairingStep, detail?: string) {
    const event: PairingEvent = detail === undefined ? { step, at: Date.now() } : { step, at: Date.now(), detail }
    this.log.push(event)
    for (const l of [...this.#listeners]) l(event)
  }

  /** Sets the local description and waits until every network address is known. */
  async gather(description: RTCSessionDescriptionInit, role: "offer" | "answer"): Promise<string> {
    this.emit("gathering")
    const complete = new Promise<void>((resolve) => {
      if (this.pc.iceGatheringState === "complete") return resolve()
      const timer = setTimeout(resolve, GATHER_TIMEOUT_MS)
      this.pc.addEventListener("icegatheringstatechange", () => {
        if (this.pc.iceGatheringState === "complete") {
          clearTimeout(timer)
          resolve()
        }
      })
    })
    await this.pc.setLocalDescription(description)
    await complete
    const sdp = this.pc.localDescription?.sdp
    if (!sdp) throw new Error("The browser gave no connection details")
    const details = detailsFromSdp(sdp, role)
    this.localCandidates = countKinds(details)
    if (details.candidates.length === 0) {
      throw new ConnectionCodeError("No network found. Join the hotspot or Wi-Fi first.")
    }
    const code = detailsToText(details)
    this.emit("code-ready", `${code.length} characters`)
    return code
  }

  applyRemote(code: string, expected: "offer" | "answer"): RTCSessionDescriptionInit {
    const details = detailsFromText(code)
    if (details.role !== expected) {
      throw new ConnectionCodeError(
        expected === "answer" ? "This is a start code. Scan the code shown after joining." : "This is a reply code, not a start code.",
      )
    }
    this.remoteCandidates = countKinds(details)
    this.emit("code-received")
    return { type: expected, sdp: sdpFromDetails(details) }
  }
}

/** The device that starts. Show `code`, then pass the reply to `acceptAnswer`. */
export async function startPairing(): Promise<{
  link: PeerLink
  code: string
  acceptAnswer(code: string): Promise<void>
}> {
  const link = new PeerLink()
  try {
    const offer = await link.pc.createOffer()
    const code = await link.gather(offer, "offer")
    return {
      link,
      code,
      async acceptAnswer(answerCode) {
        const answer = link.applyRemote(answerCode, "answer")
        link.emit("connecting")
        await link.pc.setRemoteDescription(answer)
      },
    }
  } catch (error) {
    link.close()
    throw error
  }
}

/** The device that joins: enter the start code, then show the reply code. */
export async function joinPairing(offerCode: string): Promise<{ link: PeerLink; code: string }> {
  const link = new PeerLink()
  try {
    const offer = link.applyRemote(offerCode, "offer")
    await link.pc.setRemoteDescription(offer)
    const answer = await link.pc.createAnswer()
    const code = await link.gather(answer, "answer")
    link.emit("connecting")
    return { link, code }
  } catch (error) {
    link.close()
    throw error
  }
}
