<p align="center">
  <img src="apps/web/public/icons/planner-512.png" width="128" height="128" alt="Hutbook app icon: an open planner and a pen">
</p>

<h1 align="center">Hutbook</h1>

<p align="center"><em>From hut to hut, page by page.</em></p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-7.1.2-7C4B34?labelColor=24282D&amp;logo=typescript&amp;logoColor=white" alt="TypeScript 7.1.2">
  <img src="https://img.shields.io/badge/React-19.3.1-7C4B34?labelColor=24282D&amp;logo=react&amp;logoColor=white" alt="React 19.3.1">
  <img src="https://img.shields.io/badge/Vite-8.4.5-7C4B34?labelColor=24282D&amp;logo=vite&amp;logoColor=white" alt="Vite 8.4.5">
  <img src="https://img.shields.io/badge/Automerge_Repo-3.0.0-7C4B34?labelColor=24282D&amp;logo=automerge&amp;logoColor=white" alt="Automerge Repo 3.0.0">
  <img src="https://img.shields.io/badge/MapLibre-6.23.1-7C4B34?labelColor=24282D&amp;logo=maplibre&amp;logoColor=white" alt="MapLibre 6.23.1">
  <img src="https://img.shields.io/badge/PMTiles-4.5.0-7C4B34?labelColor=24282D&amp;logo=openstreetmap&amp;logoColor=white" alt="PMTiles 4.5.0">
  <img src="https://img.shields.io/badge/Motion-15.0.3-7C4B34?labelColor=24282D" alt="Motion 15.0.3">
  <img src="https://img.shields.io/badge/PWA-installable-7C4B34?labelColor=24282D&amp;logo=pwa&amp;logoColor=white" alt="Installable PWA">
  <img src="https://img.shields.io/badge/Vitest-5.1.2-7C4B34?labelColor=24282D&amp;logo=vitest&amp;logoColor=white" alt="Vitest 5.1.2">
  <img src="https://img.shields.io/badge/Playwright-1.66.1-7C4B34?labelColor=24282D&amp;logo=playwright&amp;logoColor=white" alt="Playwright 1.66.1">
  <img src="https://img.shields.io/badge/Vercel-hosted-7C4B34?labelColor=24282D&amp;logo=vercel&amp;logoColor=white" alt="Hosted on Vercel">
  <img src="https://img.shields.io/badge/local--first-software-E8D2C6?labelColor=24282D" alt="Local-first software">
</p>

A local-first trip planner for solo wilderness treks, family and friends' trips, road trips and weddings. Every phone holds the whole trip and can open, read and edit it with no network. Phones sync directly with each other.

Online at **https://hutbook.vercel.app**, with a page about it at **https://hutbook.vercel.app/welcome**. A demo with made-up trips, John's, opens at **https://hutbook.vercel.app/?device=demo** (D46). It is kept apart from your own trips.

## Planning a day

A day is written one line at a time, where it goes in the day. Each line has a time, suggested from the day's free time, and words. Typing `\` opens four commands:

| Command | What it does |
| --- | --- |
| `\place` | Looks up a place: first on the maps saved on this phone, then in the town list that comes with the app, then online. It shows your free time around it and two times to choose from, or keeps it as an idea. |
| `\weather` | The forecast at each stop, at the time it's planned, from MET Norway, with when it was checked. With no signal it shows the saved forecast and its age. More than nine days ahead it says it's too early, and shows the usual weather for that time of year instead. |
| `\ticket` | Attaches a ticket from a photo or file. |
| `\cost` | Adds what something cost. |

Anything else stays as typed. Plain lines can be marked as a note, a stay or travel. The weather can be shown under each line of the day, and if a stop is indoors on the saved map, the app may offer to swap it with an outdoor one to dodge the rain. Decision D42 in [docs/DECISIONS.md](docs/DECISIONS.md) has the details.

## Local-first

