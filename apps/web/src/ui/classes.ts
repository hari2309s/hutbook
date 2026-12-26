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

// ---------------------------------------------------------------- buttons
//
// Each starts with its old class name, kept as a marker: the press
// animation (styles.css, "motion") and a few screens' own rules select on
// it, and those rules still win where they set something (they are not in
// a layer). The emergency screens and the emergency card keep the old rules
// (src/safety, rule 4). Add a margin with a utility; don't add another
// utility for anything a string here already sets.

/** The main button: full width, dark. */
export const BUTTON =
  "button flex items-center justify-center w-full min-h-[54px] pt-nudge px-4 pb-0 border-0 rounded bg-action text-on-action text-17 font-normal no-underline cursor-pointer disabled:opacity-50 disabled:cursor-default"

/** The quieter button under the main one: outlined, a little shorter. */
export const BUTTON_SECONDARY =
  "button secondary flex items-center justify-center w-full min-h-12 pt-nudge px-4 pb-0 border border-line rounded bg-page text-ink text-16 font-normal no-underline cursor-pointer disabled:opacity-50 disabled:cursor-default"

/** A small outlined button, as in design 29. */
export const OUTLINE_BUTTON =
  "outline-button min-h-touch min-w-[76px] pt-nudge px-3.5 pb-0 border border-field-edge rounded bg-light text-ink text-15 font-normal cursor-pointer disabled:border-line disabled:text-muted disabled:cursor-default"

/** The same, full width. */
export const OUTLINE_BUTTON_WIDE = `${OUTLINE_BUTTON} wide w-full`

const TEXT_BUTTON_BASE = "text-button pt-nudge px-1 pb-0 bg-transparent border-0 text-16 font-normal cursor-pointer"

/** A quiet action in words: no box. */
export const TEXT_BUTTON = `${TEXT_BUTTON_BASE} min-h-touch text-muted`

/** The same, underlined. */
export const TEXT_BUTTON_UNDERLINED = `${TEXT_BUTTON} [text-decoration-line:underline]`

/** A full-width quiet action under the main ones, as in design 05. */
export const TEXT_BUTTON_WIDE = `${TEXT_BUTTON_BASE} wide flex items-center justify-center w-full min-h-12 text-ink no-underline`

/** The same, underlined: the usual way to go somewhere else from a screen's end. */
export const TEXT_BUTTON_LINK = `${TEXT_BUTTON_BASE} wide flex items-center justify-center w-full min-h-12 text-ink [text-decoration-line:underline]`

/** Buttons one above the other, with the space above them. */
export const STACK = "stack grid gap-3 mt-6"

/** The same, with no space above. */
export const STACK_TIGHT = "stack grid gap-3"

// ---------------------------------------------------------------- fields
//
// As with buttons, each keeps its old class name as a marker. The space
// between two fields one after the other stays in styles.css (.field +
// .field), as do the screens' own rules that change it.

/** A label that holds a field's name and the field itself. */
export const FIELD = "field block"

/** The field's name, above it. */
export const FIELD_LABEL = "field-label block mb-[3px] text-muted text-14"

/** A text box. */
export const INPUT =
  "input w-full min-h-[50px] pt-nudge px-3.5 pb-0 border border-field-edge rounded bg-page text-ink text-18 focus:outline-2 focus:outline-ink focus:-outline-offset-1"

/** A box for a pasted code: the code font, so I and l differ, and it breaks anywhere. */
export const TEXTAREA =
  "textarea w-full min-h-[50px] py-2.5 px-3.5 border border-field-edge rounded bg-page text-ink font-mono text-15 break-all resize-y focus:outline-2 focus:outline-ink focus:-outline-offset-1"

/** A field and its button side by side. Its field and button sizes stay in styles.css. */
export const INLINE_FORM = "inline-form flex gap-2 items-end"

/** A button that opens the phone's file picker: the real file input covers it, unseen. */
export const FILE_PICK =
  "file-pick relative flex items-center justify-center min-h-12 pt-nudge border border-field-edge rounded text-ink text-16 font-normal cursor-pointer [&_input]:absolute [&_input]:inset-0 [&_input]:w-full [&_input]:opacity-0 [&_input]:cursor-pointer focus-within:outline-3 focus-within:outline-muted focus-within:outline-offset-2"

/** "or ...", between two thin lines: on the account screen and in setup. */
export const OR_LINE =
  "flex items-center gap-3 mt-[18px] mb-3 text-muted text-15 before:flex-1 before:border-t before:border-line-soft after:flex-1 after:border-t after:border-line-soft"
