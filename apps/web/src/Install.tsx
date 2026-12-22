import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { appear, quick } from "./motion.js"
import { goTo } from "./nav.js"

// How to put the app on the home screen. Layout and words follow
// design/31-Install. Nothing here claims it worked: Settings shows whether
// the app is really installed.

type Phone = "iphone" | "android"

const STEPS: Record<Phone, [string, string][]> = {
  iphone: [
    ["Open the Share menu", "The square with an arrow pointing up."],
    ["Choose Add to Home Screen", "You may need to scroll down to see it."],
    ["Open the app from its icon", "Then you can close the browser tab."],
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
    <section aria-label="Install">
      <h2 className="title large">Put it on your home screen</h2>
      <p className="lead">In a browser tab, your phone may clear the saved list to free up space. Installed, it’s much safer.</p>

      <div className="segmented" role="group" aria-label="Your phone">
        {(["iphone", "android"] as const).map((p) => (
          <button key={p} type="button" aria-pressed={phone === p} onClick={() => setPhone(p)}>
            {phone === p && <motion.span className="segment-fill" layoutId="segment-fill" transition={quick} />}
            <span className="segment-label">{p === "iphone" ? "iPhone" : "Android"}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.ol key={phone} className="numbered" aria-label="Steps" {...appear}>
          {STEPS[phone].map(([title, detail], i) => (
            <li key={title}>
              <span className="number" aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <span className="numbered-title">{title}</span>
                <span className="numbered-detail">{detail}</span>
              </span>
            </li>
          ))}
        </motion.ol>
      </AnimatePresence>

      <p className="hint spaced">Still save a trip file now and then. A home screen icon isn’t a backup.</p>

      <div className="stack">
        <button className="button" onClick={() => goTo("settings")}>
          I’ve done this
        </button>
      </div>
      <button className="text-button wide underline" onClick={() => goTo("trips")}>
        Continue in the browser
      </button>
    </section>
  )
}
