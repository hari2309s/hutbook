import { APP_NAME, TripFileError } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useRef, useState } from "react"
import { appear } from "../motion.js"
import { goTo } from "../nav.js"
import { accountsOn } from "../platform/account.js"
import { finishSetup, noteRecoverySaved, useSetup } from "../platform/setup.js"
import { NameField } from "../Settings.js"
import type { Device } from "../sync/device.js"
import { makeRecoveryFile, restoreFromFile } from "../sync/recovery.js"
import { describePlanImport, importPlanFile } from "../sync/planFile.js"
import { sendFile } from "../sync/tripFile.js"

// First run: designs 17-Welcome, 18-Name, 19-Recovery and 20-Restore.
// Invites and a second phone come with small groups (build step 4), and say
// so.

export function Welcome({ device }: { device: Device }) {
  const [added, setAdded] = useState<string>()
  const [error, setError] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  // "I have an invite" (design 17): an invite is a trip file (D30). Open it
  // first, then carry on with your name and recovery as usual.
  const open = async (file: File | undefined) => {
    if (!file) return
    setError(undefined)
    try {
      const r = await importPlanFile(device, file)
      setAdded(`${describePlanImport(r)} Next, tell them what to call you.`)
    } catch (e) {
      setError(e instanceof TripFileError ? `${e.message} Nothing was changed.` : `Not opened: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      if (input.current) input.current.value = ""
    }
  }
  return (
    <motion.section aria-label="Welcome" className="setup" {...appear}>
      {/* Design 17: the icon and the name on a clay band, no top bar. */}
      <div className="welcome-hero">
        <img src="/icons/icon-512.png" alt="" width="248" height="248" />
        <p className="welcome-name">{APP_NAME}</p>
      </div>
      <h2 className="title welcome">Plan trips that still work with no signal</h2>
      <p className="lead">Your trips live on your phone. No account needed.</p>
      {added && (
        <p className="notice" role="status">
          {added}
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="stack">
        <button className="button" onClick={() => goTo("name")}>
          {added ? "Continue" : "Start"}
        </button>
        {!added && (
          <label className="file-pick">
            I have an invite
            {/* No `accept` filter: iPhones grey out file types they don't know. */}
            <input ref={input} type="file" onChange={(e) => void open(e.target.files?.[0])} />
          </label>
        )}
      </div>
      <button className="text-button wide underline" onClick={() => goTo("restore")}>
        I already use it on another phone
      </button>
      {accountsOn && (
        <div className="welcome-account">
          <p className="or-line">
            <span>or keep a copy online</span>
          </p>
          <div className="stack tight">
            <button className="button secondary" onClick={() => goTo("account")}>
              Sign up with Google or email
            </button>
          </div>
          <button className="text-button wide underline" onClick={() => goTo("login")}>
            I have an account. Log in
          </button>
        </div>
      )}
    </motion.section>
  )
}

export function NameStep({ device }: { device: Device }) {
  return (
    <motion.section aria-label="Your name" className="setup" {...appear}>
      <h2 className="title large">What should others call you?</h2>
      <p className="lead">People you plan with see this next to what you add. It stays on this phone until you share a trip.</p>
      <NameField device={device} />
      <div className="stack">
        <button className="button" onClick={() => goTo("recovery")}>
          Continue
        </button>
      </div>
    </motion.section>
  )
}

type Way = "file" | "phone" | "later"

const WAYS: { way: Way; title: string; detail: string; warning: string; cta: string; ready: boolean }[] = [
  {
    way: "file",
    title: "Save a recovery file",
    detail: "Keep it somewhere other than this phone, or print it.",
    warning: "Anyone who has this file can open your trips, so store it like a spare house key.",
    cta: "Save the file",
    ready: true,
  },
  {
    way: "phone",
    title: "Add a second phone",
    detail: "A tablet or old phone that holds the same trips.",
    warning: "Not ready yet in this version. Save a recovery file for now.",
    cta: "Show the code",
    ready: false,
  },
  {
    way: "later",
    title: "Not now",
    detail: "Your trips will remind you until you do.",
    warning: "Until you do this, losing this phone means losing any trip you haven’t shared.",
    cta: "Skip for now",
    ready: true,
  },
]

export function Recovery({ device }: { device: Device }) {
  const setup = useSetup()
  const [way, setWay] = useState<Way>("file")
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const chosen = WAYS.find((w) => w.way === way)!

  const go = async () => {
    setMessage(undefined)
    setError(undefined)
    if (way === "later") {
      await finishSetup()
      return goTo("trips")
    }
    if (way !== "file") return
    try {
      const file = await makeRecoveryFile(device)
      const result = await sendFile(file)
      if (result === "cancelled") return setMessage("Not saved.")
      // We only know the file was handed over, not where it ended up.
      await noteRecoverySaved(new Date().toISOString())
      await finishSetup()
      setMessage(
        result === "shared"
          ? "Recovery file passed on. Check it arrived where you meant it to go."
          : `Saving ${file.name}. Move it somewhere other than this phone.`,
      )
    } catch (e) {
      setError(`No recovery file made: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <motion.section aria-label="If you lose this phone" className="setup" {...appear}>
      <h2 className="title large">If you lose this phone</h2>
      <p className="lead">Nobody can reset this for you, including us. Set up one way back in now. Two is better.</p>
      <div className="rows" role="radiogroup" aria-label="Way back in">
        {WAYS.map((w) => (
          <label key={w.way} className={`row choice tall${w.ready ? "" : " not-ready"}`}>
            <span>
              <span className="row-name">{w.title}</span>
              <span className="row-sub">{w.detail}</span>
            </span>
            <input type="radio" name="way" checked={way === w.way} disabled={!w.ready} onChange={() => setWay(w.way)} />
            <span className="check-box round" aria-hidden="true" />
          </label>
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.p key={way} className={way === "later" ? "warning-text" : "hint"} {...appear}>
          {chosen.warning}
        </motion.p>
      </AnimatePresence>
      <div className="stack">
        <button className="button" disabled={!chosen.ready} onClick={() => void go()}>
          {chosen.cta}
        </button>
        {setup.done && (
          <button className="text-button wide underline" onClick={() => goTo("trips")}>
            Go to your trips
          </button>
        )}
      </div>
      {setup.recoverySavedAt && !message && (
        <p className="hint">Last recovery file: {new Date(setup.recoverySavedAt).toLocaleString()}. Save a new one after adding trips.</p>
      )}
      <AnimatePresence>
        {message && (
          <motion.p role="status" aria-label="Recovery status" className="notice" {...appear}>
            {message}
          </motion.p>
        )}
        {error && (
          <motion.p role="alert" className="alert" {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </motion.section>
  )
}

export function Restore({ device }: { device: Device }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const open = async (file: File | undefined) => {
    if (!file) return
    setError(undefined)
    setBusy(true)
    try {
      await restoreFromFile(device, file)
      // Reopen as the phone that saved the file.
      location.hash = ""
      location.reload()
    } catch (e) {
      setBusy(false)
      setError(e instanceof TripFileError ? `${e.message} Nothing was changed.` : `Not restored: ${String(e)}`)
    } finally {
      if (input.current) input.current.value = ""
    }
  }

  return (
    <motion.section aria-label="Get your trips back" className="setup" {...appear}>
      <h2 className="title large">Get your trips back</h2>
      <p className="lead">Choose what you have.</p>
      <div className="rows">
        <div className="row tall not-ready">
          <span>
            <span className="row-name">My other phone</span>
            <span className="row-sub">Not ready yet in this version. Use a recovery file.</span>
          </span>
        </div>
        <label className="row tall file-row">
          <span>
            <span className="row-name">My recovery file</span>
            <span className="row-sub">{busy ? "Opening…" : "Opens the trips saved with that file."}</span>
          </span>
          <input ref={input} type="file" aria-label="My recovery file" disabled={busy} onChange={(e) => void open(e.target.files?.[0])} />
        </label>
      </div>
      <AnimatePresence>
        {error && (
          <motion.p role="alert" className="alert" {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>
      <h3 className="heading spaced-top">I have neither</h3>
      <p className="hint">We can’t recover your key. But friends still have every trip you shared with them, and they can invite you again.</p>
      <button
        className="text-button wide underline"
        onClick={async () => {
          await finishSetup()
          goTo("name")
        }}
      >
        Start fresh and wait for an invite
      </button>
    </motion.section>
  )
}
