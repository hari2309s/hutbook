# Decisions since ARCHITECTURE.md

Newest last. Each entry says what was decided, why, and what it costs.

## D1. Device identity is a stored Ed25519 seed

*22 December 2026. Agreed.*

Each device creates a 32-byte Ed25519 seed once, keeps it in IndexedDB behind the `Identity` interface, and passes it to Subduction's `createMemorySigner(seed)`.

- **Why:** a recovery file and "restore from a second phone" (decision 10) both need to copy the key. A non-extractable WebCrypto key would make that impossible.
- **Cost:** any script running on our origin can read the seed. A non-extractable key would stop it being copied out, but not stop it being used to sign while the script runs. Rule 5 (no third-party scripts at runtime) is the real protection either way.
- **Also:** call `navigator.storage.persist()`. Safari can clear storage for a site that is not installed after 7 days without a visit, so the recovery file matters.

## D2. Monorepo layout

*22 December 2026. Agreed.*

A pnpm workspace. `packages/core` is pure TypeScript (list model, trip file, interfaces) and runs in Node tests. `packages/webrtc` is the Subduction network adapter over a data channel, the piece a native shell would replace. `apps/web` is the React PWA. Internal packages export their TypeScript source directly, with no build step.

## D3. Animation with Motion

*22 December 2026. Agreed.*

Use `motion` (formerly Framer Motion) for list changes, reordering, screen changes and connection progress. Every animation respects the system's reduce-motion setting. Animations run only on user actions, never as background loops (battery rule).

## D4. Hosting on Vercel

*22 December 2026. Agreed. Nothing deployed yet.*

The PWA is a static site on Vercel. Phones need HTTPS for the camera and the service worker. Ask before every first deploy to a new place.

## D5. Supabase Realtime for "Both online" connection setup

*22 December 2026. Proposed, waiting for a yes. On hold: the phone test (docs/PHONE-TEST.md) comes first, as the brief asks.*

Vercel functions cannot hold a WebSocket open, so Supabase Realtime broadcast would introduce two online phones instead of a signaling server we run. It would carry only the compact connection details (about 150 bytes): no database, no login, no trip data.

- **Conflict:** rule 5 says no third-party requests at runtime. This would be an exception, used only on the "Both online" path and only when someone taps it.
- **What it sees:** that two phones met, the same as our own server would.
- **Cost:** free projects pause after a week without use, so the online path can fail until someone wakes the project. The hotspot and trip-file paths do not depend on it.

## D6. New designs and the Overpass font

*22 December 2026. Agreed.*

The designs in `design/` and the type rules in `CLAUDE.md` were replaced from the updated `hutbook-starter`. Overpass 400 and 700 replace Atkinson Hyperlegible and are bundled through `@fontsource/overpass`.

- Button and title labels get 1.5 px of top padding, because Overpass sits high in its line. *Changed 24 December 2026, the owner's choice:* it was 3 px; `CLAUDE.md` said about 1.5 px. One value, `--nudge` in `styles.css`, sets it everywhere.
- Codes people may type by hand use the phone's own monospace font, where capital I and small l look different. That needs no second bundled font.
- **Layout:** the sync test app now follows the design's screens, with a bottom menu: List (12-Packing), Sync (05-Sync), Trip file, and Settings (22-Settings, with the name field from 18-Name). The sync test page opens from Settings. Every screen stays mounted while hidden, so moving between them never drops a live connection.
- **One departure:** the QR code is 216 px as designed, but codes with many addresses (QR version 7 and above) grow to 264 px, so each square stays big enough for a phone camera.

## D7. Step 2 starts before the phone test

*22 December 2026. Agreed by the owner.*

The solo app (build order step 2) starts now, before the real-phone sync test, which the brief asked to come first. Risk: if the phone test fails, the sync paths under the trip screens may change. The trip model does not depend on how phones connect.

## D8. Trip model details

*22 December 2026. Proposed.*

- Each item also records `id`, `by` (device ID) and `addedAt`, so screens can show who added what. Fields are only added, per the data rules.
- A trip's first and last day are one value; the days are worked out from them. Items on days that drop out are kept and shown apart.
- Day titles are plain values keyed by date, so two people titling the same day never lose a whole day record.
- Your trip list (the personal document) starts from one shared first change, as the sync test list does, so two of your phones merge into one list.
- Tests for the new screens are deferred at the owner's request.

## D9. Place suggestions: towns on the phone, more places online

*22 December 2026. Agreed by the owner.*

Typing a place suggests matches. Towns come from a list bundled with the app, so they work with no signal. While online, the app also asks our own Vercel function (`apps/web/api/places.ts`), which asks Photon for streets and smaller places.

- **Exception to rule 5 (no third-party requests):** only while someone types in a place field, online, after a pause in typing. The phone talks only to our own address; Photon sees our server, not the phone. Nothing is stored or logged.
- **What leaves the phone:** the typed text and the phone's language. Nothing about the trip.
- **Data:** towns from GeoNames `cities15000` (CC BY 4.0, 34,304 places, about 600 KB compressed, in the offline cache), rebuilt by `apps/web/scripts/places.py`. Online places are OpenStreetMap data (ODbL) through komoot's public Photon server, which is free under fair use and can be slow or refuse. Both are credited under the suggestions.
- **True positions:** coordinates are stored exactly as the source gives them, with the source's name, and shown as "Position from …". A picked place is stored once (`where` on a trip, `place` on an item); typing after a pick drops it.
- **If Photon stops being suitable:** swap the function's upstream. The phone doesn't change.

## D10. First run and the recovery file

*22 December 2026. Proposed.*

Follows architecture decision 10. A new phone opens on Welcome, then the name, then "If you lose this phone" (designs 17 to 20).

- **The recovery file** holds this phone's key, its name and every document on it: the trip list, every trip (archived ones too) and the sync test list. *Changed 25 December 2026 (D40):* it is locked with a passphrase unless the person turns that off; an unlocked file still says anyone with it can open the trips. It uses the trip file's outer layout with `kind: "recovery"`, so damage is caught the same way.
- **Restoring** happens only from Welcome ("I already use it on another phone"). It merges the documents and replaces this phone's key with the file's, then reopens, so the phone carries on as the one that saved the file. Two phones should not use the same key at once; with a second phone (step 4) each will have its own.
- **"Saved"** only means the file was handed to the share sheet or download. Settings shows when that last happened. Your trips shows a warning until it has happened once.
- **Not built yet:** "Add a second phone" and "My other phone" show as not ready. They need syncing trips between phones, which comes with small groups (build step 4). "I have an invite" is left out until invites exist.

## D11. Saved tickets

*22 December 2026. Proposed.*

Design 27-Ticket. Any plan item can hold files: a ticket PDF, or a photo of one.

- **Where files live:** in phone storage (IndexedDB, `hutbook-files`), as the data rules ask. The plan only names each file (`files` on an item: name, type, size, who, when). The file is stored first; only then does the plan name it, so a plan never names a file this phone failed to store.
- **Size:** at most 20 MB a file. The screen says "Not passports or card details."
- **Showing it:** a photo shows in the page, with "Make the code bigger" filling the screen on white for a scanner. A PDF opens in the phone's own viewer ("Open the original PDF"). The app never reads codes out of files.
- **Honest facts:** Planned (the time people typed, with its time zone), Checked (never, until someone checks), Added by, and On this phone ("Yes. It opens with no internet." only if the file is really here).
- **Between phones:** the recovery file carries tickets. A trip file does not yet, so another phone sees the ticket is listed but not on it, and says whose phone it is on. Sending files between phones comes with syncing (step 4).
- Files are archived, never deleted.

## D12. Export as a readable page

*22 December 2026. Proposed. Saving as a file agreed by the owner, 24 December 2026.*

Trips export as one plain web page: no script, no network, system fonts, readable in any browser and printable. It holds every day, item, time and time zone, who added what, positions with their source, and the names of saved tickets (not the files). Archived items are counted, not shown.

- **One trip:** "Save as a page to read or print" hands the page to the share sheet, or downloads it, like the other pages. *Changed 24 December 2026, agreed by the owner:* a trip page is saved as a file, not opened in a new tab. It used to open in a new tab from a `blob:` link, but such a tab runs at the app's own address, beside the device key and trips, and a trip can come from someone else's file. Opened from Files or Downloads, the page has no such access. The page also forbids scripts and requests itself.
- **All trips:** "Save all trips as a readable page" on Your trips, archived trips last.
- It is a copy: the page says changes there don't go back into the app. A trip file or recovery file is still the way to move or restore trips.

## D13. Offline maps

*22 December 2026. Agreed by the owner: Vercel Blob via our domain, maplibre-gl 6.23.1 and pmtiles 4.5.0.*

- **Data:** areas are PMTiles files cut from Protomaps' daily OpenStreetMap build with `scripts/map-area.sh`. Lines are drawn exactly as the data has them. No contours yet: the build has no elevation data (open question in ARCHITECTURE.md).
- **Hosting:** Vercel Blob, reached only through `hutbook.vercel.app/maps/` (a rewrite). Steps in docs/HOSTING.md.
- **On the phone:** each area is stored as 4 MB pieces in IndexedDB (`hutbook-maps`), with progress written in the same step as each piece, so "136 of 340 MB" never runs ahead of what's stored. A stopped download carries on with a range request. Downloads stop when the app goes to the background, and the screen says so. Areas are a cache: "Remove" deletes them.
- **Drawing:** our own style, in the app's colours only. Water is a pale grey-green with a darker edge, never blue. Rivers have their own grey line and italic labels. Paths are dashed. The saved area's edge is a dashed outline. The source and build date show under every map.
- **Labels** use Noto Sans glyphs (OFL) bundled from Protomaps' assets: Latin, Greek and Cyrillic. This departs from "Overpass for everything": MapLibre needs glyphs in its own format, and building them from Overpass needs a separate tool. Labels in other scripts don't draw.
- **Where am I:** one GPS reading per tap (`Location` interface), never a watch. It shows the source, time and accuracy, and warns when the position is outside the saved map. No distances: the architecture asks for distance along the trail, which needs trails we don't route yet.
- **Note, 24 December 2026 (D37):** downloads still stop when the app goes to the background. A stopped area file now carries on by itself when the app is back in front, opens again, or the internet returns. Offline maps rows have a Carry on button.

## D14. Save the map around any trip

*22 December 2026. Agreed by the owner: any area, on demand.*

A trip with places offers "Save the map for this trip". The app takes a box around the trip's places (at least about 6 km across, plus a margin) and saves every map tile in it, from world view down to street level (zoom 14). Bigger zooms enlarge zoom 14. (Zoom 15 since D42.)

