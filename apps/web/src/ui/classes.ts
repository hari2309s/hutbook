// Named Tailwind class strings for patterns used on more than one screen
// (D39, docs/plans/tailwind.md). Use these instead of pasting the same long
// string again. Colours are theme names only.

/** Words on the map download screens (offline maps, saving a trip's map). Add text-red for a warning. */
export const DOWNLOAD_TEXT = "mt-3.5 text-15 leading-[1.4]"
/** The map's name above its download, and the line about it. */
export const DOWNLOAD_NAME = "mt-4 text-17"
export const DOWNLOAD_ABOUT = "mt-0.5 text-muted text-14"
/** A small heading between those words, such as "Before you start". */
export const DOWNLOAD_HEADING = "mt-6 text-19"

/** "or ...", between two thin lines: on the account screen and in setup. */
export const OR_LINE =
  "flex items-center gap-3 mt-[18px] mb-3 text-muted text-15 before:flex-1 before:border-t before:border-line-soft after:flex-1 after:border-t after:border-line-soft"
