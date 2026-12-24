import { MotionConfig } from "motion/react"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource/overpass/300.css"
import "@fontsource/overpass/400.css"
import "@fontsource/overpass/700.css"
import "./styles.css"
import "./platform/theme.js"
import { App } from "./App.js"
import { startBatteryNotes } from "./platform/power.js"
import { startTrack } from "./platform/track.js"
import { startLock } from "./platform/lock.js"
import { deviceSlot } from "./platform/slot.js"
import { startTidyAddress } from "./nav.js"

const root = document.getElementById("root")
if (!root) throw new Error("Missing #root element")

// Notes the battery on open and on the phone's own change events (design 36).
startBatteryNotes()
startTrack()
startLock(deviceSlot())
startTidyAddress()

createRoot(root).render(
  <StrictMode>
    {/* Every animation follows the phone's "reduce motion" setting. */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
)
