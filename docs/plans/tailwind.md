# Plan: moving styles.css to Tailwind, a piece at a time

## Owner's decision (24 December 2026)

The owner agreed to move `apps/web/src/styles.css` (about 7,400 lines and 944 rules, used by about 1,470 class names) to Tailwind CSS 4, gradually. Recorded as D39 in `docs/DECISIONS.md`.

- Tailwind 4.3.5, with `@tailwindcss/vite` 4.3.5. Pinned, dev dependencies only. No other packages.
- No preflight (Tailwind's reset), so nothing moves until a screen is converted.
- The default colours are removed: blue, purple, orange or yellow classes can't exist.
- Screenshot checks first, so every step can prove it changed nothing.

## The steps

About eight PRs. Each one leaves the app looking exactly as before.

1. **Setup** (this PR): screenshot checks, Tailwind wired in, the theme, this plan. No screen converted.
2. **Shared pieces in `src/ui/`** first: the switch, the tick, buttons, fields, rows, the headline. Screens then use them instead of the old shared classes.
3. **Screens, one area per PR**, in this order:
   1. Trips: Your trips, a trip, a day, a stop, adding, ideas, packing.
   2. Maps: Here, offline maps, saving a trip map, the map states.
   3. Sync: sync, trip file, getting a trip, the test pages.
   4. Money: money and costs.
   5. Wedding: guests and replies, people and invites.
   6. Settings: settings, setup, account, lock, battery.
4. **The frame last**: the fade, the top bar, the bottom and side menus, the tablet layouts. Then whatever is left of `styles.css` is only what can't be a utility (fonts, the variables, a few global rules).

### Rules for every PR

- **Delete that area's old CSS in the same PR.** A rule left behind beats the new utilities (see "Cascade layers" below), and dead rules pile up.
- **Match the screenshots.** Run `pnpm --filter web test:visual` before pushing. It must pass against pictures made on main. If a screen isn't covered yet, add it to `e2e/visual.spec.ts` first, make its picture on main, then convert.
- **Only update baselines for a change that is meant to look different**, and say so in the PR. A conversion never is.
- **The first script must not grow.** `e2e/firstScript.spec.ts` checks it. Styles are CSS, so a conversion should leave it exactly the same size.
- **The CSS file should shrink** as old rules go. Say the before and after size in the PR.
- **Batch pushes.** Every push builds a Vercel preview, and the Hobby plan limits builds a day. Push once a PR is ready, not after each commit.
- **Run checks one at a time:** typecheck, unit tests, build, then Playwright with `--workers=1`.

### Emergency screens

The files in `apps/web/src/safety/` (the emergency page, the emergency card, the late page) keep their fonts and their look exactly. Their wording is never touched (rule 4 in CLAUDE.md). They are converted last, or not at all, and only with the owner's go-ahead. Bold Overpass stays: never the thin serif there.

## Where it stands (26 December 2026)

Done, in this order: setup (#129), the frame, setup, lock, settings and account (#130), maps and sync (#131), the core trip screens (#134), the trip tools (#135), and the final pass in three parts (`tw-final`, #163, `tw-part3`). `styles.css` went from 7,450 lines to 3,608.

### The final pass, part 1

- The flaky dark phone picture of Your trips now covers the world map, as stretch mode does.
- The reset moved into `@layer base` (see "Cascade layers").
- The one-line rules the area PRs left only because of the old globals are utilities now: paragraph margins, and the font, size and colour of plain buttons. That covers the trip tools, the trip and frame screens, sync, Here and the map download screens.
- New in `src/ui/classes.ts`: named strings for the "or" line and the map download words.

### The final pass, part 2 (26 December 2026)

- **Buttons:** `BUTTON`, `BUTTON_SECONDARY`, `OUTLINE_BUTTON`, `OUTLINE_BUTTON_WIDE`, `TEXT_BUTTON` and its underlined, wide and link forms, `STACK` and `STACK_TIGHT` are named strings in `ui/classes.ts`.
- **Fields:** `FIELD`, `FIELD_LABEL`, `INPUT`, `TEXTAREA`, `INLINE_FORM` and `FILE_PICK`.
- **Words and notices:** `HINT`, `ALERT`, `NOTICE`, `LEAD`, `ERROR_TEXT`, `WARNING_TEXT`, `EMPTY`, `TITLE`, `TITLE_LARGE`, `GROUP_LABEL`, `GROUP_LABEL_LATER` and `SAVING`. The plain `muted` class is `text-muted` now.
- **Rows:** `ROWS`, `ROW`, `ROW_LINK`, `ROW_NAME`, `ROW_VALUE`, `ROW_SUB`, `LINK_ROWS`, `LINK_ROW` and its name, value and note, `PLAIN_LIST` and `ARCHIVED`.
- Each string starts with the old class name, kept as a marker: the press animation, the screen rules (`.button.danger`, `.button-pair`, `.setup .input`, `.cost-amount` and the like) and the tests select on it.
- The emergency page and the card keep the old rules they use (buttons, fields, `.hint`, `.alert`, `.row-name`, `.row-sub`), scoped with `:where(.emergency, .card)` so their weight is the same. Nothing in `src/safety/` changed.
- Utilities the old rules had always beaten were taken out, so nothing moved: the photo screen's `bg-page px-4` and cover-photo `bg-highlight`, the book's `border-dashed` when it's full, the money screen's currency `pr-10`, `m-0` (and one `mt-2`) on the book and photo warnings, and `mt-4` on the leaving hint on People. If any of those was wanted, it's a design change for its own PR.
- One rule would have started to win once its rival became a utility: `.saving` over `.error-text` on the day's "not saved" line. That line has its own string now, so it stays red.
- Each string sets its own space above. Don't add a second `mt-*` beside it (rule below): give the element its own class or leave the string out.
- `underline` is still blocked, so `TEXT_BUTTON_UNDERLINED` uses `[text-decoration-line:underline]`. The `underline` classes still written in SaveTripMap, StoryView, DayLine and DayView do nothing, as before.
- `styles.css` went from 4,089 lines to 3,895. Screenshots unchanged after each family.

### The final pass, part 3 (26 December 2026)

- **New screenshots first** (`e2e/visual-states.spec.ts`): the climb's profile, check in's "Check that it went", and Money before and after "paid back", which needs a second phone on the trip. Two bookings has none: nothing in the app marks a stay booked yet, only the demo.
- **Figures and small print:** `FIGURE`, `SUBTITLE`, `SUBTITLE_FIRST`, `META`, `FOOTER_NOTE`, `BUTTON_ROW`, `ICON_BUTTON` and `FACTS`.
- **Choices and ticks:** `SEGMENTED`, `SEGMENTED_THREE`, `SEGMENT` with its fill and label, `PICK_ROW` and `PICK`, `TICK_ROW`, `TICK_ROW_SHORT` with its name and line. The tick box is utilities in `ui/Tick.tsx`.
- **Numbered steps:** `NUMBERED`, `NUMBER`, `NUMBERED_TITLE` and `NUMBERED_DETAIL`. The emergency page keeps the old rules, scoped with `:where(.emergency)`. It is a draft, hidden in the screenshot build, so it was checked with a one-off picture built with drafts on: unchanged.
- **Dead rules deleted:** the old ticked rows (`.row.choice`, `.check-box`, `.row.tall`, `.row.not-ready`, `box-first`) and their `tick-pop` animation.
- `styles.css` went from 3,895 lines to 3,608. Screenshots unchanged after each family.

### Still in CSS, and why

- `button-pair` sets padding and height on its children, which already have their own padding utilities. Two utilities for one property can't be ordered, so it stays a rule.
- `switch-block`, `toggle-row` and `choice` follow the input inside them (`:checked`, `:focus-visible`, `:disabled`, through `~` and `:has()`).
- `.button.danger` is only on the emergency page.
- `field-hint` sits beside `HINT` on the same element, and their margins would clash.
- `banner` and `floating`, and the screen rules that change a shared class (`.money .lead`, `.packing .stack`, `.here-end .button-pair` and the like). They still win, because they are not in a layer. Move one only together with its screen.
- `outline`, `underline` and `sr-only` stay blocked in `tailwind.css` until their old rules go.

### What stays in CSS for good

Anything with no fair utility, each in its own section of `styles.css`:

- the theme variables (`:root`, dark, trail and stretch) and `@font-face`;
- the reset, in `@layer base`;
- the tablet layouts that hang on `data-screen` and `:has()`, and the multi-column flows;
- keyframes and the motion that uses them (the opening delay, the map veil, the squares, the press, the scrolling name);
- the pinned maps, the overview map's fade, and the MapLibre controls;
- night, stretch and trail modes;
- the emergency screens, the emergency card and the late page (`src/safety/`), untouched (rule 4).

### Rules for new code

- **Utilities first.** Write a new screen in utilities. Don't add a rule to `styles.css` unless it is one of the kinds above.
- **Repeated patterns go in `src/ui/`:** a named string in `ui/classes.ts`, or a small component when there is behaviour too. Don't paste the same long string on two screens.
- **Theme names only:** `text-muted`, `bg-page`, `text-15`, `rounded`. No hex colours, no default palette, nothing under 14 px.
- **Two utilities for the same property on one element:** don't. Which wins depends on Tailwind's order, not the class order. Leave the property out of the shared string instead.
- **A class name another rule or a test selects on stays,** even with no rule of its own.

## How it is set up

- `apps/web/src/tailwind.css` is imported before `styles.css` in `main.tsx`.
- `apps/web/vite.config.ts` adds the `@tailwindcss/vite` plugin.
- Tailwind looks for class names only in `src/**/*.{ts,tsx}`, not in `public/` (map data) or the tests.

### Cascade layers

`tailwind.css` declares `@layer theme, base, components, utilities;` and loads Tailwind's theme and utilities into their layers. `styles.css` is not in any layer.

**Unlayered CSS beats every layer**, whatever its specificity or order. So while an element still matches an old rule, that rule wins over a utility for the same property. That is what keeps this safe, and it is why each PR must delete the old rules for what it converts.

For a converted element:

1. Remove its old class names from the element, and delete their rules from `styles.css`, including the rules in the media queries near the end (tablets, reduced motion) and any `[data-theme="dark"]` versions.
2. Watch for old rules that reach the element without its own class name: descendant selectors such as `.app.two-columns .page > div > section` or `.money-changed p`. Those still win. Either move what they do into utilities and delete them, or leave the utility out where the old rule already does the job.
3. The global element rules at the top of `styles.css` (`*`, `html`, `body`, `a`, `button`, `input`, `textarea`, `p`, `code`, `:focus-visible`, `[hidden]`, the headline's focus) are the app's own small reset, standing in for preflight. Since the final pass they sit in `@layer base`, so every utility beats them: a margin on a `<p>`, or a size or colour on a `<button>`, works as a utility. They still lose to every unlayered rule left in `styles.css`.
4. Never use `!important` utilities (`!flex`) to beat an old rule. Delete the rule instead.

### Class names that clash

Some old class names are also Tailwind utilities. Tailwind would generate them from the code and add its own rule to the old one. `tailwind.css` keeps them out:

```css
@source not inline("outline underline sr-only");
```

- `outline` (on "file-pick outline" in the stop screen) would gain a 1 px outline.
- `underline` and `sr-only` would gain Tailwind's version on top of the old rule.

Take a name off that list in the PR that deletes its old rule, and use the utility from then on.

Tailwind also finds ordinary words in the code (`hidden`, `block`, `fixed`, `table`, `border`, `transition` and a few more) and generates those utilities. No element uses them as a class today. Before adding an old-style class name, check it isn't a Tailwind utility. To see what Tailwind generated, build and look at the `@layer utilities` block in `dist/assets/index-*.css`.

## The theme

Defined with `@theme inline` in `tailwind.css`. "inline" means each utility uses the CSS variable itself (`bg-page` is `background-color: var(--page)`), so the dark theme and stretch mode keep working through the same variables in `styles.css`. The variables in `styles.css` stay the source of truth: change a colour there, never in the theme.

### Colours

Every default colour is removed (`--color-*: initial`), including white and black. `transparent`, `current` and `inherit` still work (`bg-transparent`, `text-current`). Each colour name is the variable's name, with any utility prefix: `bg-`, `text-`, `border-`, `fill-`, `stroke-`, `outline-`, `ring-`, `divide-`, `from-`, `to-`.

| Class part | Variable | What it is for |
| --- | --- | --- |
| `ink` | `--ink` | text, main buttons in light |
| `muted` | `--muted` | quieter text |
| `serif` | `--serif` | the serif half of headlines (a colour, not the font) |
| `figure` | `--figure` | dates, times and prices |
| `line` | `--line` | borders |
| `line-soft` | `--line-soft` | thin dividers |
| `field-edge` | `--field-edge` | edges of fields |
| `action` | `--action` | main buttons, ticks, the + |
| `on-action` | `--on-action` | text and marks on them |
| `highlight` | `--highlight` | highlighted areas, the active tab |
| `clay` | `--clay` | trip days and date squares |
| `on-clay` | `--on-clay` | text on clay |
| `menu` | `--menu` | the menu's background |
| `date` | `--date` | date squares |
| `page` | `--page` | the page |
| `light` | `--light` | fields and boxes: the page itself |
| `soft-clay` | `--soft-clay` | selected cards |
| `unpicked` | `--unpicked` | edges of choices not picked |
| `land` | `--land` | map land |
| `water` | `--water` | map water |
| `bone` | `--bone` | placeholders while loading |
| `red` | `--red` | warnings only |
| `red-strong` | `--red-strong` | the 112 button |
| `on-red` | `--on-red` | text on red |
| `map-halo` | `--map-halo` | halos round map labels |
| `fade-start` | `--fade-start` | top of the fade |
| `fade-mid` | `--fade-mid` | middle of the fade |
| `edge` | `--edge-colour` | the line under a map that opens a screen |
| `day-picked` | `--day-picked` | the picked day |
| `on-day-picked` | `--on-day-picked` | text on the picked day |

Opacity works: `bg-ink/50`. Don't use it to make new colours: the designs name every colour.

### Text

Sizes are named by their pixels, as `styles.css` writes them, so `font-size: 15px` becomes `text-15`:

`text-14`, `text-15`, `text-16`, `text-17`, `text-18`, `text-19`, `text-20`, `text-22`, `text-24`, `text-26`, `text-28`, `text-30`, `text-36`, `text-40`, `text-46`.

- Nothing below 14 px exists (`text-xs`, `text-sm` and the other default names are gone).
- They set the size only, **never the line height**. The page's own line height is 1.3 and most elements inherit it. Set one with `leading-page` (1.3), `leading-none`, `leading-tight` or `leading-[1.15]`, as the old rule did.
- A rare headline size is written as it is: `text-[62px]`.

### Fonts

- `font-sans`: Overpass, for everything.
- `font-serif`: Newsreader, for the second half of headlines, dates, times and prices.
- `font-mono`: the phone's monospace, for codes people type by hand (capital I and small l must differ).
- Weights: `font-light` (300), `font-normal` (400), `font-bold` (700). No others exist.
- Emergency screens use bold Overpass, never the serif.
- Overpass sits high: nudge button and title labels down with `pt-nudge` (1.5 px), as the old rules did.

### Corners

- `rounded`: 4 px, everywhere.
- `rounded-menu`: 6 px, the bottom menu only.
- `rounded-none` and `rounded-full` (round markers) still work. No other sizes exist.

### Sizes from styles.css

- `h-touch`, `min-h-touch`, `w-touch`, `min-w-touch`, `size-touch`: 44 px, the smallest touch target.
- `px-gutter` (and `pl-`, `pr-`, `mx-`...): the page's side space, 20 px on a phone and wider on a tablet.
- `pt-nudge`: 1.5 px, for Overpass labels.
- The rest of the spacing scale is Tailwind's 4 px steps (`p-4` is 16 px). Odd sizes from the designs can be written as they are: `mt-[18px]`.

## Variants

Tailwind's own width variants (`sm:`, `md:`, `lg:` ...) are removed: they don't match the app's layouts. Use these instead.

| Variant | When | Same as in styles.css |
| --- | --- | --- |
| `tablet-portrait:` | a tablet standing up | `@media (min-width: 700px) and (orientation: portrait)` |
| `tablet:` | a tablet lying down: the side menu, screens beside a map | `@media (min-width: 1000px) and (orientation: landscape)` |
| `two-columns:` | inside a screen that gets two columns, on a tablet lying down | `.app.two-columns ...` inside the landscape media query |
| `dark:` | the dark theme, stretch mode included | `:root[data-theme="dark"] ...` |
| `stretch:` | true black: stretch mode, in either theme. (It was `trail:`, which also covered the trail screens in dark; they keep the dark theme since D43.) | `:root[data-stretch="on"]` |

- Screens that get two columns are listed in `App.tsx` (`TWO_COLUMNS`). The variant only applies there, and only lying down, as before.
- **Colours need no `dark:` or `trail:`.** The variables already change, so `bg-page` is right in every theme. Use these variants only for something else that differs, such as a border shown only in the dark.
- Variants stack: `tablet:dark:border-line`.
- `hover:`, `focus-visible:`, `disabled:`, `aria-pressed:`, `aria-checked:`, `aria-expanded:` and `motion-reduce:` work as in Tailwind.

## Screenshot checks

`apps/web/e2e/visual.spec.ts`, with its own config `apps/web/playwright.visual.config.ts`. Kept out of the normal e2e run and out of CI.

- `pnpm --filter web test:visual` compares. `pnpm --filter web test:visual:update` makes new pictures.
- **The pictures are made on macOS** (their names end in `-darwin`). Fonts draw a little differently on Linux, and CI runs on Linux, so CI doesn't run them. Run them on a Mac.
- **The pictures are never kept** (25 December 2026): not in the repo (`.gitignore`), and deleted from the Mac once the checks have run. Make them on main with `test:visual:update`, switch to the change and run `test:visual`, then delete `apps/web/e2e/*-snapshots/` and `apps/web/test-results/`.
- Covered, in light and dark, on a phone (390 x 844) and a tablet lying down (1180 x 820): Your trips (empty and with two trips), a trip with the world map standing in for its map, a day with a note and a stay, money with one cost, wedding replies with three guests, settings, sync, Here (the world map on a tablet), offline maps, a day's climb (true black in dark), the bottom menu and the side menu. Stretch mode: Your trips and settings.
- Made stable with a fixed clock (1 June 2027), reduced motion, animations off, no service worker, fonts loaded, and the device ID covered. The world map is drawn, except in stretch mode and on the dark phone picture of Your trips, where its thin lines varied from run to run.
- The area files cover more: `visual-trips` (new trip, stop, add, search, tickets, people, invites), `visual-tools` (money, costs, packing, ideas, drive, battery, check in, a hut, the book), `visual-maps` (Here, map downloads, saving a trip map, sync, trip files) and `visual-states` (the climb's profile, check in sent, paid back).
- Not covered yet: the emergency screens (drafts, hidden in this build), setup, account, the lock screen, install, and two bookings. Add a screen before converting it.

When a PR changes how a screen looks on purpose (the map and Your trips work, say), its author says in the PR which pictures changed and why.
