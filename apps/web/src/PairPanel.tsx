import { joinPairing, startPairing, type PairingEvent, type PeerLink } from "@hutbook/webrtc"
import { useEffect, useRef, useState } from "react"
import { syncOver } from "./sync/device.js"

// Unstyled on purpose: this step proves two devices connect by copy and paste.

type Phase =
  | { kind: "idle" }
  | { kind: "making-code" }
  | { kind: "started"; code: string; accept(code: string): Promise<void> }
  | { kind: "joining" }
  | { kind: "joined"; code: string }

type SyncStatus = "none" | "connecting" | "connected" | "closed"

export function PairPanel() {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" })
  const [link, setLink] = useState<PeerLink>()
  const [log, setLog] = useState<PairingEvent[]>([])
  const [status, setStatus] = useState<SyncStatus>("none")
  const [error, setError] = useState<string>()
  const [input, setInput] = useState("")
  const linkRef = useRef<PeerLink>(undefined)

  useEffect(() => () => linkRef.current?.close(), [])

  function track(next: PeerLink) {
    linkRef.current?.close()
    linkRef.current = next
    setLink(next)
    setLog([])
    next.onEvent((e) => setLog((l) => [...l, e]))
    next.opened.then(
      async (channel) => {
        setStatus("connecting")
        const adapter = await syncOver(channel)
        adapter.subscribe((s) => {
          if (s === "connected") setStatus("connected")
          if (s === "closed") {
            setStatus("closed")
            if (adapter.error) setError(adapter.error.message)
          }
        })
      },
      (e: Error) => {
        setStatus("closed")
        setError(e.message)
      },
    )
  }

  async function run(action: () => Promise<void>) {
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const start = () =>
    run(async () => {
      setStatus("none")
      setPhase({ kind: "making-code" })
      const { link, code, acceptAnswer } = await startPairing()
      track(link)
      setInput("")
      setPhase({ kind: "started", code, accept: acceptAnswer })
    }).catch(() => setPhase({ kind: "idle" }))

  const join = () => {
    setStatus("none")
    setInput("")
    setPhase({ kind: "joining" })
  }

  const makeReply = () =>
    run(async () => {
      const { link, code } = await joinPairing(input)
      track(link)
      setPhase({ kind: "joined", code })
    })

  const connect = () => {
    if (phase.kind === "started") void run(() => phase.accept(input))
  }

  return (
    <section aria-label="Sync">
      <h2>Sync with another device</h2>
      <p>
        <button onClick={start}>Start</button> <button onClick={join}>Join</button>
      </p>

      {phase.kind === "making-code" && <p>Finding this device on the network…</p>}

      {phase.kind === "started" && (
        <>
          <CodeBox label="Your code" code={phase.code} />
          <label>
            Reply code
            <br />
            <textarea rows={3} cols={60} value={input} onChange={(e) => setInput(e.target.value)} />
          </label>
          <p>
            <button onClick={connect}>Connect</button>
          </p>
        </>
      )}

      {phase.kind === "joining" && (
        <>
          <label>
            Code from the other device
            <br />
            <textarea rows={3} cols={60} value={input} onChange={(e) => setInput(e.target.value)} />
          </label>
          <p>
            <button onClick={makeReply}>Make reply code</button>
          </p>
        </>
      )}

      {phase.kind === "joined" && <CodeBox label="Reply code to show" code={phase.code} />}

      <p role="status" aria-label="Sync status">
        {statusText(status)}
      </p>
      {error && <p role="alert">{error}</p>}

      {link && (
        <details open>
          <summary>Connection steps</summary>
          <ol>
            {log.map((e, i) => (
              <li key={i}>
                +{e.at - link.startedAt} ms: {e.step}
                {e.detail ? ` (${e.detail})` : ""}
              </li>
            ))}
          </ol>
          <p>
            This device: {formatCounts(link.localCandidates)}. Other device: {formatCounts(link.remoteCandidates)}.
          </p>
        </details>
      )}
    </section>
  )
}

function CodeBox({ label, code }: { label: string; code: string }) {
  return (
    <p>
      <label>
        {label}
        <br />
        <textarea rows={3} cols={60} readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <br />
      <button onClick={() => void navigator.clipboard.writeText(code)}>Copy</button> {code.length} characters
    </p>
  )
}

function statusText(status: SyncStatus) {
  switch (status) {
    case "none":
      return "Not connected"
    case "connecting":
      return "Linked, checking the other device…"
    case "connected":
      return "Connected"
    case "closed":
      return "Connection closed. Start again to sync."
  }
}

function formatCounts(c: PeerLink["localCandidates"]) {
  if (!c) return "not known yet"
  const parts = Object.entries(c)
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `${n} ${kind}`)
  return parts.length ? parts.join(", ") : "no addresses"
}
