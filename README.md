<p align="center">
  <img src="apps/web/public/icons/icon-192.png" width="128" height="128" alt="Hutbook app icon: an open planner and a pen">
</p>

<h1 align="center">Hutbook</h1>

<p align="center"><em>From hut to hut, page by page.</em></p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-7.1.2-0A6244?logo=typescript&amp;logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/React-19.3.1-0A6244?logo=react&amp;logoColor=white" alt="React">
  <img src="https://img.shields.io/badge/Vite-8.4.5-0A6244?logo=vite&amp;logoColor=white" alt="Vite">
  <img src="https://img.shields.io/badge/Automerge_Repo-3.0.0-0A6244?logo=automerge&amp;logoColor=white" alt="Automerge Repo">
  <img src="https://img.shields.io/badge/MapLibre-6.23.1-0A6244?logo=maplibre&amp;logoColor=white" alt="MapLibre">
  <img src="https://img.shields.io/badge/PMTiles-4.5.0-0A6244?logo=openstreetmap&amp;logoColor=white" alt="PMTiles">
  <img src="https://img.shields.io/badge/PWA-installable-0A6244?logo=pwa&amp;logoColor=white" alt="PWA">
  <img src="https://img.shields.io/badge/Vitest-5.1.2-0A6244?logo=vitest&amp;logoColor=white" alt="Vitest">
  <img src="https://img.shields.io/badge/Playwright-1.66.1-0A6244?logo=playwright&amp;logoColor=white" alt="Playwright">
  <img src="https://img.shields.io/badge/Vercel-hosted-0A6244?logo=vercel&amp;logoColor=white" alt="Vercel">
</p>

A local-first trip planner for wilderness treks, family and friends' trips, road trips and weddings. Every phone holds the whole trip and can open and edit it with no network. Phones sync directly with each other.

Online at **https://hutbook.vercel.app**.

## Layout

```
apps/web/          React + Vite PWA: trips, days, tickets, offline maps, sync, settings
apps/web/api/      Vercel edge functions: place suggestions and emergency numbers
packages/core/     List model, trip-file format, Storage/Transport/Identity interfaces.
                   Pure TypeScript, no browser APIs.
packages/webrtc/   Subduction network adapter over a WebRTC data channel,
                   compact connection details for QR codes, diagnostics
docs/              ARCHITECTURE.md (the 24 decisions), DECISIONS.md (decided since),
                   PHONE-TEST.md (the real-phone checklist), HOSTING.md (Vercel, Supabase)
design/            32 screen designs, kept on the owner's computer (not in git)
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

TypeScript (strict), React 19, Vite 8, Automerge Repo 3 with the Subduction backend and IndexedDB storage, MapLibre with PMTiles for offline maps, Motion for animation, Overpass as the bundled font. Hosted on Vercel; CI runs on GitHub Actions. Versions are pinned exactly and the lockfile is committed.

Automerge Repo 3.0.0 is new, and most tutorials describe version 2. Read the READMEs in `node_modules/@automerge/*` before writing code against it.

Browser tests can't prove that real phones work. [docs/PHONE-TEST.md](docs/PHONE-TEST.md) is the checklist for two real phones.

## Working on it

Read [CLAUDE.md](CLAUDE.md) first. It holds the rules that don't bend (local first, never overstate, private by default, battery) and the colours, font and wording rules. Ask before adding a dependency, a server or a paid service.
