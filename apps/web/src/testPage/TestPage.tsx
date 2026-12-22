import { APP_NAME, versionLabel, visibleItems } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useReducer, useState } from "react"
import { appear } from "../motion.js"
import { isInstalled, storageUsedMb, worksOffline } from "../platform/environment.js"
import { useAttempts, type Attempt } from "../sync/attempts.js"
import type { Device } from "../sync/device.js"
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

  // Re-read when the list changes, so its version stays current.
  useEffect(() => {
    device.list.on("change", refresh)
    void storageUsedMb().then(setUsedMb)
    return () => {
      device.list.off("change", refresh)
    }
  }, [device])

  const doc = device.list.doc()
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
    listVersion: versionLabel(device.list.heads()),
    itemCount: visibleItems(doc).length,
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
      <p className="subtitle" style={{ marginTop: 0 }}>
        What happened on each try, in plain words. Nothing here leaves this phone unless you copy it.
      </p>
      <div className="button-row">
        <button className="button" onClick={() => void copy()}>
          Copy report
        </button>
        <button className="button secondary" onClick={refresh}>
          Update numbers
        </button>
      </div>
      <AnimatePresence mode="wait">
        {copied && (
          <motion.p key={copied} role="status" className="notice" {...appear}>
            {copied}
          </motion.p>
        )}
      </AnimatePresence>

      <h3 className="heading" style={{ marginTop: 28 }}>
        Both phones
      </h3>
      <p aria-label="Same version" className="status">
        {sameVersion(input)}
      </p>
      <p className="meta">
        This phone: list {input.listVersion}, {input.itemCount} items, app build {input.build}
      </p>

      <h3 className="heading" style={{ marginTop: 28 }}>
        Connection attempts
      </h3>
      {input.attempts.length === 0 && <p className="muted">None yet. Use Start or Join on the list page.</p>}
      <AnimatePresence initial={false}>
        {[...input.attempts].reverse().map((a) => (
          <motion.article key={a.number} aria-label={`Attempt ${a.number}`} className="attempt" layout="position" {...appear}>
            <h4>
              #{a.number} {a.role === "start" ? "Started here" : "Joined"}: {a.status}
            </h4>
            <ol>
              {a.steps.map((s, i) => (
                <li key={i}>
                  {STEP_WORDS[s.step]} <small className="muted">+{(s.afterMs / 1000).toFixed(2)} s</small>
                </li>
              ))}
            </ol>
            <dl>
              <dt>Camera on while finding addresses</dt>
              <dd>{a.cameraFirst ? "Yes" : "No"}</dd>
              <dt>Addresses found here</dt>
              <dd aria-label="Addresses found here">{formatCounts(a.local)}</dd>
              <dt>Addresses from the other phone</dt>
              <dd>{formatCounts(a.remote)}</dd>
              <dt>Time to connect</dt>
              <dd>
                {a.linkMs !== undefined ? `${(a.linkMs / 1000).toFixed(1)} s to a direct link` : "Not linked"}
                {a.syncMs !== undefined ? `, ${(a.syncMs / 1000).toFixed(1)} s until syncing` : ""}
              </dd>
              <dt>Bytes</dt>
              <dd>
                {a.bytesSent} sent, {a.bytesReceived} received
              </dd>
              {a.error && (
                <>
                  <dt>Last error</dt>
                  <dd role="alert" style={{ color: "var(--red)", fontWeight: 700 }}>
                    {redact(a.error)}
                  </dd>
                </>
              )}
            </dl>
          </motion.article>
        ))}
      </AnimatePresence>

      <h3 className="heading" style={{ marginTop: 28 }}>
        Report
      </h3>
      <pre aria-label="Report" className="report">
        {report}
      </pre>
    </section>
  )
}
