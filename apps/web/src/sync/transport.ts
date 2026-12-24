import {
  DataChannelNetworkAdapter,
  decodeDetails,
  detailsFromText,
  detailsToText,
  encodeDetails,
  joinPairing,
  PeerLink,
  startPairing,
  type AdapterStatus,
  type CandidateCounts,
  type PairingEvent,
  type PairingStep,
} from "@hutbook/webrtc"

// The Transport boundary: how this phone links straight to another and
// syncs over that link. The screens ask this, never WebRTC, so a native
// shell can bring its own. One implementation here: our WebRTC adapter
// (packages/webrtc), with codes shown and scanned instead of a server.

export type LinkStep = PairingStep
export type LinkEvent = PairingEvent
/** How many network addresses of each kind a side offered. Never the addresses. */
export type AddressCounts = CandidateCounts
export type ConnectionStatus = AdapterStatus

/** One attempt at a direct link to another phone. */
export interface Link {
  readonly startedAt: number
  /** Each step so far, oldest first. */
  readonly log: readonly LinkEvent[]
  readonly localCandidates: AddressCounts | undefined
  readonly remoteCandidates: AddressCounts | undefined
  /** Milliseconds from start until the link opened, if it has. */
  readonly timeToOpenMs: number | undefined
  /** Resolves once the link is open; rejects if it fails or is closed first. */
  readonly opened: Promise<unknown>
  /** Calls back with every step so far, then each new one. Returns a way to stop. */
  onEvent(callback: (event: LinkEvent) => void): () => void
  close(): void
}

/** Syncing with the phone on the other end of an open link. */
export interface SyncConnection {
  /** The other phone's checked key, once connected. */
  readonly peerId: string | undefined
  readonly error: Error | undefined
  readonly counters: { readonly bytesSent: number; readonly bytesReceived: number }
  /** Calls back with the status now, then each change. Returns a way to stop. */
  subscribe(callback: (status: ConnectionStatus) => void): () => void
}

export interface Transport {
  /** This phone starts: show `code`, then hand the other phone's reply to `accept`. */
  start(): Promise<{ link: Link; code: string; accept(reply: string): Promise<void> }>
  /** This phone joins with the other's start code, and shows `code` back. */
  join(startCode: string): Promise<{ link: Link; code: string }>
  /** Once the link is open, syncs over it. */
  sync(link: Link): Promise<SyncConnection>
  /**
   * Whether a link that was open has gone. Phones can drop one while the app
   * is in the background without telling the page.
   */
  dropped(link: Link): boolean
}

/** Where a new connection joins the sync backend. */
type Backend = { addNetworkAdapter(adapter: DataChannelNetworkAdapter): void }

function peer(link: Link): PeerLink {
  if (!(link instanceof PeerLink)) throw new Error("That link wasn’t made here.")
  return link
}

/** Links over WebRTC data channels, with no server. */
export function webrtcTransport(backend: () => Promise<Backend>): Transport {
  return {
    async start() {
      const { link, code, acceptAnswer } = await startPairing()
      return { link, code, accept: acceptAnswer }
    },
    join: (startCode) => joinPairing(startCode),
    async sync(link) {
      const channel = await peer(link).opened
      const b = await backend()
      const adapter = new DataChannelNetworkAdapter(channel)
      b.addNetworkAdapter(adapter)
      return adapter
    },
    dropped(link) {
      const { pc, channel } = peer(link)
      return channel.readyState !== "open" || pc.connectionState === "failed" || pc.connectionState === "closed"
    },
  }
}

// A connection code as bytes, for a QR code (byte mode is about a quarter
// smaller than the text form used for copy and paste), and back.

/** The bytes for a text connection code. Throws if the code is damaged. */
export function codeToBytes(code: string): Uint8Array {
  return encodeDetails(detailsFromText(code))
}

/** The text form of the bytes read from a QR code. Throws if damaged. */
export function codeFromBytes(bytes: Uint8Array): string {
  return detailsToText(decodeDetails(bytes))
}
