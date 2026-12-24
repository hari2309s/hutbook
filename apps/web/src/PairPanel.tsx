import { joinPairing, startPairing, type PeerLink } from "@hutbook/webrtc"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear, expand, quick, settle } from "./motion.js"
import { gettingHref, hrefFor } from "./nav.js"
import { withCameraOn } from "./platform/camera.js"
import { QrCode } from "./qr/QrCode.js"
import { Scanner } from "./qr/Scanner.js"
import { addAttempt, checkLinksWhenVisible, updateAttempt, useAttempts, type Attempt } from "./sync/attempts.js"
import { startArrivals, stopArrivals, useArrivals, type Syncing } from "./sync/arrivals.js"
import { getDevice, syncOver } from "./sync/device.js"
import { announce, usePeerName } from "./sync/peerStatus.js"
import { usePalette } from "./platform/theme.js"
import { setStretch, useStretch } from "./platform/stretch.js"
import { deviceWord } from "./deviceWord.js"
import { ShareTrips } from "./ShareTrips.js"
import { words } from "./errorWords.js"

// Sync side by side, no internet: this phone shows a code, the other scans it
// and shows one back, and this phone scans that. Pasting works too.
// Layout follows design/05-Sync.

type Phase =
  | { kind: "idle" }
  | { kind: "help" }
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
        let adapter: Awaited<ReturnType<typeof syncOver>>
        try {
          adapter = await syncOver(channel)
        } catch (e) {
          // Else the screen stays on "Linked, checking…" for ever.
          return updateAttempt(attempt.id, { status: "failed", error: words(e) })
        }
        updateAttempt(attempt.id, { adapter })
        adapter.subscribe((s) => {
          if (s === "connected") {
            updateAttempt(attempt.id, { status: "connected", connectedAt: Date.now() })
            announce()
            void getDevice().then(startArrivals)
          }
          if (s === "closed") stopArrivals()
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
        setPhase({ kind: "working", text: `Finding this ${deviceWord()} on the network…` })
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
  const idle = phase.kind === "idle"
  const stretch = useStretch()
  const arrivals = useArrivals()
  const peer = usePeerName()

  // Stop: what has arrived is written to storage first, then the link closes.
  const stopHere = () =>
    run(async () => {
      const { repo } = await getDevice()
      await repo.flush()
      for (const l of links.current) l.close()
      links.current = new Set()
      stopArrivals()
      setPhase({ kind: "idle" })
    })

  // Design 55: while connected, what is arriving.
  if (current?.status === "connected" && arrivals) {
    return (
      <section aria-label="Sync">
        <SyncingView arrivals={arrivals} peer={peer ?? "the other phone"} />
        <ShareTrips peer={current.adapter?.peerId} />
        <div className="status-row">
          <StatusIcon status={current.status} />
          <p role="status" aria-label="Sync status">
            {statusText(current)}
          </p>
        </div>
        {shown && (
          <p role="alert" className="alert">
            {shown}
          </p>
        )}
        <div className="stack">
          <button className="button secondary" onClick={stopHere}>
            Stop here
          </button>
        </div>
      </section>
    )
  }

  return (
    <section aria-label="Sync">
      <AnimatePresence mode="wait" initial={false}>
        {idle && stretch && (
          <motion.div key="stretch" {...appear}>
            <p className="lead">Stretch mode is on, so syncing waits until you turn it off.</p>
            <div className="stack">
              <button className="button" onClick={() => setStretch(false)}>
                Turn off stretch mode
              </button>
            </div>
          </motion.div>
        )}
        {idle && !stretch && (
          <motion.div key="idle" {...appear}>
            <Steps steps={["Both join the same hotspot or Wi-Fi", "One phone taps Start and shows a code. The other taps Join and scans it"]} />
            <div className="stack">
              <button className="button" onClick={start}>
                Start
              </button>
            </div>
            <div className="button-pair">
              <button className="button secondary" onClick={() => (setError(undefined), setPhase({ kind: "joining", scanning: true }))}>
                Join
              </button>
              <button className="button secondary" onClick={() => setPhase({ kind: "help" })}>
                It doesn’t work
              </button>
            </div>
          </motion.div>
        )}

        {/* Design 30: what to check before trying again. */}
        {phase.kind === "help" && (
          <motion.div key="help" {...appear}>
            <p className="sync-lead">Nothing is lost. Your changes stay on this {deviceWord()}.</p>
            <h2 className="sync-heading">Check these, then try again</h2>
            <Steps
              steps={["Both on the same hotspot or Wi-Fi", "Hutbook is open on both screens", `If your ${deviceWord()} asks to find nearby devices, choose Allow`, "Stand close, within a few metres"]}
            />
            <p className="hint">Some public Wi-Fi blocks phones from seeing each other. A phone’s own hotspot usually works.</p>
            <div className="stack">
              <button className="button" onClick={() => (setError(undefined), setPhase({ kind: "idle" }))}>
                Try again
              </button>
              <a className="button secondary" href={hrefFor("file")}>
                Send a trip file instead
              </a>
            </div>
            <p className="hint">Works by cable, AirDrop, Quick Share or any messenger.</p>
          </motion.div>
        )}

        {phase.kind === "working" && (
          <motion.p key="working" className="step" {...appear}>
            {phase.text}
          </motion.p>
        )}

        {phase.kind === "started" && (
          <motion.div key="started" {...appear}>
            <QrCode code={phase.code} label="Your code as a QR code" />
            <p className="step">1. Let the other phone scan this code.</p>
            <CopyFallback label="Your code" code={phase.code} />
            <p className="step">2. Then scan the code it shows.</p>
            {phase.scanning ? (
              <Scanner onCode={acceptReply} onCancel={() => setPhase({ ...phase, scanning: false })} />
            ) : (
              <button className="button after-step" onClick={() => setPhase({ ...phase, scanning: true })}>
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
              <button className="button after-step" onClick={() => setPhase({ kind: "joining", scanning: true })}>
                Scan their code
              </button>
            )}
            <PasteFallback label="Code from the other device" button="Make reply code" onCode={join} />
          </motion.div>
        )}

        {phase.kind === "joined" && (
          <motion.div key="joined" {...appear}>
            <QrCode code={phase.code} label="Your reply code as a QR code" />
            <p className="step">Now let the other phone scan this code.</p>
            <CopyFallback label="Reply code to show" code={phase.code} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="status-row">
        <StatusIcon status={current?.status} />
        <p role="status" aria-label="Sync status">
          {statusText(current)}
        </p>
      </div>
      <AnimatePresence>
        {shown && (
          <motion.p role="alert" className="alert" {...appear}>
            {shown}
          </motion.p>
        )}
      </AnimatePresence>

      {!idle && phase.kind !== "working" && phase.kind !== "help" && (
        <button className="text-button wide" onClick={() => setPhase({ kind: "idle" })}>
          Start over
        </button>
      )}
      {phase.kind !== "help" && (
        <a className="text-button wide underline" href={hrefFor("file")}>
          Send a trip file instead
        </a>
      )}

      <p className="group-label later">
        For the sync test
      </p>
      <label className="toggle-row">
        <span>
          <span className="row-name">Camera on while finding addresses</span>
          <span className="row-sub">Some phones find more addresses this way</span>
        </span>
        <input type="checkbox" role="switch" checked={cameraFirst} onChange={(e) => setCameraFirst(e.target.checked)} />
        <Switch on={cameraFirst} />
      </label>
    </section>
  )
}

/** Numbered steps with serif numbers (designs 29, 30). */
function SyncingView({ arrivals, peer }: { arrivals: Syncing; peer: string }) {
  const From = peer.charAt(0).toUpperCase() + peer.slice(1)
  const recent = arrivals.recent.slice(0, 5)
  const oneTrip = new Set(recent.map((a) => a.trip)).size <= 1
  return (
    <div className="syncing">
      <p className="sync-lead">Keep both phones close, with Hutbook open.</p>
      <div className="syncing-count" role="status" aria-label="Changes arrived">
        <span>From {peer}</span>
        <span className="serif-half">{arrivals.count === 0 ? "nothing yet" : `${arrivals.count} ${arrivals.count === 1 ? "change" : "changes"}`}</span>
      </div>
      {recent.length > 0 ? (
        <>
          <h2 className="sync-heading">Just arrived</h2>
          <ul className="syncing-list">
            {recent.map((a) => (
              <li key={a.key}>
                <span>
                  <span className="row-name">{a.text}</span>
                  <span className="row-sub">
                    {a.who}, {arrivedWhen(a.time)}
                    {!oneTrip && a.trip ? `, ${a.trip}` : ""}
                  </span>
                </span>
                <span className="syncing-tick" aria-label="Arrived">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="hint">{From}’s changes show here as they arrive. If both phones already had the same, nothing comes.</p>
      )}
      {arrivals.fresh.map((id) => {
        const name = arrivals.recent.find((a) => a.tripId === id)?.trip
        return (
          <a key={id} className="check-link syncing-new" href={gettingHref(id)}>
            <span className="row-name">{name ? `${name} is new to this ${deviceWord()}` : `A trip new to this ${deviceWord()} is arriving`}</span>
            <span className="row-sub">See it arrive, step by step</span>
          </a>
        )
      })}
      {arrivals.count > 0 && <p className="hint">What has arrived is on this {deviceWord()} now. Stop here saves it before closing.</p>}
    </div>
  )
}

/** When a change was made, by the clock of the phone that made it. */
function arrivedWhen(ms: number) {
  const d = new Date(ms)
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
  const today = new Date().toDateString() === d.toDateString()
  return today ? `today ${time}` : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${time}`
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="numbered sync-steps" aria-label="Steps">
      {steps.map((step, i) => (
        <li key={step}>
          <span className="number" aria-hidden="true">
            {i + 1}
          </span>
          <span className="numbered-title">{step}</span>
        </li>
      ))}
    </ol>
  )
}

/** The square switch from the designs (D31): ink when on, with the square on the right. */
export function Switch({ on }: { on: boolean }) {
  const c = usePalette()
  return (
    <svg aria-hidden="true" width="50" height="28" viewBox="0 0 50 28" className="switch">
      <motion.rect x="0.75" y="0.75" width="48.5" height="26.5" rx="4" strokeWidth="1.5" stroke={c.ink} initial={false} animate={{ fill: on ? c.ink : c.card }} transition={quick} />
      <motion.rect y="6" width="16" height="16" rx="2" initial={false} animate={{ x: on ? 28 : 6, fill: on ? c.card : c.ink }} transition={settle} />
    </svg>
  )
}

/** Done, in progress and waiting marks from design/24-Receiving. */
function StatusIcon({ status }: { status: Attempt["status"] | undefined }) {
  const c = usePalette()
  if (status === "connected") {
    return (
      <motion.svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={settle}>
        <circle cx="12" cy="12" r="10" fill={c.action} />
        <motion.path d="M7 12.5L10.5 16L17 8.5" fill="none" stroke={c.onAction} strokeWidth="2.4" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={quick} />
      </motion.svg>
    )
  }
  if (status === "pairing" || status === "linked") {
    return (
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9" fill="none" stroke={c.action} strokeWidth="2.5" strokeDasharray="28 60" />
      </svg>
    )
  }
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9" fill="none" stroke={c.waiting} strokeWidth="2.5" />
    </svg>
  )
}

function Fallback({ summary, children }: { summary: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="fallback" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{summary}</summary>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div {...expand} className="clip">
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
        <span className="field-label">{label}</span>
        <textarea className="textarea" rows={3} readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="copy-row">
        <button
          className="outline-button"
          onClick={() =>
            void navigator.clipboard.writeText(code).then(
              () => setCopied("Copied"),
              () => setCopied("Couldn't copy. Select the code and copy it by hand."),
            )
          }
        >
          Copy
        </button>
        <span className="muted" role="status" aria-label="Copy status">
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
        <span className="field-label">{props.label}</span>
        <textarea className="textarea" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button className="outline-button after-field" onClick={() => props.onCode(text)}>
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
