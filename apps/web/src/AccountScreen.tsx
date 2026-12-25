import { APP_NAME } from "@hutbook/core"
import { words } from "./errorWords.js"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useId, useRef, useState } from "react"
import { appear, quick } from "./motion.js"
import { goTo, hrefFor, navigate } from "./nav.js"
import {
  backupInfo,
  downloadBackup,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOut,
  signUpWithEmail,
  uploadBackup,
  useAccount,
  type BackupInfo,
} from "./platform/account.js"
import { useNetwork } from "./platform/network.js"
import { isDemo } from "./platform/slot.js"
import { finishSetup, useSetup } from "./platform/setup.js"
import { OR_LINE } from "./ui/classes.js"
import type { Device } from "./sync/device.js"
import { makeRecoveryFile, needsPassphrase, restoreFromFile } from "./sync/recovery.js"
import { passphraseProblem } from "./sync/passphraseRules.js"
import { AskPassphrase, NewPassphrase } from "./ui/Passphrase.js"
import { deviceWord } from "./deviceWord.js"
import { clockTime, savedWhen } from "./trips/format.js"

// The optional account (D21): sign up or log in with Google or an email,
// then keep a copy of your trips online. Nothing here is needed to plan.

export type AccountMode = "signup" | "login"

/** Where this screen was opened for: a first-run sign-up, or from Settings. */
export function AccountScreen({ device, mode: startMode = "signup" }: { device: Device; mode?: AccountMode }) {
  const account = useAccount()
  if (account.state === "off") return <p className="lead">{isDemo() ? "The demo has no account: its trips are made up. Leave the demo to plan your own." : "Accounts aren’t available in this version."}</p>
  if (account.state === "opening") return <p className="lead" role="status">Checking your account…</p>
  if (account.state === "signed-in") return <SignedIn device={device} email={account.user.email} via={account.user.via} />
  return <SignInForm startMode={startMode} />
}

