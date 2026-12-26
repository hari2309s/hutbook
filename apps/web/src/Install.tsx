import { AnimatePresence, motion } from "motion/react"
import { BUTTON, BUTTON_SECONDARY, NUMBER, NUMBERED, NUMBERED_DETAIL, NUMBERED_TITLE, SEGMENT, SEGMENTED, SEGMENT_FILL, SEGMENT_LABEL } from "./ui/classes.js"
import { useState } from "react"
import { appear, quick } from "./motion.js"
import { goTo } from "./nav.js"

// How to put the app on the home screen. Layout and words follow design 04
// (D31). Nothing here claims it worked: Settings shows whether
// the app is really installed.

type Phone = "iphone" | "android"

const STEPS: Record<Phone, [string, string][]> = {
  iphone: [
    ["Open the Share menu", "The square with an arrow pointing up."],
    ["Choose Add to Home Screen", "You may need to scroll down to see it."],
    ["Open the app from its icon", "Then you can delete the browser tab."],
  ],
  android: [
    ["Open the browser menu", "The three dots, usually at the top right."],
    ["Choose Install or Add to Home screen", "The wording depends on your browser."],
    ["Open the app from its icon", "Then you can close the browser tab."],
  ],
}

function guessPhone(): Phone {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ? "iphone" : "android"
}

export function Install() {
  const [phone, setPhone] = useState<Phone>(guessPhone)

  return (
    <section aria-label="Install" className="setup">
      <p className="setup-text">In a browser tab, your phone may clear saved trips to free up space. Installed, they’re much safer.</p>

      <div className={SEGMENTED} role="group" aria-label="Your phone">
        {(["iphone", "android"] as const).map((p) => (
          <button key={p} type="button" className={SEGMENT} aria-pressed={phone === p} onClick={() => setPhone(p)}>
            {phone === p && <motion.span className={SEGMENT_FILL} layoutId="segment-fill" transition={quick} />}
            <span className={SEGMENT_LABEL}>{p === "iphone" ? "iPhone" : "Android"}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.ol key={phone} className={NUMBERED} aria-label="Steps" {...appear}>
          {STEPS[phone].map(([title, detail], i) => (
            <li key={title}>
              <span className={NUMBER} aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <span className={NUMBERED_TITLE}>{title}</span>
                <span className={NUMBERED_DETAIL}>{detail}</span>
              </span>
            </li>
          ))}
        </motion.ol>
      </AnimatePresence>

      <p className="setup-text small">Still keep a recovery file. A home screen icon isn’t a backup.</p>

      <div className="grid gap-3 mt-auto pt-6">
        <button className={BUTTON} onClick={() => goTo("settings")}>
          I’ve done this
        </button>
        <button className={BUTTON_SECONDARY} onClick={() => goTo("trips")}>
          Continue in the browser
        </button>
      </div>
    </section>
  )
}
