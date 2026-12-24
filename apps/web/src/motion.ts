import type { Transition } from "motion/react"

// One set of timings for the whole app: quick and calm, never bouncy enough
// to slow someone down. All of it switches off with "reduce motion".

export const quick: Transition = { duration: 0.18, ease: [0.2, 0, 0, 1] }
export const settle: Transition = { type: "spring", stiffness: 520, damping: 42, mass: 0.8 }

/** Fade and rise in; fade out. For blocks that appear and disappear. */
export const appear = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: quick,
}

/** Grow open and shut, for panels and list rows. */
export const expand = {
  initial: { height: 0, opacity: 0 },
  animate: { height: "auto", opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: quick,
}

/**
 * Screens: the new one is there on the first frame and settles up into
 * place. No fade: fading the old screen out first and the new one in from
 * nothing left the page blank between screens, which read as loading.
 */
export const screen = {
  // The top edge moves, not a transform: on a tablet the map is pinned beside
  // the list, and a transform here would carry it along while the screen settles.
  style: { position: "relative" },
  initial: { top: 8 },
  animate: { top: 0, transition: { duration: 0.22, ease: [0.2, 0, 0, 1] } },
} as const

/** Rows that arrive together come in one after another, briefly. */
export function stagger(i: number) {
  return { ...appear, transition: { ...quick, delay: Math.min(i, 8) * 0.035 } }
}

/** A small press, for things you tap. */
export const press = { whileTap: { scale: 0.97 }, transition: quick }
