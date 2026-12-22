Read CLAUDE.md, docs/ARCHITECTURE.md and design/README.md first.

We're starting with step 1 of the build order only: the sync test. Don't build the trip planner yet.

## The question

Can an iPhone and an Android phone sync a shared list directly, with no internet, from an installed web app? The Sync screen and the wilderness promise depend on the answer. A clear "no" is as useful as a "yes".

## Build

A small installable PWA with one shared checklist: add, tick, rename, reorder and archive items. It has three ways to sync:

1. **Side by side, no internet.** One phone hosts a hotspot and the other joins. Phone A shows a QR code, B scans it and shows one back, and A scans that. Then they sync over a WebRTC data channel, with no STUN, TURN or signaling server.
2. **Trip file.** Export the list to a file, share it, and import it on the other phone. Importing merges and never replaces. Importing twice changes nothing.
3. **Both online.** The same WebRTC connection, introduced by a tiny signaling server. Build this last, and only after 1 and 2 work.

Also build:

- **Offline start.** After one visit the installed app opens in airplane mode. Bundle every font, script and WASM file.
- **A persistent identity.** Each device keeps its own signing key and a display name.
- **A test page.** It shows each connection step in plain words, the kinds of network candidates found (never full IP addresses), time to connect, bytes sent, the last error, and whether both phones hold the same version. Add a button to copy the report.

## Known risks, check these early

- Browsers may hide local addresses behind `.local` names, which can fail on a hotspot. Granting camera access, which scanning needs anyway, may change that. Measure it both ways.
- The connection details may be too big for one reliable QR code. Shrink them first, then use several codes if needed.
- iPhones pause web apps in the background. Losing the connection must be normal, visible and recoverable.
- Camera and service workers need HTTPS, so testing on phones needs a hosted copy. Tell me the simplest option and ask before you deploy anything.

## Automated tests

- Property tests: three simulated devices make random offline edits, then sync in random order. All three end up identical, and no item is lost or duplicated. Include two people moving the same item, and one archiving while another renames.
- Trip file round trip, double import, and a damaged file that gives a clear error and changes nothing.
- Browser tests in Chromium and WebKit: two separate browser contexts sync by passing the QR contents as text. The app also reloads offline.

These can't prove that real phones work. Don't claim they do.

## Real phone test

Write docs/PHONE-TEST.md, a checklist I can follow without technical knowledge. Cover the iPhone hosting, the Android hosting and both on the same Wi-Fi, each with mobile data off. Repeat each one five times. Add a results table with phone model, system version, browser, worked or not, seconds to connect, and notes.

We call it reliable if at least 4 of 5 tries connect within 30 seconds with each phone as host, and no edits are lost. If not, the trip file becomes the offline method and we redesign the Sync screen.

## How to work

1. Before writing code, check the current Automerge Repo 3 packages. Then give me a short plan: the files, the order, the riskiest part, and anything in the docs you disagree with. Wait for my yes.
2. Build the riskiest part first: two browser tabs connecting by copy and paste, with no server. Show me that before any styling.
3. Then QR scanning, storage and identity, the trip file, offline install and the test page.
4. Finish with what works, what you couldn't test, and the exact steps for me to run the phone test.

Leave out accounts, maps, trips, money, invites and a native app, even if they look easy to add.
