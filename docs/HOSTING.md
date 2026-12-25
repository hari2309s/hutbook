# Hosting: Vercel now, Supabase later

Steps to put the app on a public HTTPS address, so it can be opened and installed on real phones. Vercel is set up; Supabase is not.

## Why Vercel is needed

On phones, the camera (for QR codes) and installing to the home screen only work over HTTPS. `localhost` is HTTPS-exempt only on the computer running it. Phone tests need a real address.

## Vercel

### 1. Create the project

1. On vercel.com, go to **Add New → Project** and import the GitHub repo `hari2309s/hutbook`.
2. In the import screen, set:

   | Setting | Value |
   | --- | --- |
   | Root Directory | `apps/web` |
   | Include files outside the root directory | On (the default). The app imports `packages/core` and `packages/webrtc`. |
   | Framework Preset | Vite |
   | Build Command | `pnpm build` (the default) |
   | Output Directory | `dist` (the default) |
   | Install Command | the default. Vercel picks pnpm from `pnpm-lock.yaml`. |

3. Leave environment variables empty. The app needs none, except for the optional account (`docs/SUPABASE.md`).
4. Click **Deploy**.

### 2. Set Node to version 22

Go to **Settings → Build and Deployment → Node.js Version** and choose **22.x**. The repo's `engines` field asks for Node 22 or newer.

### 3. Pick what to look at

Production builds from `main`, and only `main`. `apps/web/vercel.json` turns off deployments for every other branch (`git.deploymentEnabled`: `"**": false`, `"main": true`), because the Hobby plan limits builds a day and every push to a pull request used to build a preview. To see work that isn't merged yet:

- **Merge** the pull request into `main`. The production address then shows it. This is also the first place `/api/weather` and `/api/climate` run: `pnpm dev` doesn't serve `/api`.
- **One preview by hand**, when a change needs a real phone before merging: run `vercel deploy` from `apps/web` (needs the Vercel CLI and a login). It counts as one build. Or, for a while, take the branch rule out of `vercel.json`.

### 4. Let phones open preview addresses

Previews are behind Vercel login by default. Either sign in to Vercel on each phone, or switch off **Settings → Deployment Protection → Vercel Authentication** for previews. The production address is public either way.

### 5. Check it

On the phone, open the address and confirm:

- The list opens and an item can be added.
- **Start** shows a QR code, and **Join** asks for the camera.
- After one visit, it opens again with airplane mode on. Then install it to the home screen; `docs/PHONE-TEST.md` has the full checklist.

### 6. Afterwards

Done: production is **https://hutbook.vercel.app**, and `docs/PHONE-TEST.md` uses it. Production builds from `main`, so it shows the current app once the pull requests are merged. The app reads Vercel's commit ID for its build stamp, so the "Same version" check on the test page works on deployed builds.

## What goes through our server

Phones only ever talk to the app's own address. The functions in `apps/web/api/` and the rewrites in `apps/web/vercel.json` pass requests on and store nothing. None of them is needed to open or edit a trip.

| Address | Passes on to | Used for | Kept by browsers / by Vercel |
| --- | --- | --- | --- |
| `/api/places` | Photon (OpenStreetMap) | Online place suggestions (D9) | — |
| `/api/emergency` | Wikidata | Emergency numbers looked up while planning | — |
| `/api/weather` | MET Norway Locationforecast 2.0 | `\weather`: the forecast at each stop (D42) | 30 minutes / 3 hours |
| `/api/climate` | NASA POWER climatology | The usual weather on "Too early to know" (D42) | 1 day / 30 days |
| `/sb/…` (`/api/sb`) | Supabase | The optional account (D21), set up in `docs/SUPABASE.md` | — |
| `/tiles/…` | Protomaps daily build | Map tiles saved around a trip, down to zoom 15 (D14, D42) | — |
| `/heights/…` | Terrain Tiles (AWS) | Heights along a loaded track (D25) | — |

Neither MET Norway nor NASA POWER needs a key, so the weather adds no environment variables. MET Norway asks every caller to say who they are: the function sends `User-Agent: Hutbook <the app's address>`, never a person's name or email. Positions reach these functions rounded on the phone to 2 decimals, about 1 km. If MET Norway starts refusing requests (status 403 or 429), check its terms at https://api.met.no/doc/TermsOfService first.

## Supabase for syncing online (not used yet)

The optional account (D21) already uses Supabase, through `/sb/…`; `docs/SUPABASE.md` sets it up. This section is about something else: sync path 3, **Both online**, for two phones far apart, both with internet. Nothing uses Supabase for that yet.

It waits on decision **D5** in `docs/DECISIONS.md`, because it breaks the "no third-party requests" rule. While two phones find each other, it would also carry their network addresses through Supabase. The plan is to contact Supabase only when someone taps "Connect online", and never otherwise.

When D5 is agreed:

1. On supabase.com, create a **New project**. Pick the region closest to where you test. Note the database password, although the app won't use the database.
2. Nothing else is needed in Supabase. Realtime broadcast channels are on by default, and no tables are needed.
3. From **Project Settings → API**, copy:
   - the **Project URL**
   - the **anon / publishable** key. It is safe in a web app; never use the `service_role` key.
4. In Vercel, under **Settings → Environment Variables**, add both for Production and Preview:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | the Project URL |
   | `VITE_SUPABASE_ANON_KEY` | the anon key |

5. Redeploy, since Vite reads these at build time.
6. Free projects pause after about a week without use. Open the Supabase dashboard and restore the project before a phone test.

## Offline map areas (Vercel Blob, decision D13)

Phones download map areas from `https://hutbook.vercel.app/maps/…`. A rewrite passes those requests to Vercel Blob, so phones never contact another site. Until these steps are done, the app says "The list of map areas can’t be reached".

1. In Vercel, open the project, then **Storage → Create → Blob**. Connect it to the project. Note the store's public address, like `https://abc123.public.blob.vercel-storage.com`.
2. Build an area (needs the `pmtiles` tool from https://github.com/protomaps/go-pmtiles/releases):
   ```sh
   cd apps/web && scripts/map-area.sh rugen "Rügen" "Roads, paths, water and places" 13.05,54.2,13.75,54.7
   ```
   It writes `rugen.pmtiles` and prints its catalogue entry.
3. Make `areas.json` as `{"areas": [ …entries… ]}`.
4. Upload both under `maps/`, keeping the names exactly (no random suffix):
   ```sh
   vercel blob put rugen.pmtiles --pathname maps/rugen.pmtiles --add-random-suffix=false
   vercel blob put areas.json --pathname maps/areas.json --add-random-suffix=false
   ```
5. Add `apps/web/vercel.json` with your store's address, then deploy:
   ```json
   { "rewrites": [{ "source": "/maps/:path*", "destination": "https://abc123.public.blob.vercel-storage.com/maps/:path*" }] }
   ```
6. Check: `https://hutbook.vercel.app/maps/areas.json` shows the list.

Downloads use HTTP range requests to carry on after a stop; Vercel Blob supports them. Bandwidth beyond the free allowance is billed.
