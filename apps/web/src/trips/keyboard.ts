import { useEffect, useState } from "react"

// How much of the bottom of the window the phone's own keyboard covers, so
// the command bar (screen 57) can sit just above it. Read from the visual
// viewport when it changes size or moves: events only, never a timer
// (rule 6). Where there is no visual viewport, or no keyboard, it is 0.

export function useKeyboardInset(on: boolean): number {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null
    if (!on || !vv) {
      setInset(0)
      return
    }
    const read = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)))
    read()
    vv.addEventListener("resize", read)
    vv.addEventListener("scroll", read)
    return () => {
      vv.removeEventListener("resize", read)
      vv.removeEventListener("scroll", read)
    }
  }, [on])
  return inset
}
