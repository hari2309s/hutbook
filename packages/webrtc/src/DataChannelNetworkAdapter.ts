import type { NetworkAdapter, NetworkAdapterHost } from "@automerge/automerge-repo-subduction"
import { dataChannelTransport, type TransportCounters } from "./dataChannelTransport.js"

export type AdapterStatus = "idle" | "connecting" | "connected" | "closed"

const SERVICE_NAME = "hutbook-datachannel"
const HANDSHAKE_TIMEOUT_MS = 15_000

/**
 * Connects a Subduction backend to one peer over an already-open data channel.
 * Both peers dial (Subduction supports simultaneous open), once and without
 * retries: a data channel cannot be reopened, so a lost link means pairing
 * again. When the link ends, the adapter removes itself from the backend.
 */
export class DataChannelNetworkAdapter implements NetworkAdapter {
  readonly counters: TransportCounters = { bytesSent: 0, bytesReceived: 0 }
  #channel: RTCDataChannel
  #host: NetworkAdapterHost | undefined
  #status: AdapterStatus = "idle"
  #error: Error | undefined
  #peerId: string | undefined
  #listeners = new Set<(status: AdapterStatus) => void>()

  constructor(channel: RTCDataChannel) {
    if (channel.readyState !== "open") throw new Error("The data channel must be open first")
    this.#channel = channel
  }

  get status() {
    return this.#status
  }
  get error() {
    return this.#error
  }
  /** The other device's authenticated peer ID, once connected. */
  get peerId() {
    return this.#peerId
  }

  subscribe(callback: (status: AdapterStatus) => void): () => void {
    this.#listeners.add(callback)
    callback(this.#status)
    return () => this.#listeners.delete(callback)
  }

  connected(): Promise<void> {
    return this.#when("connected")
  }

  disconnected(): Promise<void> {
    return this.#when("closed").catch(() => undefined)
  }

  start(host: NetworkAdapterHost): void {
    if (this.#host || this.#status === "closed") throw new Error("Adapter already started or closed")
    this.#host = host
    const transport = dataChannelTransport(this.#channel, this.counters)
    transport.onDisconnect(() => this.#close())
    try {
      const handle = host.dial(
        {
          async connect(signal) {
            signal.throwIfAborted()
            return transport
          },
        },
        {
          audience: { serviceName: SERVICE_NAME },
          attemptTimeoutMilliseconds: HANDSHAKE_TIMEOUT_MS,
          settleAfterMilliseconds: HANDSHAKE_TIMEOUT_MS,
        },
      )
      handle.subscribe(({ state, peerId, lastFailure }) => {
        if (state === "connected") {
          this.#peerId = peerId
          this.#update("connected")
        } else if (state === "closed") {
          this.#close(lastFailure)
        } else {
          this.#update("connecting")
        }
      })
    } catch (cause) {
      this.#close(cause)
      throw cause
    }
  }

  async stop(): Promise<void> {
    this.#close()
  }

  #when(target: "connected" | "closed"): Promise<void> {
    if (this.#status === target) return Promise.resolve()
    if (this.#status === "closed") return Promise.reject(this.#error ?? new Error("The connection closed"))
    return new Promise((resolve, reject) => {
      const listener = (status: AdapterStatus) => {
        if (status !== target && status !== "closed") return
        this.#listeners.delete(listener)
        if (status === target) resolve()
        else reject(this.#error ?? new Error("The connection closed"))
      }
      this.#listeners.add(listener)
    })
  }

  #update(status: AdapterStatus) {
    if (this.#status === status || this.#status === "closed") return
    this.#status = status
    for (const l of [...this.#listeners]) l(status)
  }

  #close(cause?: unknown) {
    if (this.#status === "closed") return
    if (cause !== undefined && !this.#error) {
      this.#error = cause instanceof Error ? cause : new Error(String(cause))
    }
    if (this.#channel.readyState === "open" || this.#channel.readyState === "connecting") {
      this.#channel.close()
    }
    const host = this.#host
    this.#host = undefined
    this.#update("closed")
    this.#listeners.clear()
    host?.close?.()
  }
}
