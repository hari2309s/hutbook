import { APP_NAME } from "@hutbook/core"
import { ALERT, BUTTON, BUTTON_SECONDARY, FIELD, FIELD_LABEL, GROUP_LABEL_LATER, HINT, LEAD, NUMBER, NUMBERED, NUMBERED_TITLE, OUTLINE_BUTTON, ROW_NAME, ROW_SUB, STACK, TEXTAREA, TEXT_BUTTON_LINK, TEXT_BUTTON_WIDE } from "./ui/classes.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear, expand, quick, settle } from "./motion.js"
import { gettingHref, hrefFor } from "./nav.js"
import { withCameraOn } from "./platform/camera.js"
import { QrCode } from "./qr/QrCode.js"
import { Scanner } from "./qr/Scanner.js"
import { addAttempt, checkLinksWhenVisible, updateAttempt, useAttempts, type Attempt } from "./sync/attempts.js"
import { startArrivals, stopArrivals, useArrivals, type Syncing } from "./sync/arrivals.js"
import { getDevice, saveNow, transport } from "./sync/device.js"
import type { Link, SyncConnection } from "./sync/transport.js"
import { announce, usePeerName } from "./sync/peerStatus.js"
import { usePalette } from "./platform/theme.js"
import { setStretch, useStretch } from "./platform/stretch.js"
import { deviceWord } from "./deviceWord.js"
import { ShareTrips } from "./ShareTrips.js"
import { Switch } from "./ui/Switch.js"
import { words } from "./errorWords.js"
import { arrivedWhen } from "./trips/format.js"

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
  const links = useRef(new Set<Link>())

  useEffect(() => () => links.current.forEach((l) => l.close()), [])
  useEffect(checkLinksWhenVisible, [])

  function track(role: Attempt["role"], link: Link) {
    for (const old of links.current) old.close()
    links.current = new Set([link])
    const attempt = addAttempt({ role, cameraFirst, link })
    link.opened.then(
      async () => {
        updateAttempt(attempt.id, { status: "linked" })
        let adapter: SyncConnection
        try {
          adapter = await transport.sync(link)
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
          if (s === "closed") updateAttempt(attempt.id, { status: "closed", ...(adapter.error && { error: words(adapter.error) }) })
        })
      },
      (e: unknown) => updateAttempt(attempt.id, { status: "failed", error: words(e) }),
    )
  }

  async function run(action: () => Promise<void>, onError?: () => void) {
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(words(e))
      onError?.()
    }
  }

  // Optionally keep the camera on while this device finds its addresses.
  const gather = <T,>(task: () => Promise<T>) => (cameraFirst ? withCameraOn(task) : task())

  const start = () =>
    run(
      async () => {
        setPhase({ kind: "working", text: `Finding this ${deviceWord()} on the network…` })
        const { link, code, accept } = await gather(() => transport.start())
        track("start", link)
        setPhase({ kind: "started", code, accept, scanning: false })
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
      const { link, code: reply } = await gather(() => transport.join(code))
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
      await saveNow(await getDevice())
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
        <div className="mt-6 grid min-h-16 grid-cols-[38px_minmax(0,1fr)] items-center border-y border-line-soft">
          <StatusIcon status={current.status} />
          <p role="status" aria-label="Sync status" className="pt-nudge text-17 font-normal">
            {statusText(current)}
          </p>
        </div>
        {shown && (
          <p role="alert" className={ALERT}>
            {shown}
          </p>
        )}
        <div className={STACK}>
          <button className={BUTTON_SECONDARY} onClick={stopHere}>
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
            <p className={LEAD}>Stretch mode is on, so syncing waits until you turn it off.</p>
            <div className={STACK}>
              <button className={BUTTON} onClick={() => setStretch(false)}>
                Turn off stretch mode
              </button>
            </div>
          </motion.div>
        )}
        {idle && !stretch && (
          <motion.div key="idle" {...appear}>
            <Steps steps={["Both join the same hotspot or Wi-Fi", "One phone taps Start and shows a code. The other taps Join and scans it"]} />
            <div className={STACK}>
              <button className={BUTTON} onClick={start}>
                Start
              </button>
            </div>
            <div className="button-pair">
              <button className={BUTTON_SECONDARY} onClick={() => (setError(undefined), setPhase({ kind: "joining", scanning: true }))}>
                Join
              </button>
              <button className={BUTTON_SECONDARY} onClick={() => setPhase({ kind: "help" })}>
                It doesn’t work
              </button>
            </div>
          </motion.div>
        )}

        {/* Design 30: what to check before trying again. */}
        {phase.kind === "help" && (
          <motion.div key="help" {...appear}>
            <p className="mb-[18px] text-16 leading-[1.4]">Nothing is lost. Your changes stay on this {deviceWord()}.</p>
            <h2 className="sync-heading">Check these, then try again</h2>
            <Steps
              steps={["Both on the same hotspot or Wi-Fi", `${APP_NAME} is open on both screens`, `If your ${deviceWord()} asks to find nearby devices, choose Allow`, "Stand close, within a few metres"]}
            />
            <p className={HINT}>Some public Wi-Fi blocks phones from seeing each other. A phone’s own hotspot usually works.</p>
            <div className={STACK}>
              <button className={BUTTON} onClick={() => (setError(undefined), setPhase({ kind: "idle" }))}>
                Try again
              </button>
              <a className={BUTTON_SECONDARY} href={hrefFor("file")}>
                Send a trip file instead
              </a>
            </div>
            <p className={HINT}>Works by cable, AirDrop, Quick Share or any messenger.</p>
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
              <button className={`${BUTTON} mt-3`} onClick={() => setPhase({ ...phase, scanning: true })}>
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
              <button className={`${BUTTON} mt-3`} onClick={() => setPhase({ kind: "joining", scanning: true })}>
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

      <div className="mt-6 grid min-h-16 grid-cols-[38px_minmax(0,1fr)] items-center border-y border-line-soft">
        <StatusIcon status={current?.status} />
        <p role="status" aria-label="Sync status" className="pt-nudge text-17 font-normal">
          {statusText(current)}
        </p>
      </div>
      <AnimatePresence>
        {shown && (
          <motion.p role="alert" className={ALERT} {...appear}>
            {shown}
          </motion.p>
        )}
      </AnimatePresence>

      {!idle && phase.kind !== "working" && phase.kind !== "help" && (
        <button className={TEXT_BUTTON_WIDE} onClick={() => setPhase({ kind: "idle" })}>
          Start over
        </button>
      )}
      {phase.kind !== "help" && (
        <a className={TEXT_BUTTON_LINK} href={hrefFor("file")}>
          Send a trip file instead
        </a>
      )}

      <p className={GROUP_LABEL_LATER}>
        For the sync test
      </p>
      <label className="toggle-row">
        <span>
          <span className={ROW_NAME}>Camera on while finding addresses</span>
          <span className={ROW_SUB}>Some phones find more addresses this way</span>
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
      <p className="mb-[18px] text-16 leading-[1.4]">Keep both phones close, with {APP_NAME} open.</p>
      <div className="syncing-count flex items-baseline justify-between gap-3 border-y border-line-soft py-5 text-17" role="status">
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
                  <span className={ROW_NAME}>{a.text}</span>
                  <span className={ROW_SUB}>
                    {a.who}, {arrivedWhen(a.time)}
                    {!oneTrip && a.trip ? `, ${a.trip}` : ""}
                  </span>
                </span>
                <span className="grid size-[26px] flex-none place-items-center rounded bg-action text-on-action" aria-label="Arrived">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className={HINT}>{From}’s changes show here as they arrive. If both phones already had the same, nothing comes.</p>
      )}
      {arrivals.fresh.map((id) => {
        const name = arrivals.recent.find((a) => a.tripId === id)?.trip
        return (
          <a key={id} className="check-link mt-4" href={gettingHref(id)}>
            <span className={ROW_NAME}>{name ? `${name} is new to this ${deviceWord()}` : `A trip new to this ${deviceWord()} is arriving`}</span>
            <span className={ROW_SUB}>See it arrive, step by step</span>
          </a>
        )
      })}
      {arrivals.count > 0 && <p className={HINT}>What has arrived is on this {deviceWord()} now. Stop here saves it before closing.</p>}
    </div>
  )
}

