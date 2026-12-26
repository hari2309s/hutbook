import { APP_NAME } from "@hutbook/core"
import { BUTTON, BUTTON_ROW, BUTTON_SECONDARY, ERROR_TEXT, META, NOTICE, SUBTITLE_FIRST } from "../ui/classes.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useReducer, useState } from "react"
import { appear } from "../motion.js"
import { isInstalled, storageUsedMb, worksOffline } from "../platform/environment.js"
import { useAttempts, type Attempt } from "../sync/attempts.js"
import { useSharedList, type Device } from "../sync/device.js"
import { usePeerStatus } from "../sync/peerStatus.js"
import {
  STEP_WORDS,
  buildReport,
  formatCounts,
  redact,
  sameVersion,
  type AttemptSummary,
  type ReportInput,
} from "./report.js"

// For the phone test: what happened on each connection attempt, in plain
// words, and a report to copy. Numbers update when something happens or when
// "Update numbers" is tapped; nothing runs on a timer.

const STATUS_WORDS: Record<Attempt["status"], string> = {
  pairing: "Waiting for the other phone",
  linked: "Direct link open, checking the other phone",
  connected: "Connected and syncing",
  closed: "Connection closed",
  failed: "Could not connect",
}

function summarize(a: Attempt, number: number): AttemptSummary {
  const { link } = a
  return {
    number,
    role: a.role,
    cameraFirst: a.cameraFirst,
    steps: link.log.map((e) => ({ step: e.step, afterMs: e.at - link.startedAt, ...(e.detail && { detail: e.detail }) })),
    ...(link.localCandidates && { local: link.localCandidates }),
    ...(link.remoteCandidates && { remote: link.remoteCandidates }),
    ...(link.timeToOpenMs !== undefined && { linkMs: link.timeToOpenMs }),
    ...(a.connectedAt !== undefined && { syncMs: a.connectedAt - link.startedAt }),
    bytesSent: a.adapter?.counters.bytesSent ?? 0,
    bytesReceived: a.adapter?.counters.bytesReceived ?? 0,
    status: STATUS_WORDS[a.status],
    ...(a.error && { error: a.error }),
  }
}

export function TestPage({ device }: { device: Device }) {
  const attempts = useAttempts()
  const peers = usePeerStatus()
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  const [usedMb, setUsedMb] = useState<number>()
  const [copied, setCopied] = useState<string>()
  // Follows the list, so its version stays current.
  const list = useSharedList(device)

  useEffect(() => {
    void storageUsedMb().then(setUsedMb)
  }, [device])

  const now = Date.now()
  const input: ReportInput = {
    createdAt: new Date(now),
    appName: APP_NAME,
    build: __APP_BUILD__,
    deviceId: device.identity.deviceId,
    name: device.identity.displayName,
    ...(device.slot && { slot: device.slot }),
    browser: navigator.userAgent,
    installed: isInstalled(),
    online: navigator.onLine,
    serviceWorker: worksOffline(),
    persistence: device.persistence,
    ...(usedMb !== undefined && { storageUsedMb: usedMb }),
    listVersion: list.version,
    itemCount: list.items.length,
    peers: Object.values(peers).map((p) => ({
      name: p.name,
      listVersion: p.listVersion,
      build: p.build,
      secondsAgo: Math.round((now - p.receivedAt) / 1000),
    })),
    attempts: attempts.map((a, i) => summarize(a, i + 1)),
  }
  const report = buildReport(input)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report)
      setCopied("Report copied. Paste it into a message or the results table.")
    } catch {
      setCopied("Couldn't copy. Select the report below and copy it by hand.")
    }
  }

  return (
    <section aria-label="Test page">
      <p className={SUBTITLE_FIRST}>
        What happened on each try, in plain words. Nothing here leaves this phone unless you copy it.
      </p>
      <div className={BUTTON_ROW}>
        <button className={BUTTON} onClick={() => void copy()}>
          Copy report
        </button>
        <button className={BUTTON_SECONDARY} onClick={refresh}>
          Update numbers
        </button>
      </div>
      <AnimatePresence mode="wait">
        {copied && (
          <motion.p key={copied} role="status" className={NOTICE} {...appear}>
            {copied}
          </motion.p>
        )}
      </AnimatePresence>

      <h3 className="heading">
        Both phones
      </h3>
      <p aria-label="Same version" className="status">
        {sameVersion(input)}
      </p>
      <p className={META}>
        This phone: list {input.listVersion}, {input.itemCount} items, app build {input.build}
      </p>

      <h3 className="heading">
        Connection attempts
      </h3>
      {input.attempts.length === 0 && <p className="text-muted">None yet. Use Start or Join on the list page.</p>}
      <AnimatePresence initial={false}>
        {[...input.attempts].reverse().map((a) => (
          <motion.article key={a.number} aria-label={`Attempt ${a.number}`} className="mt-3 rounded border border-line px-3.5 py-3" layout="position" {...appear}>
            <h4 className="mx-0 mt-0 mb-2 text-17">
              #{a.number} {a.role === "start" ? "Started here" : "Joined"}: {a.status}
            </h4>
            <ol className="m-0 pl-5">
              {a.steps.map((s, i) => (
                <li key={i}>
                  {STEP_WORDS[s.step]} <span className="step-time text-14 text-muted">+{(s.afterMs / 1000).toFixed(2)} s</span>
                </li>
              ))}
            </ol>
            <dl className="mx-0 mt-3 mb-0 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-1 text-15">
              <dt className="text-muted">Camera on while finding addresses</dt>
              <dd className="m-0">{a.cameraFirst ? "Yes" : "No"}</dd>
              <dt className="text-muted">Addresses found here</dt>
              <dd className="m-0" aria-label="Addresses found here">{formatCounts(a.local)}</dd>
              <dt className="text-muted">Addresses from the other phone</dt>
              <dd className="m-0">{formatCounts(a.remote)}</dd>
              <dt className="text-muted">Time to connect</dt>
              <dd className="m-0">
                {a.linkMs !== undefined ? `${(a.linkMs / 1000).toFixed(1)} s to a direct link` : "Not linked"}
                {a.syncMs !== undefined ? `, ${(a.syncMs / 1000).toFixed(1)} s until syncing` : ""}
              </dd>
              <dt className="text-muted">Bytes</dt>
              <dd className="m-0">
                {a.bytesSent} sent, {a.bytesReceived} received
              </dd>
              {a.error && (
                <>
                  <dt className="text-muted">Last error</dt>
                  <dd role="alert" className={`${ERROR_TEXT} m-0`}>
                    {redact(a.error)}
                  </dd>
                </>
              )}
            </dl>
          </motion.article>
        ))}
      </AnimatePresence>

      <h3 className="heading">
        Report
      </h3>
      <pre aria-label="Report" className="mx-0 mt-3 mb-0 rounded border border-line bg-light p-3 font-mono text-14 whitespace-pre-wrap wrap-anywhere select-all">
        {report}
      </pre>
    </section>
  )
}
