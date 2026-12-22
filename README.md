# Hutbook

*From hut to hut, page by page.*

A local-first trip planner for wilderness treks, family and friends' trips, road trips and weddings. Every phone holds the whole trip and can open and edit it with no network. Phones sync directly with each other.

## Status

**Build order step 2: the solo app** is built, ahead of the phone test (decision D7). Online at **https://hutbook.vercel.app**.

- First run: welcome, your name, and a recovery file (key, trips and tickets) with restore on a new phone.
- Trips: plan a trip, its days, and what happens each day, with planned times, place suggestions (towns offline, more online) and saved tickets.
- Trip files to back up or hand over one trip, and a readable page to print or keep.
- Not yet: syncing trips between phones (step 4), maps (step 3), and automated tests for the step 2 screens.

**Step 1, the sync test**, is still in the app under List and Sync. The phone test hasn't been run yet.

The question it answers: can an iPhone and an Android phone sync a shared list directly, with no internet, from an installed web app? A clear "no" is as useful as a "yes". See [PROMPT.md](PROMPT.md) for the full brief.

One shared checklist (add, tick, rename, reorder, archive) and three ways to sync:

| Way to sync | State |
| --- | --- |
| **Side by side, no internet:** a hotspot, QR codes both ways, then a WebRTC data channel with no server | Built. Chromium syncs two devices end to end in CI. Real phones: not yet tested. |
| **Trip file:** export, share, import; importing merges and never replaces | Built and tested in Chromium and WebKit |
| **Both online:** the same connection, introduced by a small signaling service | Not started: waits on decision D5 in [docs/DECISIONS.md](docs/DECISIONS.md) |

Also built: opening and editing with no network, installing to the home screen, a lasting device key and name, and a sync test page with a report to copy. The screens follow the designs in `design/`.

## Layout

```
apps/web/          React + Vite PWA: list, sync, trip file, settings, install, sync test
packages/core/     List model, trip-file format, Storage/Transport/Identity interfaces.
                   Pure TypeScript, no browser APIs.
packages/webrtc/   Subduction network adapter over a WebRTC data channel,
                   compact connection details for QR codes, diagnostics
docs/              ARCHITECTURE.md (the 24 decisions), DECISIONS.md (decided since),
                   PHONE-TEST.md (the real-phone checklist), HOSTING.md (Vercel, Supabase)
design/            32 screen designs, as references rather than app code
```

## Getting started

You need Node 22 or later and pnpm 10.25 (`corepack enable` picks up the version from `package.json`).

```sh
pnpm install
pnpm dev          # web app at http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `pnpm dev` | Run the web app with hot reload |
| `pnpm build` | Build the web app into `apps/web/dist` |
| `pnpm typecheck` | Type-check every package |
| `pnpm test` | Unit and property tests (Vitest) |
| `pnpm test:e2e` | Browser tests in Chromium and WebKit (Playwright) |

All tabs of one browser profile are the same device, as on a phone. To try two devices in one browser, open the second with `?device=b` (any short name works): it gets its own storage and its own key.

Before the first browser test run, install the browsers once:

```sh
pnpm --filter @hutbook/web exec playwright install chromium webkit
```

## Stack

TypeScript (strict), React 19, Vite 8, Automerge Repo 3 with the Subduction backend and IndexedDB storage, Motion for animation, Overpass as the bundled font. Hosted on Vercel; CI runs on GitHub Actions. Versions are pinned exactly and the lockfile is committed.

Automerge Repo 3.0.0 is new, and most tutorials describe version 2. Read the READMEs in `node_modules/@automerge/*` before writing code against it.

Browser tests can't prove that real phones work. [docs/PHONE-TEST.md](docs/PHONE-TEST.md) is the checklist for two real phones.

## Working on it

Read [CLAUDE.md](CLAUDE.md) first. It holds the rules that don't bend (local first, never overstate, private by default, battery) and the colours, font and wording rules. Ask before adding a dependency, a server or a paid service.
