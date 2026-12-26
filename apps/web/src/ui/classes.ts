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

// ---------------------------------------------------------------- words and notices
//
// Again each keeps its old class name as a marker, for the screens' own
// rules (.setup .lead, .item-tools .hint, .map-state .notice and the like).
// Each sets its own space above, so don't add another margin-top utility:
// give the element its own class and rule, or leave the string out.

/** A quieter line under something. */
export const HINT = "hint mt-3 text-muted"

/** A warning: red words, no box (D31). */
export const ALERT = "alert mt-3 text-red text-15 leading-[1.35]"

/** A highlighted block, a little wider than the text around it. */
export const NOTICE = "notice mt-3 -mx-2 mb-0 pt-3 px-2 pb-2.5 rounded bg-highlight text-15 leading-[1.35]"

/** The words under a screen's headline. */
export const LEAD = "lead mt-3 text-17"

/** Red words inside other text, with no space of their own. */
export const ERROR_TEXT = "error-text text-red font-normal"

/** A red line with space above it. */
export const WARNING_TEXT = "warning-text mt-3 text-red"

/** "Nothing here yet" and the like. */
export const EMPTY = "empty mt-4 text-muted"

/** A plain title, and the larger one some screens use. */
export const TITLE = "title m-0 text-22 font-normal leading-[1.3]"
export const TITLE_LARGE = "title large m-0 text-26 font-normal leading-[1.3]"

/** A small grey heading over a group, and the same after another group. */
export const GROUP_LABEL = "group-label mt-0 mb-2 text-muted text-15"
export const GROUP_LABEL_LATER = "group-label later mt-5 mb-2 text-muted text-15"

/** "Saving…" and "Saved on this phone", kept a line high so nothing jumps. */
export const SAVING = "saving min-h-5 mt-2 text-muted text-15"

// ---------------------------------------------------------------- rows
//
// Markers again: the screens change rows inside them (.area-row .row-name,
// .switch-block .row-sub, .link-rows.plain .link-row and the like), and the
// press animation selects on .row.link. Switch rows, ticks and choice boxes
// stay in styles.css: their looks follow the input inside them.

/** A list of rows, with no bullets. */
export const ROWS = "rows m-0 p-0 list-none"

/** Name on the left, value on the right, as in design 22. */
export const ROW =
  "row flex items-center justify-between gap-3 min-h-[46px] m-0 border-t border-line-soft last:border-b text-ink text-17 no-underline"

/** The same row as a link: a touch target high, with a quiet chevron. */
export const ROW_LINK =
  "row link flex items-center justify-between gap-3 min-h-touch m-0 border-t border-line-soft last:border-b text-ink text-17 font-normal no-underline [&_svg]:flex-none [&_svg]:text-muted"

/** A row's name, its quiet value on the right, and the quiet line under the name. */
export const ROW_NAME = "row-name block"
export const ROW_VALUE = "row-value my-0 mr-0 ml-auto text-muted text-15 text-right"
export const ROW_SUB = "row-sub block text-muted text-15"

/** Rows that open another screen: name, a quiet value, a chevron. */
export const LINK_ROWS = "link-rows m-0 p-0 list-none border-b border-line-soft"
export const LINK_ROW =
  "link-row grid grid-cols-[minmax(0,1fr)_auto_18px] items-center gap-2.5 min-h-[45px] pt-nudge border-t border-line-soft text-ink no-underline"
export const LINK_ROW_NAME = "link-row-name text-17"
export const LINK_ROW_VALUE = "link-row-value text-muted text-15 text-right"
export const LINK_ROW_NOTE = "link-row-note mt-0 mx-0 mb-2 text-muted text-15"

/** A list with no bullets and a little space above. */
export const PLAIN_LIST = "plain-list mt-2 mx-0 mb-0 p-0 list-none"

/** The folded "Archived" group under a list. Its summary line stays in styles.css. */
export const ARCHIVED = "archived mt-4"

// ---------------------------------------------------------------- the rest
//
// Markers again, for the screens' own rules (.guests-stats .figure,
// .overview-locate:disabled, .savemap-facts and the like).

/** Dates, times and prices: the thin serif. Add the size. */
export const FIGURE = "figure font-serif font-light tracking-[-0.02em] leading-none text-figure"

