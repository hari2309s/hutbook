# Plan: map downloads that keep going while you use the app, and tell you how they went

## Owner's decisions (24 December 2026)

The owner accepted every recommendation below, and added one request (9). Recorded as D37 in `docs/DECISIONS.md`, with notes on D13 and D14.

1. **Carrying on by itself:** yes, when the app opens, comes back to the front, or the internet returns. Held in Stretch mode. On Chromium, held on known mobile data (`navigator.connection.type === "cellular"` or `saveData`) when more than 100 MB is left, with a tap to carry on.
2. **Downloads still stop when the page is hidden.** D13 and D14 stay true there.
3. **No keep-the-screen-on switch** for now.
4. **No system notifications** for now: no Notification API, no permission prompts.
5. **Where progress shows:** on phones, a floating line above the bottom menu. On tablets lying down, in the side menu above the stored line.
6. **One download at a time.** The others queue.
7. **The wording table in section 3.2 is approved,** with "parts", not design 49's "squares".
8. **Ending notices stay after a reload** until dismissed or the map is opened. The first-script size check test and the PMTiles test-file generator (no dependency) are both OK.
9. **"Use nice and smooth animations."** The progress line, the notice stack and the ending notices move smoothly:
   - They come in and go out with the app's motion presets (`apps/web/src/motion.ts`), or new ones in the same style.
   - When notices stack or unstack, they move with layout animation.
   - The progress bar glides. It animates `transform: scaleX`, not `width`, and eases between whole-percent updates.
   - Numbers use tabular figures.
   - All of it follows reduce motion. Nothing uses a timer loop of its own (rule 6).

## What is built so far

On the `map-jobs` branch. None of it is wired in yet:

- `apps/web/src/maps/jobs/machine.ts`: the state machine, with property tests.
- `jobStore.ts`: the IndexedDB job store and an in-memory store for tests.
- `state.ts`: snapshots and hooks.
- `words.ts`: the agreed wording.
- `apps/web/src/DownloadNotice.tsx`: the notice and the side-menu line, with their CSS at the end of `styles.css`.
- `apps/web/scripts/pmtiles-fixture.ts`: the PMTiles test-file generator.

**24 December 2026, later:** wired in on the `map-runner` branch: the download manager (`maps/jobs/runner.ts`), Web Locks and BroadcastChannel, the frame notices, the side-menu line, the screens' wording, and the browser tests (steps 5 to 9, and 11). Step 10 is not approved, so the mobile-data hold reads no connection type yet. Differences from this plan are listed under D37 in `docs/DECISIONS.md`.

The plan below was written before any of that was built, and is kept as it was. It is based on main at eab4393, and on the `fix-maps-2` branch at a22a845 (that worktree has no uncommitted changes).

## 0. What the code does today

The request assumes a download is tied to the screen that started it. That is only partly true.

**Already true:**
- The download loops do not belong to a screen. They live in module-level code: `downloads` and `downloadArea` in `apps/web/src/maps/areas.ts:104` and `:151-244`, and `fetchTiles` in `apps/web/src/maps/tripArea.ts:226-302`.
- Leaving the screen does not stop them. Nothing stops them when a screen closes, and `Screens.tsx:311-330` unmounts `SaveTripMap` and `Areas` without stopping anything.
- The only thing that stops a download is the page going to the background (`areas.ts:183-184`, `tripArea.ts:233`).

**What actually ties a download to a screen:**
1. **Progress is only visible on two screens.** `useDownload` is read by `SaveTripMap`, `AreasScreen`, `TripMap` and `GettingView`. Nothing in the app frame (`App.tsx`) shows it.
2. **The check step (design 50) only runs while the save-map screen is open.** It is a `useEffect` in `SaveTripMap.tsx:77-90`. If you leave during the download, the map finishes but stays "Saved, not checked yet. Open its trip to check it." (`AreasScreen.tsx:188`), so `isUsable` is false (`areas.ts:283-287`). Leaving and coming back during a check also starts a second check alongside the first.
3. **Nothing carries on by itself.** After the page has been hidden, after you go offline, or after a reload, only a tap restarts it ("Carry on", `SaveTripMap.tsx:253`). An unfinished area file needs the area list fetched again before it can carry on (`AreasScreen.tsx:203-210`), because `SavedArea` does not keep the file name.
4. **Nobody is told when it finishes or fails.**
5. **Removing a map mid-download brings it back.** `AreasScreen.tsx:198` shows Remove for a trip map even while it saves. `mapStore.remove` (`mapStore.ts:193-199`) deletes everything, but the running loop's next `putTile` (`tripArea.ts:268` → `mapStore.ts:155-163`) writes the area record and a tile back.
6. **Two tabs can download the same map.** The "already running" guard is in memory only (`tripArea.ts:178, 228`, `areas.ts:152`), so two tabs both write and both count each part.