/** When a change was made, by the clock of the phone that made it. */
function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className={`${NUMBERED} sync-steps`} aria-label="Steps">
      {steps.map((step, i) => (
        <li key={step}>
          <span className={NUMBER} aria-hidden="true">
            {i + 1}
          </span>
          <span className={NUMBERED_TITLE}>{step}</span>
        </li>
      ))}
    </ol>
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
  // The code and its button stay together (break-inside-avoid). On a wide
  // screen Sync flows into two columns, and WebKit split an opening fallback
  // between them: the button went to the top of the other column, and each
  // new layout moved it back and forth, so a tap could land on the empty box.
  return (
    <details className="mt-2 break-inside-avoid" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-touch cursor-pointer items-center pt-nudge font-normal text-muted">{summary}</summary>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div {...expand} className="overflow-hidden">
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
      <label className={`${FIELD} mt-1`}>
        <span className={FIELD_LABEL}>{label}</span>
        <textarea className={TEXTAREA} rows={3} readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="mt-2 flex items-center gap-3 text-15">
        <button
          className={OUTLINE_BUTTON}
          onClick={() =>
            void navigator.clipboard.writeText(code).then(
              () => setCopied("Copied"),
              () => setCopied("Couldn't copy. Select the code and copy it by hand."),
            )
          }
        >
          Copy
        </button>
        <span className="text-muted" role="status">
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
      <label className={`${FIELD} mt-1`}>
        <span className={FIELD_LABEL}>{props.label}</span>
        <textarea className={TEXTAREA} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button className={`${OUTLINE_BUTTON} mt-2`} onClick={() => props.onCode(text)}>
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
