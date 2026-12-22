import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear } from "./motion.js"
import { setDisplayName, type Device } from "./sync/device.js"

// Your name, no password. It shows to the people you sync with.

export function NameField({ device }: { device: Device }) {
  const [saved, setSaved] = useState(device.identity.displayName)
  const [draft, setDraft] = useState(saved)
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle")

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = draft.trim()
    if (!name || name === saved) return
    setStatus("saving")
    try {
      await setDisplayName(name)
      setSaved(name)
      setStatus("saved")
    } catch {
      setStatus("failed")
    }
  }

  return (
    <section aria-label="This phone" className="section">
      <h2 className="title">This phone</h2>
      <form className="inline-form" style={{ marginTop: 12 }} onSubmit={save}>
        <label className="field">
          Your name
          <input
            className="input"
            value={draft}
            autoComplete="nickname"
            onChange={(e) => {
              setDraft(e.target.value)
              if (status !== "saving") setStatus("idle")
            }}
          />
        </label>
        <button type="submit" className="small-button" style={{ minHeight: 48 }}>
          Save name
        </button>
      </form>
      <p role="status" aria-label="Name status" className="saving">
        {status === "saving" ? "Saving…" : status === "saved" ? "Saved on this phone" : ""}
      </p>
      <AnimatePresence>
        {status === "failed" && (
          <motion.p role="alert" className="alert" {...appear}>
            Not saved. Try again.
          </motion.p>
        )}
      </AnimatePresence>
      <p className="meta">
        Others see this name when you sync. This device: <code aria-label="Device ID">{device.identity.deviceId.slice(0, 8)}</code>
      </p>
    </section>
  )
}
