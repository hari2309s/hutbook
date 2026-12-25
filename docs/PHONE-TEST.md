# Phone test: can an iPhone and an Android phone sync with no internet?

This checklist answers one question: can the two phones share a list directly, side by side, with no internet? A clear "no" is as useful as a "yes".

You don't need any technical knowledge. Follow the steps in order and fill in the table at the end.

A second checklist, for the fixes made after the December 2026 audit, is at the end: [After the audit fixes (December 2026)](#after-the-audit-fixes-december-2026).

**Time:** about an hour.

## What you need

- One iPhone and one Android phone, both charged above 50%.
- The app's address: **https://hutbook.vercel.app**
- Somewhere to write results: this page printed, or a note on a laptop.
- For test C only: a Wi-Fi network both phones can join, such as your home Wi-Fi.

## Part 1: set up each phone (once)

Do this on each phone, with internet on.

1. Open the app's address.
   - On the iPhone, use **Safari**.
   - On the Android phone, use **Chrome**.
2. Add the app to the home screen:
   - **iPhone:** tap the Share button (a square with an arrow), then **Add to Home Screen**, then **Add**.
   - **Android:** tap the three-dot menu, then **Install app** or **Add to Home screen**.
3. Close the browser. From now on, **always open the app from its home screen icon**, never from the browser.
4. Open the app from the home screen. Tap **Settings** in the menu at the bottom. Type a name in **Your name** and tap **Save name**. Use "iPhone" and "Android" to keep it simple.
5. Still in **Settings**, check that **Opens without internet** says **Yes** and **On the home screen** says **Yes**.
   - If either says "Not yet", close the app, open it again from the home screen, and check again.
6. Write down for each phone:
   - **Phone model**, for example "iPhone 15" or "Pixel 8".
   - **System version:**
     - iPhone: Settings → General → About → **iOS Version**.
     - Android: Settings → About phone → **Android version**.

### Airplane check

7. Turn on **airplane mode** on both phones.
8. Open the app from the home screen. The list should appear. If it doesn't, write "didn't open offline" in the notes and stop here: the rest can't work.
9. Turn airplane mode off again.

## Part 2: three connection tests

Each test is tried **5 times**. In every test, **mobile data is off on both phones**:

- **iPhone:** Settings → Mobile Data → turn off **Mobile Data**.
- **Android:** Settings → Network → Mobile network → turn off **Mobile data**.

### How to do one try

Do the same steps for every try. "The host" is the phone sharing the hotspot. In test C, the iPhone starts.

1. Open the app from the home screen on both phones.
2. On the host, tap **Sync** in the bottom menu, then **Start**. **Start a stopwatch** at the same moment.
3. On the other phone, tap **Sync**, then **Join**, and point its camera at the host's code. If it asks to use the camera, tap **Allow**.
4. The other phone now shows its own code. On the host, tap **Scan their code** and point it at that code.
5. **Stop the stopwatch** when both phones say **Connected**.
   - If they don't say Connected within **60 seconds**, the try failed. Write down what each phone says, then go to step 8.
6. On each phone, tap the green **+** in the bottom menu and add one item. Name it after the test, the try and the phone, for example **"A1 iPhone"** and **"A1 Android"**.
   - Both items should appear on **both** phones within a few seconds.
   - If one is missing after 30 seconds, write "edit missing" in the notes.
7. On each phone, open **Settings → Sync test**. Check that it says **same list**, then tap **Copy report** and paste it somewhere: a note to yourself, or a message you send later.
8. Close the app fully on both phones (swipe it away), then start the next try.

### Test A: the iPhone shares its hotspot

1. On the iPhone, go to Settings → **Personal Hotspot** and turn on **Allow Others to Join**. Note the Wi-Fi password.
   - **If Personal Hotspot is greyed out, or turns itself off when Mobile Data is off, write that down. That is a result.** Then turn Mobile Data back on **on the iPhone only**, write "iPhone data on" in the notes for every Test A try, and carry on. The app doesn't use the internet either way.
2. On the Android phone, turn Wi-Fi on and join the iPhone's hotspot.
3. Do **5 tries** (A1 to A5), with the **iPhone as host**.

### Test B: the Android phone shares its hotspot

1. On the iPhone, forget the hotspot from Test A, or just turn Wi-Fi off and on again.
2. On the Android phone, go to Settings → Network → **Hotspot** and turn it on. Note the password.
3. On the iPhone, join the Android phone's hotspot in Settings → Wi-Fi.
4. Do **5 tries** (B1 to B5), with the **Android phone as host**.

### Test C: both phones on the same Wi-Fi

1. Turn off both hotspots.
2. Join the same Wi-Fi network on both phones. Mobile data stays off.
3. Do **5 tries** (C1 to C5), with the **iPhone starting**.

## Part 3: extra checks

These don't count towards the result, but they tell us how to design the Sync screen.

1. **Camera switch.** Pick the test that went worst. Do 2 more tries with **Camera on while finding addresses** switched on on both phones (at the bottom of the **Sync** screen), before tapping Start or Join. Copy the reports.
2. **Going to the background.**
   - Connect once.
   - On the iPhone, go to the home screen for 30 seconds, then open the app again. Write down what it says.
   - Can you connect again by tapping **Start over**, then **Start**?
   - Do the same on the Android phone.
3. **Closing straight after an edit.** Add an item, then **immediately** swipe the app away. Open it again. Is the item there?
4. **Trip file.**
   - On one phone, tap **Trip file** in the bottom menu, then **Save or share trip file** and send it to the other phone any way you can. With no internet, AirDrop or Quick Share may work if your phones support each other. If nothing works offline, use internet for this part: we're testing the file, not the network.
   - On the other phone, tap **Trip file**, then **Open a trip file**, and pick it. Write down what it says.
   - Open the same file again. It should say **Nothing new**.

## Results

Fill in one row per try. "Seconds" is the stopwatch time. "Edits lost" means an item from step 6 that never appeared on the other phone.

**Phones:**

| | Model | System version | Browser |
| --- | --- | --- | --- |
| iPhone | | | Safari (home screen app) |
| Android | | | Chrome (home screen app) |

**Tries:**

| Try | Host | Worked? | Seconds | Edits lost? | Notes |
| --- | --- | --- | --- | --- | --- |
| A1 | iPhone | | | | |
| A2 | iPhone | | | | |
| A3 | iPhone | | | | |
| A4 | iPhone | | | | |
| A5 | iPhone | | | | |
| B1 | Android | | | | |
| B2 | Android | | | | |
| B3 | Android | | | | |
| B4 | Android | | | | |
| B5 | Android | | | | |
| C1 | Wi-Fi | | | | |
| C2 | Wi-Fi | | | | |
| C3 | Wi-Fi | | | | |
| C4 | Wi-Fi | | | | |
| C5 | Wi-Fi | | | | |

**Extra checks:**

| Check | What happened |
| --- | --- |
| Personal Hotspot with Mobile Data off (iPhone) | |
| Camera switch on | |
| Background, iPhone | |
| Background, Android | |
| Closing straight after an edit | |
| Trip file, first open | |
| Trip file, second open | |

## Map downloads (D37)

Not part of the sync test: a separate checklist for map downloads that carry on across screens. Run it on an iPhone Safari tab, the iPhone home screen app, an Android Chrome tab, the Android home screen app, and desktop Chrome, Safari and Firefox. Note which, and what happened, beside each line.

- [ ] Start a map of about 100 MB, then use 3 other screens and another trip. The progress line stays true. The "ready" notice appears once, VoiceOver or TalkBack reads it once, and focus doesn't move.
- [ ] Lock the phone for 10 seconds, then for 3 minutes, then unlock. It says it paused, carries on, and never showed "Saving" while locked.
- [ ] Switch to another app for 1 minute and come back: the same.
- [ ] Airplane mode on and off part-way: it waits, then carries on by itself.
- [ ] Wi-Fi with no internet (a phone hotspot with no data): it says "stopped", needs a tap, and doesn't try again and again.
- [ ] Android: Wi-Fi to mobile data with more than 100 MB left: it holds and asks. (Only once the mobile-data hold is switched on: see D37.)
- [ ] A nearly full phone: the "full" notice, nothing broken, and removing a map frees space.
- [ ] A new version deployed part-way, then Reload: it carries on from where it was.
- [ ] Two desktop windows: one downloads, the other says so; close the first and the other takes over.
- [ ] App lock on: no trip names in any notice on the lock screen.
- [ ] Stretch mode: nothing carries on by itself.
- [ ] Chrome, two windows: the waiting window's lock request doesn't stop Chrome from discarding it while it's in the background.

## A day's lines and the weather (D42)

Also separate from the sync test. These need a real phone, or the deployed app: on a computer, `pnpm dev` can't fetch the weather. Run them on the iPhone app, the Android app and a tablet lying down, and note which beside each line.

**The line and the keyboard**

- [ ] Open a day and tap **Add a line**. *Should:* the keyboard opens, and a bar with **\\** and **Done** sits right on top of it, not behind it and not floating above it. The bottom menu is hidden while you type.
- [ ] Scroll the day while the line is open, then turn the phone sideways and back. *Should:* the bar stays on the keyboard.
- [ ] Tap **\\** on the bar. *Should:* a backslash is typed and the four commands appear. Type `\pl`: only `\place` is left.
- [ ] Type `\xyz`. *Should:* "No command called that. It stays as a plain note."
- [ ] Clear the time, write "Swim", tap **Stay**, then **Done**. *Should:* it's added at the end of the day as a stay, with no time.
- [ ] **Tablet, lying down.** *Should:* no bar on the keyboard; a **Done** button sits under the line instead.
- [ ] **VoiceOver and TalkBack.** Move through the commands with the arrow keys on a keyboard, or by swiping. *Should:* each is read with what it does.

**Places**

- [ ] With internet, type `\place` and the name of a café in the trip's area. *Should:* results within a second or two, each saying **Offline map**, **Offline** or **Online**. Pick one: Place found shows your free time around it and two times.
- [ ] Tap **Back to the results**. *Should:* the same search comes back.
- [ ] Save the trip's map (it now goes down to zoom 15), then turn on airplane mode and search for a café or station on it. *Should:* found, marked **Offline map**, with "No internet: places on this phone only."
- [ ] Tap **Keep it as an idea instead**. *Should:* it's on Ideas with your vote, and not on the day.

**Weather**

- [ ] On a day in the next few days with two or three places, type `\weather`. *Should:* each stop's forecast at its planned time, "Source: MET Norway, checked today at …" with the real time.
- [ ] A day in Norway, Sweden, Finland or Denmark. *Should:* the chance of rain, in %. A day elsewhere, for example Italy: the rain in mm, headed "Rain in that hour" or "Rain in the next 6 hours". Note which you saw where.
- [ ] Tap **Show it in the day**. *Should:* a line under each stop, and the stop most likely to get wet highlighted.
- [ ] Turn on airplane mode and open `\weather` again. *Should:* "No signal, still useful", with the age of the saved forecast. Switch on **Check again once I'm online**, turn airplane mode off, and open the day. *Should:* it checks once by itself.
- [ ] Move a stop to another time, then open the weather. *Should:* that stop shows no weather until it's checked again.
- [ ] A day more than nine days ahead. *Should:* "Too early to know", the date it fills in from, and the usual weather from NASA POWER, called rough figures for the area.
- [ ] **Only with a saved map, where a museum and an outdoor stop are on a rainy day.** *Should:* it offers to swap them and says why ("listed as a museum"). Tap **Swap them**: their times swap.
- [ ] Look at the phone's battery use for Hutbook after an hour with a day open. *Should:* no more than before. Nothing checks the weather on a timer.

## How to judge it

Count the tries in **Test A** and **Test B** separately.

**Reliable** means both of these are true:

- In **each** of Test A and Test B, **at least 4 of 5 tries** say Connected within **30 seconds**.
- **No edits were lost** in any try.

If that's true, the hotspot and QR code become the main way to sync without internet.

If not, the **trip file becomes the offline method**, and we redesign the Sync screen around it.

Test C doesn't count towards "reliable". It tells us whether failures come from the hotspots or from the phones.

## What to send back

- The filled-in tables.
- The copied reports. They contain no network addresses, only the kinds of address each phone found.

## After the audit fixes (December 2026)

The fixes in pull requests #102 to #114 were checked on a computer, but not on real phones. This list collects everything they said needs a real phone. Tick each box as you go, and write down anything that looks wrong.

**Before you start:**

- Tap the **"A new version of the app is ready"** banner on every device, or close every Hutbook tab and the home screen app once. Until you do, the device runs the old version.
- Some checks only make sense with a trip that has a few days, stops and costs. Plan a test trip first, or use one you don't mind changing.
- Parts 1 to 3 above were written before the menu changed. The **+** at the bottom is now dark, not green. The shared list from Part 2 is in **Settings → Sync test list**. The trip file is on the **Sync** screen, not in the bottom menu.
- Your own two phones don't share their trip lists yet ("My other phone" isn't built). That is expected. To get a trip from one to the other, link them and **give** it (see Sharing and pairing).
- Items marked **after `fix-…` is merged** are for work that isn't in the app yet. Skip them until it is.