- **Source:** Protomaps' daily OpenStreetMap build (build.protomaps.com), read with range requests. Phones only ask our own address: `vercel.json` rewrites `/tiles/…` to Protomaps; Vite's proxy does the same locally. This adds to the D9 exception: map data passes through our server, and Protomaps sees our server, not the phone.
- **Risk:** Protomaps' public builds are free but not promised for app traffic, and old builds are removed. If that becomes a problem, point the rewrite at our own copy (Vercel Blob, D13); the phone doesn't change.
- **On the phone:** each tile is stored with the area's progress in one step, so "N of M parts" never runs ahead of what's stored. Before calling the map complete, the app checks every tile is really stored. Saving carries on from what's stored, and starts again if the box or the build changed, so one map never mixes two dates.
- **Limits:** at most 6,000 tiles (about 150 km² at street level). Larger trips are refused, not trimmed. Saving stops when the app goes to the background.
- **Drawing:** a missing tile draws as empty, never invented. Places outside the saved box are counted under the map.
- **Note, 24 December 2026 (D37):** saving still stops when the app goes to the background. It now carries on by itself when the app is back in front, opens again, or the internet returns. The check (design 50) runs even if you have left the save-map screen, and a map saved in full but never checked is checked when the app opens.

## D15. Offline check on each trip, and the emergency page as a draft

*22 December 2026. The owner chose: use the design's emergency text, marked as a draft. 24 December 2026: the owner agreed it shows only in local builds with `HUTBOOK_DRAFTS=1`, until a rescue organisation has reviewed it.*

**Offline check (design 06).** Each trip page ends with "Ready to go offline" or "Not ready to go offline yet". Each line is checked on this phone when the page opens, never assumed:

- **The plan:** stored on this phone.
- **Map:** a saved map covers every place in the trip (D13, D14).
- **Tickets and photos:** every attached file is in this phone's storage.

The design also checks a satellite beacon, emergency numbers, a trusted contact and weather. Hutbook can't check those yet, so the page names them as unchecked instead of ticking them. The design says each item "is opened with the network off". A web app can't turn the network off, so the page says what it really does: "from this phone's storage only".

**Emergency page (design 15).** The wording is copied from the design, with one exception: the design's Greenland police number is left out, because it is wrong anywhere else. The page carries a "Draft: not reviewed" note. It only appears in builds where `__SHOW_DRAFTS__` is true: those made with `HUTBOOK_DRAFTS=1`, on a developer's own machine. No deploy sets it, previews included (changed 24 December 2026: previews used to show it). It stays out of production until a rescue organisation has reviewed it (rule 4). *Agreed by the owner, 24 December 2026.*

**Where the position comes from (L8).** *24 December 2026, wording approved by the owner.* Under the position: "From this phone's location, at 14:05.", in bold Overpass, with the position's own time as this phone shows times. The page only ever finds its position from this phone's location, one reading per tap. If it ever takes one from elsewhere (a saved place, another phone, a typed position), that needs its own wording from the owner first.

Open points for the owner:
- "There is no phone signal on this trail" is the design's sentence, but the app doesn't know that. It needs a wording that doesn't claim it.
- Should the page give local numbers per country?

## D16. Emergency numbers looked up while planning

*22 December 2026. Agreed by the owner: live lookup while the trip is planned.*

While a trip is open and the phone has internet, the app finds the countries of the trip's places. It uses the town list already on the phone, so this step works offline. For each country it asks our server, `/api/emergency?country=XX`. The server asks Wikidata for that country's "emergency phone number" entries and what each is for (police, ambulance, fire, or other). The answer is saved in the trip document as one value per country, with the source and date. Every phone in the trip then has it, and it works with no signal.

- **Privacy:** like D9, Wikidata sees our server, not the phone, and nothing is stored or logged on the server.
- **When:** once per country per app session. Numbers are looked up again after 30 days. No timers.
- **Shown:** on the emergency page, one call button per number, with "From Wikidata, looked up <date>. Public data, not checked by a rescue organisation". It also appears as a line in the offline check.
- **Draft:** like D15, all of this only runs where `__SHOW_DRAFTS__` is true. Nothing is looked up or shown in the released app.
- **Data quality:** Wikidata is edited by the public, and gaps were found on 22 December 2026:
  - Japan lists 119 as fire only, but it is also the ambulance number.
  - Greenland lists only 112.
  - Belgium lists 102 with no purpose given.

  Review it before release: either check a list ourselves, or keep showing the source next to every number.

## D17. A world map under the trips, bundled with the app

*23 December 2026. Asked for by the owner, to match designs 01, 02 and 21.*

Your trips, a trip without a saved map, and the empty trips screen all open with a world map, as the designs do. The map comes from Natural Earth 1:50m, which is public domain: land, country borders, lakes and big rivers. It ships with the app (`public/overview/`, one file per layer, 2.3 MB in all, 0.7 MB compressed), so it works with no network. It is built by `apps/web/scripts/overview.py`. The script keeps only the shapes and writes positions to 3 decimals (about 100 m), which is finer than the 1:50m data itself.

- **Places:** each sits exactly where its source put it. On Your trips, tapping a place opens its trip.
- **Lines:** a trip's stops, in day order, are joined by dashed straight lines labelled "Straight lines, not the route". Real routes would need routing data we don't have (rule 3).
- **Zoom:** it stops at zoom 7, where 1:50m runs out of detail. A trip with a saved map (D13, D14) shows that map instead.
- **On screen:** the caption reads "Map: Natural Earth", with a scale bar.

## D18. Your position on every map, and an online map on Here

*23 December 2026. Asked for by the owner.*

- **Position:** the GPS is asked only when someone taps "Where am I", on the overview map or on Here (rule 6). The position is kept in memory for this visit and shown on every map as "You, 14:20" (rule 2). It is never stored or sent.
- **Here:** if a map saved on this phone covers the position, that map is used. If not, and the phone has internet, an online map is read from Protomaps' build through our own address (D14), labelled "Needs internet, not saved on this phone". With no internet, only the coordinates are shown.
- **Internet indicator:** the top bar shows a globe, green with internet and grey and struck through without. Screen readers hear the full words and the time of the check.

## D19. The app icon is the planner picture

*23 December 2026. Asked for by the owner.*

- **What:** an open planner with a calendar grid and a pen, in paper, grey and brown. It replaces the green square with three lines.
- **Where:** home screen icon, favicon, the top bar on every screen and the README.
- **Files:** the 512 px original is `apps/web/public/icons/icon-512.png`. `node apps/web/scripts/make-icons.mjs` makes the other sizes from it. The copies for phone home screens sit on white with room around the picture, because phones crop icons into shapes and iPhones fill see-through corners with black.
- **Exception to the look rules:** it is an illustration. The icon is the only one; screens still use no illustrations. Its colours became the app's colours in D20.
- **Top bar:** the picture bounces gently once on each screen change, and repeats while the app is opening. Nothing moves in between (rule 6). It stays still with "reduce motion" on.
- **Open:** where the picture came from and its licence. If it is from an icon site, it may need a credit line or a paid licence before release.

## D20. The app's colours come from the icon

