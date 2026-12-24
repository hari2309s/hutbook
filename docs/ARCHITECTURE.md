# Hutbook: architecture decisions


## System shape

Every phone holds the whole trip and can open, read and edit it with no network. Servers only help phones find each other, publish guest pages and watch for missed check-ins.

Hutbook is a shared trip plan with maps, days and money as views of it. It builds on Ink & Switch’s [Embark](https://www.inkandswitch.com/embark), a trip-planning prototype that left collaboration out of scope. The [32 screen designs](https://claude.ai/artifact/2WDYrpj3aCyJDcN5sPzZzi) follow the decisions below.

*Diagram: Every phone holds the whole trip and syncs directly (System shape: three direct sync paths and one optional peer)*

Your phone · Map, days, money · Trip documents · Offline maps, forecasts · Your private key\
Friend’s phone · Map, days, money · Trip documents · Offline maps, forecasts · Their private key\
Both online: direct WebRTC link\
No internet: hotspot and QR code\
No link possible: share a trip file\
Always-on peer · Optional, hosted by anyone\
Helper services, never needed to open or edit a trip · Connection setup, fallback relay, map files, published pages, check-in alerts · Used only when a phone is online

The three middle paths need both phones present with the app open. The always-on peer covers friends who are never online together.

## Decisions

Four decisions are agreed, one needs a test, and the rest are recommendations waiting for a yes.

### Platform and sync

| # | Decision | Why | What it costs | Status |
| --- | --- | --- | --- | --- |
| 1 | Ship an installable PWA first, on iPhone and Android | One codebase reaches both phones | No screen-off GPS tracks and no dependable background sync | Agreed |
| 2 | Sync peer to peer | Trip data need not sit on a server | Both people must have the app open at once | Agreed |
| 3 | Keep the full trip on the device as Automerge documents | Editing works with no signal, and offline edits merge | The app must settle conflicts that a merge cannot | Proposed |
| 4 | Connect phones with WebRTC data channels | Browsers support direct, encrypted links | Needs a signaling server, plus a fallback relay on some networks | Proposed |
| 5 | With no internet, connect over a hotspot by scanning QR codes | No server is involved | Behaviour varies by browser and phone | Needs test |
| 6 | Always offer a trip file as a fallback | Works when no connection can be made | Manual, one exchange at a time | Proposed |
| 7 | Offer an optional always-on peer that anyone can host | Friends sync without being online together | Someone has to run it, and it can read the trip | Proposed |
| 8 | Put storage, location, transport and power behind interfaces | A native shell can replace them later | Slightly more work up front | Proposed |

### Identity, access and privacy

| # | Decision | Why | What it costs | Status |
| --- | --- | --- | --- | --- |
| 9 | No accounts or passwords. A private key on the phone identifies its owner | Works from first launch with no signal | Nobody, including us, can reset it | Proposed |
| 10 | Ask for a way back in at setup: a recovery file or a second phone | Replaces “forgot password” | Whoever holds the file can open the trips. Losing both loses any unshared trip | Proposed |
| 11 | Use invite links now and move to Keyhive later | Keyhive’s Automerge package is still [in alpha](https://automerge.org/docs/keyhive/ark-api-guide/) and has no key backup | A leaked link cannot be fully revoked, so no passports or card details in v1 | Proposed |
| 12 | Give “just look” people and wedding guests a published copy, not the trip document | Anyone who syncs the document can also change it, so read-only cannot be enforced there yet | Needs a small server, and the copy can be out of date | Proposed |
| 13 | Remove someone by moving the trip to a new document | Stops them receiving new changes | They keep what they already have, and everyone else must sync once to move over | Proposed |

### Maps and location

| # | Decision | Why | What it costs | Status |
| --- | --- | --- | --- | --- |
| 14 | Draw every map from real geography, with no illustrations | People must trust it in the wilderness | Real data to store, update and credit | Agreed |
| 15 | Use MapLibre with downloadable map areas built from OpenStreetMap and elevation data | The map can be stored offline and styled freely | We build, host and refresh the area files | Proposed |
| 16 | Show the source or age of every map, position, forecast and ticket time | Old information looks current otherwise | More text on small screens | Proposed |
| 17 | Use GPS only when tapped. Record a track only if switched on, while the app is open | Saves battery and keeps location private | No automatic trail of where someone went | Proposed |

### Safety

| # | Decision | Why | What it costs | Status |
| --- | --- | --- | --- | --- |
| 18 | Lead the emergency screen with the satellite beacon, not a phone call | Remote trails can have [no phone coverage at all](https://visitgreenland.com/?p=76851) | Advice differs by region and needs expert review | Proposed |
| 19 | Show a check-in as “not sent” until it has arrived | A false “sent” is dangerous | Needs a delivery receipt from the server | Proposed |
| 20 | Run the missed check-in alert on a server | The traveller’s phone may be off or out of range | One service that must be reliable, holding a route and a contact | Proposed |

### Trips

| # | Decision | Why | What it costs | Status |
| --- | --- | --- | --- | --- |
| 21 | Support solo, family, friends, wedding and road trips | Real trips mix these needs | A wider product to test | Agreed |
| 22 | Make trip types templates that switch on modules | One data model serves every trip | Modules must work in any combination | Proposed |
| 23 | Undo adds a new change and keeps the old one | Nobody’s work disappears | History grows, so old trips need compacting | Proposed |
| 24 | Never book, cancel or pay on someone’s behalf | Mistakes here cost real money | People finish those steps elsewhere | Proposed |

## What still needs a server

Opening, reading and editing a trip never needs a server. These five services add to that, and each can fail without blocking the plan.

| Service | What it does | What it can see | If it is down |
| --- | --- | --- | --- |
| Connection setup | Introduces two phones that are both online | That two phones connected, not the trip | Use a hotspot or a trip file |
| Fallback relay | Passes traffic when a network blocks direct links | Encrypted traffic only | Use a hotspot or a trip file |
| Map files | Serves downloadable map areas | Which areas are downloaded | Saved areas keep working |
| Published pages | Shows guests their page and collects replies | The published page and the replies | Guests keep their saved copy, and replies wait |
| Check-in alerts | Warns a trusted contact after a missed check-in | Route, last known position, contact | **No alert goes out**, so this one needs monitoring |

Weather and routes also pass through a small stateless proxy, which hides our API keys and stores nothing.

## Data and conflict rules

Documents split by who needs access, because a document is the unit of sharing.

| Data | Holds | Lives | Shared with |
| --- | --- | --- | --- |
| Plan document | Days, stops, notes, votes, packing, booking details | Automerge | Everyone planning the trip |
| Ledger document | Costs and settlements | Automerge | People splitting costs |
| Personal document | Trip list, private notes, settings | Automerge | Your own devices |
| Published page | Selected days and events, one page per guest or viewer | Server and guest’s phone | That guest or viewer |
| Attachments | Ticket PDFs and photos, linked from the plan | Files on the phone | Same people as the plan |
| Local cache | Map areas, forecasts, routes | Phone storage | Nobody |
| Private key | Your identity | Phone storage, plus your recovery file | Nobody |

A stop in the plan document:

```ts
type Item = {
  kind: "note" | "place" | "stay" | "transit"
  text: string                                 // always kept as the person wrote it
  place?: { name: string; lat: number; lon: number; source: string }
  slot: { day: string | null; order: string }  // replaced as one value
  time?: { local: string; tz: string; checkedAt?: string }
  votes: Record<PersonId, 1 | -1>
  claims: Record<PersonId, "booking" | "booked">
  pinned?: { source: string; fetchedAt: string; value: string }
  archived?: boolean
}
```

When offline edits collide:

- **Same stop moved twice:** day and position are stored as one value, so one move wins everywhere.
- **Deleted while edited:** items are archived, never removed, so the edit survives.
- **Expenses:** entries are only added. Corrections are reversing entries, and balances are calculated.
- **Same hotel booked twice:** no merge can prevent this. The app shows both bookings, what keeping each one costs, and leaves the choice to people.
- **Weather and routes:** results stay in the local cache unless someone pins one, with its source and time.

Every document carries a `schemaVersion`, and changes only add fields. *Agreed by the owner, 24 December 2026 (audit L9):* `schemaVersion` is not raised for a change that only adds fields. Raise it only for a change older copies can't read. The recovery file's format number follows the same rule.

## Safety and battery rules

The app is a planner and reference, not a rescue device. It tells people to carry a paper map and a satellite beacon.

- **Before leaving:** an offline check opens the map, plan, contacts and weather with the network off. Anything missing reads “Not ready”.
- **On the map:** trails, rivers and positions keep their true shape. A position shows its time and accuracy, and distance is measured along the trail.
- **Water:** rivers and lakes have their own line style and labels, so nobody mistakes them for contours.
- **Checking in:** the message waits on the phone until there is signal. The contact’s alert stays on until it arrives.
- **Last known position:** a contact only gets one from the trail if a satellite messenger sends it. The phone cannot.
- **In an emergency:** the page opens without unlocking and shows the position in large type. Emergency numbers are stored with the trip and show when they were checked.
- **Battery:** nothing runs while the app is closed. Sync runs when asked, or in one short burst when the network returns.

**Missed check-in:** the contact sees “No check-in received”, never “in danger”, with the route, the last known position and the local police number.

## Build order

1. **Sync test:** an iPhone and an Android phone share one list over all three paths. Each phone takes a turn hosting the hotspot, with no internet. If this is unreliable, the trip file becomes the offline method.
2. **Solo app:** install, identity and recovery, plan, days, saved tickets, export.
3. **Real maps:** downloadable areas, “Where am I”, the offline check and the emergency page.
4. **Small groups:** invites, votes, double bookings, money, change history, optional always-on peer.
5. **Check-ins:** delivery receipts and missed check-in alerts, once they can be monitored.
6. **Trip templates:** family and roadtrip, then weddings with published pages.
7. **Native shell:** screen-off tracks and background sync.

From step 1, automated tests make random offline edits on three simulated phones. All three must end up identical, with no stop lost or duplicated.

## Open questions

- [ ] Does hotspot and QR pairing work between iPhone and Android, with each phone as host?
- [ ] Who runs and pays for the five services, and who watches the check-in alerts at night?
- [ ] Which elevation data can we use offline, and under what licence? *Chosen: Terrain Tiles on AWS (D25). Still to check: the attribution its sources ask for.*
- [ ] How large can a map area be before either phone’s storage limit is a problem?
- [ ] Can the app lock encrypt trips on the phone, or does it only hide the screen?
- [ ] Which mountain rescue organisation will review the emergency advice?
- [ ] Does a published guest page need a password, or is an unguessable link enough?
- [ ] Is Hutbook free to register as a trademark in Germany and the EU, and which domain do we use?