Design 49 already promises what is missing: "With Hutbook open: It carries on by itself when you're back online. With Hutbook closed or locked: It waits. Open the app again to carry on." The code says something narrower: "Open this screen again to carry on" (`SaveTripMap.tsx:239-240`).

## 1. What "background" can honestly mean

The platform facts below are from my own knowledge, not checked in this session. Check them on real phones (section 7).

| Situation | What keeps running | Build now? |
|---|---|---|
| **(a) App open, you're on other screens or another trip** | Everything. It is the same page. | **Yes. This is what the owner asked for.** |
| **Desktop, tab hidden or window minimised** (Chrome, Edge, Firefox, Safari) | Page code keeps running. Timers are slowed (Chrome slows chained timers to once a minute after about 5 minutes hidden), but our fetch-and-store loop doesn't use timers, so it keeps going. Chrome's Memory Saver and Energy Saver can freeze or throw out long-hidden tabs. Closing the window ends it. | Possible, but it changes D13/D14 (owner question 3). |
| **Android Chrome, tab or installed app, sent to the background or screen locked** | The installed app runs on Chrome's engine, so it behaves like a tab. Chrome freezes background pages within minutes, sooner in battery saver, and the system can kill the process. Fetches may finish for a short while. | Not dependable. Keep stopping on hide. |
| **iPhone Safari, tab or installed app (all iPhone browsers use WebKit)** | Page code is suspended within seconds of going to the background or locking. Fetches still in flight usually fail on return. No Background Fetch, no Background Sync, no Periodic Sync. The service worker only wakes for push (installed apps, iOS 16.4+). | No. Say so on screen. |
| **Service worker** | Stopped when idle (about 30 s). Chrome limits how long one event can run (about 5 minutes). It can't carry a 340 MB download without Background Fetch. | No. |
| **Background Fetch API** | Chromium only (Chrome and Edge, desktop and Android). The browser downloads with its own progress notification, even with the app closed. It would need service worker handlers. Our setup generates the worker (`vite.config.ts:41-103`), so it would need `importScripts` or a switch to writing it ourselves. The finished file then has to be copied into IndexedDB. It fits one area file; it does not fit 6,000 tile range requests. ARCHITECTURE.md says "Battery: nothing runs while the app is closed." | Not now (owner question 6). |
| **Periodic Background Sync** | Chromium, installed apps only, and only for apps used often. | Ruled out by rule 6. |
| **One-off Background Sync** | Chromium only. Short-lived, and runs with the app closed. | Ruled out (same architecture line). |

**Recommendation:**
- Build (a) fully.
- Keep stopping when the page is hidden, as D13/D14 say today, and **carry on by itself** when the app is visible again or the internet returns. That makes design 49's words true on every platform.
- Never show "Saving…" for a download the browser has stopped. When the page comes back, the state comes from what actually happened (aborted because hidden, or a fetch that failed), never from what was hoped.

## 2. Architecture

### 2.1 Where it lives (and how the first script stays small)

The frame (`App.tsx`) is in the first script (about 223 kB). `areas.ts` and `tripArea.ts` pull in `pmtiles` and are imported by `Screens.tsx`, which loads later (`loading.ts:19-26`). So the work splits across three new files under `apps/web/src/maps/jobs/`:

