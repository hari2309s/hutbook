import { motion, useReducedMotion } from "motion/react"
import { useLayoutEffect, useState } from "react"
import { settle } from "./motion.js"

// The highlight under the place you're on, in the bottom menu and the side
// menu. One highlight that moves, rather than a shared layout animation:
// that one was measured against the page, so a screen that opened scrolled
// somewhere else made it drop off the menu and fly back in. Here it goes to
// the link's own box inside the menu, which is fixed to the screen, so
// scrolling never moves it.

type Box = { x: number; y: number; width: number; height: number }

const same = (a: Box | undefined, b: Box) => !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/**
 * The current link's box inside `nav`. Measured when the place changes, and
 * when the menu or a link changes size (fonts, turning the phone). No timers.
 * The menu comes as an element held in state, not a ref: this runs inside the
 * menu, before React would have set the menu's ref on the first draw.
 */
function useMarkBox(nav: HTMLElement | null, place: string): Box | undefined {
  const [box, setBox] = useState<Box>()
  useLayoutEffect(() => {
    if (!nav) return
    const measure = () => {
      const link = nav.querySelector<HTMLElement>('a[aria-current="page"]')
      // A hidden menu (the side menu on a phone) has no size: nothing to show.
      if (!link || link.offsetWidth === 0) return setBox(undefined)
      const next = { x: link.offsetLeft, y: link.offsetTop, width: link.offsetWidth, height: link.offsetHeight }
      setBox((old) => (same(old, next) ? old : next))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(nav)
    for (const link of nav.querySelectorAll("a")) watch.observe(link)
    return () => watch.disconnect()
  }, [nav, place])
  return box
}

/**
 * The highlight itself. Put it first in the menu, which must be positioned,
 * so the words are drawn over it, and give it the menu element from a
 * `useState` setter used as the menu's ref. It appears in place, then slides
 * and stretches between places, its 4 px corners kept. With "reduce motion"
 * it moves at once.
 */
export function MenuMark({ menu, place, className }: { menu: HTMLElement | null; place: string; className: string }) {
  const box = useMarkBox(menu, place)
  const still = useReducedMotion()
  if (!box) return null
  return <motion.span aria-hidden="true" className={`absolute left-0 top-0 ${className}`} style={{ borderRadius: 4 }} initial={false} animate={box} transition={still ? { duration: 0 } : settle} />
}
