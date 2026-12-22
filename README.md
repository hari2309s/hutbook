# Hutbook

*From hut to hut, page by page.*

A local-first trip planner for wilderness treks, family and friends' trips, road trips and weddings. Every phone holds the whole trip and can open and edit it with no network. Phones sync directly with each other.

## Status

**Build order step 1: the sync test.** Only the project skeleton exists so far.

The question it answers: can an iPhone and an Android phone sync a shared list directly, with no internet, from an installed web app? A clear "no" is as useful as a "yes". See [PROMPT.md](PROMPT.md) for the full brief.

The test app will have one shared checklist and three ways to sync:

1. **Side by side, no internet:** a hotspot, QR codes both ways, then a WebRTC data channel with no server.
2. **Trip file:** export, share, import. Importing merges and never replaces.
3. **Both online:** the same connection, introduced by a small signaling service.

## Layout

```
apps/web/          React + Vite PWA: the list, pairing, trip file and test page
packages/core/     List model, trip-file format, Storage/Transport/Identity interfaces.
                   Pure TypeScript, no browser APIs.
packages/webrtc/   Subduction network adapter over a WebRTC data channel,
                   compact connection details for QR codes, diagnostics
docs/              ARCHITECTURE.md (the 24 decisions), DECISIONS.md (decided since)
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

TypeScript (strict), React 19, Vite 8, Automerge Repo 3 with the Subduction backend and IndexedDB storage, Motion for animation. Versions are pinned exactly and the lockfile is committed.

Automerge Repo 3.0.0 is new, and most tutorials describe version 2. Read the READMEs in `node_modules/@automerge/*` before writing code against it.

Browser tests can't prove that real phones work. [docs/PHONE-TEST.md](docs/PHONE-TEST.md) is the checklist for two real phones.

## Working on it

Read [CLAUDE.md](CLAUDE.md) first. It holds the rules that don't bend (local first, never overstate, private by default, battery) and the colours, font and wording rules. Ask before adding a dependency, a server or a paid service.
