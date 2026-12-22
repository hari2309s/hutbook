# Phone test: can an iPhone and an Android phone sync with no internet?

This checklist answers one question: can the two phones share a list directly, side by side, with no internet? A clear "no" is as useful as a "yes".

You don't need any technical knowledge. Follow the steps in order and fill in the table at the end.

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
