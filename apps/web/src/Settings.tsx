import { APP_NAME, TAGLINE } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, quick } from "./motion.js"
import { batteryHref, hrefFor } from "./nav.js"
import { cardEmpty, useCard } from "./platform/card.js"
import { useStretch } from "./platform/stretch.js"
import { accountsOn, useAccount } from "./platform/account.js"
import { isInstalled, worksOffline } from "./platform/environment.js"
import { useSetup } from "./platform/setup.js"
import { setNightColours, setThemeChoice, useNightColours, useThemeChoice, type ThemeChoice } from "./platform/theme.js"
import { Switch } from "./PairPanel.js"
import { setDisplayName, type Device } from "./sync/device.js"

// Layout follows design/22-Settings; the name field follows design/18-Name.
// Your name, no password. It shows to the people you sync with.

/** Light, dark, or as the phone is set (D22). */
function ColourChoice() {
  const choice = useThemeChoice()
  const night = useNightColours()
  const labels: Record<ThemeChoice, string> = { phone: "Automatic", light: "Light", dark: "Dark" }
  return (
    <>
      <p className="group-label later">Colours</p>
      <div className="segmented three" role="group" aria-label="Colours">
        {(["phone", "light", "dark"] as const).map((c) => (
          <button key={c} type="button" aria-pressed={choice === c} onClick={() => setThemeChoice(c)}>
            {choice === c && <motion.span className="segment-fill" layoutId="colour-choice" transition={quick} />}
            <span className="segment-label">{labels[c]}</span>
          </button>
        ))}
      </div>
      <p className="hint">Automatic follows your phone’s setting. Dark uses less power on many phones.</p>
      <label className="toggle-row night-row">
        <span>
          <span className="row-name">Night colours after sunset</span>
          <span className="row-sub">{nightWords(night)}</span>
        </span>
        <input type="checkbox" role="switch" checked={night.on} onChange={(e) => setNightColours(e.target.checked)} />
        <Switch on={night.on} />
      </label>
    </>
  )
}

/** The optional account and its online copy (D21). */
function AccountRow() {
  const account = useAccount()
  return (
    <a className="row link" href={hrefFor("account")}>
      <span className="row-name">Online copy</span>
      <span className="row-value">{account.state === "signed-in" ? (account.user.email ?? "Signed in") : account.state === "opening" ? "Checking…" : "No account"}</span>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 4L12 9L7 14" />
      </svg>
    </a>
  )
}

export function Settings({ device, visible }: { device: Device; visible: boolean }) {
  const stretch = useStretch()
  const setup = useSetup()
  const card = useCard(device.slot)
  return (
    <section aria-label="Settings">
      <NameField device={device} />

      <ColourChoice />

      <p className="group-label later">Maps</p>
      <div className="rows">
        <a className="row link" href={hrefFor("maps")}>
          <span className="row-name">Offline maps</span>
          <span className="row-value">Areas saved on this phone</span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 4L12 9L7 14" />
          </svg>
        </a>
      </div>

      <p className="group-label later">Battery</p>
      <div className="rows">
        <a className="row link" href={batteryHref()}>
          <span className="row-name">Battery plan</span>
          <span className="row-value">{stretch ? "Stretch mode is on" : "How long this phone will last"}</span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 4L12 9L7 14" />
          </svg>
        </a>
      </div>

      <p className="group-label later">Safety</p>
      <div className="rows">
        <a className="row link" href={hrefFor("card")}>
          <span className="row-name">Emergency card</span>
          <span className="row-value">{cardEmpty(card) ? "Not filled in" : "Kept on this phone"}</span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 4L12 9L7 14" />
          </svg>
        </a>
      </div>

      <p className="group-label later">If you lose this phone</p>
      <div className="rows">
        <a className="row link" href={hrefFor("recovery")}>
          <span className="row-name">Recovery file</span>
          <span className="row-value">
            {setup.recoverySavedAt ? `Last saved ${new Date(setup.recoverySavedAt).toLocaleDateString()}` : "Not saved yet"}
          </span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 4L12 9L7 14" />
          </svg>
        </a>
        {accountsOn && <AccountRow />}
      </div>

      <p className="group-label later">
        On this phone
      </p>
      {/* Read again each time the screen shows; nothing is polled. */}
      {visible && <PhoneFacts device={device} />}

      <p className="group-label later">
        For testing
      </p>
      <div className="rows">
        <a className="row link" href={hrefFor("test")}>
          <span className="row-name">Sync test</span>
          <span className="row-value">Steps and a report</span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 4L12 9L7 14" />
          </svg>
        </a>
        <a className="row link" href={hrefFor("list")}>
          <span className="row-name">Sync test list</span>
          <span className="row-value">A list two phones share</span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 4L12 9L7 14" />
          </svg>
        </a>
      </div>

      <p className="footer-note">
        {APP_NAME}. {TAGLINE}
      </p>
    </section>
  )
}

function PhoneFacts({ device }: { device: Device }) {
  const facts: [string, string][] = [
    ["This device", device.identity.deviceId.slice(0, 8)],
    ["Opens without internet", worksOffline() ? "Yes" : "Not yet"],
    [
      "Storage kept",
      device.persistence === "granted" ? "Yes" : device.persistence === "unsupported" ? "Not offered" : "Not promised",
    ],
  ]
  const installed = isInstalled()
  return (
    <>
      <dl className="rows">
        {facts.map(([name, value]) => (
        <div className="row" key={name}>
          <dt className="row-name">{name}</dt>
          {name === "This device" ? (
            <dd className="row-value">
              <code aria-label="Device ID">{value}</code>
            </dd>
          ) : (
            <dd className="row-value">{value}</dd>
          )}
        </div>
        ))}
      </dl>
      <div className="rows">
        {installed ? (
          <div className="row">
            <span className="row-name">On the home screen</span>
            <span className="row-value">Yes</span>
          </div>
        ) : (
          <a className="row link" href={hrefFor("install")}>
            <span className="row-name">On the home screen</span>
            <span className="row-value">Not yet. How to</span>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 4L12 9L7 14" />
            </svg>
          </a>
        )}
      </div>
    </>
  )
}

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
    <>
      <form className="inline-form" onSubmit={save}>
        <label className="field">
          <span className="field-label">Your name</span>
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
        <button type="submit" className="outline-button">
          Save name
        </button>
      </form>
      <p className="hint">This is all others see. You can change it later.</p>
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
    </>
  )
}

/** "Dark until 04:12, for sunrise at Kangerlussuaq", or why it can't tell. */
function nightWords(n: ReturnType<typeof useNightColours>): string {
  if (!n.on) return "Uses less power on many screens"
  if (!n.now) return "Needs a trip under way today with a place, or your position from Here"
  const time = new Date(n.now.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  const where = n.now.place === "where you were" ? "where you last were" : n.now.place
  return n.now.dark ? `Dark until sunrise at ${time}, for ${where}` : `Dark from sunset at ${time}, for ${where}`
}
