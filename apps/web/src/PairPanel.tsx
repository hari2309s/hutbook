import { joinPairing, startPairing, type PeerLink } from "@hutbook/webrtc"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear, expand } from "./motion.js"
import { withCameraOn } from "./platform/camera.js"
import { QrCode } from "./qr/QrCode.js"
import { Scanner } from "./qr/Scanner.js"
import { addAttempt, checkLinksWhenVisible, updateAttempt, useAttempts, type Attempt } from "./sync/attempts.js"
import { syncOver } from "./sync/device.js"
import { announce } from "./sync/peerStatus.js"

// Sync side by side, no internet: this phone shows a code, the other scans it
// and shows one back, and this phone scans that. Pasting works too.
// Layout follows design/05-Sync.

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
  useEffect(checkLinksWhenVisible, [])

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

  const shown = error ?? current?.error
  const connected = current?.status === "connected"

  return (
    <section aria-label="Sync" className="section">
      <h2 className="title">Sync side by side</h2>
      <p className="subtitle">Both phones join the same hotspot or Wi-Fi. No internet needed.</p>

      <div className="button-row">
        <button className="button" onClick={start}>
          Start
        </button>
        <button className="button secondary" onClick={() => (setError(undefined), setPhase({ kind: "joining", scanning: true }))}>
          Join
        </button>
      </div>
      <label className="check-option">
        <input type="checkbox" checked={cameraFirst} onChange={(e) => setCameraFirst(e.target.checked)} />
        Camera on while finding addresses (for the test)
      </label>

      <AnimatePresence mode="wait" initial={false}>
        {phase.kind === "working" && (
          <motion.p key="working" className="step muted" {...appear}>
            {phase.text}
          </motion.p>
        )}

        {phase.kind === "started" && (
          <motion.div key="started" {...appear}>
            <p className="step">1. Let the other phone scan this code.</p>
            <QrCode code={phase.code} label="Your code as a QR code" />
            <CopyFallback label="Your code" code={phase.code} />
            <p className="step">2. Then scan the code it shows.</p>
            {phase.scanning ? (
              <Scanner onCode={acceptReply} onCancel={() => setPhase({ ...phase, scanning: false })} />
            ) : (
              <button className="button secondary" style={{ marginTop: 12 }} onClick={() => setPhase({ ...phase, scanning: true })}>
                Scan their code
              </button>
            )}
            <PasteFallback label="Reply code" button="Connect" onCode={acceptReply} />
          </motion.div>
        )}

        {phase.kind === "joining" && (
          <motion.div key="joining" {...appear}>
            <p className="step">Scan the code on the other phone.</p>
            {phase.scanning ? (
              <Scanner onCode={join} onCancel={() => setPhase({ kind: "joining", scanning: false })} />
            ) : (
              <button className="button secondary" style={{ marginTop: 12 }} onClick={() => setPhase({ kind: "joining", scanning: true })}>
                Scan their code
              </button>
            )}
            <PasteFallback label="Code from the other device" button="Make reply code" onCode={join} />
          </motion.div>
        )}

        {phase.kind === "joined" && (
          <motion.div key="joined" {...appear}>
            <p className="step">Now let the other phone scan this code.</p>
            <QrCode code={phase.code} label="Your reply code as a QR code" />
            <CopyFallback label="Reply code to show" code={phase.code} />
          </motion.div>
        )}
      </AnimatePresence>

      <motion.p
        role="status"
        aria-label="Sync status"
        className={`status${connected ? " connected" : ""}`}
        key={current?.status ?? "none"}
        initial={{ opacity: 0.4 }}
        animate={{ opacity: 1 }}
        transition={appear.transition}
      >
        {statusText(current)}
      </motion.p>
      <AnimatePresence>
        {shown && (
          <motion.p role="alert" className="alert" {...appear}>
            {shown}
          </motion.p>
        )}
      </AnimatePresence>
    </section>
  )
}

function Fallback({ summary, children }: { summary: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="fallback" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{summary}</summary>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div {...expand} style={{ overflow: "hidden" }}>
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </details>
  )
}

function CopyFallback({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState<string>()
  return (
    <Fallback summary="Can't scan? Copy the code">
      <label className="field">
        {label}
        <textarea className="textarea" rows={3} readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="button-row" style={{ marginTop: 8, alignItems: "center" }}>
        <button
          className="small-button"
          onClick={() =>
            void navigator.clipboard.writeText(code).then(
              () => setCopied("Copied"),
              () => setCopied("Couldn't copy. Select the code and copy it by hand."),
            )
          }
        >
          Copy
        </button>
        <span className="muted small" role="status" aria-label={`${label} copy status`}>
          {copied ?? ""}
        </span>
      </div>
    </Fallback>
  )
}

function PasteFallback(props: { label: string; button: string; onCode: (code: string) => void }) {
  const [text, setText] = useState("")
  return (
    <Fallback summary="Can't scan? Paste the code">
      <label className="field">
        {props.label}
        <textarea className="textarea" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button className="small-button" style={{ marginTop: 8 }} onClick={() => props.onCode(text)}>
        {props.button}
      </button>
    </Fallback>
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