**Devices, as written below:**

| Short name | What it means |
| --- | --- |
| iPhone tab | Safari on the iPhone, not installed |
| iPhone app | The app opened from the iPhone's home screen |
| Android tab | Chrome on the Android phone, not installed |
| Android app | The app opened from the Android phone's home screen |
| Tablet | An iPad (or Android tablet), lying down and standing up |
| Computer | A desktop browser with a mouse |
| Both apps | iPhone app and Android app |
| All phones | iPhone tab, iPhone app, Android tab and Android app |

### Do these first

These ten could lose someone's trip, say something that isn't true, or stop the app working without internet. If any of them fails, stop and send it back before doing the rest.

1. [ ] **Both apps. Opens with no internet after the update.** Turn on airplane mode. Open the app. Open a trip, a day, **What changed**, **The finished trip**, **Settings**, **Sync** and **Offline maps**. *Should:* every screen opens. None stays blank or says it can't load. (#111)
2. [ ] **iPhone tab (private), Android tab (Incognito). A save that fails says so.** In a private tab, plan a trip and add a stop. *Should:* the line on Your trips says **"Saving…"** then either **"Saved"** or **"Not saved: …"**. It never says "Saved" when it wasn't. If it says "Not saved", it stays until the app is reopened. Write down which it said. (#110)
3. [ ] **Both apps. Leaving straight after an edit.** Change a stop, then go to the home screen at once. Come back after 30 seconds. Then change another stop and swipe the app away at once. Open it again. *Should:* both changes are there. (#110)
4. [ ] **Both apps, linked side by side. Giving a trip shares only that trip.** Link the two phones on the **Sync** screen. *Should:* no trips cross just from linking. Tap **Give** next to one trip under **"Give a trip to …"**. *Should:* that trip arrives on the other phone, and nothing else does. Each phone's other trips stay as they were. (#107)
5. [ ] **Both apps. Someone taken off a trip stays out.** Give a trip to the other phone. On the first phone, take that person off the trip. Link again. *Should:* their changes don't arrive, and the trip doesn't update for them. (#107)
6. [ ] **Both apps. Two phones correct the same cost while apart.** Give a trip with a cost to the other phone. Unlink. On each phone, open the cost and **Correct a cost** with a different amount. Link again. *Should:* only one correction counts, and the totals add up. (#110, #114)
7. [ ] **Both apps. Two phones change the same stop while apart.** On one phone change a stop's time; on the other change its note. Link again. *Should:* both changes are kept. Neither wipes out the other. (#110)
8. [ ] **Both apps. A big map download that gets interrupted.** On Wi-Fi, start **Save the map for this trip** on a trip with long days. Halfway, lock the phone, then swipe the app away. Open it again and tap **Carry on with the map**. *Should:* it carries on and finishes. It says **"Ready to go offline"**, with where the map is from and when it was made, only once every part is saved and checked. Then turn on airplane mode and look at the map. (#108)
9. [ ] **Both apps. GPS recording keeps the track.** In **Settings**, turn off **"Location only when I tap"**. Walk for 10 minutes with the app open. Go to the home screen for a minute, come back, then swipe the app away. Open it again. *Should:* the track is there up to when you left. Known limit: if the phone shuts the app down by itself, up to the last 19 points can be lost. Turn the switch back on afterwards. (#111)
10. [ ] **Both apps. The recovery file.** In **Settings → Way back in**, save a recovery file. *Should:* it says **"Recovery file passed on. Check it arrived where you meant it to go."**, not "saved". If some trips aren't on this phone, it says how many it left out. Check the file really arrived (in Files, Downloads or the message you sent). (#107, #110)

### Opening and speed

- [ ] **Both apps.** Close the app fully, then open it from the home screen with internet on. *Should:* the opening screen shows at once and Your trips appears within a few seconds, with nothing blank or jumping. Write down the seconds. (#111)
- [ ] **Both apps.** Open a home screen icon or bookmark made before December, with a **#** in its address (for example one ending in `#settings`). *Should:* it opens the right screen, and the **#** disappears from the address. (#104)
- [ ] **All phones, Computer.** Go to `hutbook.vercel.app/welcome`. *Should:* the landing page, not the app. (#104)
- [ ] **All phones, Computer.** Move between screens with the menu, open a trip, then use Back and Forward. *Should:* no flash of a reloading page, and Back and Forward land where you expect. (#104)
- [ ] **Computer.** Open a day of a trip, then reload the page. *Should:* the same day comes back. (#104)
- [ ] **Computer.** Type a broken address, such as `/trip/nonsense`. *Should:* Your trips opens, not a blank page. (#107)
- [ ] **Both apps.** Archive a trip, close the app and open it again. Then open the archived trip. *Should:* the app opens as fast as before, and the archived trip still opens when you ask for it. (#107)
- [ ] **Both apps.** On a trip with lots of changes (about 1,000, for example after a long sync test), open **What changed** and tap **Show older changes** a few times. *Should:* it feels quick. The button no longer shows a count; that's on purpose. (#111)

### Saving and storage full

- [ ] **Both apps, if you can.** Fill the phone until it's nearly full (for example with videos), then add a stop. *Should:* either "Saved", or "Not saved: …" that stays on screen. Never "Saved" for something that wasn't. Delete the videos afterwards. (#110)
- [ ] **All phones.** Watch the saved line on **Your trips** and on a **day** while you add a stop. *Should:* it goes from **"Saving…"** to **"Saved"**. (#110)
- [ ] **Tablet.** Same, on the side menu's line ("Saved on this tablet …"). (#102, #110)
- [ ] **Both apps.** Change a trip's details and save. Archive a trip. *Should:* the form closes, and the archived trip's screen goes away, only after the save has worked. (#110)
- [ ] **Both apps.** Take someone off a trip. Then add a cost. *Should:* they aren't offered in "who shares it". Correcting an older cost they were on still shows them. (#110)
- [ ] **Both apps, linked.** Give a trip to the other phone. Unlink. On both phones tap **Mark as paid up**. Link again. *Known:* two payments are recorded, and both show under Paid back. *Should:* you can take one back, and then the balance is right. (#114)
- [ ] **Both apps.** On a finished trip, tap **Plan it again**. *Should:* the new trip appears already filled in. (#110)

### Sharing and pairing

- [ ] **Both apps, linked.** Give a trip, then close both apps. Later (an hour or the next day), link again and change the trip on both phones. *Should:* the changes cross both ways. (#107)
- [ ] **Both apps, linked.** Give a big trip (many stops and some photo tickets). *Should:* it arrives whole. Compare the number of stops and tickets on both phones. (#107)
- [ ] **Both apps.** Start linking, then turn off Wi-Fi on one phone before it connects. *Should:* the attempt shows as failed, not stuck on "connecting". You can start over. (#110)
- [ ] **iPhone tab (private) receiving, Android app sending.** Give a trip to a phone in a private tab. *Should:* if storing it fails, the screen says so and doesn't say "What arrived is kept". (#110)
- [ ] **Any phone.** On the **Sync** screen, open the trip file screen and open a file that isn't a Hutbook trip file (for example a photo). *Should:* "This trip file has something in it the app can't read. Nothing was changed." (#109)
- [ ] **Any phone.** Open a trip file of a trip this phone already has, but which came from somewhere else with no shared history (for example two separate copies). *Should:* "Nothing was changed." (#107)
- [ ] **Both apps, only with a test build that can send a broken trip.** Link and send a broken trip. *Should:* the trip screen says "This trip has something in it the app can't read." instead of crashing. On Your trips it is left out, with no notice. (#114)
- [ ] **Both apps, after `fix-boundaries` is merged.** Repeat one try from Part 2. Archive a trip from Your trips and from the trip screen. *Should:* linking works as before, archiving works, and your settings (name, colours, "Location only when I tap") are as you left them.

### Trip pages and printing

- [ ] **iPhone tab, iPhone app.** On a trip, tap **Save as a page to read or print**. *Should:* the share sheet opens (or the page downloads). Save it to Files, open it from Files, and print it from there. Write down how many steps it took: the owner still has to decide whether that's acceptable (D12). (#109)
- [ ] **Android tab, Android app.** Same, then open it from Downloads and print. (#109)
- [ ] **iPhone app, Android app.** On a finished trip, tap **Make a book to print**. *Should:* it says "Book passed on. Check that it arrived." or "Saving … It opens in any browser, ready to print." Open it and print it. (#109)
- [ ] **Any phone.** Rename a test trip to `Tom & Jerry's <big> "trip"`. Save the page, the book, a guest page and a late page (from **Check in**). *Should:* the name shows exactly as typed in all of them, and each page opens with nothing broken. (#109)
- [ ] **Any phone.** Open a GPX file with gaps in it (for example from a watch that lost signal). *Should:* the line has breaks where the gaps are. No line jumps to a point off the coast of Africa, and the distance doesn't count the gap. (#109)

### Maps and offline

- [ ] **Both apps.** Save the map of a large trip (about 5,000 squares) from start to end on Wi-Fi. *Should:* progress moves, then the map is checked. If parts are damaged, it says **"N parts are damaged"** with **Fetch those N again**. After fetching, it says **"No part is damaged"**. It never shows a tick while parts are damaged or not checked yet. (#108)
- [ ] **Both apps.** While a map is saving, tap to save it again. *Should:* no second download starts. (#108)
- [ ] **Both apps.** A trip map saved before this update: open it and tap **Carry on with the map** if offered. *Should:* it still works, and Settings counts it in the total only once it's ready. (#108)
- [ ] **Both apps.** In **Offline maps**, start downloading an area. Halfway, turn on airplane mode. Turn it off and tap **Carry on**. *Should:* it finishes, and the area shows as done only at the very end. (#108)
- [ ] **Both apps.** Go back and forth between a trip and its days about 20 times. *Should:* the maps keep drawing. No grey or blank map box. (#108)
- [ ] **Both apps.** On **Here**, tap **Find me** a few times while walking. *Should:* the dot moves, and the map doesn't flash or redraw from scratch. (#108)
- [ ] **Both apps.** On a trip with a hut away from the day's route, save the map, then turn on airplane mode. *Should:* the hut has a map under it. (#108)
- [ ] **Both apps, after `fix-maps-2` is merged. Important.** This change moves the world map into four files. Turn on airplane mode and open every screen with a map. *Should:* land, water and borders draw everywhere.
- [ ] **Both apps, after `fix-maps-2` is merged.** Go from a trip to a day and back. *Should:* the trip's map is there at once, not drawn again. While a map is still saving, its squares fill in as they arrive.
- [ ] **Both apps, after `fix-maps-2` is merged.** Stand (or pretend with a place) beside a saved strip map but away from the strip. *Should:* past the dashed line you see the world map, not blank ground, and the app doesn't say the map covers you there.

### GPS recording

- [ ] **Both apps.** With **"Location only when I tap"** off, stand still for 5 minutes. *Should:* the track doesn't grow a blob of points where you stood. (#111)
- [ ] **Both apps.** Turn **"Location only when I tap"** back on. *Should:* recording stops, and the phone's location symbol goes away until you tap to find your position. (#111)
- [ ] **A test phone only, with no real trips.** While recording, tap **Delete everything** in Settings. Open the app again. *Should:* no track is left. This deletes every trip on the phone, so never do it on a phone you use. (#111)

### QR scanning

- [ ] **Android tab, Android app.** On **Sync**, tap **Join** and scan the other phone's code. *Should:* it reads within a second or two, and the phone doesn't get warm. (#111)
- [ ] **iPhone tab, iPhone app.** Same. (#111)
- [ ] **iPhone tab, iPhone app.** Open the box to paste a code by hand. *Should:* it opens fully at once, and a damaged code gives a clear message. (This one sometimes stalls in the automatic tests on Safari.) (#108, #111)
- [ ] **Both apps.** Add a ticket from a photo. *Should:* the camera or photo picker opens and the ticket is kept. (#109)

### Screen readers and keyboard

- [ ] **iPhone app with VoiceOver, Android app with TalkBack.** Move between screens. *Should:* each new screen's headline is read first. If you're typing in a field, the focus never jumps away from it. (#112)
- [ ] **Same.** Tap a copy button, add a stop, and link two phones. *Should:* "Copied", the saved line ("Saving…", "Saved") and the sync status are read aloud. (#112)
- [ ] **iPhone tab with VoiceOver, and Computer with the keyboard.** Type in a place search. *Should:* suggestions appear; the arrow keys move through them, Enter picks one, and Escape closes them. (#112)
- [ ] **Same.** On **Way back in** and on **How much map**, move through the choices. *Should:* each is read as a choice, with which one is picked. (#112)
- [ ] **VoiceOver and TalkBack.** Submit **Sign in**, **Add a cost**, **Wedding replies** (the paste box), **Check in** and **Your name** with a field left wrong. *Should:* the error is read with its field, and focus goes to the first wrong field. Note whether the keyboard pops up when it does. (#112, #114)
- [ ] **VoiceOver and TalkBack.** Swipe through a trip's overview map. *Should:* it's read as one named picture, with no stops inside it. A saved map on **Here** can still be reached. (#112)
- [ ] **VoiceOver and TalkBack.** Go to **Here** with no position yet. *Should:* **Find me** is read as unavailable when it can't be used, not skipped. (#112)
- [ ] **Computer.** Watch the browser tab's title as you move around. *Should:* it follows the headline, for example "Berlin to Trieste · Hutbook". (#112)
- [ ] **Computer.** Open a trip with a long name. *Should:* the name glides slowly, and you can replay it from the keyboard. (#112)
- [ ] **Any phone.** Plan a trip and try to pick a date that can't be picked. *Should:* a line says why, and those dates have a dashed edge. (#112)
- [ ] **iPhone SE, or Computer with the window 320 px wide.** *Should:* the bottom menu fits, every item is easy to tap, and map labels are readable. (#112)
- [ ] **Any phone.** Tap **Undo**, **Settle**, **Ticket** and **Hut**. *Should:* each is easy to hit with a thumb. (#112)

### Tablets

- [ ] **Tablet, lying down.** *Should:* a menu on the left with Trips, Here, Sync, Settings, Add, and "Saved on this tablet. Last backup …". The highlight slides when you change place. (#102)
- [ ] **Tablet, lying down.** Open Your trips, a trip, a day and Here. *Should:* a column on the left and the map pinned on the right. The map stays still while the screen slides in. Your trips shows the next trip on a card over the map, with **Open**. (#102, #105)
- [ ] **Tablet, standing up.** *Should:* the bottom menu is back, and the page uses the width. (#102)
- [ ] **Tablet.** Rotate while a trip, a day, the drive, a hut, the climb, **Offline maps** or **Settings** is open. *Should:* nothing goes blank or stays stuck in the old layout. (#102, #105, #112)
- [ ] **Tablet, lying down.** Open Settings, Sync, Money, People and Packing. *Should:* two columns (three for Packing), with no block cut across two columns. A short screen like "No costs yet" stays one column. (#103)
- [ ] **Tablet, lying down.** Open the finished trip and the emergency screen. *Should:* the finished trip is an open book with no menu. The emergency screen has its steps on the left and the position and call on the right, with no menu. (#105)
- [ ] **Tablet.** Read the words on a few screens. *Should:* they say "tablet", not "phone". The install steps and the sync test still say "phone", and the emergency screen still says "This phone has internet…": both are known and wait for the owner. (#105)
- [ ] **Computer.** *Should:* the words say "computer". (#105)
- [ ] **Tablet, lying down.** Open a trip's map. *Should:* places are joined by straight lines, as on the phone. (#105)
- [ ] **Tablet, after `fix-cleanup` is merged.** Open the two-column screens again. *Should:* they look the same as before. Each hut book page and each wedding guest has an **Archive** button, and archived ones wait under **Archived pages** or **Archived guests** with **Bring back**.

### Security headers on the preview

Do these on a computer, on the deployed app, with the browser's console open. Below, "the preview" means the production address or a preview made by hand (`docs/HOSTING.md`): other branches no longer build one by themselves.

- [ ] **Computer.** Use the app for a few minutes: open trips, maps, Sync and Settings. *Should:* no "Content Security Policy" errors in the console. (#109)
- [ ] **Computer.** *Should:* Your trips appears (so the app's engine loaded), and maps draw. (#109)
- [ ] **Computer.** Sign in with Google from the account screen. *Should:* it works and comes back to the account screen. After `fix-routes` is merged, the address after signing in is `/account`, with no `#`. (#104, #109)
- [ ] **Computer.** Open `/welcome`. *Should:* it animates, and in dark mode there's no flash of light before it draws. (#109)
- [ ] **Computer.** Run `curl -I` on the preview's address. *Should:* it lists `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and a `Permissions-Policy` that allows only geolocation and camera. (#109)
- [ ] **Computer.** *Should:* the preview doesn't show the emergency draft. Reviewing that needs a local build. (#109)
- [ ] **Both apps on the preview.** Tap **Find me** and start a scan. *Should:* the phone still asks for location and camera. (#109)

### Results for "Do these first"

| Check | Device | Worked? | What happened |
| --- | --- | --- | --- |
| 1. Opens with no internet | | | |
| 2. A save that fails says so | | | |
| 3. Leaving straight after an edit | | | |
| 4. Giving a trip shares only that trip | | | |
| 5. Someone taken off stays out | | | |
| 6. Two corrections of one cost | | | |
| 7. Two changes to one stop | | | |
| 8. Interrupted map download | | | |
| 9. GPS recording keeps the track | | | |
| 10. Recovery file | | | |
