import { joinPairing, startPairing, type PeerLink } from "@hutbook/webrtc"
import { useEffect, useRef, useState } from "react"
import { withCameraOn } from "./platform/camera.js"
import { QrCode } from "./qr/QrCode.js"
import { Scanner } from "./qr/Scanner.js"
import { addAttempt, updateAttempt, useAttempts, type Attempt } from "./sync/attempts.js"
import { syncOver } from "./sync/device.js"
import { announce } from "./sync/peerStatus.js"

// Sync side by side, no internet: this phone shows a code, the other scans it
// and shows one back, and this phone scans that. Pasting works too.
// Still unstyled: styling comes in its own step.

type Phase =
  | { kind: "idle" }
  | { kind: "working"; text: string }
  | { kind: "started"; code: string; accept(code: string): Promise<void>; scanning: boolean }
  | { kind: "joining"; scanning: boolean }
  | { kind: "joined"; code: string }

export function PairPanel() {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" })
  const [error, setError] = useState<string>()
  const [cameraFirst, setCameraFirst] = useState(false)
  const attempts = useAttempts()
  const current = attempts.at(-1)
  const links = useRef(new Set<PeerLink>())

  useEffect(() => () => links.current.forEach((l) => l.close()), [])

  function track(role: Attempt["role"], link: PeerLink) {
    for (const old of links.current) old.close()
    links.current = new Set([link])
    const attempt = addAttempt({ role, cameraFirst, link })
    link.opened.then(
      async (channel) => {
        updateAttempt(attempt.id, { status: "linked" })
        const adapter = await syncOver(channel)
        updateAttempt(attempt.id, { adapter })
        adapter.subscribe((s) => {
          if (s === "connected") {
            updateAttempt(attempt.id, { status: "connected", connectedAt: Date.now() })
            announce()
          }
          if (s === "closed") updateAttempt(attempt.id, { status: "closed", ...(adapter.error && { error: adapter.error.message }) })
        })
      },
      (e: Error) => updateAttempt(attempt.id, { status: "failed", error: e.message }),
    )
  }

  async function run(action: () => Promise<void>, onError?: () => void) {
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      onError?.()
    }
  }

  // Optionally keep the camera on while this device finds its addresses.
  const gather = <T,>(task: () => Promise<T>) => (cameraFirst ? withCameraOn(task) : task())

  const start = () =>
    run(
      async () => {
        setPhase({ kind: "working", text: "Finding this phone on the network…" })
        const { link, code, acceptAnswer } = await gather(startPairing)
        track("start", link)
        setPhase({ kind: "started", code, accept: acceptAnswer, scanning: false })
      },
      () => setPhase({ kind: "idle" }),
    )

  const acceptReply = (code: string) => {
    if (phase.kind !== "started") return
    const { accept } = phase
    setPhase({ ...phase, scanning: false })
    void run(() => accept(code))
  }

  const join = (code: string) =>
    run(async () => {
      setPhase({ kind: "working", text: "Making your reply code…" })
      const { link, code: reply } = await gather(() => joinPairing(code))
      track("join", link)
      setPhase({ kind: "joined", code: reply })
    }, () => setPhase({ kind: "joining", scanning: false }))

  return (
    <section aria-label="Sync">
      <h2>Sync side by side</h2>
      <p>Both phones join the same hotspot or Wi-Fi. No internet needed.</p>
      <p>
        <button onClick={start}>Start</button>{" "}
        <button onClick={() => (setError(undefined), setPhase({ kind: "joining", scanning: true }))}>Join</button>
      </p>
      <label>
        <input type="checkbox" checked={cameraFirst} onChange={(e) => setCameraFirst(e.target.checked)} /> Camera on
        while finding addresses (for the test)
      </label>

      {phase.kind === "working" && <p>{phase.text}</p>}

      {phase.kind === "started" && (
        <>
          <p>1. Let the other phone scan this code.</p>
          <QrCode code={phase.code} label="Your code as a QR code" />
          <CopyFallback label="Your code" code={phase.code} />
          <p>2. Then scan the code it shows.</p>
          {phase.scanning ? (
            <Scanner onCode={acceptReply} onCancel={() => setPhase({ ...phase, scanning: false })} />
          ) : (
            <button onClick={() => setPhase({ ...phase, scanning: true })}>Scan their code</button>
          )}
          <PasteFallback label="Reply code" button="Connect" onCode={acceptReply} />
        </>
      )}

      {phase.kind === "joining" && (
        <>
          <p>Scan the code on the other phone.</p>
          {phase.scanning ? (
            <Scanner onCode={join} onCancel={() => setPhase({ kind: "joining", scanning: false })} />
          ) : (
            <button onClick={() => setPhase({ kind: "joining", scanning: true })}>Scan their code</button>
          )}
          <PasteFallback label="Code from the other device" button="Make reply code" onCode={join} />
        </>
      )}

      {phase.kind === "joined" && (
        <>
          <p>Now let the other phone scan this code.</p>
          <QrCode code={phase.code} label="Your reply code as a QR code" />
          <CopyFallback label="Reply code to show" code={phase.code} />
        </>
      )}

      <p role="status" aria-label="Sync status">
        {statusText(current)}
      </p>
      {(error ?? current?.error) && <p role="alert">{error ?? current?.error}</p>}
    </section>
  )
}

function CopyFallback({ label, code }: { label: string; code: string }) {
  return (
    <details>
      <summary>Can't scan? Copy the code</summary>
      <label>
        {label}
        <br />
        <textarea rows={3} cols={40} readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <br />
      <button onClick={() => void navigator.clipboard.writeText(code)}>Copy</button>
    </details>
  )
}

function PasteFallback(props: { label: string; button: string; onCode: (code: string) => void }) {
  const [text, setText] = useState("")
  return (
    <details>
      <summary>Can't scan? Paste the code</summary>
      <label>
        {props.label}
        <br />
        <textarea rows={3} cols={40} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <br />
      <button onClick={() => props.onCode(text)}>{props.button}</button>
    </details>
  )
}

function statusText(a: Attempt | undefined) {
  switch (a?.status) {
    case undefined:
      return "Not connected"
    case "pairing":
      return "Waiting for the other phone…"
    case "linked":
      return "Linked, checking the other phone…"
    case "connected":
      return "Connected"
    case "closed":
      return "Connection closed. Start again to sync."
    case "failed":
      return "Not connected. Start again."
  }
}
