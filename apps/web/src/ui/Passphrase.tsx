import { useState } from "react"
import { BUTTON, FIELD, FIELD_LABEL, INPUT, STACK } from "./classes.js"

// Passphrase fields for locked recovery files and the online copy (D40).
// Hidden as typed, with a choice to show it, in the monospace font codes use,
// so I and l can be told apart.

/** A new passphrase, typed twice: a typo would lock the person out for good. */
export function NewPassphrase({
  first,
  again,
  onFirst,
  onAgain,
  disabled,
}: {
  first: string
  again: string
  onFirst: (v: string) => void
  onAgain: (v: string) => void
  disabled?: boolean
}) {
  const [shown, setShown] = useState(false)
  const kind = shown ? "text" : "password"
  return (
    <div className="passphrase">
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Passphrase</span>
        <input className={`${INPUT}${shown ? " typed-code" : ""}`} type={kind} autoComplete="new-password" autoCapitalize="none" spellCheck={false} value={first} disabled={disabled} onChange={(e) => onFirst(e.target.value)} />
      </label>
      <label className={`${FIELD} spaced-top`}>
        <span className={FIELD_LABEL}>Type it again</span>
        <input className={`${INPUT}${shown ? " typed-code" : ""}`} type={kind} autoComplete="new-password" autoCapitalize="none" spellCheck={false} value={again} disabled={disabled} onChange={(e) => onAgain(e.target.value)} />
      </label>
      <label className="passphrase-show">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
        <span>Show what I type</span>
      </label>
    </div>
  )
}

/** Asks for the passphrase of a locked file. */
export function AskPassphrase({ busy, onOpen, cta = "Open" }: { busy?: boolean; onOpen: (passphrase: string) => void; cta?: string }) {
  const [value, setValue] = useState("")
  const [shown, setShown] = useState(false)
  return (
    <form
      className="passphrase"
      onSubmit={(e) => {
        e.preventDefault()
        if (value) onOpen(value)
      }}
    >
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Passphrase</span>
        <input
          className={`${INPUT}${shown ? " typed-code" : ""}`}
          type={shown ? "text" : "password"}
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
          // Asked for right after the file is picked: put the cursor here.
          autoFocus
          value={value}
          disabled={busy}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <label className="passphrase-show">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
        <span>Show what I type</span>
      </label>
      <div className={STACK}>
        <button className={BUTTON} disabled={busy || !value}>
          {busy ? "Opening…" : cta}
        </button>
      </div>
    </form>
  )
}
