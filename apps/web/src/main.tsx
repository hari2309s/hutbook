import { MotionConfig } from "motion/react"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource/overpass/400.css"
import "@fontsource/overpass/700.css"
import "./styles.css"
import "./platform/theme.js"
import { App } from "./App.js"

const root = document.getElementById("root")
if (!root) throw new Error("Missing #root element")

createRoot(root).render(
  <StrictMode>
    {/* Every animation follows the phone's "reduce motion" setting. */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
)
