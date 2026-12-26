import { words } from "../errorWords.js"
import { TripFileError } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useRef, useState } from "react"
import { appear } from "../motion.js"
import { goTo, navigate } from "../nav.js"
import { accountsOn } from "../platform/account.js"
import { canLock, LockError, turnOffLock, turnOnLock, useLock } from "../platform/lock.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, FIELD, FIELD_LABEL, FILE_PICK, INPUT, NOTICE, OR_LINE, ROW_NAME, ROW_SUB, STACK, STACK_TIGHT, TEXT_BUTTON_LINK, WARNING_TEXT } from "../ui/classes.js"
import { Switch } from "../ui/Switch.js"
import { finishSetup, noteRecoverySaved, useSetup } from "../platform/setup.js"
import { setDisplayName, type Device } from "../sync/device.js"
import { needsPassphrase, recoveryFile, restoreFromFile } from "../sync/recovery.js"
import { passphraseProblem } from "../sync/passphraseRules.js"
import { AskPassphrase, NewPassphrase } from "../ui/Passphrase.js"
import { describePlanImport, importPlanFile } from "../sync/planFile.js"
import { sendFile } from "../sync/tripFile.js"
import { deviceWord } from "../deviceWord.js"

// First run: designs 01 to 05 (D31). A second phone isn't ready yet, and
// says so.

/** The buttons at the end of a setup screen, at the bottom of the page. */
const END = "grid gap-3 mt-auto pt-6"

/** A heading between the paragraphs of a setup screen. Its class name stays for the paragraph after it. */
const HEADING = "setup-heading mb-0 text-20 font-normal leading-page"

export function Welcome({ device }: { device: Device }) {
  const [added, setAdded] = useState<string>()
  const [error, setError] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  // "I have an invite" (design 01): an invite is a trip file (D30). Open it
  // first, then carry on with your name and recovery as usual.
  const open = async (file: File | undefined) => {
    if (!file) return
    setError(undefined)
    try {
      const r = await importPlanFile(device, file)
      setAdded(`${describePlanImport(r)} Next, tell them what to call you.`)
    } catch (e) {
      setError(e instanceof TripFileError ? `${e.message} Nothing was changed.` : `Not opened: ${words(e)}`)
    } finally {
      if (input.current) input.current.value = ""
    }
  }
  return (
    <motion.section aria-label="Welcome" className="setup welcome" {...appear}>
      {/* Design 01: the planner from the icon, on the fade. */}
      <img className="block mx-auto -mt-0.5" src="/icons/planner-512.png" alt="" width="230" height="230" />
      <h1 className="headline">
        <span className="block">Plan trips that</span> <span className="block">still work</span> <span className="block serif">with no signal</span>
      </h1>
      <dl className="mt-5 mb-0 border-b border-line-soft">
        {FACTS.map(([name, text]) => (
          <div key={name} className="grid grid-cols-[110px_1fr] items-baseline min-h-touch pt-3 border-t border-line-soft leading-[1.35]">
            <dt className="text-17">{name}</dt>
            <dd className="m-0 text-right text-muted text-15">{text}</dd>
          </div>
        ))}
      </dl>
      {added && (
        <p className={NOTICE} role="status">
          {added}
        </p>
      )}
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
      <div className={END}>
        <button className={BUTTON} onClick={() => goTo("name")}>
          {added ? "Continue" : "Start"}
        </button>
        {!added && (
          <div className="button-pair">
            <label className={FILE_PICK}>
              I have an invite
              {/* No `accept` filter: iPhones grey out file types they don't know. */}
              <input ref={input} type="file" onChange={(e) => void open(e.target.files?.[0])} />
            </label>
            <button className={BUTTON_SECONDARY} onClick={() => goTo("restore")}>
              I’m on another phone already
            </button>
          </div>
        )}
        {accountsOn && (
          <div className="mt-2">
            <p className={OR_LINE}>
              <span>or keep a copy online</span>
            </p>
            <div className={STACK_TIGHT}>
              <button className={BUTTON_SECONDARY} onClick={() => goTo("account")}>
                Sign up with Google or email
              </button>
            </div>
            <button className={TEXT_BUTTON_LINK} onClick={() => goTo("login")}>
              I have an account. Log in
            </button>
          </div>
        )}
      </div>
    </motion.section>
  )
}

const FACTS: [string, string][] = [
  ["Private", `Your trips live on your ${deviceWord()}`],
  ["Offline", "Works far from any network"],
  ["Together", "Phone to phone, no account"],
]

