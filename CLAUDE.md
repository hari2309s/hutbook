# Hutbook

A local-first trip planner for solo wilderness treks, family and friends' trips, road trips and weddings. It must open, show and edit a trip with no network.

The name comes from the logbook hikers sign in mountain huts: shared, readable without power, and useful for finding people who are late. The trademark isn't registered yet, so keep the display name in one constant. The tagline, "From hut to hut, page by page.", lives in one constant beside it (`TAGLINE` in `packages/core`).

## Read first

- `docs/ARCHITECTURE.md`: the 24 decisions. Four are agreed. The rest are recommendations.
- `design/README.md`: the 32 screen designs.
- `docs/DECISIONS.md`: anything decided since. Create it when first needed.

If code and a decision disagree, stop and ask. Don't quietly pick one.

## Rules that don't bend

1. **Local first.** Reads and writes hit the phone first. No feature may need a server to open or edit a trip.
2. **Never overstate.** No "sent", "saved" or "synced" until it has happened. Show the age and source of positions, forecasts, maps and ticket times.
3. **True maps.** Never bend, smooth or invent a trail, river, coastline or position. Label placeholder data on screen.
4. **Not a rescue device.** Don't write or change emergency advice without asking.
5. **Private by default.** No analytics, no third-party requests at runtime (agreed exceptions, all through our own server: online place suggestions, D9, map tiles saved around a trip, D14, and the optional account, D21), no trip data or keys in logs. No passports or card details.
6. **Battery.** No polling or background timers. GPS only when tapped.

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

Colours come from the app icon (`design/icon.png`, D20): slate `#464E57` for actions, routes, lines and secondary text; ink `#24282D` for text; clay `#B88E78` for trip days, map stops, header bars and the active tab marker; paper `#E6DDD3` for the menu and date squares; page `#EEE9E3`; light `#F7F2EC` for cards, maps and text on slate; soft clay `#D8C8BB` for selected cards; water `#C4C1BC`; red `#A3182C` for warnings only. Text on clay is always ink, and clay is never a text colour on light backgrounds. No purple, blue, orange or yellow. No illustrations, except the app icon (D19). Font: Overpass (400 and 700) for everything, bundled with the app. Overpass sits slightly high in its line, so nudge button and title labels down about 1.5 px to centre them. Capital I and small l look alike, so show any code people type by hand in a different font. Text 14 px or larger where possible. Touch targets are at least 44 px. Use plain words and short sentences, with no technical terms on screen.

## Working here

- Small commits, each leaving the tests passing.
- Test behaviour, not implementation. Merge logic gets property tests.
- Say what you didn't test, especially anything that needs a real phone.
- Ask before adding a dependency, a server or a paid service.