function SignInForm({ startMode }: { startMode: AccountMode }) {
  const net = useNetwork()
  const setup = useSetup()
  const [mode, setMode] = useState<AccountMode>(startMode)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [message, setMessage] = useState<string>()
  // Which field the error is about, so a screen reader reads it with that
  // field, and focus can go there.
  const [errorFor, setErrorFor] = useState<"email" | "password">()
  const errorId = useId()
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const offline = net.state === "offline"
  const wrong = (field: "email" | "password", text: string) => {
    setErrorFor(field)
    setError(text)
    const ref = field === "email" ? emailRef : passwordRef
    ref.current?.focus()
  }
  const tie = (field: "email" | "password") =>
    error && errorFor === field ? ({ "aria-invalid": true, "aria-describedby": errorId } as const) : {}

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(undefined)
    setErrorFor(undefined)
    setMessage(undefined)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return wrong("email", "Check the email address.")
    if (password.length < 8) return wrong("password", "The password needs at least 8 characters.")
    setBusy(true)
    try {
      if (mode === "signup") {
        const r = await signUpWithEmail(email.trim(), password, hrefFor("account"))
        // Not signed up until the address is confirmed (rule 2).
        if (r === "confirm") setMessage(`We sent a link to ${email.trim()}. Open it on this ${deviceWord()} to finish signing up.`)
      } else {
        await signInWithEmail(email.trim(), password)
      }
    } catch (err) {
      setError(words(err))
    } finally {
      setBusy(false)
    }
  }

  const google = async () => {
    setError(undefined)
    setErrorFor(undefined)
    setBusy(true)
    try {
      await signInWithGoogle(hrefFor("account"))
    } catch (err) {
      setBusy(false)
      setError(words(err))
    }
  }

  const reset = async () => {
    setError(undefined)
    setErrorFor(undefined)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return wrong("email", "Type your email above first.")
    try {
      await sendPasswordReset(email.trim())
      setMessage(`If there’s an account for ${email.trim()}, a link to set a new password is on its way.`)
    } catch (err) {
      setError(words(err))
    }
  }

  return (
    <motion.section aria-label={mode === "signup" ? "Sign up" : "Log in"} {...appear}>
      <h2 className="title large">{mode === "signup" ? "Keep a copy online" : "Log in"}</h2>
      <p className="lead">
        Optional. {APP_NAME} works without an account. With one, a copy of your trips is kept online, so a new phone can get them back.
      </p>

      <div className="segmented" role="group" aria-label="Sign up or log in">
        {(["signup", "login"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
            {mode === m && <motion.span className="segment-fill" layoutId="account-mode" transition={quick} />}
            <span className="segment-label">{m === "signup" ? "Sign up" : "Log in"}</span>
          </button>
        ))}
      </div>

      <button type="button" className="button secondary mt-4" disabled={busy || offline} onClick={() => void google()}>
        Continue with Google
      </button>
      <p className={OR_LINE}>
        <span>or with your email</span>
      </p>

      <form onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Email</span>
          <input ref={emailRef} className="input" type="email" autoComplete="email" inputMode="email" value={email} {...tie("email")} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field spaced-top">
          <span className="field-label">Password</span>
          <input
            ref={passwordRef}
            className="input"
            type="password"
            {...tie("password")}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {mode === "signup" && <span className="hint field-hint">At least 8 characters.</span>}
        </label>
        <div className="stack">
          <button className="button" disabled={busy || offline}>
            {busy ? "Please wait…" : mode === "signup" ? "Sign up" : "Log in"}
          </button>
        </div>
      </form>
      {mode === "login" && (
        <button type="button" className="text-button wide underline" disabled={offline} onClick={() => void reset()}>
          I forgot my password
        </button>
      )}

      <AnimatePresence>
        {offline && (
          <motion.p key="offline" className="hint" role="status" {...appear}>
            Signing in needs internet. Everything else works without it.
          </motion.p>
        )}
        {message && (
          <motion.p key="message" className="notice" role="status" {...appear}>
            {message}
          </motion.p>
        )}
        {error && (
          <motion.p key="error" className="alert" role="alert" id={errorId} {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <p className="hint">
        The copy is kept on {APP_NAME}’s server, for your account only. It’s locked with a passphrase on your {deviceWord()} first, so neither we nor anyone who gets into your account can open it.
      </p>
      {!setup.done && (
        <button type="button" className="text-button wide underline" onClick={() => goTo("name")}>
          Not now, just start
        </button>
      )}
    </motion.section>
  )
}

function SignedIn({ device, email, via }: { device: Device; email?: string; via: "google" | "email" }) {
  const net = useNetwork()
  const setup = useSetup()
  const [info, setInfo] = useState<BackupInfo | undefined>()
  const [busy, setBusy] = useState<"backup" | "restore" | undefined>()
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<string>()
  // The online copy is locked on this phone before it's sent (D40): the
  // passphrase is asked for each time, and never stored.
  const [asking, setAsking] = useState<"backup" | "restore">()
  const [first, setFirst] = useState("")
  const [again, setAgain] = useState("")
  const [lockedCopy, setLockedCopy] = useState<Blob>()
  const offline = net.state === "offline"

  useEffect(() => {
    if (offline) return
    let gone = false
    backupInfo().then(
      (i) => !gone && setInfo(i),
      (e) => !gone && setError(words(e)),
    )
    return () => {
      gone = true
    }
  }, [offline])

  const backUp = async () => {
    setError(undefined)
    setDone(undefined)
    if (asking !== "backup") return setAsking("backup")
    const problem = passphraseProblem(first, again)
    if (problem) return setError(problem)
    setBusy("backup")
    try {
      await uploadBackup(await makeRecoveryFile(device, first))
      // Said only once the server has it (rule 2).
      setDone(`Copy saved online at ${clockTime(new Date())}, locked with your passphrase.`)
      setAsking(undefined)
      setFirst("")
      setAgain("")
    } catch (e) {
      setError(`Not saved online: ${words(e)}`)
      return setBusy(undefined)
    }
    // The copy is saved. Reading its details back is a separate step: if
    // that fails, the copy is still there, so don't say it wasn't saved.
    try {
      setInfo(await backupInfo())
    } catch {
      // The line above still says when it was saved.
    } finally {
      setBusy(undefined)
    }
  }

  const bringBack = async (passphrase?: string) => {
    setError(undefined)
    setBusy("restore")
    try {
      const copy = lockedCopy ?? (await downloadBackup())
      // Copies saved before 25 December 2026 aren't locked, and open as they are.
      if (!passphrase && (await needsPassphrase(copy))) {
        setLockedCopy(copy)
        setAsking("restore")
        return setBusy(undefined)
      }
      await restoreFromFile(device, copy, passphrase)
      await finishSetup()
      // Reopen as the phone that saved the copy, as a recovery file does.
      navigate("/")
      location.reload()
    } catch (e) {
      setBusy(undefined)
      setError(`Not brought back: ${words(e)}`)
    }
  }

  return (
    <motion.section aria-label="Account" {...appear}>
      <h2 className="title large">Your account</h2>
      <p className="lead">
        Signed in as <strong>{email ?? "you"}</strong>
        {via === "google" ? ", with Google" : ""}.
      </p>

      <p className="group-label spaced-top">Online copy</p>
      <p className="text-17 font-normal" role="status">
        {offline
          ? "Can’t check without internet."
          : info === undefined
            ? "Checking…"
            : info === null
              ? "No copy online yet."
              : `Saved ${savedWhen(info.savedAt)}${info.size ? `, ${size(info.size)}` : ""}.`}
      </p>
      <p className="hint">It isn’t updated on its own. Back up again after changes.</p>

      <AnimatePresence initial={false}>
        {asking === "backup" && (
          <motion.div key="new-passphrase" {...appear}>
            <p className="lead spaced-top">The copy is locked with a passphrase on this {deviceWord()} before it’s sent.</p>
            <NewPassphrase first={first} again={again} onFirst={setFirst} onAgain={setAgain} disabled={!!busy} />
            <p className="hint">If you forget it, nobody can open the copy, including us. Write it down somewhere safe.</p>
          </motion.div>
        )}
        {asking === "restore" && (
          <motion.div key="ask-passphrase" {...appear}>
            <p className="lead spaced-top">The copy is locked. Type the passphrase you chose when you backed up.</p>
            <AskPassphrase busy={busy === "restore"} cta={`Bring my trips back to this ${deviceWord()}`} onOpen={(p) => void bringBack(p)} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="stack">
        {asking === "restore" ? null : !setup.done && info ? (
          <button className="button" disabled={!!busy || offline} onClick={() => void bringBack()}>
            {busy === "restore" ? "Bringing your trips back…" : `Bring my trips back to this ${deviceWord()}`}
          </button>
        ) : (
          <button className="button" disabled={!!busy || offline} onClick={() => void backUp()}>
            {busy === "backup" ? "Locking and saving…" : asking === "backup" ? "Lock and save online" : "Back up now"}
          </button>
        )}
        {!setup.done && (
          <button
            className="button secondary"
            disabled={!!busy}
            onClick={async () => {
              await finishSetup()
              goTo("name")
            }}
          >
            {info ? `Start fresh on this ${deviceWord()}` : "Continue"}
          </button>
        )}
      </div>
      {setup.done && info && (
        <p className="hint">Bringing a copy back replaces the trips on this {deviceWord()}. Use a recovery file or a new phone for that.</p>
      )}

      <AnimatePresence>
        {done && (
          <motion.p key="done" className="notice" role="status" {...appear}>
            {done}
          </motion.p>
        )}
        {error && (
          <motion.p key="error" className="alert" role="alert" {...appear}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <button type="button" className="text-button wide underline" onClick={() => void signOut()}>
        Sign out on this {deviceWord()}
      </button>
      <p className="hint">Signing out keeps your trips on this {deviceWord()} and the copy online.</p>
    </motion.section>
  )
}

function size(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`
}
