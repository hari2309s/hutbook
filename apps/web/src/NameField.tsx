import { useState } from "react"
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
    <form onSubmit={save}>
      <label>
        Your name <input value={draft} onChange={(e) => setDraft(e.target.value)} />
      </label>{" "}
      <button type="submit">Save name</button>{" "}
      <span role="status" aria-label="Name status">
        {status === "saving" ? "Saving…" : status === "saved" ? "Saved on this phone" : ""}
      </span>
      {status === "failed" && <span role="alert"> Not saved. Try again.</span>}
      <br />
      <small>This device: {device.identity.deviceId.slice(0, 8)}</small>
    </form>
  )
}
