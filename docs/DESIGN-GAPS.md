# Where the app still differs from the designs

Found on 23 December 2026 by comparing each built screen side by side with its design at iPhone size, and checked again against the new designs in the icon's colours (D20). These are for later. Tick one off by removing it, or by linking the PR that closed it.

| Design | What the design shows | What the app does now |
| --- | --- | --- |
| 02 Trip | Day summary with distance and travel ("About 250 km by train, one night") | Built as the day's title and how many things are planned. Distances wait for real routes (rule 3) |
| 02 Trip | A solid route, the picked day's part drawn thicker | Straight dotted lines between stops, labelled "Straight lines, not the route". No real routes yet (rule 3) |
| 02 Trip | People link opens Invite (09) | Opens Invite (09) |
| 03 Day | The plan on an hour scale (09:00, 12:00…) | Times beside each item. The map of the day's places is at the top (Natural Earth, straight lines labelled "Straight lines, not the route") |
| 17 Welcome | "I have an invite" | Opens a trip file (an invite is a trip file, D30), then carries on with your name and recovery |
| 08 Plan a trip | One "When" field ("Fri 15 to Sun 17 October") | Two date pickers, First day and Last day |
| 08 Plan a trip | Each kind names the tools it adds | The same words, but some of those tools aren't built yet: trusted contact, charging stops, guest page and replies |
| 26 Saving a map | Its own screen, with network, space left, map date and "opened once offline to prove it works" | Progress inside the trip's map box, with network, space left, and "OpenStreetMap, read on <date>" (the same facts as Offline maps). No "opened once offline" check: a web app can't turn the network off (D15) |
| 27 Ticket | "Open the original PDF" link | Not checked for PDFs yet |
| 07 Here | Position age ("Position is 2 minutes old"), forecast age, "Tell Clara you're OK" | Position time and accuracy, and its age once it is 10 minutes old. The forecast for today's next stop as this phone saved it, for the place it is for, with its age and source (D57). "Tell someone you're OK" |
| 38 to 43, dark | Where am I, the climb, the hut and the hut book in true black | The usual warm dark theme, as every other screen (D43). True black is only for stretch mode |
| 57 \ commands | One line with a time and words; plain words stay a note | The same, with Note, Stay and Travel under plain words, because this line is now the only way to add a stay or travel. Place turns it into `\place` |
| 59 Place found | Opening hours | Not shown: no source gives them yet |
| 60, 61 Weather | Chance of rain at every stop | Only where MET Norway gives one, in the Nordic area. Elsewhere the rain MET expects, in mm, with the bar full at 4 mm an hour |
| 62 No signal | "Saved with the trip" | "Saved on this phone". Forecasts never go into a trip, so other people don't have them |
| 63 Too early | "Updates by itself" | Fills in when the day is opened, or when the phone comes back online, and only if the forecast is more than 3 hours old. There are no timers (rule 6) |
| 11 Money, 28 Add a cost | Euros only | One currency for each trip, euros unless picked on Money before the first cost. No exchange rates (D54) |
| 11 Money | "Mark Jonas as paid up" | Asks first, then adds a "Paid back" line for each payment. It can be taken back, which adds another line |
| 37 Ideas | A line saying when the ideas are for ("Two free half days, Thu 9 and Fri 10 September") | How many ideas are not on a day yet. A day's free time is now worked out from its times (D42), but Ideas doesn't show it yet |
| 37 Ideas | "7 km away" | "7.7 km from Trieste in a straight line", only when the idea and the trip's Where both have a position. No road distances (rule 3) |
| 10 Two bookings | Price, what's included and cancel terms on each booking; "Ask Clara and Jonas"; the lost cost going into Money | Name, place, who booked and when. Bookings don't have prices or terms yet, and the app can't send messages, so the main button only keeps one. The other is archived |
| 29 What changed | Every change named by person | Changes made before this version have no name and show as "Someone". The trip's first change is named after the person who started it, if they had a name |
| 29 What changed | Undo on every row | Undo shows only when it can be done safely: not if the same thing was changed again since, not for corrections in Money, and not for "Started the trip" or people joining |
| 40 The finished trip | "960 km by train, written by all three of you" | Only who wrote it. The app doesn't know how far you travelled or how (rule 3) |
| 40 The finished trip | "Everyone keeps a full copy on their own phone." | "Each phone it's shared with keeps its own copy." A phone that hasn't synced lately has an older copy, so "full" would overstate it |
| 40 The finished trip | Each day's line | Everyone can write their own line for a day. The row shows the newest, and tapping it shows the rest. The printed book has all of them |
| 13 Drive | A road route drawn on the map; "About 300 km by road"; "Main roads only" | Dashed straight lines between the day's stops, labelled "Straight lines, not the route", and "About 240 km in straight lines. Roads are longer." There's no road data, so no route or road distance (rule 3) |
| 13 Drive | Map with roads | The world map (Natural Earth), which has no roads. A saved trip map isn't shown here yet |
| 13 Drive | "charging stop" in lower case | Stops show as people named them ("Charging stop") |
| 36 Battery plan | "Location only when I tap" as a switch, "Each look uses about 1%" | A fixed line: always only when you tap (D17). The 1% isn't measured, so it isn't shown |
| 36 Battery plan | "Uses half as much" for stretch mode | A figure measured on this phone ("2% an hour, against 4% without"), shown once there are readings with it on and off |
| 36 Battery plan | "Save the plan" | "Note this level" on phones that don't report their battery. Elsewhere there's nothing to save: the phone's own reading is used |
| 36 Battery plan | An estimate straight away | "No estimate yet" until there are a few hours of readings (D23) |
| 33 Hut | "7.5 km ahead. About 3 hours along the trail, 60 m of climbing" | "8.1 km away. In a straight line, not along the trail", from the last position found, with its time and accuracy. No trail, time or climbing yet (rule 3) |
| 33 Hut | "Last checked: By a hiker" | "Last changed: By Mira, Sun 20 Dec". Writing a detail isn't checking the hut, so it doesn't say "checked" |
| 33 Hut | "Latest in the hut book" and "Read the hut book" | The newest page of the trip's own hut book (34), and "Read the hut book" ("Write in the hut book" when it's empty) under "Change the details" |
| 34 Hut book | Pages from strangers who stayed before | Only pages written by people on this trip. Strangers never read it (D27, the owner's call) |
| 34 Hut book | "Who can read it?": Anyone who saves this hut, or Only people on my trip | One fixed card, "Only people on this trip". There is no other choice (D27) |
| 34 Hut book | "Leave it in the book" | "Add it to my trip". When it's added, "Added to the trip on this phone", never "sent" |
| 33 Hut | "Saved on this phone on Sat 14 Aug" | "Written by people on this trip, and kept on this phone" |
| 35 Climb | "Placeholder terrain, not real Greenland" | Real heights from Terrain Tiles along a GPX track the person loads, read once while online (D25). Without a track it asks for one |
| 35 Climb | Smooth curves | Straight lines between the real height samples, about 50 m apart, never smoothed (rule 3) |
| 35 Climb | "River crossing: In 1.5 km" | Only where a map saved on this phone covers the track, from its rivers, streams and canals, with the map's name and date and "the map doesn't say whether there's a bridge". Without one, "Not known" (D58) |
| 35 Climb | "Sunset: About 23:00, so there's time" | "About 22:58, by this phone's clock", with a walking time by Naismith's rule in the row above. Whether there's time is left to the person (rule 4, D58) |
| 35 Climb | "Back to the map" | "Back to the trip", with "Find where I am" for your place on the profile |
| 39 Emergency card | "Show without unlocking" switch | Not shown. A web app can't show anything on the lock screen, and the app has no lock of its own (D28) |
| 39 Emergency card | "On a trip: Greenland, alone, until Sun 22 Aug" | "Greenland, until Mon 28 Dec", from a trip under way today. No "alone": people are counted by phone, and one person may have two |
| 39 Emergency card | "Example details for this design." | The person's own details. With none, "No emergency card yet" and "Fill in the card" |
| 09 Invite | "Share a link" | "Send the trip file" (Plan with us) or "Send a page to look at" (Just look), through the phone's share sheet. There's no server to hold a link (D30) |
| 09 Invite | "They're next to me, use a code" | Not shown. Syncing a trip side by side isn't tested on two phones yet (only the sync test list is). The hint suggests AirDrop or Nearby Share for the file |
| 19 People | "Can edit. Synced today 14:12" | "Can edit. Last change today 14:12". The app doesn't record when it last synced with each person |
| 19 People | "Your copy stays on this phone until you delete it" | "Your copy stays on this phone". Trips are archived, never deleted |
| 19 People | "You left this trip … it won't change any more" and "you need a new invite" | "After that, changes stop coming to you and going from you", and "someone on the trip brings you back on their People screen". Until your next sync, nothing has gone out, so Undo puts it back. Leave shows only once someone else has joined (D56) |
| 09 Invite | "You can switch the link off later" | "It shows the trip as it is now. Send a new one after changes." A page file can't be switched off |
| 09 Invite | "You: Started the trip" | "You: Plans". The plan doesn't record who started it |
| 09 Invite | "Gets the full trip, including offline maps" | "Gets their own copy of the trip in the app." Maps aren't in the trip file; they save their own |
| 32 Check in | "She expects to hear from you by Sun 22 Aug, 20:00" | "You planned to be back by …". The app doesn't know what Clara expects, only what you set |
| 32 Check in | "Not sent yet. Your message is saved and goes out when this app is open and has signal" | "Check that it went": the phone's message app opens with the message, and the app can't see whether it was sent (D29) |
| 32 Check in | "Clara knows: Nothing new since Sat 14 Aug" | "To: Clara, +49 …", and on the first screen when the last check-in was passed to your messages |
| 32 Check in | "Clara's alert stays on. If you'll be late, send it from your satellite messenger too." | "Clara isn't alerted automatically. The app watches nothing and tells nobody." The advice line is left out until the owner words it (rule 4) |
| 32 Check in | Who and when already set | A first screen asks who should hear from you (taking the emergency card's "Call first" if there is one) and when you plan to be back (the trip's last day at 20:00). Kept on this phone only |
