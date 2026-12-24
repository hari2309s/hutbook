// The brand entry only: this file is in the first script, and the main entry
// brings Automerge (see loading.ts).
import { APP_NAME } from "@hutbook/core/brand"
import { useEffect, useRef } from "react"

// Moving to another screen: the tab's title becomes the screen's headline,
// and a screen reader is taken to that headline, so it reads where you are
// now. Not on the first open, and never while someone is typing in a field.

/** The headline of the screen showing: the first h1 not in a hidden screen. */
function headline(): HTMLElement | null {
  for (const h of document.querySelectorAll<HTMLElement>("main h1")) if (!h.closest("[hidden]")) return h
  return null
}

function headlineText(h: HTMLElement | null): string {
  return (h?.getAttribute("aria-label") || h?.textContent || "").replace(/\s+/g, " ").trim()
}

function typing(): boolean {
  const el = document.activeElement as HTMLElement | null
  return !!el && el.isConnected && !el.closest("[hidden]") && (el.matches("input, textarea, select") || el.isContentEditable)
}

/** Keeps the tab's title on the screen's headline, then the app's name. */
export function useScreenTitle() {
  useEffect(() => {
    const set = () => {
      const t = headlineText(headline())
      const next = t && t !== APP_NAME ? `${t} · ${APP_NAME}` : APP_NAME
      if (document.title !== next) document.title = next
    }
    set()
    // Follows the page as it changes, not on a timer.
    const watch = new MutationObserver(set)
    watch.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "aria-label"] })
    return () => watch.disconnect()
  }, [])
}

/** After each move to another screen, puts focus on its headline. `route` changes with the address. */
export function useScreenFocus(route: unknown) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const focus = (): boolean => {
      if (typing()) return true
      const h = headline()
      if (!h) return false
      if (!h.hasAttribute("tabindex")) h.tabIndex = -1
      h.focus({ preventScroll: true })
      return true
    }
    if (focus()) return
    // Some screens draw their headline once the trip has opened: wait for it.
    const watch = new MutationObserver(() => focus() && watch.disconnect())
    watch.observe(document.body, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [route])
}