*23 December 2026. Asked for by the owner, with new designs in `design/` (kept on the owner's computer only).*

- **Colours:** slate `#464E57` for actions, routes, lines and secondary text; ink `#24282D` for text; clay `#B88E78` for trip days, map stops, the header bar and the active tab; paper `#E6DDD3` for the menu and date squares; page `#EEE9E3`; light `#F7F2EC` for cards and maps; soft clay `#D8C8BB` for selected cards and soft dividers; water `#C4C1BC`; red `#A3182C` for warnings only. They replace green, ink, muted and lines from the first designs. CLAUDE.md says so.
- **Text on clay is always ink.** Clay is never used as a text colour on light backgrounds, where it would be too faint to read.
- **Edges:** buttons, fields and the title boxes have a 1.5 px slate edge; the header has a 2 px slate line, and the trip table 2 px.
- **Maps:** land light, sea and lakes water, coast and rivers `#AFA69C`, borders dashed `#8E857C`. Stops are clay dots with an ink ring. Straight lines between stops stay dotted and labelled, never drawn as a route (rule 3).
- **Over the world map** (Your trips, a trip without a saved map) the top bar has no band, as in designs 01 and 02. The clay band fades back in as the map scrolls away. Where the browser can't tie that to scrolling, the band stays.
- **Welcome** (design 17) has no top bar: the icon and the name sit on a clay band.
- **The QR code** keeps a white background, so phone cameras read it reliably.
- **Not taken from the new designs:** night mode (a setting in design 22). It is not built; when it is, the design gives black with clay `#CFA893` for the route.

## D21. An optional account, only to keep a copy online

*23 December 2026. Asked for by the owner: Google and email sign-in and sign-up, with screen 17. Chosen: optional backup, Supabase Auth.*

- **Optional.** The app opens, plans and syncs with no account and no signal, as before (rule 1). Decision 9 in ARCHITECTURE.md (no accounts, a key on the phone) still holds: the account never replaces the phone's key.
- **What it does:** keeps one copy of your trips online, the same contents as a recovery file (D10), so a new phone can get them back. Back up now replaces it. It is not updated on its own (rule 6).
- **Sign-in:** Google, or email and password (at least 8 characters), through Supabase Auth. Sign-ups by email must confirm the address before they count (rule 2). Forgotten passwords get a reset link.
- **Through our own address** (rule 5): the phone talks to `/sb`, and `api/sb.ts` passes only Supabase's sign-in and storage requests on, keeping and logging nothing. Google's own sign-in page is the one place the phone leaves our address, and only when someone taps Continue with Google.
- **Battery** (rule 6): the session is not refreshed on a timer. Supabase's code loads only for someone who signs in or already has.
- **Privacy, said on screen:** the copy sits on Hutbook's server, for that account only. *Changed 25 December 2026 (D40):* it is locked on the phone with a passphrase only the person knows before it's sent, so neither the server nor anyone who gets into the account can open it. Copies saved before then aren't locked, and are replaced by the next back-up.
- **Hidden until set up:** with no `VITE_SUPABASE_ANON_KEY`, no account parts show. Setup steps: `docs/SUPABASE.md`.
- **Open before release:** an email-sending service for confirmations (Supabase's test sender allows only a few an hour); the size limit of an upload through `api/sb.ts`, untested with large ticket files; Google's sign-in branding rules against our no-logo, no-colour look.
- **Screen 17** now says "No account needed." instead of "No account, email or password."

## D22. A dark theme

*23 December 2026. Asked for by the owner, from the dark designs in `design/dark/`.*

- **Colours:** as in CLAUDE.md. Clay leads: main buttons, the header, trip days, ticks and the active tab are clay with near-black `#1C140F` on them. Cards, fields and the menu are warm dark browns, with cream text.
- **Named roles:** CSS colours are named by what they do (`--action`, `--on-action`, `--muted`, `--line`, `--field-edge`, `--menu`, `--date`…), so one block swaps the theme. Components never fix a colour; drawings that can't read CSS (maps, animated switches and ticks) take theirs from `platform/theme.ts`.
- **Choosing:** Settings → Colours: Automatic (follows the phone's setting), Light or Dark. Kept on the phone. The phone's change is listened for, never polled (rule 6). A small script in `index.html` picks the theme before the first paint, so nothing flashes.
- **Maps** redraw in the theme's colours when it changes: deep clay land, dark water, cream routes and stops.
- **Not yet:** true black on the trail screens (stretch mode, D23, does it for the whole app). Night colours after sunset came later (D26). QR codes stay dark on light.

## D23. The battery plan and stretch mode

*23 December 2026. Agreed by the owner: read the battery from the phone, and give a figure for stretch mode where one can be measured.*

- **The level** comes from the phone where it tells web apps (the Battery Status API, Chrome on Android), behind the `Power` interface. iPhones don't, so there people set the level with − and + and tap "Note this level". The estimate starts only from a level the phone gave or someone noted, never from the number still being set.
- **Readings** are noted when the app opens, when it comes back to the front, and when the phone reports a change: never on a timer (rule 6). They are kept on this phone (`hutbook-battery`, the last 300), never in a trip.
- **The rate** is measured, never assumed: pairs of readings in a row from the last 72 hours, not charging, the level not rising, at most 24 hours apart. There is no estimate until there are two hours and a 2% drop to go on. The rate for the mode the phone is in comes first.
- **Each evening** is 21:00. "Not enough" when an evening falls below 10%.
- **Stretch mode:** true black behind everything, with clay kept for actions and edges, and the dark theme forced. The app stops checking for internet by itself (a tap still checks) and holds syncing until it's turned off. Its figure ("2% an hour, against 4% without") shows only once both modes have readings.
- **Location** stays "only when you tap" (D17). It is shown, not offered as a switch, and without design 36's "about 1%", which isn't measured.

## D24. Hut details written by people on the trip

*23 December 2026. Agreed by the owner: people fill it in.*

- **No hut database.** A stay on a trip marked Far from roads has "Hut details": sleeps, water, heat, toilet and phone signal, written by anyone on the trip. Each detail is one value with who wrote it and when, replaced whole, so two people changing different details both keep theirs. Added to the plan as `huts`, keyed by the stay. Undo and What changed cover it.
- **How far:** a straight line from where the phone last was, found only when tapped (rule 6), with the time and accuracy. It says "not along the trail": there's no trail to measure along (rule 3). No walking time or climbing.
- **Never:** a hut book shared beyond the trip. Strangers never read it (D27, the owner's call, 26 December 2026).

## D25. The climb: a GPX track, with heights saved while online

*23 December 2026. Agreed by the owner: AWS Terrain Tiles for heights, saved while the trip is planned; the line comes from a GPX track people load.*

- **The line** is a GPX file someone loads for a day (track points, or route points if there's no track), thinned to points about 50 m apart, each a real point of the file. It's kept on this phone in its own IndexedDB database (`hutbook-tracks`), never in a trip (data rule). Each phone loads its own copy.
- **Heights** come from Terrain Tiles (Mapzen's elevation data on AWS, Terrarium PNGs, zoom 12, about 30 m detail in most places). Phones ask only our own address, `/heights/…`, which `vercel.json` passes on (Vite's proxy does the same locally), so AWS sees our server, not the phone. This adds to the D9 and D14 exceptions. Heights are read once, when the track is loaded online, and only the height at each track point is kept, so the climb works offline. At most 120 tiles a track.
- **Drawing:** straight lines between the real samples, never smoothed. Climbs and descents ignore changes under 5 m, so noise doesn't add up. "Steepest" is the 500 m stretch that drops most.
- **Where you are:** one GPS reading when tapped (D17), matched to the nearest track point. More than 500 m off the track, it says so and shows the whole day.
- **Sunset** is worked out on the phone (the NOAA approximation) for the end of the track, and shown by the phone's clock. Midnight sun and polar night are named.
- **Credit:** the screen names Terrain Tiles and when the heights were read. Before release, check the attribution its sources ask for (ARCHITECTURE.md's open question).
- **Not yet:** river crossings and your own notes on the profile, and a walking time.

## D26. Night colours after sunset

*23 December 2026. From design 22.*

- **A switch in Settings → Colours**, kept on the phone. When it's on, the app is dark from sunset to sunrise, whatever the Colours choice; by day the choice applies.
- **Where:** a trip under way today (today's last stop with a place, or the trip's main place), else the last position found when someone tapped Here this visit. GPS is never asked for it (rule 6). With neither, it says so.
- **When:** sunrise and sunset are worked out on the phone (NOAA approximation, `sun.ts`, also used by the climb). Midnight sun counts as day and polar night as night.
- **No timers** (rule 6): it's worked out when the app opens, comes back to the front, or changes screen. Open on one screen across sunset, it changes at the next of those.
- **Remembered:** the last answer and when it runs out (the next sunrise or sunset) are kept on the phone, so the colours are right before the first paint and after a reload, when this visit's GPS fix is gone.

## D27. The hut book, inside the trip

*23 December 2026. From design 34, building only the choice design/README.md allows.*

- **Only people on this trip read it.** Each stay on the trip has its own hut book: pages with the text, who wrote it, when, and the day. Added to the plan as `hutBook`, keyed by the stay, then by page. It syncs like the rest of the trip.
- **Pages are only added.** Undo in What changed archives a page; nothing is deleted.
- **The hut screen** shows the newest page under "Latest in the hut book", with a button to read or write in the book.
- **Strangers never read it** (the owner's call, 26 December 2026: "this is not something strangers can read, it's as simple as that"). Design 34's "Anyone who saves this hut" and pages from strangers who stayed before won't be built, so no hut document outside a trip, no moderation and no server are needed. The screen keeps its one fixed card, "Only people on this trip".

## D28. The emergency card stays on this phone

*23 December 2026. Agreed by the owner: this phone only.*

- **Kept on this phone only:** never in a trip, never synced, never in the recovery file. Medical details stay on the phone of the person they belong to. Stored in the phone's local storage, separately for each test device slot.
- **What's on it is what the person typed:** name, allergy, medicine, blood group, languages, what they carry, and who to call first. The one exception is "On a trip", which comes from a trip under way today. The app adds no advice (rule 4).
- **Settings → Safety → Emergency card**, with "Not filled in" or "Kept on this phone".
- **Not built:** "Show without unlocking". A web app can't show anything on the lock screen.

## D29. Check-in goes through the phone's own messages

*23 December 2026. Agreed by the owner: phone only.*

- "I'm OK" (design 32) will open the phone's own message or share sheet with the text and position filled in. Nothing goes through our server.
- So nothing notices a missed check-in automatically. Clara's page (design 16) is a page she keeps, showing the expected time and what to do. Its wording is emergency advice, so it waits for the owner (rule 4).
- **Built (design 32):** who to tell (name, number) and when you plan to be back, kept on this phone only for each trip. "I'm OK, send it" opens the phone's message app with "I'm OK. Back <when>." and, if found when tapped, the position with its time and accuracy. Without a number it uses the share sheet. The screen never says "sent", and says plainly that nobody is alerted automatically. "Copy for my satellite messenger" copies the same text. Linked from far-from-roads trips and from Here while such a trip is under way.
- **Not yet:** design 16, and the design's advice line ("If you'll be late, send it from your satellite messenger too"), until the owner words them.

## D30. Invites use the pair code and trip file

*23 December 2026. Agreed by the owner.*

- "Plan with us" (design 09) uses the existing pair code and trip file. "Just look" makes a read-only page file to send. No new server.
- **Built:** the trip's People link opens Invite. "Plan with us" sends the trip file. "Just look" sends a page with the days and places only: no notes, lines to remember, names or tickets (`exportPage` with `lookOnly`). Money is never on any page. Nothing claims the file arrived.
- **Not yet:** "They're next to me, use a code" for a trip. Side-by-side sync is only tested with the sync test list, so it's not offered until a trip is tested on two phones.
- Wedding guest pages and replies (designs 14 and 38) wait until the account (D21) is decided.

## D31. The new designs replace the old look

*23 December 2026. Agreed by the owner: "make sure the app looks exactly like that", with the answers below.*

- **56 new screens** (`design/v2/hutbook-new-designs/`, kept locally like `design/`) replace the 40 older ones. The palette, fonts and corners in CLAUDE.md now come from their README.
- **No top bar.** Each screen has a soft clay fade at the top, a square back button (or the name, on the main screens), and a big headline whose second half is in Newsreader 300. Maps fill the top and fade into the page.
- **The bottom menu** is a box with rounded corners: Trips, Here, an ink +, Sync and Settings, in words only. The tab you're on is highlighted and underlined.
- **Fonts:** Newsreader 300 (one variable font file) and Overpass 300 are bundled, with their licences.
- **App icons** come from the designs' `icons/` folder.
- **Features not in the designs stay**, restyled in the new look: the online account (D21), the sync test page and list, the trip file screen, and "Save as a page to read or print" (D12). Owner's answer: "Keep them visible".
- **Design items that changed the rules are built as designed.** Owner's answer: "Build them as designed".
  - Rule 6: Settings has "Location only when I tap". Turned off, the app records a track while it is open, and only then. No background tracking.
  - Settings has "Delete everything on this phone".
  - Rule 3: routes may follow roads and rails, but only as real map data has them. Until there is such data, routes stay straight lines and say so. Adding a routing source needs the owner's yes first (a dependency or a server).
- **Removed, because the designs don't have them:** the internet badge and the spinning icon in the top bar.
- **Built in stacked pull requests**, screen group by screen group, starting with this foundation.

## D32. The app lock uses the phone's own check

*23 December 2026. Owner asked to build the designs' app lock (02, 31, 32): "build them all properly".*

- **How:**
  - "Lock the app" uses WebAuthn with the phone's platform authenticator: face, fingerprint or phone code.
  - The key stays in the phone's secure hardware. The app keeps only the public half, in local storage, and checks each unlock itself: the challenge, "user verified", and the signature.
  - No server and no dependency.
- **When it locks:** on open, and on return after being hidden for a minute or more. This is read from the time the app was hidden, with no timers (rule 6).
- **What it isn't:** encryption. It keeps people out of the app on an unlocked phone, and the lock screen says so (rule 2).
- **The emergency card** stays reachable from the lock screen unless the person turns off "Show without unlocking".
- **If the phone's check stops working,** the recovery file unlocks instead, because it holds this phone's key. It turns the lock off and changes nothing else.
- **Phones that can't** verify for web apps see the switch greyed out, with "This phone can't lock web apps".

## D33. Taking someone off a trip

Recommended, 23 December 2026. Design 19.

- **What it does:** the trip records who was taken off, by whom and when (`removed`, only ever added to). Every phone that has that change stops syncing the trip with that person's phone, both ways, through the sync library's per-document rule. A phone's sync ID is its device ID.
- **What it can't do:** reach into their phone. Their copy stays as it was, and the screen says so. A phone that hasn't received the change yet still syncs with them until it does.
- **What stays:** everything they added, and what they owe or are owed in Money.
- **Bringing back:** sets `back` on the entry; nothing is deleted.

## D34. Wedding replies without a server

Recommended, 24 December 2026. Designs 27 and 28.

- **The guest's page** is one HTML file the host sends from their phone ("Send page", through the phone's own share sheet). It holds only what that guest is invited to: the parts, times, places, notes and a small map drawn on the host's phone. It works offline, needs no app and no account, and makes no requests.
- **The reply** is a short text the guest sends back the same way ("Send my reply to host"). It starts with `HUTBOOK-REPLY ` and carries the trip, the guest, yes or no for each part, food and what they can't eat. The host pastes it in, and the counts on screen come only from replies pasted on this phone, which the screen says (rule 2).
- **Why no server:** ARCHITECTURE.md decision 12 (a published copy for guests) is still only proposed and needs a server. This keeps rule 1 and rule 5 with nothing new to run. The cost: replies are only as current as what the host has pasted, and the page doesn't change once sent. Send it again after a change.
- **Private:** guest names and replies live in the trip like any other change; nothing goes through our server. The page has a calendar file to download, made on the guest's phone.
- **Not checked:** that every phone's share sheet passes the HTML file on as a file. Where it can't, the host can save it and send it another way.

## D35. Plain addresses, no "#"

Recommended, 24 December 2026. The owner asked for the "#" to go.

- **What changed:** screens have plain addresses: `/settings`, `/trip/<id>`, `/trip/<id>/<YYYY-MM-DD>`. They used to be in the hash (`#trip/<id>`). The app's first screen is `/start`, because `/welcome` is the landing page, and saved maps are `/offline-maps`, because `/maps/` holds map files.
- **How it still works with no network:** the service worker hands the app's page to any address it doesn't know (as before). Online, `vercel.json` sends every address except files, `/api/` and `/welcome` to the app.
- **Moving between screens** never reloads the page: the app keeps taps on its own links and updates the address itself, and the back button works as before.
- **Old links** with "#" (shared, bookmarked, on a home screen) still open the right screen and are turned into the plain address.
- **Not checked:** the deployed site with every address, and a home-screen app on a real phone opening an old "#" link.

## D36. Linking two phones shares nothing until you give a trip

Recommended, 24 December 2026. Fixes a sharing hole found in review. Four follow-ups agreed by the owner the same day (see "Agreed later" below).

- **The hole:** every document synced with every linked phone. Your trip list has the same fixed ID on every install, so linking with a friend for one trip merged both trip lists for good and gave each phone every trip of the other, solo and archived ones too, to change. Taking someone off a trip (D33) could be stepped around with a new key, because any new key was let in.
- **Now nothing is shared by default.** The sync rule (`sync/access.ts`) lets a document move only when one of these says so:
  - **The sync test list:** any phone, as before. It holds nothing private.
  - **Your trip list:** your own devices only. For now that is only this phone's own key, which a phone restored from your recovery file carries. In effect it never syncs with anyone else.
  - **A trip:** a phone on it (its `members`), or a phone this phone gave it to or got it from side by side. Never a phone taken off it, whatever else says yes.
- **Giving a trip (design 55):** while two phones are linked, the sync screen lists your trips under "Give a trip to …", and Give hands that one trip to that one phone. The offer goes as an ephemeral message on the sync test list, addressed to that phone's checked key. Both phones then allow that trip, and only that trip, between the two, and remember it on the phone (`hutbook-shared-with`, local storage, never synced; the recovery file carries a copy, see below). The receiving phone lists the trip at once, so "Getting your trip" (design 06) works as before. Offers for your trip list or the test list are ignored.
- **Trip files** (D30) still bring a trip to anyone who opens one. That is a deliberate hand-over too. A file whose ID is your trip list or the test list is refused, and so is one that shares no history with the trip of the same ID on the phone.
- **What it costs:**
  - People without a name aren't written in `members`, so a friend of a friend without a name syncs a trip only with the phone that gave it to them, until someone gives it again.
  - An archived trip isn't opened when the app opens, so until it is opened it syncs only with phones it was given to or got from.
  - The phone that receives an offer lists the trip without asking. Only a phone you linked to side by side can send one.
  - Two of your own phones don't share a trip list yet. "Add a second phone" and "My other phone" (D10) are still not built.
- **Agreed later, 24 December 2026, by the owner:**
  - **A given trip is still taken without asking.** The receiving phone now says so in a notice above the bottom menu: "Sam gave you Lofoten.", with the giver's name from the trip or the link, or "A linked phone gave you Lofoten." when there is none. It shows only once the trip is on the phone and readable, never while it is on its way (rule 2), and stays until OK. It is kept in memory only: if the app reloads before the trip arrives, no notice shows.
  - **The recovery file remembers who each trip was given to and who it came from** (`hutbook-shared-with`), so a restored phone keeps syncing with the same people. It is an added field: the file's format number stays 1, older apps skip it, and older files without it still restore. Restoring adds to what the phone already remembers.
  - **The Sync screen keeps its words.**
  - **"My other phone" stays unbuilt.** When it is built: when two of your own phones pair, both confirm "This is my phone" and remember each other's key as yours. The trip list rule then lets it in.
- **Not checked:** on two real phones. The browser test (`e2e/twoDevices.spec.ts`) gives a trip and watches it arrive, but it only runs on Linux. The given-trip notice and restoring the shared-with list have no test yet.

## D37. Map downloads carry on across screens, and tell you when they end

*24 December 2026. Agreed by the owner: every recommendation in `docs/plans/background-map-downloads.md`, plus "use nice and smooth animations". Built and wired in on 24 December 2026, except the mobile-data hold (see below).*

- **What:**
  - Saving a trip map or an area file no longer depends on the screen that started it. One download manager outside the screens runs them, one at a time. The others wait their turn, first asked, first served.
  - It runs the check (design 50) itself, so a map finishes properly even if you've gone elsewhere.
  - It carries on by itself when the app opens, comes back to the front, or the internet returns.
  - A line above the bottom menu shows how it's going. On a tablet lying down, the line sits in the side menu above what is stored where.
  - A notice says how it ended: ready, stopped, full or damaged. The notice stays, after a reload too, until you tap OK or open that map.
- **What it holds back:**
  - Nothing carries on by itself in Stretch mode (D23). A tap still works.
  - On known mobile data (Chromium only, `navigator.connection`), a download with more than 100 MB left, or an unknown amount, waits for a tap. **Not switched on yet:** the download manager supports it and its tests cover it, but it reads no connection type until plan step 10 is approved. Until then the Wi-Fi question before a big first download (design 48) is the only guard.
  - A failure while the phone says it's online (a Wi-Fi login page, say) needs a tap. It also gets one more try each time the app comes back, never a loop.
- **What stays:** downloads still stop when the app goes to the background (D13, D14). Phones freeze or suspend hidden pages, and iPhones fail the fetches on return, so carrying on while hidden would be a promise we couldn't keep. When the page comes back, the state comes from what really happened, never "Saving…" for a download the browser had stopped (rule 2).
- **How:**
  - Jobs are kept in their own small database, `hutbook-map-jobs` (one per device slot). It records what was asked and how it ended. Progress stays in the saved area, written with each part, as before.
  - A Web Lock lets one window download; another window says so and takes over when the first one closes or goes to the background.
  - No timers or polling (rule 6). It moves only on events: open, visible, `online`, Stretch mode changing, a lock coming free, or a tap.
  - The line and the notices live in the first script, with nothing from the maps code (no pmtiles). The frame redraws only on a change of state or a whole percent, about 100 times a download, not 6,000.
- **Not now:**
  - No system notifications: no permission prompts, and no Notification API.
  - No switch to keep the screen on.
  - No Background Fetch.
  - Each needs asking again.
- **Motion:**
  - The line and the notices come in and go out smoothly, and the stack closes up when one goes.
  - The bar glides between whole percents (a transform, so nothing is laid out again).
  - Counts use tabular figures.
  - All of it follows reduce motion, and none of it runs on a timer.
- **Costs:**
  - A download still needs the app open and in front.
  - A trip map whose list of parts was never stored can't carry on after a reload. It has to be chosen again.
- **Not checked:** on real phones (see the plan's checklist). Web Locks between an installed app and a browser tab, and freezing without a hide event.
- **Found while building:**
  - A window that isn't downloading passes its taps (Pause, Carry on, Remove, OK) to the one that is, through the BroadcastChannel. In the moment one window lets the lock go, a tap in another can be lost; tapping again works.
  - An ending seen on the map's own screen counts as seen, so it is forgotten the next time the app opens. A failed area file then needs its list fetched again to carry on (Carry on in Offline maps does that).
  - pmtiles reads a trip map's header without the stop signal, so each tile fetch now ends as soon as the download is stopped, or Pause and Remove waited for a hung request.
  - The room left below each screen for the notices is measured as they come and go, not guessed.
  - The first script grew from about 223 kB to about 229 kB (71 kB gzipped) with the notices in the frame. A browser test fails above 230 KiB, or if it ever mentions maplibre, pmtiles or automerge; a unit test fails on any value import of those, or of core's main entry, from the modules it loads.

## D38. Map colours as drawn, unreadable trips said, and "Not saved" until reopened

*24 December 2026. Agreed by the owner.*

- **Map colours match the designs exactly (audit L19).** Each map feature takes the colour the design screens draw for it, named in one table (`maps/style.ts`) with the design it comes from.
  - Some of these colours are drawn by the screens but missing from the designs' README table: `#CDA997` and `#7D5C4C` (coast, lake edges, rivers), `#B98F7B` and `#A98370` (borders, railways), `#B8ABA0` (roads, design 26) and `#8E7466` (lake edges in true black, design 38). They are map colours only.
  - Where no design draws a feature (minor roads, footpaths, buildings, parks), it takes the nearest named colour.
  - In the dark theme, stretch mode and the trail screens give a true black map, as design 38 in dark. (Since D43, only stretch mode.)
  - Line shapes, widths and which features are drawn are unchanged (rule 3).
- **An unreadable trip is reported on Your trips.** A trip that fails the load check (`planReadable`) is still left out of the list, but a quiet line says "1 trip on this phone can't be read." Tapping it says what can be done. The trip stays on the phone as it is, never changed or deleted, and a recovery file keeps it. The archived list calls it "A trip this phone can't read", and "Save all trips as a readable page" leaves it out.
- **"Not saved" stays until the app is reopened.** After a save fails, Automerge Repo 3 refuses later edits to that document, so the line can't go back to "Saved" while the app is open. It stays, asking to close and reopen the app (`sync/saving.ts`).
- **Not checked:** the map colours on a real phone, in sunlight and in stretch mode; a real unreadable trip arriving from another phone.

## D39. Tailwind, brought in gradually

*24 December 2026. Agreed by the owner. The plan and the rules for each step are in `docs/plans/tailwind.md`.*

- **What:** `styles.css` moves to Tailwind CSS 4.3.5 (with `@tailwindcss/vite` 4.3.5, both pinned dev dependencies), one area at a time: the shared pieces in `src/ui/` first, then trips, maps, sync, money, wedding and settings. Each PR deletes that area's old CSS.
- **Screenshot checks first.** `e2e/visual.spec.ts` covers the main screens in light and dark, on a phone and a tablet lying down. Every step must match them. The pictures are made on macOS, so CI (Linux) doesn't run them.
- **No preflight.** Only Tailwind's theme and utilities are loaded, in cascade layers. `styles.css` stays unlayered, so its rules win until they are deleted. Nothing on screen changed when Tailwind came in.
- **Only the app's colours.** The default palette is removed, so blue, purple, orange or yellow classes can't exist. Each colour points at the existing variable (`bg-page` is `var(--page)`), so the dark theme, the trail screens and stretch mode work as before.
- **The rest of the theme follows the designs:** text sizes named by pixels, none below 14 px; 4 px corners, 6 px on the bottom menu; Overpass and Newsreader at 300, 400 and 700 only; no default width breakpoints, but `tablet:`, `tablet-portrait:`, `two-columns:`, `dark:` and `trail:` variants that match the existing layouts.
- **What stays:** the emergency screens (`src/safety/`) keep their fonts and look exactly, and their wording is never touched. The first script must not grow.
- **Costs:** two dev dependencies; while both systems live side by side, a utility loses to any old rule on the same element. The CSS grew by 4.6 kB (1 kB gzipped) at setup, from utilities Tailwind found in ordinary words in the code.
- **Not checked:** on a real phone. Nothing should look different, and the screenshot checks say nothing did on desktop Chromium.
- **Done (25 December 2026, part 1 of the final pass):** every area is on utilities (#130, #131, #134, #135). The app's reset now sits in `@layer base`, so utilities beat it, and the rules kept only because of it are gone. `styles.css` is down from 7,450 lines to about 4,000. The shared classes (buttons, fields, rows, notices) and the safety screens are still in CSS; `docs/plans/tailwind.md` lists what is left, what stays for good, and the rules for new code.

## D40. Recovery files and the online copy are locked with a passphrase

*25 December 2026. Agreed by the owner: "do them all". (D39 is the Tailwind move.)*

- **Why:** the recovery file and the online copy each hold the phone's key and every trip. Before this, the online copy could be read by our server and by anyone who got into the account, and a recovery file by anyone who found it. Trips name where a solo hiker will be and when.
- **The online copy** is always locked on the phone before it's sent. The passphrase is asked for at each back-up, typed twice, and never stored or sent. Copies saved before this aren't locked; they still bring trips back, and the next back-up replaces them.
- **A recovery file** is locked unless the person turns "Lock it with a passphrase" off. Unlocked, the screen says as before that anyone with the file can open the trips.
- **Opening a locked file** asks for the passphrase: on "Get your trips back", when bringing back the online copy, and on the lock screen's "Can't unlock?".
- **How:**
  - The document inside the trip file is encrypted with AES-256-GCM. The key is made from the passphrase with PBKDF2-SHA-256, 600,000 rounds (OWASP's 2023 figure), and a random 16-byte salt. A new salt and nonce come with every file.
  - Everything uses the browser's own WebCrypto, so there is no new dependency.
  - The passphrase is normalised to Unicode NFC, so the same words typed on another phone open the file.
  - The file's header (`lock`: method, rounds, salt, nonce) stays readable. The header, including who saved the file and when, is bound to the encrypted bytes, so a changed header fails to open.
  - It is an added header field: older files open as before. An older app shows a locked file as damaged.
  - The code is in `apps/web/src/sync/fileLock.ts`, with the rules in `sync/passphraseRules.ts`.
- **Passphrase:** at least 10 characters. The screens suggest a few words, and say that a forgotten passphrase can't be recovered by anyone, including us. A shown passphrase uses the monospace font, so I and l can be told apart.
- **Post-quantum:** nothing more is needed here. A 256-bit symmetric key holds up against quantum computers. The parts that use public keys (sync over WebRTC, HTTPS, the Ed25519 device key) are done by the browser or the sync library. Look again when browsers offer post-quantum algorithms in WebCrypto.
- **Not changed:** trips on the phone itself are still not encrypted, and the app lock still only keeps people out of the app (D32).
- **Not checked:** how long 600,000 rounds take on an older phone, and password managers saving the passphrase on iPhone and Android.

## D41. Where am I in true black, and the emergency position from this phone only

*25 December 2026. Agreed by the owner.*

- **Where am I is true black in the dark theme.** (Replaced by D43: the trail screens keep the warm dark theme.) Designs 38 to 40 (Where am I, Finding you, Location is off) use the trail screens' colours in dark: a black page and land, water `#2E2B28` and the fade `#3A2A22` to `#140E0B`. The Where you are screen now joins the climb, hut and hut book screens. The light theme is unchanged.
- **The emergency page takes its position from this phone only (L8).** It keeps finding its position one way: one fresh reading from this phone's location per tap, with "From this phone's location, at 14:05." under it. It never falls back to the last "Find me" position, the late page's last known position, a saved place, another phone or a typed position. Rescuers sent to an old or second-hand position could look in the wrong place, and each would need its own wording, so no such wording was written. Nothing in `safety/` changed.
- **Not checked:** the true black screens on a real phone in sunlight.

## D42. A day's lines, backslash commands, places and the weather

*25 December 2026. Sources agreed by the owner; the rest are recommendations.*

- **Add a line (designs 57, 58, 64).** A day adds one line at a time, typed where it goes: a time (suggested from the day's free time, and it can be cleared) and words. `\` at the start opens four commands, `\place`, `\weather`, `\ticket` and `\cost`, narrowed as you type. Anything else stays exactly as typed. Note, Stay and Travel choices sit under plain words, because the old quick box was the only way to add a stay or travel; Place turns the line into `\place`. On a phone, a bar with `\` and Done sits on the keyboard, placed from the visual viewport's own events, never a timer.
- **`\place`.** It looks in the maps saved on this phone, then the town list that comes with the app, then online through our own `/api/places` (D9). Every result says which: "Offline map", "Offline" or "Online". Place found (59) shows what is known and nothing else. Opening hours appear only when a source gives them, and none does yet. "Keep it as an idea instead" adds an idea with your vote.
- **Offline place search needs two libraries:** `@mapbox/vector-tile` 3.0.0 and `pbf` 5.2.1, agreed. They load only when someone searches, never in the first script. Each saved area's names are kept in their own IndexedDB database on the phone, never in a trip.
- **Trip maps are saved to zoom 15 (agreed by the owner).** Most single points of interest (cafés, many castles, stations, huts) appear only at zoom 15 in the Protomaps tiles, the build's deepest zoom. A map saved at 14 found mostly towns, villages, peaks, parks and big buildings offline. The limit for one map rose from 6,000 to 24,000 tiles, so a trip covers the same ground as before at about four times the tiles and storage. Maps saved earlier keep zoom 14 until they are saved again, and an area that grows moves to zoom 15.
- **Weather, a new exception to rule 5.** Forecasts come from MET Norway through our own `/api/weather`. Usual weather for days too far ahead comes from NASA POWER through `/api/climate`. Only positions rounded to 2 decimals (about 1 km) and a month leave the phone, and only when someone asks or has chosen to see the weather in the day. The server keeps nothing and logs no positions. Forecasts, usual weather and the weather choice are kept on this phone only (localStorage), never in Automerge. Both sources are named on screen with the time of the check.
- **Never overstated.** MET gives a chance of rain only inside its Nordic area. Elsewhere there is never a percentage. Instead the column shows the rain MET expects, in mm (agreed by the owner), headed "Rain in that hour" or "Rain in the next 6 hours". MET gives hourly amounts for about 2½ days, then six-hourly ones. When both appear on one day, each six-hour amount says "in 6 h". The bar is full at 4 mm an hour (heavy rain), with a six-hour amount spread over its hours. A wet day line adds the amount too: "20°, rain, about 1.2 mm". A stop that has moved since the check shows no weather until it is checked again. NASA POWER works on squares of about 50 km, so its figures are called "rough figures for the area" and "what's normal, not a forecast". Days more than nine days ahead show "Too early to know" (63), never a made-up forecast.
- **Checking by itself.** With the weather shown, or "Fill it in when it's ready" chosen, or "Check again once I'm online" on, the day checks once when it opens or comes back online, if its forecast is missing or over 3 hours old. Never on a timer (rule 6).
- **Swapping to dodge the rain (61).** Offered only when a saved map lists one stop as indoors (a museum, gallery, cinema, theatre, library, aquarium, planetarium or shopping centre, within about 150 m under its own name). The screen says why: "listed as a museum". Swapping exchanges the two stops' times and places in the day, each as one value.
- **Not checked:** the keyboard bar on a real iPhone and Android phone; the real MET and NASA POWER answers through Vercel (`vite` doesn't serve `/api`, so the screens were tried with stand-in answers); offline place search on a real saved map.

## D43. True black only in stretch mode, and places nearest first

*25 December 2026. The colours are agreed by the owner.*

- **The trail screens keep the warm dark theme (agreed by the owner).** Where you are (designs 38 to 40), the climb, the hut and the hut book now use the same dark browns as every other screen in the dark theme: page `#261B16`, the fade `#8A604C` to `#4D362B`, map land `#5A4034` and water `#2B1D16`. In use, the jump to black when opening Here read as stretch mode switching on by itself. This replaces the colour part of D41, and the "Dark, trail screens" column in the designs' README. True black stays for stretch mode (design 36), in either theme, where it saves battery on purpose. The light theme is unchanged.
- **The menu's highlight moves within the menu.** It slid with a shared layout animation measured against the page. A screen that opens scrolled somewhere else then made the highlight drop off the bottom menu and fly back in at an angle. Now one highlight moves to the current place's box inside the menu, which is fixed to the screen, so scrolling can't move it. It is measured again only when the place changes or the menu changes size (fonts, turning the phone), never on a timer. Its corners stay 4 px while it stretches between words, it passes under "+", and the underline fades in as it arrives. With "reduce motion" it moves at once.
- **Place results are nearest first (recommendation).** When the day has a place, `\place` lists results by straight-line distance from it, whichever source they came from. A place found twice keeps the saved map's copy. Each source offers up to six, so the six shown can all come from one. The town list now looks at every town that matches, so a small town close by beats a big one far away. For example, "Kop" near Trieste now starts with Koper, about 20 km away, where it used to show Kopeysk in Russia and two towns in India. With no place in the day or the trip, the order is as before.
- **Not changed:** online suggestions still send only the words typed (D9), so the six that OpenStreetMap returns are the best matches anywhere, sorted on the phone. Asking it for places near the day would mean sending the day's position to our server, which needs the owner's decision.
- **Not checked:** the dark theme on a real phone in sunlight; the highlight on a real iPhone and Android phone.

## D44. A day belongs to one trip only

*25 December 2026. The rule is agreed by the owner; the details are recommendations.*

- **No two trips share a day (agreed by the owner).** Planning a trip, or changing a trip's dates, can't use a day another of your trips already has. Archived trips have no days. A trip that is changed doesn't block itself.
- **Caught as soon as it's picked.** The dates still use the phone's own date boxes, which can't grey out single days. So a day another trip has is said under the boxes the moment it's picked, with that trip's name and dates. "Start planning" and "Save changes" then refuse it, and the words by the button point to the dates. Once the first day is picked, the last-day box can't go past the day before the next trip, on phones that respect limits.
- **The last day can't be before the first.** The last-day box starts at the first day, as before. A first day moved past the last day now clears the last day, to be picked again. Some phones ignore the box's limits, so a last day before the first is said at once, not only on saving.
- **Trips that already share days** (from before this rule, or a friend's change that arrived) aren't flagged until their dates are changed, so they can still be renamed. Nothing is changed in the trips themselves: this is a check on the screens, not in the shared data, since two phones can still pick the same days apart.
- **A calendar of our own** could grey out taken days and show which trip has them. A design brief for it (screens 65 to 72) was written for the owner to look at first. It became D45.
- **Not checked:** an iPhone or Android phone's own date picker.

## D45. The calendar is a place in the menu

*25 December 2026. Built from the owner's calendar designs (74 to 78, in `design/v4/hutbook-calendar-screens/`); the details are recommendations.*

- **Five places.** On a phone, the bottom menu is Trips, Calendar, "+", Here and Sync. Settings moves to a square button at the top right of those four places. Elsewhere the back button is there, as before. On a tablet lying down, the side menu lists all five: Trips, Calendar, Here, Sync and Settings. On Your trips, Search moves left to make room for Settings.
- **What it shows.** Every trip with dates sits on its own days as a bar with its name. Archived trips and trips without dates aren't shown. Weeks start on Monday. Today has a frame and the word "Today". Past days are quieter. Day numbers on taken days are small, and show only where the name leaves room.
- **Tapping.** A trip's day opens a note under that week with its dates and "Open that trip". A free day starts a pick; a later day makes it a range. While the last day is being picked, days before the first, and days from the next trip's start or past one year, are struck through, and the line under the headline says why. "Plan a trip", or "+", opens Plan a trip with those days filled in. The days are kept in memory only until that screen opens.
- **Months.** A phone scrolls the months inside the screen, opening on this month with the one before above it. Six more load above and twelve below as either end comes near, which the browser reports; nothing polls. A tablet lying down shows two months side by side, moved one at a time by two arrows, with what's next, or the days picked, along the bottom.
- **Motion.** The line under the headline fades from one message to the next. A picked day's square pops in, and the fill between the first and last day sweeps along from the first. The note grows open with its arrow sliding to the day tapped. The panel with "Plan a trip" rises from the bottom while the months make room. On a tablet the months slide the way the arrow points. All of it is off with "reduce motion".
- **Today** is the day the calendar opened. It isn't updated at midnight while the screen stays open (rule 6). *Changed with D46:* when today is inside a trip, its frame is left out, because it crossed the trip's name; the word "Today" still shows under the bar.
- **Not checked:** a real iPhone and Android phone, including scrolling the months with a finger and the browser's own bars changing the screen's height.

## D46. A demo on the phone, linked from the welcome page

*25 December 2026. Asked for by the owner, who chose a demo on the phone over a shared account, and real OpenStreetMap trails for the hikes.*

- **Who:** John, from Berlin. His trips:
  - Copenhagen by train, the 12th to the 15th of last month, finished, with a line to remember each day. *Changed by D49: now "Amsterdam, tulips and windmills".*
  - Sam and Rosie's wedding in Zell am See, from two days ago to two days ahead, so it is always going on.
  - Egypt along the Nile, ten days starting in six weeks.
- **Where it lives:** "See a demo" on the welcome page opens `/?device=demo`. That is a storage slot of its own (`hutbook-*-demo`), the one slot every build has. Other slots stay test-only, because in the released app a slot would be a second, unlocked device beside the real one (D32). The demo holds only John's trips. The visitor's own trips stay in the real device's storage and behind its lock, and are never opened beside it.
- **Made on the phone:** the trips are made the first time the demo opens, dated around that day. When the wedding is over, the next visit archives those trips (never deletes) and makes new ones around the new day. The code loads only in the demo, never in the app's first script. Nothing is needed in Supabase, and no server is involved.
- **Said on screen:** "Leave the demo" sits beside the name (in the side menu on a tablet). Its spoken label says the trips are made up. It goes back to the welcome page, which is a full page load, so the demo's storage closes.
- **Real places, real trails (rule 3):**
  - The people and bookings are made up. John travels with a friend on each trip, named by the owner: Anastasiia to Copenhagen, Carol to the wedding and Lena to Egypt. They share the costs and the packing. None of them is a real device: their IDs can't match a phone's key, so the trips never sync anywhere.
  - Every position is OpenStreetMap's, looked up once by `scripts/demo-places.mjs` (Photon, with three from Nominatim when Photon stopped answering).
  - The three hikes are real route relations from OpenStreetMap, made by `scripts/demo-trails.mjs`: the Pinzgauer Spaziergang (17.1 km), the Schmittenweg (4.3 km, two pieces) and the Seepromenade (11.0 km).
  - Ways are joined only where they share a node. Pieces are put in walking order from the walk's start, and the gaps stay gaps. Two short pieces more than 1 km from the walk were left out.
  - Points are thinned to about 50 m exactly as a loaded GPX file is, so each one is a real node. Heights come from Terrain Tiles, read the same way as `platform/heights.ts`.
  - The climb screen names the route and "OpenStreetMap contributors (ODbL)".
- **Tracks stay out of trips:** the trails go into the demo's own track storage, as a loaded GPX file would, never into Automerge.
- **The scripts are run by hand** while building the demo, never by the app. Their files, `src/demo/places.json` and `src/demo/trails.json`, are what the app reads.
- **No account in the demo (agreed by the owner):** signing in there would back up John's made-up trips under the visitor's account. So the demo shows no account parts: no "Online copy" in Settings, and nothing signs in when it opens. Opened by its address, the account screen says "The demo has no account: its trips are made up. Leave the demo to plan your own."
- **Not checked:** a real phone.

## D47. A trip's map is of where it goes, not the way there

*25 December 2026. Asked for by the owner: save the destination's map, not the starting point's, when the trip goes by plane or train, and let people pick the places.*

- **Why:** a trip map covered every place in the trip, so a flight from Berlin Brandenburg made Egypt's map run from Berlin to Cairo. It was too big to save, and most of it was the way there. A train from Berlin Hbf made Copenhagen's map 211 MB.
- **Travel is left out unless ticked:**
  - A line's kind tells a journey apart: "Travel" lines (trains, flights, boats, buses, cable cars). A line holds one place with no from and to, so the app can't tell a start from a destination. It can tell a journey from the places the trip is about.
  - A journey's place is a station or an airport on the way, often at home, so it isn't on the map unless someone ticks it.
  - Everything else is on the map: the trip's Where, stays, places, and lines with a place.
- **The strip breaks at each journey:** the strip along the route joins the stops in day order, and starts again after a train or a flight, since nobody walks it. A ticked journey gets the strip round its own place, never along the ride. Day tracks loaded from GPX files are always included, as before.
- **People pick:** "Places on the map" on "Choose an area" says how many places are ticked ("11 of 16 places. Trains, flights and other travel are left out."). "Change" opens every place in day order, each with its day and its place's name; travel says "Travel".
  - Ticking and unticking change the map and both sizes at once, "Too big" included.
  - With nothing ticked, the button says "Tick a place to save its map".
  - Only the places someone changed are remembered, and only while the screen is open. A place added to the trip in the meantime takes the usual choice.
- **The offline check** counts the same places: all but travel. A place someone unticked shows as not covered, which is true.
- **For the demo:** along the route, Egypt is now about 14 MB (it was too big) and Copenhagen 25 MB (it was 211 MB). The whole area for the wedding is now 124 MB (it was too big).
- **Not changed:** the trip map on the trip screen still shows every place, and its straight lines between stops. Emergency numbers still look at every country the trip passes through.
- **Not checked:** a real phone.

## D48. Email accounts: strong passwords, a new password after a reset, and our own emails

*25 December 2026. Asked for by the owner: email sign-up and log-in that work, a confirm-password box with strength checks, and emails in Hutbook's look. Google sign-in comes later.*

- **Signing up asks for the password twice:**
  - Under the first box, a bar of three and a line of words say how strong it is as it's typed. "Too easy to guess" is in red, for warnings only.
  - Under the second box, "They match." or "Not the same yet.", once there's enough to tell.
  - "Show what I type" shows both in the font for typed codes.
  - Logging in stays one box.
- **What "too easy to guess" means:** the rules are in `apps/web/src/passwordRules.ts`, with no new library and nothing fetched.
  - **Refused:** under 8 characters; one of the most used passwords, even with numbers or symbols round it; one character again and again; a row of keys or a run of letters or numbers; numbers alone under 12; mostly the email's own name.
  - **Strong:** 14 characters or more, or 12 or more with three kinds of character.
  - **Anything else:** allowed, with "could be stronger".
  - A library such as zxcvbn would judge better, but it's a new dependency, so it waits for the owner.
- **A reset link now ends in a new password.** Before, it came back to the trips signed in, with nowhere to set one, while the app had said "a link to set a new password is on its way". Now the account screen opens on "Choose a new password", with the same two boxes and checks. It says "New password saved" only once Supabase has it (rule 2).
- **Email links that don't work say so** on the account screen, where before the app opened on the trips and said nothing:
  - an expired or used link says "That link has expired, or it was used already. Ask for a new one below.";
  - a link opened in a different browser can't finish, because the sign-in was started in the first one, so the app says to log in, or to ask for a new link there.
- **Supabase's other messages** about waiting before asking again, too many emails, a reused password or closed sign-ups are now plain words.
- **Our own emails:** "Confirm signup" and "Reset password", in `docs/emails/`, pasted into Supabase (`docs/SUPABASE.md`, step 4).
  - They have the fade, the icon, the two-part headline, the ink button with 4 px corners, and the dark theme where the mail app supports it.
  - The fonts and the icon come from Hutbook's own address.
  - Their links go through `/sb`, so following one doesn't reach Supabase's address directly (rule 5). This still needs one live test; if it fails, the templates go back to Supabase's own link, and this line changes.
- **Not checked:** against the real Supabase project (the flows were tried with Supabase's answers faked); the emails in Gmail, Outlook and on phones; a real phone.

## D49. Trips going on now, coming up, finished and archived look different

*25 December 2026. Asked for by the owner, with the demo's past trip changed to the Netherlands. The look follows the brief sent to Claude Design for screen 79; the designs may refine it.*

- **Your trips is grouped,** each group under a small heading in the quieter colour: "Now", "Coming up", "No dates yet", then "Finished". Each group keeps its order: soonest first, and for finished trips the latest first.
- **Going on now:** the whole row is highlighted. Its place tags are page-coloured inside the highlight, and its line is in ink: "Day 3 of 5, with Carol".
- **Coming up:** as before, and the line now says how far off it is: "In 6 weeks, with Lena".
- **Finished:** quieter. The date and name are in the quieter colour, the place tags are outlined instead of filled, and the line says "Ended 6 weeks ago, with Anastasiia".
- **Archived:** still behind "Archived trips (n)". Opened, each row shows its name and dates in the quieter colour, with "Bring back".
- **"Next" and "Under way" are gone from the rows:** the headings say it now. On a tablet lying down, the card over the map still shows the trip going on now, or the next one.
- **The demo:**
  - John's past trip is now "Amsterdam, tulips and windmills", with Anastasiia: the 12th to the 16th of last month, a day in Amsterdam, Keukenhof and the bulb fields around Lisse, and the windmills at Zaanse Schans. No museums, at the owner's request.
  - Costs: €1,031.60. John paid €487.60 and Anastasiia €544, so John owes her €28.20. (First €1,074.80 and €90.60; changed at the owner's request.)
  - "Alps in August", last summer, is archived, so the list shows every state.
  - Every place is OpenStreetMap's (`scripts/demo-places.mjs`).
  - A demo opened before gets the new trips: the old ones are archived, never deleted, and the demo is made again (it has a version number now).
- **Not checked:** a real phone.

## D50. Usage counts with PostHog after consent, an early-access list, and "No account needed"

*25 December 2026. Decided by the owner, for the marketing plan that starts mid-January 2027. This changes rule 5 (no analytics). Nothing is built yet.*

- **"No account needed", never "no accounts".** Hutbook offers an account as an option (D21, D48), so on screen, on the welcome page and in posts it says "No account needed". The app still opens, plans and syncs with no account (rule 1).
- **An early-access list on the welcome page.** Leaving an email is optional, like the account. It is for news and tips, not for using the app.
- **PostHog counts use, on the welcome page and in the app, only after consent.** This is a new exception to rule 5.
  - **Why:** the weekly plan needs real numbers: how many people start a trip, how many come back within 7 days, and how many go from free to paid.
  - **Consent first:** PostHog's code doesn't load and nothing is sent until the person says yes. Saying no is as easy as saying yes, no counting is the default, and Settings can change the answer at any time. The welcome page asks on its own, because it is a separate page (`/welcome`).
  - **Never sent:** trip contents, the names of places, people or stops, positions, notes, costs, tickets, the passphrase or the device key.
  - **Cost:** "no tracking" can't be said any more. The privacy wording on screen and in posts has to name what is counted, and only after a yes.
  - **Hosting:** PostHog's EU cloud, so the counts are kept in the EU. *Decided by the owner, 25 December 2026.*
- **Open, for the owner before building:**
  - Sending it through our own address, as D9, D14, D21 and D42 do, so phones never contact PostHog directly.
  - Which events to count. The suggestion is only what the numbers above need: a trip started, the app opened, and a payment.
  - Turning off session recording and automatic click capture.
  - Battery (rule 6): `posthog-js` sends in batches on a timer. Sending only when the app opens or closes would keep to the rule.
  - Where the early-access emails are kept and who sends them: Supabase, an email service, or PostHog itself.
  - Exact pinned versions of `posthog-js` and any email service, which are new dependencies.
  - Updating rule 5 in CLAUDE.md to list this exception.

## D51. Photos in a finished trip's book, kept on the phone

*25 December 2026. Asked for by the owner, with designs 79 to 91 from Claude Design (`design/v5/hutbook-trip-book/`). Built in three steps, each its own pull request: photos on this phone (this one), then the book itself, then sharing the photos used in it (settled in D52: they go only inside the book). The book has no money page: it is about memories, and the app already keeps the costs.*

- **Picking photos (designs 80 and 81).** "Add photos", or "+" on a day, opens the phone's own picker, several at a time.
  - Each photo is made ready on the phone: a copy at most 1600 px on its longest side, and a 480 px thumbnail, both drawn afresh. Where it was taken, the camera and every other hidden detail are left out, and the screen says so.
  - It goes on the day it was taken, read from the photo's own date. A photo taken outside the trip, or that doesn't say when, waits in "One photo needs a day" until someone picks one. Picked from "+" on a day, a photo that would wait goes on that day instead, and can still be changed before it's kept.
  - Nothing is kept until "Keep them". The pictures are stored first, then the trip notes them, so the trip never points at a photo this phone doesn't have.
- **Where they live.** The pictures are in the phone's own storage, one database per device, never in the trip (data rules). The trip keeps only each photo's day, the time it was taken, its caption, its size, who added it and when, whether it was taken out, and which one is the cover. Fields were only added; the schema version is the same. *Changed 26 December 2026 (D52, the owner's call): those notes now stay on the phone with the pictures, and each phone makes its own book.*
- **How many (the owner's rule).** 4 photos for each day, and 4 more on a hike day (a track loaded on this phone) or a celebration day (a part for guests), not 8 if it's both. At least 12 for any trip. The limit is for the whole trip, so one day can have more than its share. When it's full, "Add photos" is off, with a dashed edge, and one line says "This trip’s book is full. Take one out to add another." Picking more than there's room for keeps the first ones taken and says so.
- **One photo (design 82).** A caption, kept when you leave the box or press Enter. "Move to another day" shows the trip's days. "Cover photo" picks the book's cover. "Take it out" archives it with the trip: never deleted, with "Put it back" while there's room. A photo taken out stops being the cover.
- **Sharing says only "On this phone"** for now. Nothing is sent to the trip's people until step 3, and the screen won't say otherwise (rule 2). Only photos used in the book will be shared, never the rest of the phone's photos (the owner's call). How they travel is decided at step 3. *Changed 26 December 2026, the owner's call: photos are never sent by themselves. They travel only inside the book, embedded in its file (D52, "Sharing").*
- **The finished trip's screen follows design 80:** the headline, "Amsterdam, tulips and windmills, 12 to 16 April, with Anastasiia", then each day with its title, every line written for it with the writer's name, and its photos: 3 and "+N" on a phone, 4 on a tablet. The room line and the two buttons stay above the menu on a phone. On a tablet lying down, the side menu stays, with the headline, the map and the buttons on the left and the days on the right. The old "open book on clay" layout is gone.
- **"Read the book"** still makes the old printable page until step 2. It now says "Downloading", never "saved".
- **Not checked:** a real phone, in particular iPhone photos in HEIC (Safari turns them into JPEG when picked, but that wasn't tried); photos straight from the camera; very large photos; running out of storage.

## D52. The finished trip's book, as one page that prints and reads on a phone

*26 December 2026. Step 2 of D51, from designs 83 to 91 (`design/v5/hutbook-trip-book/`). The owner chose maps made on the phone, with heights fetched online and kept on the phone. There is still no money in the book.*

- **The screens (83, 84, 84b).** "Read the book" opens "Read it first": the real pages in a frame, the phone's long page on a phone and the paper sheets, scaled down, on a tablet. Under them are "Print" and "Save the book". "Save the book" shows the file's name and size ("One file, about 2 MB"), then:
  - "Download the book", after which a box says "Downloading." and "Your browser shows when it’s done. Look in its downloads." It never says saved (rule 2);
  - "Share it", which passes the file itself to the share sheet, and says when this browser can't;
  - "Print it", with the page count.
  Photos whose pictures aren't on this phone can't be in the book, and both screens say how many are left out.
- **One file, nothing loaded.** The download is a single HTML page with its fonts, photos and maps inside it, and a content policy that lets it load nothing from anywhere. It has no script. It is only ever handed over as a file, never opened in a tab of the app. The app's preview is the same page in a frame that runs no scripts; it links the app's fonts and photos instead of carrying copies.
- **Paper.** Each sheet is 182 by 246 mm inside 14 mm margins, which fits A4 and US Letter, so both have the same page numbers; A4 has a little more space at the bottom. Every sheet but the cover has "trip name" and "Page N of M". Blocks are measured with the book's own fonts in a hidden frame before the sheets are cut, so no plan line, map or photo is split.
- **The pages.**
  - The cover has the cover photo (D51), or the clay fade without one, then the title, the dates with the year and the people.
  - "Five days, one trip" has the maps, their sources and a line per day, with the walk ("4.3 km, 599 m up", "17.1 km, 1,781 to 2,060 m", "11 km, flat") or "Celebration".
  - A day has its date, title, plan lines (time as the phone shows it; the line's note, or how long it lasts, on the right) and the lines people wrote, with their names.
  - A hiking day also has the walk's name and summary, its map and its climb profile, and its photos on the next sheet.
  - The closing page has who wrote it, the day it was made, the app's name and tagline.
- **Photos on paper.** They stay in the order taken and are never cropped. Photos in a row share a height. Of every way to cut them into rows, the book uses the one whose smallest photo is largest, then the largest in all. Photos smaller than about 40 mm go to the next sheet, with the day's date and title again. Up to six go on each further sheet, shared evenly, so 8 photos with 3 on the first sheet leave 5 on the second. On a phone each photo has the full width, and two upright photos in a row sit side by side.
- **Maps, true (rule 3).**
  - Natural Earth's land, lakes and borders come with the app.
  - Water comes from a map saved on this phone, only where one saved map covers the whole view; a map is never part saved data and part guess.
  - Tracks are drawn point for point.
  - Contours are traced from Terrain Tiles fetched through our own `/heights/`. Each tile is kept on this phone, so a book made again with no signal still has them. Without the tiles there are no contours, never a gap filled in.
  - Lines between stops are straight and dashed, and the page says so.
  - Faraway places on travel lines (over 80 km off) go on their own small map, with a straight line to the trip.
  - A day with three or more places too close together to tell apart on the trip's map gets its own map.
  - Each map's credit names only the sources it really used.
- **Sharing (step 3 of D51, the owner's call, 26 December 2026).** Photos are never sent to the trip's people by themselves. They reach people only inside the book, embedded in its one file, which someone downloads or passes on with "Share it". So only the photos used in the book ever leave the phone, and only as the person sharing it chooses.
  - **Each phone makes its own book (the owner's call, the same day):** "photos and captions are phone specific, so everyone gets creative on their phone and they can share the generated story book with whoever they want". A phone's photos and its notes about them (day, caption, cover, taken out) are kept together in its photo storage, in one step, and never go into the trip. So the photo limit, the cover and the photos taken out are each phone's own, and captions reach people only inside a shared book. The trip's plan, the lines people wrote for each day and the walks are still shared, so every book tells the same trip.
  - **Photos noted in a trip before this** (25 to 26 December, D51) stay there, never removed, and are no longer read, except once: the first time a phone opens a trip's book, it copies across the notes for the pictures it has, with the cover if it's one of them. The trip's `photos` and `coverPhoto` fields stay in the shape check, so older trips still open.
  - The photo screen's "Sharing" line says "Only inside the book you share", or "Not on this phone" when the picture has gone. The designs' "Waiting to reach Anastasiia" and "Anastasiia has it" aren't used: nothing is sent, so nothing waits.
  - The book's line about photos it leaves out says they aren't on this phone "any more", never "yet", since they won't arrive later.
  - Each photo goes into the file as its own data, never as a link to this phone. If a photo can't be put in, no file is made and the screen says so, rather than sending a book with a gap.
  - "Delete everything on this phone" now also deletes the photo storage where the browser can't list its databases, and the heights kept for the book's maps, which show where the trips went.
  - A recovery file doesn't carry the photos or their captions, as it didn't carry the pictures before.
- **Not checked:** a real phone, in particular the download and share sheet on iPhone and Android, and printing from Safari on iPhone, which may print the app instead of the frame. Not checked either: a book with a saved trip map (the water), very long trips, and books over about 20 MB.

## D53. A day's line can be kept out of the book

*26 December 2026. The owner's call, for design 40's "Notes marked private stay out of the book": a line shared with the trip but left out of every book.*

- **"Keep it out of the book"** is a tick box under your line for a day, on the finished trip's screen. The line is still shared with the trip, so everyone on it sees it there, marked "not in the book".
- **Left out of every book and trip page.** No one's book prints it (D52), and neither does the trip page (D12), which can be sent to people outside the trip.
- **Data:** each line gains `outOfBook`, kept inside the line's one value and replaced whole with it (data rules). Older lines have no field and are in the book, as before. A field was only added; the schema version is the same.
- **Not private from the trip:** a line only you can see isn't built. Photos and their captions already stay on your phone (D52).

## D54. One currency for each trip

*26 December 2026. The owner asked for it kept very simple, and agreed to this.*

- **Each trip has one currency**, euros unless someone picks another. Every cost on it is typed in that currency, and balances are worked out in it. No exchange rates, no online lookups, no mixed currencies.
- **Picked on Money while there are no costs:** "Costs on this trip are in", with every currency the browser knows, by name. Once a cost is added the picker goes, and the trip can't change currency, so costs are never relabelled. Undo in What changed doesn't touch it.
- **Data:** the trip gains `currency`, an ISO 4217 code; without it, a trip is in euros, so older trips are unchanged. Each cost already kept its own currency. A field was only added; the schema version is the same.
- **Two phones apart:** if one picks a currency while the other adds a cost, the trip follows its oldest cost, the same on every phone. If costs in two currencies count, Money says the totals mix them and are wrong, and asks for the odd ones to be corrected (rule 2).
- **The words follow it:** "How much, in Danish kroner", "DKK 240 spent", and What changed says "Set the costs to Danish kroner".
- **Currencies without cents** (yen, for example) are still kept in hundredths. A split can show "¥333.33".

## D55. A trip's lists exist before anyone adds to them

*26 December 2026. A bug found while testing D54; the owner agreed to the fix.*

- **The bug:** costs, packing, people without a phone, who drives, hut details, the hut book, day lines, emergency numbers, guests, people taken off, and each item's files, ideas and picks were each made the first time someone added to them. If two phones each added the first entry while apart, each made its own list under the same name, and when they synced Automerge kept only one: the other phone's entries were lost.
- **New trips:** every such list is made empty with the trip, each day's lines with each day (and with new days when the dates change), and each item's lists with the item, with hut details and a hut book for each stay.
- **Trips made before this:** a phone makes the missing empty lists when it opens the trip, and again when another phone brings a stay or day without them, only for a trip the screens can read. This is not a full fix: an entry two phones each add before either has opened the trip with this version can still be lost, as before.
- **Nothing shows for it.** What changed and the syncing screen leave these changes out, since nobody did anything. A stay's Hut link still shows only on a remote trip or once a hut has details.
- **Data:** only empty maps are added, under the names already used, so older versions read them as before. The schema version is the same.

## D56. Leaving a trip, and taking someone off by file as well as by sync

*26 December 2026. Finishes designs 19 and 20, which taking someone off (D33) had left part built.*

- **Leave the trip** is on People, under Invite someone, once anyone else has joined. Leaving is taking yourself off: the others stop syncing the trip with you once they have the change, so it goes out at your next sync. Your copy stays on your phone, never deleted. The trip screen says "You left this trip". Until you sync, Undo puts it back; after that, someone on the trip brings you back on their People screen.
- **Someone who left can't take others off or bring them back**, since their changes no longer reach anyone. The buttons go.
- **Trip files follow the same rule.** Opening a trip file with new changes from someone off the trip changes nothing and says who. Someone who left on their own and pressed Undo is back if the file says so. Someone taken off by another person can't bring themselves back.
- **What changed** names it: "Took Ben off the trip", "Left the trip", "Brought Ben back onto the trip".
- **People** says "Ben removed. The others see this when you next sync." straight after, and Invite no longer lists people who are off the trip. On Ideas, "all of you" no longer waits for votes from people off the trip. Its warning now says "If you remove them later, new changes stop, but they still have what they already received."
- **Not built:** removing someone from a trip's people without a phone (they are only names), and taking a trip back from a phone that already has it, which isn't possible.

## D57. Today's forecast on Here

*26 December 2026. Design 38's "Forecast 3 days old", using the day's weather built in D42.*

- **What it shows:** on a trip under way today, the forecast for the next stop with a time, as this phone saved it when the day's weather was last checked: "Ljubljana at 12:00: 11°, rain likely. Forecast 3 hours old, from MET Norway." It names the place the forecast is for, which is the trip's place when the stop has none of its own (rule 2). The age is from MET's model time, so it never looks newer than it is. A link opens the day's weather.
- **When it is checked:** Here asks for a forecast only if the person chose to see the weather in today (or to have it checked when back online), and only when the saved one is over 3 hours old, once as Here opens, exactly as the day does (D42). Never on a timer (rule 6). Otherwise it shows what is saved, or "No forecast for today on this phone. Check the weather".
- **Nothing to forecast, nothing said:** a day with no stop that has both a time and a place to read the weather at shows no forecast line.
- Forecasts still stay on the phone, never in the trip.

## D58. The climb: river crossings, notes and a walking time

*26 December 2026. Design 35's "River crossing: In 1.5 km. Your note: cross early", and a walking time, which the climb (D25) had left out.*

- **Crossings come from the map saved on this phone.** Where the track's own segments meet a river, stream or canal line in the saved map's water layer (OpenStreetMap, through the Protomaps basemap), the climb lists it: "Stream crossing: Test Brook, in 1.5 km". Drains and ditches are left out. Lakes and the sea are areas, not crossings. Nothing is guessed: no crossing is found in a gap between two pieces of the track, or where no saved map covers it. Crossings under 100 m apart with the same name count once, for a stream that winds, or a line split between two map tiles.
- **It says what it doesn't know.** With no saved map along the track: "Not known: no saved map covers this track". Where a map covers only part of it, the note under the climb says so, and "None where the saved map covers the track" when there are none. The note always names the map and when it was built, and says the map doesn't say whether there's a bridge or how deep the water is.
- **When it reads:** once when the climb opens, and again only when the saved maps change (saved again, checked, or newer). Only the map tiles the track passes through are read. The crossings are kept with the track on the phone, never in the trip, like the track itself. No timers (rule 6).
- **Notes on the track:** "Add a note" on a crossing, or "Add a note to the track" at a distance along it. A note within 200 m of a crossing shows on its row, and others get their own row; each shows as a small square on the profile. Notes are kept with the track on this phone, not in the trip, and the screen says nobody else sees them. A note keeps its place, not its distance, so loading another track keeps the notes it passes within 100 m of. Taking a note off archives it.
- **Walking time:** "About 3 hours 20 minutes from here, without stops", by Naismith's rule (5 km an hour, and an hour more for each 600 m up), to the nearest 10 minutes. The note under the climb says how it is counted and that people, loads and ground differ.
- **Not built, for the owner:** design 35's "so there's time" beside the sunset. Saying whether someone will make it before dark is advice about their safety (rule 4), so the climb gives the walking time and the sunset side by side and leaves the judgment to the person.

## D59. The opening screen is the app's icon, its squares filling

*26 December 2026. Asked for by the owner, in place of design 07's "Opening your trips" with an empty trips table.*

- **What:** while the trips open, the app's icon (D19) alone in the middle of the screen, without its clay square. The planner's 30 squares fill with clay and empty again in a scattered order, like a map's squares while it loads (design 53). About a third are filled at any moment. Each one grows in softly, stays and fades.
- **Only a look:** it says nothing about how much has opened (rule 2). Screen readers still hear "Opening your trips" and "From this phone, no internet needed".
- **When:** unchanged. Only if opening takes longer than 0.7 s, and never again once the trips are open. CSS animations only, no timers (rule 6). With "reduce motion" on, the icon stands still as it looks on the home screen.
- **Drawing:** redrawn as a vector from `icons/icon-512.png`, so the squares can move. Its colours are named theme values (`--icon-*`), the same in every theme, as the icon is on the home screen. The icon stays the only illustration (D19).