Hutbook follows the ideas in [Local-first software: you own your data, in spite of the cloud](https://www.inkandswitch.com/local-first/), the 2019 essay by Martin Kleppmann, Adam Wiggins, Peter van Hardenberg and Mark McGranaghan at [Ink & Switch](https://www.inkandswitch.com). The essay argues that apps should keep the main copy of your data on your own device, work without a network, and still let people collaborate. Sync and servers are there to help, not to hold your work.

It also builds on two other pieces of Ink & Switch work:

- [Automerge](https://automerge.org), the CRDT library that came out of their research. Every trip is a set of Automerge documents, so edits made offline on two phones merge when the phones meet.
- [Embark](https://www.inkandswitch.com/embark), their trip-planning prototype, which showed a trip as one plan with maps and days as views of it. Embark left collaboration out of scope; Hutbook is about trips planned with other people.

How Hutbook stands against the essay's seven ideals:

| Ideal | In Hutbook |
| --- | --- |
| No spinners | Reads and writes go to the phone's own storage first. Nothing waits on a server. |
| Not trapped on one device | Phones sync directly over WebRTC, or over a hotspot with QR codes, or by passing a trip file. |
| The network is optional | A trip opens, shows and edits with no signal. Maps around a trip are saved on the phone. |
| Seamless collaboration | Automerge merges edits from every phone. Costs are only ever added, and a correction is a new entry, so two phones' money adds up the same. Clashes a merge can't settle, like two bookings for one night, are shown for people to decide. |
| The long now | Any trip can be saved as a plain, readable HTML page that needs no app to open. |
| Privacy by default | No analytics. The phone talks only to our own address, never straight to another company. Trip data stays on the phones it was shared with. |
| You keep control | Trip files and a recovery file are yours to keep. Nothing is deleted, only archived. |

What is still hard: direct sync needs both phones online with the app open at the same time. An optional always-on peer that anyone can host is proposed in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), not built yet.

### Architecture in short

```
 UI (React)                      screens: trips, days, money, maps, sync
   │
 platform/   Storage · Transport · Location · Power · Identity   (small interfaces)
   │
 Automerge Repo 3 + Subduction   trip documents, one key per phone (Ed25519)
   │                 │
 IndexedDB        WebRTC data channel  ◄──►  other phones
 (on the phone)   QR code / hotspot / trip file when there's no internet
```

The server is never needed to open or edit a trip. It helps only with what a phone can't do alone, and all of it goes through our own address: town and place suggestions, the map tiles saved around a trip (down to zoom 15, where cafés, stations and huts appear), emergency numbers looked up while planning, the weather forecast and the usual weather for a day, and an optional account that keeps one backup copy online. Only what a request needs leaves the phone: for the weather, positions rounded to about 1 km, and for the usual weather, one such position and a month.

Track points, map files and forecasts stay out of Automerge. Forecasts are kept on the phone only, never in a trip. Every document carries a `schemaVersion`, and changes only add fields.

## Layout

```
apps/web/          React + Vite PWA: trips, days, stops, tickets, money, packing,
                   offline maps, Here, sync, safety, settings
apps/web/public/welcome/
                   The landing page: one static HTML file with its own images
                   and fonts. Not part of the app, not stored for offline use
apps/web/api/      Vercel functions: place suggestions, emergency numbers,
                   the forecast (MET Norway), the usual weather (NASA POWER),
                   and the pass-through for the optional account
packages/core/     The trip plan, money, lists, hut book, battery plan,
                   trip and recovery files, readable pages, and the
                   Storage/Transport/Identity interfaces. Pure TypeScript,
                   no browser APIs.
packages/webrtc/   Subduction network adapter over a WebRTC data channel,
                   compact connection details for QR codes, diagnostics
docs/              ARCHITECTURE.md (the 24 decisions), DECISIONS.md (decided
                   since), PHONE-TEST.md (the real-phone checklist),
                   HOSTING.md (Vercel), SUPABASE.md (the optional account),
                   DESIGN-GAPS.md
design/            64 screen designs in light and dark, kept on the owner's
                   computer (not in git)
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
| `pnpm test` | Unit and property tests (Vitest, fast-check) |
| `pnpm test:e2e` | Browser tests in Chromium and WebKit (Playwright) |
| `pnpm --filter web test:visual` | Screenshot checks of the main screens, light and dark, phone and tablet |
| `pnpm --filter web test:visual:update` | New screenshots, after a change that is meant to look different |

The screenshot checks (`apps/web/e2e/visual.spec.ts`) compare against pictures made on your own Mac. The pictures are never kept: not in the repo (`.gitignore`), and deleted from the Mac once the checks have run. To check a change, run `test:visual:update` on main to make them, then `test:visual` on the change, then delete `apps/web/e2e/*-snapshots/` and `apps/web/test-results/`. Fonts draw a little differently on Linux, so CI doesn't run them.

All tabs of one browser profile are the same device, as on a phone. To try two devices in one browser, open the second with `?device=b` (any short name works): it gets its own storage and its own key.

Before the first browser test run, install the browsers once:

```sh
pnpm --filter @hutbook/web exec playwright install chromium webkit
```

## Stack

TypeScript (strict), React 19, Vite 8, Automerge Repo 3 with the Subduction backend and IndexedDB storage, MapLibre with PMTiles for maps saved on the phone, Motion for animation. Overpass and Newsreader are the bundled fonts. Hosted on Vercel; CI runs on GitHub Actions. Versions are pinned exactly and the lockfile is committed.

Automerge Repo 3.0.0 is new, and most tutorials describe version 2. Read the READMEs in `node_modules/@automerge/*` before writing code against it.

Browser tests can't prove that real phones work. [docs/PHONE-TEST.md](docs/PHONE-TEST.md) is the checklist for two real phones.

## Look

The colours come from the app icon (D20, D31): a warm paper page, ink-dark text, clay brown for headlines, dates and prices, and a soft clay highlight, with a dark theme to match. Red is for warnings only. There is no purple, blue, orange or yellow. The badges above use the same ink and clay.

## Working on it

Read [CLAUDE.md](CLAUDE.md) first. It holds the rules that don't bend (local first, never overstate, true maps, private by default, battery) and the colours, font and wording rules. Ask before adding a dependency, a server or a paid service.