/** Design 02: the name, saved when you carry on. */
/** Design 02: lock the app with the phone's own face, fingerprint or code. */
export function LockSwitch({ device, name }: { device: Device; name: string }) {
  const lock = useLock(device.slot)
  const [able, setAble] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  useEffect(() => {
    let live = true
    void canLock().then((a) => live && setAble(a))
    return () => {
      live = false
    }
  }, [])
  if (able === undefined) return null
  const flip = async (on: boolean) => {
    setError(undefined)
    if (!on) return turnOffLock(device.slot)
    setBusy(true)
    try {
      await turnOnLock(device.slot, name || device.identity.displayName)
    } catch (e) {
      setError(e instanceof LockError ? e.message : "The lock is still off.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="switch-block lock-block">
        <label className="toggle-row">
          <span>
            <span className={ROW_NAME}>Lock the app</span>
            <span className={ROW_SUB}>{able ? "Ask for your face, fingerprint or phone code" : `This ${deviceWord()} can’t lock web apps`}</span>
          </span>
          <input type="checkbox" role="switch" checked={lock.on} disabled={!able || busy} onChange={(e) => void flip(e.target.checked)} />
          <Switch on={lock.on} />
        </label>
      </div>
      <p className="setup-text quiet">
        {lock.on && !lock.showCard ? "The emergency card is locked too. Change that on the card." : "Emergency info stays reachable without unlocking."}
      </p>
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
    </>
  )
}

export function NameStep({ device }: { device: Device }) {
  // From Settings after setup, the same screen changes the name and goes back.
  const done = useSetup().done
  const [draft, setDraft] = useState(device.identity.displayName)
  const [error, setError] = useState<string>()
  const next = async () => {
    setError(undefined)
    const name = draft.trim()
    try {
      if (name && name !== device.identity.displayName) await setDisplayName(name)
      goTo(done ? "settings" : "recovery")
    } catch {
      setError("Not saved. Try again.")
    }
  }
  return (
    <motion.form
      aria-label="Your name"
      className="setup"
      {...appear}
      onSubmit={(e) => {
        e.preventDefault()
        void next()
      }}
    >
      <label className={FIELD}>
        <span className={FIELD_LABEL}>Your name</span>
        <input className={INPUT} value={draft} autoComplete="nickname" maxLength={60} onChange={(e) => setDraft(e.target.value)} />
      </label>
      <p className="setup-text quiet">This is all others see. You can change it later.</p>
      <h2 className={`${HEADING} mt-7`}>How the app knows it’s you</h2>
      <p className="setup-text">This {deviceWord()} makes a private key and keeps it here. It proves changes are yours, even with no signal. We never see it.</p>
      <LockSwitch device={device} name={draft.trim()} />
      {error && (
        <p className={ALERT} role="alert">
          {error}
        </p>
      )}
      <div className={END}>
        <button className={BUTTON}>{done ? "Save name" : "Continue"}</button>
      </div>
    </motion.form>
  )
}

type Way = "file" | "phone" | "later"

const WAYS: { way: Way; title: string; detail: string; warning: string; cta: string; ready: boolean }[] = [
  {
    way: "file",
    title: "Save a recovery file",
    detail: `Keep it somewhere other than this ${deviceWord()}, or print it.`,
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
    detail: "We’ll remind you before your first offline trip.",
    warning: `Until you do this, losing this ${deviceWord()} means losing any trip you haven’t shared.`,
    cta: "Skip for now",
    ready: true,
  },
]

export function Recovery({ device }: { device: Device }) {
  const setup = useSetup()
  const [way, setWay] = useState<Way>("file")
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  // Locking the file (D40): on unless the person turns it off.
  const [locked, setLocked] = useState(true)
  const [first, setFirst] = useState("")
  const [again, setAgain] = useState("")
  const [busy, setBusy] = useState(false)
  const chosen = WAYS.find((w) => w.way === way)!

  const go = async () => {
    setMessage(undefined)
    setError(undefined)
    if (way === "later") {
      await finishSetup()
      return goTo("trips")
    }
    if (way !== "file") return
    const problem = locked ? passphraseProblem(first, again) : undefined
    if (problem) return setError(problem)
    setBusy(true)
    try {
      const { file, skipped } = await recoveryFile(device, locked ? first : undefined)
      const result = await sendFile(file)
      if (result === "cancelled") return setMessage("Not saved.")
      // We only know the file was handed over, not where it ended up.
      await noteRecoverySaved(new Date().toISOString())
      await finishSetup()
      // Trips in your list that never arrived here can't be in the file: say so.
      const left =
        skipped === 0
          ? ""
          : skipped === 1
            ? ` One trip isn’t on this ${deviceWord()}, so it isn’t in the file.`
            : ` ${skipped} trips aren’t on this ${deviceWord()}, so they aren’t in the file.`
      setMessage(
        (result === "shared"
          ? "Recovery file passed on. Check it arrived where you meant it to go."
          : `Saving ${file.name}. Move it somewhere other than this ${deviceWord()}.`) +
          (locked ? " It opens only with your passphrase." : "") +
          left,
      )
      // Not kept on screen once the file is made.
      setFirst("")
      setAgain("")
    } catch (e) {
      setError(`No recovery file made: ${words(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <motion.section aria-label={`If you lose this ${deviceWord()}`} className="setup" {...appear}>
      <p className="setup-text">Nobody can reset this for you, including us. Set up one way back in now. Two is better.</p>
      <div role="radiogroup" aria-label="Way back in">
        {WAYS.map((w) => (
          // A real radio button inside each card: one tab stop, arrow keys move between them.
          <label key={w.way} className="choice">
            <input type="radio" className="choice-input" name="way-back-in" value={w.way} checked={way === w.way} disabled={!w.ready} onChange={() => setWay(w.way)} />
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
              <circle className="choice-ring" cx="12" cy="12" r="10" />
              <circle className="choice-dot" cx="12" cy="12" r="5.5" />
            </svg>
            <span>
              <span className="choice-name">{w.title}</span>
              <span className="choice-sub">{w.ready ? w.detail : `${w.detail} Not ready yet in this version.`}</span>
            </span>
          </label>
        ))}
      </div>
      {way === "file" && (
        <div className="switch-block">
          <label className="toggle-row">
            <span>
              <span className={ROW_NAME}>Lock it with a passphrase</span>
              <span className={ROW_SUB}>Recommended. A few words only you know.</span>
            </span>
            <input type="checkbox" role="switch" checked={locked} disabled={busy} onChange={(e) => setLocked(e.target.checked)} />
            <Switch on={locked} />
          </label>
        </div>
      )}
      <AnimatePresence initial={false}>
        {way === "file" && locked && (
          <motion.div key="passphrase" {...appear}>
            <NewPassphrase first={first} again={again} onFirst={setFirst} onAgain={setAgain} disabled={busy} />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait">
        <motion.p key={`${way}-${locked}`} className={way === "later" ? WARNING_TEXT : "setup-text"} {...appear}>
          {way === "file" && locked
            ? "Anyone who finds the file also needs the passphrase. If you forget it, nobody can open the file, including us. Write it down somewhere safe, away from the file."
            : chosen.warning}
        </motion.p>
      </AnimatePresence>
      {setup.recoverySavedAt && !message && (
        <p className="setup-text quiet">Last recovery file: {new Date(setup.recoverySavedAt).toLocaleString()}. Save a new one after adding trips.</p>
      )}
      {/* Always here, so a screen reader hears the message arrive. */}
      <div role="status">
        <AnimatePresence>
          {message && (
            <motion.p className={NOTICE} {...appear}>
              {message}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {error && (
          <motion.p role="alert" className={ALERT} {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>
      <div className={END}>
        <button className={BUTTON} disabled={!chosen.ready || busy} onClick={() => void go()}>
          {busy ? "Making the file…" : chosen.cta}
        </button>
        {setup.done && (
          <button className={BUTTON_SECONDARY} onClick={() => goTo("trips")}>
            Go to your trips
          </button>
        )}
      </div>
    </motion.section>
  )
}

export function Restore({ device }: { device: Device }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  // A locked file (D40) waits here while its passphrase is asked for.
  const [lockedFile, setLockedFile] = useState<File>()

  const open = async (file: File | undefined, passphrase?: string) => {
    if (!file) return
    setError(undefined)
    setBusy(true)
    try {
      if (!passphrase && (await needsPassphrase(file))) {
        setLockedFile(file)
        return setBusy(false)
      }
      await restoreFromFile(device, file, passphrase)
      // Reopen as the phone that saved the file.
      navigate("/")
      location.reload()
    } catch (e) {
      setBusy(false)
      setError(e instanceof TripFileError ? `${e.message} Nothing was changed.` : `Not restored: ${words(e)}`)
    } finally {
      if (input.current) input.current.value = ""
    }
  }

  return (
    <motion.section aria-label="Get your trips back" className="setup" {...appear}>
      <p className="setup-text">Choose what you have.</p>
      <div className={STACK}>
        <button type="button" className={BUTTON} disabled>
          My other phone
        </button>
      </div>
      <p className="setup-text quiet">Not ready yet in this version. Use a recovery file.</p>
      <div className={STACK}>
        <label className={FILE_PICK}>
          {busy ? "Opening…" : "My recovery file"}
          <input ref={input} type="file" aria-label="My recovery file" disabled={busy} onChange={(e) => void open(e.target.files?.[0])} />
        </label>
      </div>
      <p className="setup-text quiet">Opens the trips saved with that file.</p>
      <AnimatePresence initial={false}>
        {lockedFile && (
          <motion.div key="passphrase" {...appear}>
            <p className="setup-text">This file is locked. Type the passphrase you chose when you saved it.</p>
            <AskPassphrase busy={busy} cta="Open my trips" onOpen={(p) => void open(lockedFile, p)} />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {error && (
          <motion.p role="alert" className={ALERT} {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>
      {/* A box in the highlight colour, a little wider than the text (design 05). */}
      <div className="setup-box mt-6 -mx-2 mb-0 pt-3.5 px-4 pb-1.5 rounded bg-highlight">
        <h2 className={`${HEADING} mt-0`}>I have neither</h2>
        <p className="setup-text">We can’t recover your key. But friends still have every trip you shared with them, and they can invite you again.</p>
      </div>
      <div className={END}>
        <button
          className={BUTTON_SECONDARY}
          onClick={async () => {
            await finishSetup()
            goTo("name")
          }}
        >
          Start fresh and wait for an invite
        </button>
      </div>
    </motion.section>
  )
}
