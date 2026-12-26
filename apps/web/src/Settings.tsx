import { words } from "./errorWords.js"
import { ALERT, BUTTON, BUTTON_SECONDARY, FIELD, FIELD_LABEL, GROUP_LABEL_LATER, HINT, INLINE_FORM, INPUT, NOTICE, OUTLINE_BUTTON, SAVING } from "./ui/classes.js"
import { APP_NAME, TAGLINE } from "@hutbook/core"
import { AnimatePresence, motion } from "motion/react"
import { useId, useState } from "react"
import { appear, quick } from "./motion.js"
import { batteryHref, hrefFor, navigate } from "./nav.js"
import { cardEmpty, useCard } from "./platform/card.js"
import { accountsOn, useAccount } from "./platform/account.js"
import { isInstalled, worksOffline } from "./platform/environment.js"
import { useSetup } from "./platform/setup.js"
import { setNightColours, setThemeChoice, useNightColours, useThemeChoice, type ThemeChoice } from "./platform/theme.js"
import { Switch } from "./ui/Switch.js"
import { setDisplayName, type Device } from "./sync/device.js"
import { useSavedAreas } from "./maps/areas.js"
import { setOnlyWhenTapped, useOnlyWhenTapped, useTrackError } from "./platform/track.js"
import { deleteEverything } from "./platform/wipe.js"
import { stopMapJobs } from "./maps/jobs/runner.js"
import { useLock } from "./platform/lock.js"
import { makeAllTripsPage } from "./sync/exportPage.js"
import { sendFile } from "./sync/tripFile.js"
import { deviceWord } from "./deviceWord.js"
import { useLyingDown } from "./lyingDown.js"

// Design 31 (D31): your name, the way back in and safety first, then three
// switches, then maps, battery, export and units. Things the design doesn't
// show (colours, the online copy, facts about this phone, test pages) stay
// below.