| File | Loaded with | Imports | Job |
|---|---|---|---|
| `jobs/state.ts` | Frame (first script) | `react` only | Job snapshots, `subscribe`, `useMapJob(id)`, `useMapJobs()`, `useJobsSummary()` (rough progress). About 1-2 kB. |
| `jobs/machine.ts` | Frame and later | nothing | A pure function `next(job, event) → job`. No I/O. Property-tested. |
| `jobs/runner.ts` (+ `jobs/jobStore.ts`) | Later, with Screens | `areas.ts`, `tripArea.ts`, `mapStore.ts`, `stretch.ts` | The queue: runs downloads, checks, locks and event listeners. |

- **Starting the runner:** in `loading.ts:20-23`, once `getDevice()` resolves, call `ui.startMapJobs(value.device)`, exported from `Screens.tsx`. It belongs to the module, not a component, so it keeps running while the app is locked (`App.tsx:64-76` doesn't render Screens) and across every screen change.
- **Size guard:** add a check that the entry chunk contains no `pmtiles`, `maplibre` or `automerge` strings and stays under about 230 kB. It can be a small Node script run in CI, or a Playwright test reading `dist/` (owner question 11).

### 2.2 Job states

```ts
type JobState =
  | "queued"     // waiting its turn
  | "preparing"  // trip: reading builds.json and storing the tile list; file: opening the file
  | "running"
  | "checking"   // design 50, now run by the runner, not SaveTripMap
  | "paused"     // the person tapped Pause
  | "held"       // carries on by itself: reason "hidden" | "elsewhere" (another tab) | "stretch"
  | "offline"    // navigator.onLine was false; carries on when the `online` event fires
  | "failed"     // needs a tap: server, connection lost while "online", older save, file gone
  | "full"       // the browser refused to store more (QuotaExceededError)
  | "damaged"    // the check found bad parts; needs "Fetch those again" (design 52)
  | "done"
```

- **The area record stays the only record of progress.** `stored` and `tiles.done` are written in the same step as each part (`mapStore.ts:101-108, 154-163`), so progress never runs ahead of what is stored (rule 2). Jobs store only what was asked for and how it ended.
- **Why a stop happened** comes from `abort(reason)` (`"hidden" | "person" | "cancel" | "elsewhere"`). It is checked before any error is classified. An error after the page was hidden at any point during that fetch counts as `held: hidden`, never `failed`. This covers iPhone fetches failing on resume.
- **Sorting errors:**
  - `signal.aborted` → by reason
  - `QuotaExceededError` → `full`
  - network-type error with `navigator.onLine === false` → `offline`
  - network-type error while online → `failed` (no `online` event will come, so a promise to carry on by itself would be false)
  - everything else → `failed`, with words from `errorWords.words` (already on fix-maps-2)

### 2.3 Saving job state

- A new small IndexedDB database, `slotName("hutbook-map-jobs", slot)`, version 1, with one store `jobs` keyed by area id.
- **Why a separate database:** bumping `hutbook-maps` from version 1 to 2 (`mapStore.ts:73`) would be blocked by another open tab on the old version, and `MapStore` has no `onversionchange` handler.
- **Fields:** `{ id, kind: "trip"|"file", name, tripId?, info?: AreaInfo, want: "run"|"pause", state, reason?, words?, queuedAt, endedAt?, seen }`.
  - Keeping `info` (the area-list entry) lets an area file carry on without fetching the list again.
  - If the build changed and the old file is gone (404), the job fails with "This area has a newer map. Choose it again in Offline maps."
- **Written only when the state changes, never for each part.**
- **On open, the job store is matched against `mapStore.areas()`:**
  - area gone → drop the job
  - area complete and `isUsable` → `done`
  - area complete, not checked → `checking`
  - `want: "run"` and not finished → `queued`
  - an ending (`done`, `failed`, `damaged`, `full`) with `seen: false` → show its notice again
  - endings already seen → delete

### 2.4 Queue and controls

- **One job at a time.** `fetchTiles` already runs 6 requests side by side (`tripArea.ts:274`). Two jobs would split the bandwidth and interleave IndexedDB writes. The others wait, first in first out.
- **API used by screens:**
  - `enqueueTripMap(tripId, name, plan)`: runs `prepareTripArea` straight away, then waits its turn
  - `enqueueAreaFile(info)`, `pause(id)`, `carryOn(id)`, `fixDamaged(id, tiles)`
  - `removeMap(id)`: **stop, wait for the loop to end, then `mapStore.remove`**. This fixes the bug in section 0, item 5.
- **Refactor needed in `tripArea.ts` / `areas.ts`, with no change in behaviour:**
  - Split `saveTripArea` (`:174-211`) into `prepareTripArea(...) → SavedArea` and `fetchTiles(device, area, signal, onProgress)`.
  - Rename `downloadArea` (`areas.ts:151`) to `fetchAreaFile(device, info, signal, onProgress)`.
  - Give `checkTripArea` (`:356`) an optional `signal`.
  - Move the `visibilitychange` listeners and the `setDownload`/`clearDownload` calls out of these workers into the runner. The workers become plain "fetch and store" functions.

### 2.5 How screens get updates (events, no polling)

- `state.ts` keeps today's design (`areas.ts:106-115`): a version counter, a listener set, and `useSyncExternalStore`.
- `useDownload`, `useDownloads` and `downloadOf` in `areas.ts` stay as thin wrappers over `state.ts`, so `TripMap.tsx:38` and `GettingView.tsx:39` barely change. Only their `state === "running"` checks learn the new state names.
- **The frame subscribes through `useJobsSummary()`.** Its snapshot only changes when the state changes or the whole percent changes, so the frame redraws at most about 100 times per download, not 6,000. That keeps the existing "progress only to screens that show it" saving. It also limits the screen-title MutationObserver (`screenFocus.ts:33-34`), which runs on every text change.
- **The runner listens to:**
  - `visibilitychange`: hidden → stop with reason "hidden" and release the lock; visible → carry on
  - `pageshow` with `persisted` (back/forward cache)
  - `online` and `offline`
  - `subscribeStretch` (`stretch.ts:35`)
  - lock grants and BroadcastChannel messages
- No `setTimeout`, no retry delays (rule 6). A carry-on that fails again simply waits for the next event or tap. It never loops.

### 2.6 How it fits Storage, Transport and Power

- The runner receives what it needs instead of importing it: `{ store: MapJobStorage (the MapStore methods it uses), jobs: JobStore, fetchSource, power, locks?, channel?, events }`.
- That lets unit tests run in Node with in-memory fakes (vitest has no IndexedDB here, and adding `fake-indexeddb` would be a new dependency).
- `fix-boundaries` has no commits yet. When it lands Storage/Transport, `MapStore` implements Storage and the runner's types are renamed. No logic changes.
- Keeping the screen on goes on `Power` in `packages/core/src/interfaces.ts:38` as `keepScreenOn(): Promise<{ release(): void } | null>`, added only after fix-boundaries merges.

## 3. Telling the person

### 3.1 In-app notice (build now)

- New `apps/web/src/DownloadNotice.tsx`, in the frame. Mount it at `App.tsx:97` next to `<UpdateBanner />`, inside one fixed stack `.frame-notices`, so the two notices sit on top of each other instead of in the same spot.
  - The `.notice.banner.floating` CSS (`styles.css:895-918`) moves onto the stack.
  - The page bottom padding (`:916`) must allow for two notices.
- **Never shown:**
  - while the app is locked (`App.tsx:64-76` already leaves it out; trip names must not show there)
  - in first run
  - on the emergency screen (match `App.tsx:106`)
  - on the job's own screen: `savemap` with the same `tripId` for trip maps, `maps` for area files. That screen already shows everything.
- **Two parts:**
  - **A progress line, not announced:** plain text with a "See it" link (44 px) to `saveMapHref(tripId)` or `hrefFor("maps")`. On tablets lying down, CSS moves it into `SideMenu.tsx` above `StoredLine` (`:40`), next to "what is stored where".
  - **An ending notice, announced:** one region with `role="status"` that is **always mounted**, where only the text changes (the pattern from commit ae4908f). Use polite announcements; a background download isn't urgent. It never moves focus. It stays until OK or until the person opens that map. No timer hides it.
- Several endings queue up and show one at a time. Being "seen" is saved so they survive a reload.
- I found no toast design in designs 1-56. The only frame pattern is `UpdateBanner`, so this follows it.

### 3.2 Proposed wording (owner question 7)

`{device}` comes from `deviceWord()`. `{name}` is the trip or area name. Area files say "{name}" where trip maps say "the map for {name}".

| State | Where | Words |
|---|---|---|
| running (trip) | line | "Saving the map for {name}: {done} of {total} parts." **See it** |
| running (file) | line | "Saving {name}: {stored} of {bytes} MB." **See it** |
| queued | line, added | "Then the map for {name}." |
| preparing | line | "Getting ready to save the map for {name}." |
| checking | line | "Checking the map for {name}: {done} of {total} parts." |
| held: hidden (on return, before it carries on) | line | "Paused while {APP} was in the background. Carrying on now." |
| held: elsewhere | line | "The map for {name} is saving in another window of {APP}." |
| held: stretch | line | "The map for {name} waits while Stretch mode is on." **Carry on** |
| offline | line | "The map for {name} waits for internet. It carries on by itself when you're back online." |
| paused | line | "The map for {name} is paused at {done} of {total} parts." **Carry on** |
| failed | notice | "The map for {name} stopped. {words} Nothing saved is lost." **Try again** · **See it** |
| full | notice | "This {device} is full. The map for {name} stopped at {stored} MB. Nothing saved is lost." **See space** (Offline maps) |
| damaged | notice | "{n} parts of the map for {name} are damaged. Don't set off yet." **Fix it** |
| done (trip) | notice | "The map for {name} is ready. Every part was checked on this {device}." **Open it** · **OK** |
| done (file) | notice | "{name} is saved on this {device}. It opens without internet." **Open it** · **OK** |
| Update banner while a job runs | `UpdateBanner.tsx:22` | "A new version of the app is ready. Reloading pauses the map download. It carries on after." **Reload** |

Words already on screens that change:
- `SaveTripMap.tsx:239-240` → "With {APP} closed or locked: It waits, and carries on when you open {APP} again."
- `AreasScreen.tsx:194` "Open its trip to carry on" → a **Carry on** button in the row.
- `SaveTripMap.tsx:226` and the `BEFORE` lists stay as they are; they are still true.

### 3.3 System notifications: not now

- **No need while the app is visible.** The in-app notice covers it.
- **Phones can't use them for this.** With downloads stopping when hidden, there is nothing to report while the app is away. On iPhone the page is suspended anyway, and notifications only exist for installed apps on iOS 16.4+, through `registration.showNotification`, with permission asked after a tap. On Android Chrome, `new Notification()` from a page throws; it has to be `registration.showNotification`.
- **Desktop is the only real use,** and only if the owner says yes to question 3.
- **If built later:**
  - an opt-in "Tell me when a map is ready" switch, with permission asked only when that switch is tapped, never on load
  - a `notificationclick` handler through workbox `importScripts` in `vite.config.ts`
  - words: "Map for {name} is ready." / "Map for {name} stopped. Open {APP} to carry on."
- The app badge API needs notification permission on iOS. Not now either.

## 4. Battery and data

- **Rule 6 (no polling or timers):** carrying on only happens on open, visible, `online`, or a tap. Progress is grouped by count, never by time.
- **Stretch mode (D23)** holds every automatic carry-on, the same way `network.ts:52` holds automatic checks. A tap still works.
- **"Location only when I tap"** isn't affected; downloads don't use GPS.
- **Wi-Fi or mobile data:** design 48's question stays. Where `navigator.connection` exists (Chromium; on Android it gives `type`), add one extra check: when carrying on by itself with more than 100 MB left and `type === "cellular"` or `saveData`, hold and say "You're on mobile data. The map for {name} waits until you tap Carry on." On iPhone and Firefox there is no such signal, so the first-download question stays as it is (owner question 2).
- **Space:**
  - `AreasScreen` already checks `storage.estimate()` (design 36, `:130-143`). Add the same check to the trip-map path before it is queued, worded as "about", because the size is an estimate.
  - Running out of space part-way gives `full`.
  - `persist()` is already requested when the device opens (`device.ts:46`). Don't ask again (Firefox shows a prompt for it).
- **Keeping the screen on:** only as an opt-in switch on the save-map and offline-maps download views: "Keep the screen on until it's done" / "Uses more battery. Downloads stop when the screen locks."
  - Released on done, fail or pause. Asked for again on visible, since browsers release it when the page is hidden.
  - Behind `Power`.
  - From my knowledge (unchecked): Chrome 84+, Safari 16.4+ (installed iPhone apps reportedly only from iOS 18.4), Firefox 126+.
  - Owner question 4.

## 5. Failures and edge cases

| Case | What happens |
|---|---|
| Network drops, then comes back | `offline` (onLine false) carries on when `online` fires. A failure while "online" (for example a Wi-Fi login page) is `failed` and needs a tap, plus it tries again the next time the app comes to the front. One try per event. |
| Running out of space | The write that failed changes nothing. `full` notice. "Remove a map" in Offline maps frees space, and the tap carries on. |
| App update during a download | The banner words change (section 3.2). Reload ends the page; each part is stored whole, and the saved job carries on when the app opens. The service worker has no runtime caching (`vite.config.ts:101`), so `/tiles/` and `/maps/` requests go straight to the network. Nothing to change there. |
| Two tabs | Web Locks: `navigator.locks.request(slotName("hutbook-map-download", slot), ...)` held while a job runs, released on hide. A tab that is waiting gets the lock when the other tab closes or hides, so it takes over without polling. A BroadcastChannel with the same name carries progress and "jobs changed" to the other tab. If `navigator.locks` is missing, behaviour stays as today (one tab). |
| Trip archived mid-download | Carry on (maps are a cache, not trip data). The notice links to the trip; archived trips can still be opened (`Home.tsx:46`). If the plan can't be opened, it links to Offline maps instead. |
| Map removed mid-download (Offline maps, or "Delete everything on this phone") | `removeMap` stops the job, waits, then removes. The wipe in `platform/wipe.ts` must call `stopAllJobs()` first. Removing a map is allowed (D13 "Areas are a cache"); "archive, never delete" covers trip data. |
| Damaged parts | The runner runs `checkTripArea` itself after every finish, with a stop signal. Leaving or returning never starts a second check. `damaged` leaves `tiles.bad` set (`tripArea.ts:377`), so every screen still says "not ready". Fetching again stays a tap (design 52). |
| Older saves without a tile list | `failed` with the existing words "Choose an area again". |
| Test device slots (`?device=b`) | The job database, lock name and channel name all go through `slotName`. `state.ts` keeps one store per slot (the frame reads `deviceSlot()`). |
| Page frozen without a hide event | On `pageshow`/visible, any job still marked running with no live loop is matched against the store again and marked held: hidden. |

## 6. Accessibility

- One always-mounted `role="status"` region for endings, and only its text changes. The progress line is not a live region, so it doesn't speak every percent. Its text is also in the link's accessible name ("See the map download for {name}").
- Focus is never moved. `useScreenFocus` keeps working because the notice has no `h1`.
- Buttons use `.outline-button` (`min-height: var(--touch)`, 44 px). The OK button is "OK" for the notice.
- Colours come from theme variables only (`--highlight`, `--line`, `--red` for full, damaged and failed). It works on the true-black trail screens. Motion is the existing `appear`, under `MotionConfig reducedMotion="user"`.

## 7. Testing

**Unit tests (vitest, Node, fakes):**
- `jobs/machine.property.test.ts` (fast-check), over random event sequences:
  - at most one job `running`
  - nothing is written after `cancel` resolves
  - a hidden or person abort never becomes `failed`
  - endings stay ended until `carryOn`
  - `done` only after `checking` passed
- `jobs/runner.test.ts` with an in-memory `MapJobStorage` and a fake source:
  - the queue runs in order
  - remove during a run (the bug from section 0)
  - quota error gives `full`
  - offline then `online` carries on
  - stretch holds automatic carry-on
  - reconciliation on open, for every stored state
- `jobs/state.test.ts`: the summary snapshot only changes on whole percents or state changes.

**Playwright (chromium + webkit). Use `page.route` for `/maps/**` and `/tiles/**`; tests must never reach Protomaps:**
1. **Area file across screens:** serve about 12 MB of bytes with Range support, slowed. Start, open Trips, then a trip. The line updates. "Saved on this…" arrives in the status region and focus stays put.
2. **Offline:** `context.setOffline(true)` gives the waiting words; `false` carries on and finishes.
3. **Reload part-way:** carries on when the app opens, and the route sees a `Range: bytes=N-` with N > 0.
4. **Two tabs in one context:** only one fetches; the other says "another window"; closing the first lets the second take over.
5. **Hidden:** override `document.visibilityState` and fire `visibilitychange` → held, then visible → carries on. This tests our logic only, not the platform.
6. **Remove mid-download:** the row is gone and stays gone after reload.
7. **Trip tiles:** needs a tiny PMTiles test file. Add a small generator in TypeScript in `apps/web/scripts/` that writes a valid PMTiles v3 archive (header plus one directory), with no new dependency (owner question 12). Then: save a trip map, leave, check runs on its own, "ready" notice.
8. **Device slot:** `?device=b` doesn't see device a's job.
9. **First-script size guard** (section 2.1).

**Playwright can't test:** real backgrounding, freezing or suspension, screen lock, app updates mid-download, the screen-wake switch, mobile data, or a real full disk.

**Real-phone checklist** (add to `docs/PHONE-TEST.md` beside "Background, iPhone/Android", lines 138-139). Run on iPhone Safari tab, iPhone installed app, Android Chrome tab, Android installed app, and desktop Chrome, Safari and Firefox:
- [ ] Start a ~100 MB map, use 3 other screens and another trip: progress line stays true, "ready" notice appears once, VoiceOver/TalkBack reads it once, focus doesn't move.
- [ ] Lock for 10 s, then 3 min, then unlock: it says it paused, carries on, and never showed "Saving" while locked.
- [ ] Switch apps for 1 min and come back: same.
- [ ] Airplane mode on and off mid-download: waits, then carries on by itself.
- [ ] Wi-Fi with no internet (a phone hotspot with no data): "stopped", needs a tap, no loop.
- [ ] Android: Wi-Fi to mobile data with >100 MB left: holds and asks.
- [ ] Nearly full phone: `full` notice, nothing broken, a removed map frees space.
- [ ] Deploy a new version mid-download, tap Reload: carries on from where it was.
- [ ] Two desktop windows: one downloads; close it and the other takes over.
- [ ] App lock on: no trip names in the notice on the lock screen.
- [ ] Screen-wake switch (if approved): screen stays on, turns off when done, battery drop noted per hour.
- [ ] Stretch mode: nothing carries on by itself.

## 8. Step-by-step plan

**Avoiding clashes.** fix-maps-2 already changes `AreasScreen.tsx`, `SaveTripMap.tsx`, `areas.ts` and `tripArea.ts` (error words). Its other stated work (one shared map, splitting world.json, strip coverage) probably also touches `MapView.tsx`, `OverviewMap.tsx`, `world.ts`, `TripMap.tsx`, `planArea`/`coverage`, and `vite.config.ts` (globPatterns). So:
- **Anything that edits existing map files starts only after fix-maps-2 merges**, rebased on main.
- Commits 1, 2 and 9 only add new files and can start now.
- Commit 10 waits for `fix-boundaries` (`interfaces.ts`, `platform/*`).
- Before starting, run `git diff --stat main...<branch>` on the locked worktrees (fix-leftovers, fix-cleanup, fix-routes, fix-pair-flake). Several sit on eab4393 and may have work in progress.

| # | Commit (each leaves tests passing) | Files | When |
|---|---|---|---|
| 1 | Pure job state machine with property tests | new `maps/jobs/machine.ts`, `machine.property.test.ts` | **Now**, agent A |
| 2 | Job store (IndexedDB) and its in-memory fake, with tests | new `maps/jobs/jobStore.ts`, `jobStore.test.ts` | **Now**, agent A |
| 3 | `state.ts` store; `areas.ts` download hooks become wrappers over it (same behaviour) | new `maps/jobs/state.ts`; `areas.ts:93-144` | After fix-maps-2 |
| 4 | Split the workers: `prepareTripArea`, `fetchTiles(signal, onProgress)`, `fetchAreaFile`, `checkTripArea(signal)`; screens call them the same way (no behaviour change) | `tripArea.ts:174-302, 356`, `areas.ts:151-248` | After 3, agent C |
| 5 | Runner: queue, stop reasons, events, stretch, matching against the store, `removeMap` (fixes the reappearing map), check step moved out of `SaveTripMap`; started from `loading.ts` | new `maps/jobs/runner.ts`, `runner.test.ts`; `loading.ts:20-23`; `Screens.tsx` (export `startMapJobs`); `SaveTripMap.tsx:77-90, 249-256`; `AreasScreen.tsx:24-29, 198-212`; `platform/wipe.ts` | After 4, agent C |
| 6 | Web Locks and BroadcastChannel | `runner.ts` | After 5 |
| 7 | Frame notice and notice stack, update-banner wording, hidden on lock, emergency and the job's own screen | new `DownloadNotice.tsx`; `App.tsx:97`; `UpdateBanner.tsx:18-33`; `styles.css:895-918` | Component can be built **now** against `state.ts` (agent B); wiring after 5 |
| 8 | Tablet line in the side menu; on-screen wording updates (design 49), "Carry on" in the area rows | `SideMenu.tsx:40`; `SaveTripMap.tsx:226-243`; `AreasScreen.tsx:185-212`; `TripMap.tsx:86-106, 143-164`; `GettingView.tsx:51-59` | After 7 |
| 9 | PMTiles test-file generator and e2e tests 1-8, first-script guard | new `apps/web/scripts/pmtiles-fixture.ts`, `e2e/mapDownloads.spec.ts` | Generator **now** (agent D); specs after 8 |
| 10 | Space check on the trip-map path; `navigator.connection` hold; `Power.keepScreenOn` and its switch | `SaveTripMap.tsx`, `runner.ts`, `packages/core/src/interfaces.ts:38`, `platform/power.ts` | After fix-boundaries, and only if the owner says yes |
| 11 | Docs: D37 in `DECISIONS.md`, notes on D13 and D14, phone checklist | `docs/DECISIONS.md`, `docs/PHONE-TEST.md` | Last, once wording is agreed |

**Risks:**
- Commit 5 is the big one. It changes who drives `SaveTripMap`'s states, so review designs 47-52 screen by screen.
- Frame redraw cost on low-end phones. The rough-progress snapshot is the defence; measure it.
- Web Locks behaviour in installed apps against tabs (separate storage on iPhone, shared on desktop Chrome).
- The PMTiles test file must match what `pmtiles` 4.5.0 can read.
- A waiting lock request held forever must not keep tabs from being thrown out (check in Chrome).
- `styles.css` is shared by every branch, so keep the CSS in one new block at the end.

## Questions for the owner

1. **New decision D37** ("map downloads carry on across screens, one at a time, by themselves when the app comes back or the internet returns, and tell you when they end"), plus notes on **D13/D14**. Their "stop when the app goes to the background" stays true; "Open this screen again to carry on" becomes "carries on by itself".
2. **Carrying on by itself:** OK on app open, visible and `online`? Hold in Stretch mode (recommended)? Hold on known mobile data with >100 MB left (Chromium only)?
3. **Pausing when hidden:** keep it (recommended), or let a download keep going while hidden for as long as the browser allows? That mostly helps desktop, does little on Android and nothing on iPhone, and reaches toward "nothing runs while the app is closed".
4. **Keep-the-screen-on switch** on the download views: it is not in the designs and costs battery. Yes or no?
5. **System notifications:** I recommend not now. If later: an opt-in switch, permission asked on tap only, and a service worker change through `importScripts`.
6. **Background Fetch:** not now. Later, for area files on Chromium only? It needs service worker changes and copying files into IndexedDB.
7. **Wording:** sign off the table in section 3.2, including using "parts" rather than design 49's "squares".
8. **Where progress shows on phones:** a floating line above the bottom menu (recommended), or a badge on the Settings tab?
9. **One download at a time:** OK?
10. **Ending notices stay after a reload until dismissed or the map is opened:** OK?
11. **First-script size check in CI** (a test only, no dependency): OK?
12. **PMTiles test-file generator script** (no dependency): OK?

No new dependency, server, `vercel.json` change or paid service is needed for commits 1-9 and 11.

### Critical Files for Implementation
- apps/web/src/maps/tripArea.ts
- apps/web/src/maps/areas.ts
- apps/web/src/maps/SaveTripMap.tsx
- apps/web/src/App.tsx (with apps/web/src/UpdateBanner.tsx and apps/web/src/loading.ts)
- apps/web/src/platform/mapStore.ts