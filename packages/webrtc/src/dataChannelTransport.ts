import type { Transport } from "@automerge/automerge-repo-subduction"

// Browsers differ in the largest message a data channel will carry, and some
// fail on anything over 64 KiB. 16 KiB chunks are safe everywhere.
const CHUNK_PAYLOAD = 16 * 1024 - 1
const MORE = 1
const LAST = 0
// Above this much queued data, wait for the channel to drain before sending more.
const HIGH_WATER = 1024 * 1024
const LOW_WATER = 256 * 1024
// The largest frame accepted from the other phone. A peer that keeps sending
// "more follows" past this is dropped, so it can't fill this phone's memory.
export const MAX_FRAME = 64 * 1024 * 1024

export type TransportCounters = {
  bytesSent: number
  bytesReceived: number
}

class ClosedError extends Error {
  override name = "ClosedError"
  constructor() {
    super("The connection closed")
  }
}

/**
 * A Subduction byte transport over an open RTCDataChannel. Each Subduction
 * frame becomes one or more chunks; the first byte of a chunk says whether
 * more follow.
 */
export function dataChannelTransport(
  channel: RTCDataChannel,
  counters: TransportCounters = { bytesSent: 0, bytesReceived: 0 },
): Transport & { counters: TransportCounters } {
  channel.binaryType = "arraybuffer"
  channel.bufferedAmountLowThreshold = LOW_WATER

  const received: Uint8Array[] = []
  const waiting: { resolve: (b: Uint8Array) => void; reject: (e: Error) => void }[] = []
  const disconnectListeners: (() => void)[] = []
  let partial: Uint8Array[] = []
  let partialSize = 0
  let closed = channel.readyState === "closing" || channel.readyState === "closed"

  const deliver = (frame: Uint8Array) => {
    const next = waiting.shift()
    if (next) next.resolve(frame)
    else received.push(frame)
  }

  // Safe to call more than once: each listener and waiter is called once.
  const markClosed = () => {
    closed = true
    for (const w of waiting.splice(0)) w.reject(new ClosedError())
    for (const cb of disconnectListeners.splice(0)) cb()
  }

  const onMessage = (event: MessageEvent) => {
    if (!(event.data instanceof ArrayBuffer)) {
      // Anything else on this channel is not ours: drop the link.
      channel.close()
      return
    }
    const chunk = new Uint8Array(event.data)
    counters.bytesReceived += chunk.byteLength
    if (chunk.byteLength === 0) return
    partial.push(chunk.subarray(1))
    partialSize += chunk.byteLength - 1
    if (partialSize > MAX_FRAME) {
      partial = []
      partialSize = 0
      channel.close()
      markClosed()
      return
    }
    if (chunk[0] === MORE) return
    const frame = new Uint8Array(partialSize)
    let at = 0
    for (const p of partial) {
      frame.set(p, at)
      at += p.byteLength
    }
    partial = []
    partialSize = 0
    deliver(frame)
  }

  channel.addEventListener("message", onMessage)
  channel.addEventListener("close", markClosed)
  channel.addEventListener("error", markClosed)

  const drained = () =>
    new Promise<void>((resolve, reject) => {
      const done = () => {
        channel.removeEventListener("bufferedamountlow", done)
        channel.removeEventListener("close", done)
        if (closed) reject(new ClosedError())
        else resolve()
      }
      channel.addEventListener("bufferedamountlow", done)
      channel.addEventListener("close", done)
    })

  const send = async (bytes: Uint8Array) => {
    // An empty frame still goes out as one LAST chunk.
    let offset = 0
    do {
      if (closed || channel.readyState !== "open") throw new ClosedError()
      if (channel.bufferedAmount > HIGH_WATER) await drained()
      const end = Math.min(offset + CHUNK_PAYLOAD, bytes.byteLength)
      const chunk = new Uint8Array(1 + end - offset)
      chunk[0] = end < bytes.byteLength ? MORE : LAST
      chunk.set(bytes.subarray(offset, end), 1)
      channel.send(chunk)
      counters.bytesSent += chunk.byteLength
      offset = end
    } while (offset < bytes.byteLength)
  }

  // One frame at a time: a frame waiting for the channel to drain must not
  // have another frame's chunks slip in between its own.
  let queue: Promise<void> = Promise.resolve()

  return {
    counters,

    sendBytes(bytes) {
      const next = queue.then(() => send(bytes))
      queue = next.catch(() => undefined)
      return next
    },

    recvBytes() {
      const next = received.shift()
      if (next) return Promise.resolve(next)
      if (closed) return Promise.reject(new ClosedError())
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }))
    },

    async disconnect() {
      channel.close()
      markClosed()
    },

    onDisconnect(callback) {
      if (closed) callback()
      else disconnectListeners.push(callback)
    },
  }
}