/** Light, dark, or as the phone is set (D22). */
function ColourChoice() {
  const choice = useThemeChoice()
  const labels: Record<ThemeChoice, string> = { phone: "Automatic", light: "Light", dark: "Dark" }
  return (
    <>
      <p className={GROUP_LABEL_LATER}>Colours</p>
      <div className="segmented three" role="group" aria-label="Colours">
        {(["phone", "light", "dark"] as const).map((c) => (
          <button key={c} type="button" aria-pressed={choice === c} onClick={() => setThemeChoice(c)}>
            {choice === c && <motion.span className="segment-fill" layoutId="colour-choice" transition={quick} />}
            <span className="segment-label">{labels[c]}</span>
          </button>
        ))}
      </div>
      <p className={HINT}>Automatic follows your {deviceWord()}’s setting. Dark uses less power on many screens.</p>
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
  const setup = useSetup()
  const card = useCard(device.slot)
  const night = useNightColours()
  const tapOnly = useOnlyWhenTapped()
  const trackError = useTrackError()
  const areas = useSavedAreas(device)
  const saved = areas?.filter((a) => a.complete) ?? []
  const bytes = saved.reduce((n, a) => n + a.bytes, 0)
  const name = device.identity.displayName
  const lock = useLock(device.slot)
  const wide = useLyingDown()

  const top: [string, string, string][] = [
    [name || "Your name", lock.on ? "Name, app locked" : "Name and app lock", hrefFor("name")],
    ["Way back in", setup.recoverySavedAt ? `File passed on ${ago(setup.recoverySavedAt)}` : "No file yet", hrefFor("recovery")],
    ["Trusted contact", card?.callName || "Not set", hrefFor("card")],
    ["Emergency card", cardEmpty(card) ? "Fill it in" : "Open", hrefFor("card")],
  ]

  // On a phone, these rows come first, then the switches.
  const topRows = (
    <>
      <ul className={wide ? "link-rows plain" : "link-rows plain -order-2"}>
        {top.map(([label, value, href]) => (
          <li key={label}>
            <a className="link-row" href={href}>
              <span className="link-row-name">{label}</span>
              <span className="link-row-value">{value}</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  )
  const switchBlock = (
    <>
      <div className={wide ? "switch-block" : "switch-block -order-1"}>
        <label className="toggle-row">
          <span>
            <span className="row-name">Location only when I tap</span>
            <span className="row-sub">{trackError ?? (tapOnly ? "Off records a track while the app is open" : "Recording a track while the app is open")}</span>
          </span>
          <input type="checkbox" role="switch" checked={tapOnly} onChange={(e) => setOnlyWhenTapped(e.target.checked)} />
          <Switch on={tapOnly} />
        </label>
        <label className="toggle-row">
          <span>
            <span className="row-name">Sync only when I ask</span>
            <span className="row-sub">This version never syncs by itself</span>
          </span>
          <input type="checkbox" role="switch" checked disabled />
          <Switch on />
        </label>
        <label className="toggle-row">
          <span>
            <span className="row-name">Night colours after sunset</span>
            <span className="row-sub">{nightWords(night)}</span>
          </span>
          <input type="checkbox" role="switch" checked={night.on} onChange={(e) => setNightColours(e.target.checked)} />
          <Switch on={night.on} />
        </label>
      </div>
    </>
  )
  const moreRows = (
    <>
      <ul className="link-rows plain settings-more">
        <li>
          <a className="link-row" href={hrefFor("maps")}>
            <span className="link-row-name">Offline maps</span>
            <span className="link-row-value">{saved.length === 0 ? "None saved" : `${size(bytes)}, ${saved.length} ${saved.length === 1 ? "area" : "areas"}`}</span>
          </a>
        </li>
        <li>
          <a className="link-row" href={batteryHref()}>
            <span className="link-row-name">Battery plan</span>
            <span className="link-row-value">How long it lasts</span>
          </a>
        </li>
        <li>
          <ExportEverything device={device} />
        </li>
        <li>
          <div className="link-row">
            <span className="link-row-name">Units</span>
            <span className="link-row-value">Kilometres, metres</span>
          </div>
        </li>
      </ul>
    </>
  )
  const accountRow = (
    <>
      {accountsOn && (
        <ul className="link-rows plain spaced">
          <li>
            <AccountRow />
          </li>
        </ul>
      )}
    </>
  )
  const facts = (
    <>
      <p className={GROUP_LABEL_LATER}>On this {deviceWord()}</p>
      {/* Read again each time the screen shows; nothing is polled. */}
      {visible && <PhoneFacts device={device} />}
    </>
  )
  const testing = (
    <>
      <p className={GROUP_LABEL_LATER}>For testing</p>
      <ul className="link-rows plain">
        <li>
          <a className="link-row" href={hrefFor("test")}>
            <span className="link-row-name">Sync test</span>
            <span className="link-row-value">Steps and a report</span>
          </a>
        </li>
        <li>
          <a className="link-row" href={hrefFor("list")}>
            <span className="link-row-name">Sync test list</span>
            <span className="link-row-value">A list two phones share</span>
          </a>
        </li>
      </ul>
    </>
  )
  const footer = (
    <>
      <p className="footer-note">
        {APP_NAME}. {TAGLINE}
      </p>
    </>
  )

  // One tree for both shapes, so turning a tablet keeps an open question or
  // message. Tablet design 31: the list on the left; on the right, what this
  // device keeps for itself, so nothing hides behind a tap. On a phone the two
  // columns fall away and the groups go in one column: the top rows, the
  // switches, the other rows, then the rest. The class names stay for the
  // rules on shared rows in styles.css.
  return (
    <section
      aria-label="Settings"
      className={wide ? "settings tablet:grid tablet:grid-cols-[minmax(0,400px)_minmax(0,440px)] tablet:gap-x-9 tablet:items-start" : "settings settings-column flex flex-col"}
    >
      <div className={wide ? "settings-list" : "settings-list contents"}>
        {topRows}
        {moreRows}
        <DeleteEverything device={device} />
      </div>
      {/* Tablet design 31: a line, then what this device keeps for itself. */}
      <div className={wide ? "settings-detail tablet:pl-9 tablet:border-l tablet:border-line-soft" : "settings-detail contents"}>
        <h2 className={wide ? "tablet:m-0 tablet:text-28 tablet:font-light tablet:leading-[1.25]" : "hidden"}>Battery and location</h2>
        <p className={wide ? "tablet:mt-1.5 tablet:mb-3.5 tablet:text-muted tablet:text-15 tablet:leading-[1.35]" : "hidden"}>These settings are for this {deviceWord()}. Other devices keep their own.</p>
        {switchBlock}
        <h3 className={wide ? "tablet:mt-[26px] tablet:mb-0 tablet:text-20 tablet:font-normal tablet:leading-page" : "hidden"}>Why it’s set up this way</h3>
        <p className={wide ? "tablet:mt-2 tablet:mb-6 tablet:text-16 tablet:leading-[1.4]" : "hidden"}>
          Finding your position and looking for other devices use the most battery. {APP_NAME} does neither until you ask, unless you turn off Location only when I tap.
        </p>
        <ColourChoice />
        {accountRow}
        {facts}
        {testing}
        {footer}
      </div>
    </section>
  )
}

/** "today", "yesterday", "3 days ago", or the date. */
function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days <= 0) return "today"
  if (days === 1) return "yesterday"
  if (days < 30) return `${days} days ago`
  return `on ${new Date(iso).toLocaleDateString()}`
}

function size(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`
}

/** Every trip as one readable page file, to keep or print without the app. */
function ExportEverything({ device }: { device: Device }) {
  const [message, setMessage] = useState<string>()
  const save = async () => {
    setMessage(undefined)
    try {
      const file = await makeAllTripsPage(device)
      const result = await sendFile(file)
      setMessage(result === "shared" ? "Passed on. Check that it arrived." : result === "downloading" ? `Saving ${file.name}.` : "Not saved.")
    } catch (e) {
      setMessage(`No file made: ${words(e)}`)
    }
  }
  return (
    <>
      <button type="button" className="link-row" onClick={() => void save()}>
        <span className="link-row-name">Export everything</span>
        <span className="link-row-value">One file</span>
      </button>
      {message && (
        <p className="link-row-note" role="status">
          {message}
        </p>
      )}
    </>
  )
}

/** Design 31: delete everything, after asking once. */
function DeleteEverything({ device }: { device: Device }) {
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string>()
  const go = async () => {
    setError(undefined)
    try {
      // Every map download ends first, so none writes a map back.
      await stopMapJobs(device)
      await deleteEverything(device.slot)
      navigate("/")
      location.reload()
    } catch (e) {
      setError(`Not everything was deleted: ${words(e)}`)
    }
  }
  return (
    // Margins don't fold together in the phone's column: keep the 24 px gap there.
    <div className="delete-all mb-6 in-[.settings-column]:mb-1">
      {!asking ? (
        <button type="button" className="delete-link" onClick={() => setAsking(true)}>
          Delete everything on this {deviceWord()}
        </button>
      ) : (
        <motion.div className={NOTICE} role="group" aria-label="Delete everything" {...appear}>
          <p className="row-name">Delete everything on this {deviceWord()}?</p>
          <p>Your trips, your key and your settings go from this {deviceWord()}. Trips you shared stay with the others. Without a recovery file, nobody can bring the rest back.</p>
          {error && (
            <p className={ALERT} role="alert">
              {error}
            </p>
          )}
          <div className="button-pair spaced">
            <button type="button" className={`${BUTTON} danger`} onClick={() => void go()}>
              Delete everything
            </button>
            <button type="button" className={BUTTON_SECONDARY} onClick={() => setAsking(false)}>
              Keep it
            </button>
          </div>
        </motion.div>
      )}
    </div>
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
  const failedId = useId()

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
      <form className={INLINE_FORM} onSubmit={save}>
        <label className={FIELD}>
          <span className={FIELD_LABEL}>Your name</span>
          <input
            className={INPUT}
            value={draft}
            autoComplete="nickname"
            aria-describedby={status === "failed" ? failedId : undefined}
            onChange={(e) => {
              setDraft(e.target.value)
              if (status !== "saving") setStatus("idle")
            }}
          />
        </label>
        <button type="submit" className={OUTLINE_BUTTON}>
          Save name
        </button>
      </form>
      <p className={HINT}>This is all others see. You can change it later.</p>
      <p role="status" className={SAVING}>
        {status === "saving" ? "Saving…" : status === "saved" ? `Saved on this ${deviceWord()}` : ""}
      </p>
      <AnimatePresence>
        {status === "failed" && (
          <motion.p role="alert" className={ALERT} id={failedId} {...appear}>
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
