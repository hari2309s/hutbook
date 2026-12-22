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

/** Screens: rise in, and leave quickly so the next one isn't kept waiting. */
export const screen = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.2, 0, 0, 1] } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } },
} as const

/** Rows that arrive together come in one after another, briefly. */
export function stagger(i: number) {
  return { ...appear, transition: { ...quick, delay: Math.min(i, 8) * 0.035 } }
}

/** A small press, for things you tap. */
export const press = { whileTap: { scale: 0.97 }, transition: quick }