/** A quieter line under a title, and the same with no space above. */
export const SUBTITLE = "subtitle mt-1 text-muted text-15 leading-[1.35]"
export const SUBTITLE_FIRST = "subtitle first mt-0 text-muted text-15 leading-[1.35]"

/** Small print under something, and the centred note at a screen's end. */
export const META = "meta mt-3 text-muted text-15"
export const FOOTER_NOTE = "footer-note mt-6 text-muted text-15 text-center"

/** Two buttons side by side, as wide as each other. */
export const BUTTON_ROW = "button-row grid grid-cols-2 gap-3 mt-4"

/** A square button with only an icon: a touch target each way. */
export const ICON_BUTTON =
  "icon-button inline-flex flex-none items-center justify-center w-touch h-touch border-0 rounded bg-page text-ink no-underline cursor-pointer"

/** Name and value in two columns, a thin line between each pair. */
export const FACTS =
  "facts mt-4 mx-0 mb-0 [&>div]:grid [&>div]:grid-cols-[110px_1fr] [&>div]:gap-0 [&>div]:pt-3 [&>div]:pb-[9px] [&>div]:leading-[1.35] [&>div]:border-t [&>div]:border-line-soft [&>div:last-child]:border-b [&_dt]:text-muted [&_dt]:text-15 [&_dd]:m-0 [&_dd]:text-16"

// ---------------------------------------------------------------- choices and ticks

/** Side-by-side choices (design 04): outlined buttons, the chosen one filled. */
export const SEGMENTED = "segmented grid grid-cols-2 gap-2 mt-5"
export const SEGMENTED_THREE = "segmented three grid grid-cols-3 gap-2 mt-0"
/** One of those buttons, its moving fill, and its words over the fill. */
export const SEGMENT =
  "relative h-12 pt-nudge px-0 pb-0 border border-line rounded overflow-hidden bg-page text-ink text-16 font-normal cursor-pointer aria-pressed:text-on-day-picked"
export const SEGMENT_FILL = "segment-fill absolute inset-0 bg-day-picked"
export const SEGMENT_LABEL = "segment-label relative"

/** Names to pick from, as many to a line as fit, and one of them. */
export const PICK_ROW = "pick-row grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-2 mt-px"
export const PICK =
  "min-h-12 pt-nudge px-2 pb-0 border border-line rounded bg-light text-ink text-16 font-normal cursor-pointer aria-pressed:border-day-picked aria-pressed:bg-day-picked aria-pressed:text-on-day-picked"

const TICK_ROW_BASE =
  "flex items-center justify-between gap-3 w-full border-x-0 border-b-0 border-t border-line-soft bg-transparent text-ink text-left leading-[1.3] cursor-pointer"

/** A row you tick: words on the left, the box (ui/Tick.tsx) on the right (designs 11, 22). */
export const TICK_ROW = `tick-row ${TICK_ROW_BASE} min-h-[66px] p-0`
/** The same, shorter. */
export const TICK_ROW_SHORT = `tick-row short ${TICK_ROW_BASE} min-h-[54px] pt-[5px] px-0 pb-1`
export const TICK_ROW_NAME = "tick-row-name block pt-nudge text-17"
export const TICK_ROW_SUB = "tick-row-sub block text-muted text-14"

/** Numbered steps (design 04): a serif figure, then the step, a thin line between.
    The emergency screen keeps its own rules (src/safety, rule 4). */
export const NUMBERED =
  "numbered mt-6 mx-0 mb-0 p-0 list-none [&>li]:grid [&>li]:grid-cols-[26px_minmax(0,1fr)] [&>li]:gap-x-3 [&>li]:gap-y-0 [&>li]:pt-3 [&>li]:pb-2.5 [&>li]:border-t [&>li]:border-line-soft [&>li]:leading-[1.35] [&>li:last-child]:border-b"
export const NUMBER = "number font-serif text-32 font-light tracking-[-0.02em] leading-none text-figure"
export const NUMBERED_TITLE = "numbered-title block pt-nudge text-17"
export const NUMBERED_DETAIL = "numbered-detail block text-muted text-15"

/** "or ...", between two thin lines: on the account screen and in setup. */
export const OR_LINE =
  "flex items-center gap-3 mt-[18px] mb-3 text-muted text-15 before:flex-1 before:border-t before:border-line-soft after:flex-1 after:border-t after:border-line-soft"
