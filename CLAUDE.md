# Hutbook

A local-first trip planner for solo wilderness treks, family and friends' trips, road trips and weddings. It must open, show and edit a trip with no network.

The name comes from the logbook hikers sign in mountain huts: shared, readable without power, and useful for finding people who are late. The trademark isn't registered yet, so keep the display name in one constant. The tagline, "From hut to hut, page by page.", lives in one constant beside it (`TAGLINE` in `packages/core`).

## Read first

- `docs/ARCHITECTURE.md`: the 24 decisions. Four are agreed. The rest are recommendations.
- `design/v2/hutbook-new-designs/README.md`: the 56 screen designs, in light and dark (D31). They replace the 40 older ones in `design/`.
- `design/v3/hutbook-one-day-screens/`: screens 57 to 64, a day's lines, `\` commands, places and the weather (D42).
- `docs/DECISIONS.md`: anything decided since. Create it when first needed.

If code and a decision disagree, stop and ask. Don't quietly pick one.

## Rules that don't bend

1. **Local first.** Reads and writes hit the phone first. No feature may need a server to open or edit a trip.
2. **Never overstate.** No "sent", "saved" or "synced" until it has happened. Show the age and source of positions, forecasts, maps and ticket times.
3. **True maps.** Never bend, smooth or invent a trail, river, coastline or position. A route may follow roads, rails or trails only as real map data has them (D31); otherwise draw a straight line and say so. Label placeholder data on screen.
4. **Not a rescue device.** Don't write or change emergency advice without asking.
5. **Private by default.** No analytics, no third-party requests at runtime (agreed exceptions, all through our own server: online place suggestions, D9, map tiles saved around a trip, D14, the optional account, D21, and the forecast and usual weather, D42), no trip data or keys in logs. No passports or card details.
6. **Battery.** No polling or background timers. GPS only when tapped, unless the person turns off "Location only when I tap" in Settings: then the app records a track while it is open, and only then (D31).

## Stack

TypeScript (strict), React, Vite, installable PWA, Automerge. Later: MapLibre with PMTiles. Pin exact versions and commit the lockfile.

### Automerge Repo 3

Checked on 22 December 2026. Version 3.0.0 was four days old, and older tutorials and your training data describe version 2. Read the README files in `node_modules/@automerge/*` before writing code against it.

- Use `new Repo({ backend })` with `SubductionBackend` from `@automerge/automerge-repo-subduction`.
- Storage is `@automerge/automerge-repo-subduction-storage-indexeddb`. The old `automerge-repo-storage-*` and `automerge-repo-network-*` packages belong to version 2. Don't mix them in.
- `create()` and `change()` are async. Await them and handle rejection, because a failed save rejects.
- The backend's default signer lives in memory only. Provide a persistent one, since it is the device's identity.
- No WebRTC adapter was published. We write our own.
- If version 3 blocks progress, show me the evidence before falling back to 2.5.6.

## Boundaries

Keep these behind small interfaces, so a native shell can replace them later: `Storage`, `Transport`, `Location`, `Power`, `Identity`. UI code never imports Automerge or browser APIs for these directly.

## Data rules

- A stop's day and position are one value, replaced together.
- Archive, never delete.
- Costs are integer cents and only ever added. A correction is a reversing entry. Balances are calculated, never stored.
- Track points, map files and forecasts never go into Automerge.
- Every document carries a `schemaVersion`. Changes only add fields.

## Look and words

Colours come from the designs' README (D31), as named theme values, never fixed in components. Light: page `#FCFAF7`; text `#24282D`; quieter text `#464E57`; the serif half of headlines `#7C4B34`; dates, times and prices `#96634A`; main buttons `#24282D` with `#FCFAF7` on them; highlighted areas and the active tab `#E8D2C6`; borders `#6B7179`; thin dividers `#D8C8BB`; red `#A3182C` for warnings only; the top fade `#C79F8B` to `#E3C8BA`; map land `#EED9CD` and water `#DCBBA9`. Dark: page `#261B16`; text `#F7F2EC`; quieter text `#D8C8BB`; headline serif, dates and prices `#E0B39B`; main buttons `#C99A82` with `#1C140F` on them; highlighted areas `#573D31`; borders `#AB8874`; dividers `#5A4337`; warnings `#FF9E98`; the top fade `#8A604C` to `#4D362B`; map land `#5A4034` and water `#2B1D16`. Stretch mode uses true black: page and land `#000000`, water `#2E2B28`, the fade `#3A2A22` to `#140E0B`. The trail screens keep the dark theme (D43). Corners are 4 px, and 6 px on the bottom menu. There is no top bar: each screen has the fade, a square back button or the name, and a big headline. QR codes stay dark on light in both themes so they scan. No purple, blue, orange or yellow. No illustrations, except the app icon (D19). Fonts, bundled with the app: Overpass (300, 400 and 700) for everything; Newsreader 300 for the second half of headlines, dates, times and prices. Emergency screens use bold Overpass, never the thin serif. Overpass sits slightly high in its line, so nudge button and title labels down about 1.5 px to centre them. Capital I and small l look alike, so show any code people type by hand in a different font. Text 14 px or larger where possible. Touch targets are at least 44 px. Use plain words and short sentences, with no technical terms on screen.

## Working here

- Small commits, each leaving the tests passing.
- Test behaviour, not implementation. Merge logic gets property tests.
- Say what you didn't test, especially anything that needs a real phone.
- Ask before adding a dependency, a server or a paid service.
