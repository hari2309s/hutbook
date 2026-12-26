import { MotionConfig } from "motion/react"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource/overpass/300.css"
import "@fontsource/overpass/400.css"
import "@fontsource/overpass/700.css"
import "./tailwind.css"
import "./styles.css"
import "./platform/theme.js"
import { App } from "./App.js"
import { startBatteryNotes } from "./platform/power.js"
import { startTrack } from "./platform/track.js"
import { startLock } from "./platform/lock.js"
import { deviceSlot } from "./platform/slot.js"
import { startRouting } from "./nav.js"
import { load } from "./loading.js"
import { loadSetup } from "./platform/setup.js"

const root = document.getElementById("root")
if (!root) throw new Error("Missing #root element")

// Whether this phone is set up decides the frame (first run has no menus).
// It is a small read with no Automerge, so it starts first, not after the
// trips (platform/setup.ts). A failure shows when the trips open.
void loadSetup(deviceSlot()).catch(() => undefined)

// The screens and the trips (Automerge, with its WASM) start loading now,
// while React draws the frame and the opening screen (see loading.ts).
void load().catch(() => undefined)

// Notes the battery on open and on the phone's own change events (design 36).
startBatteryNotes()
startTrack()
startLock(deviceSlot())
startRouting()

createRoot(root).render(
  <StrictMode>
    {/* Every animation follows the phone's "reduce motion" setting. */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
)
