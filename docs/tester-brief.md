# MouthLife: tester brief (round 2: every edition)

Thank you for testing MouthLife. Please read this first; it takes five minutes.

## What it is

MouthLife is a 3D game and a daily 2-minute tooth-brushing timer, for kids and grown-ups alike.
It is free, has no ads, no accounts and no tracking, and keeps everything on the device.

It comes as an app for iPhone, iPad and Mac, as a page in any browser (which can be installed to
the Home Screen), and as an Android app. This round covers all of them.

## Getting it

| Device | How |
|---|---|
| iPhone or iPad | TestFlight: https://testflight.apple.com/join/3XMxSuYu (install the TestFlight app first) |
| Mac | TestFlight for Mac, with an invitation we send you |
| Any browser | https://jbrick2070.github.io/MouthLife/ |
| Android phone | Google Play test, with an invitation we send you (Google asks for a Google account) |

Please tell us exactly which devices, system versions and browsers you used, and the build
number (in TestFlight it shows beside the version, for example "1.0.1 (14)").

## If you have 1 hour

1. **Your main phone (25 min):** the first screens, then Home, then one whole 2-Minute Brush
   with floss. Then the checks under "New in build 10".
2. **A city stage (15 min):** thumbstick, touching the teeth to steer, Floss, Scan, pause, and
   finishing the city if you can.
3. **A second device (15 min):** the same 2-Minute Brush and a few minutes of a city.
4. **Write-up (5 min):** the results table below, filled in, and your top bugs.

## New in 1.0.1 (builds 13 and 14): iPhone Duo

1. **Tabletop (half open, standing on its own):** in a city, the map stands on the upright half and
   the city lies on the flat half with the stick and the buttons, so your thumbs steer it where it
   lies. Try touching the teeth to steer there too.
2. **Open flat like a book:** a city now plays on the right page, with the stick at the right edge
   and Floss at the left edge. In Settings, under Less Camera Motion, **Left-Handed** puts the city
   on the left page instead (the switch only appears on iPhone Duo). Tell us which feels better.
3. **Build 14: open it slowly on Home.** As you open the phone past about a right angle, the 3D mouth
   opens with it, then goes away as the phone lies flat. (Off with Reduce Motion.)
4. **Build 14: the Apple Health question** now appears on the page you tapped (beside 2-Min Brush on
   Home, or on the brush page). Open flat, Apple's own Health screen then opens on the left page,
   and the card says so.

## New in build 12 (iPhone, iPad, Mac and Apple Watch)

1. **Clearer words in every language.** Buttons and messages were reworded (for example "Next",
   "Get Started", "Resume", "Sound Effects"), and the translations were checked against Apple's own
   words. If you read another of the eight languages, switch to it and tell us anything that reads
   oddly.
2. **The tooth quiz, history book and Upgrade Lab** now show their names in the chosen language.
3. **With VoiceOver on,** the Floss button in a city can be double-tapped.
4. **The Today widget** starts the first brush even when the app was closed.

## New in build 11 (iPhone, iPad, Mac and Apple Watch)

1. **A new app icon:** a rounded tooth with its ring, a gold star and a starry sky. Check that it
   looks sharp on the Home Screen, in the Mac's Dock and on the watch.

## New in build 10 (iPhone, iPad and Mac; please try each)

1. **A brush after midnight does not use up the new day.** With Brush Reminders on, do a full brush
   between midnight and 5 AM. The morning and bedtime reminders should still arrive, and the Today
   widget should still ask for both. The brush still earns its reward and shows in the log under
   that date.
2. **A paused brush counts from when you paused.** Pause a brush after 30 seconds, wait a few
   minutes, then leave with the Home button. In Apple Health the brush should end at the time you
   paused, not the time you left.
3. **Mac:** while the app is hidden or minimised it should stay silent (no music, no voice coach)
   until you bring its window back.
4. **A phone call or Siri just as a city's finale begins:** the show waits, then carries on when the
   call ends (a tap also starts it again).

## From build 9 (still worth trying)

1. **Mac: clicks land where you click.** Steering HYDRA-1, right-click floss and tapping teeth on
   Home all follow the pointer (they were mirrored top to bottom before).
2. **Leaving during a city's big finale** (Home button, the app switcher, a phone call, hiding the
   Mac app): when you come back, the show carries on from the same moment with its song in step.
   The first second of every finale should also be smooth now.
3. **Other languages:** the tooth chart counts roots properly (German "3 Wurzeln"), tooth names read
   naturally ("1. Backenzahn oben rechts"), and choosing String Floss in Settings gives String Floss
   instructions, not Floss Pick ones.
4. **Erase Save in the browser and on Android** (in ☁️ Sync) now asks the grown-up question first,
   then needs a second tap, and puts everything back as on a first launch.
5. **Apple Watch:** a brush on the watch shows in Apple Health at the time you brushed (not when
   floss and rinse ended), and the watch stays quiet when the phone's voice coach is off.
6. **The Lab's Spit Buffer upgrade (600 ions)** now makes the rinse wave visibly bigger.
7. **A smaller download** (the Android app is about 44 MB, the iPhone app about 34 MB smaller).

## From build 6 (still worth trying)

1. **Brushing comes first on Home.** The big green "2 min Brush" button is the main one; the city
   button sits under it (side by side on a wide screen). Is it clear and easy to tap?
2. **Floss after a short brush.** Start the 2-Minute Brush, wait at least 20 seconds, then tap the
   white Home button. The "Good try" card should offer "Start Flossing" and stay until you tap it.
   Tap it: a 45-second floss runs on its own (it gives no extra reward, the brush was already
   counted). The offer is only ever on that card, and it goes after 10 minutes.
3. **The prize tooth is now "Starlight Sparkle".** Each city you clean adds a white piece (Clean,
   Polished or Pristine, by how well you did) instead of the old gold ones. Finish a city to see
   its piece arrive with a swirl of stardust; at the city's big moment the stardust forms the
   city's sign (on most devices; a hot or older phone shows a simpler swirl). If you finish all five cities, the ending shows the whole tooth among the stars:
   touch and drag across it to stir the stardust. Tell us if any of it is too busy or hard to see.
4. **Smoother cities.** Small stutters while driving through a city were fixed. Tell us if you
   still feel any, and on which device.
5. **A bigger "well done".** After you finish a city, the score screen shows the city's name big,
   with an "Arch restored" badge.

## Still worth checking from build 5

1. **A brush that was interrupted is kept.** Note the ✦ number at the top of Home. Start the
   2-Minute Brush, wait at least 30 seconds, then close the app completely (from the app
   switcher, or close the browser tab). Open it again: it is counted quietly as a "good try",
   so the ✦ number has gone up a little (there is no message). On iPhone, iPad and Mac, the
   seconds also appear in Health, Browse, Other Data, Toothbrushing.
2. **The rinse hint.** With the rinse turned off (it starts off), finish brushing: the floss card
   should say the rinse can be turned on in Settings.
3. **If the app ever stops answering:** wait a moment, then close it and open it again, and send
   us its test diary. On iPhone, iPad and Mac: Settings, "Share test diary" near the bottom (under
   Erase Save). In the Android test app: More, Sync, "Share test diary" (beside Erase Save, marked
   TEST BUILD). It says which screen the app was on and holds no personal details. The public
   browser page keeps no diary: there, tell us what you were doing and on which screen.

## What to test (about 2 hours in all)

Start fresh if you can (a new install, or a private browser window) so you see the first-run
experience.

1. **The first screens:** read the story cards, tap the hardness chips, drag to turn the crystal,
   then "Dive into Your Arch".
2. **Home:** rub the teeth (they play notes), drag the sky to turn it, pick a city, open How to
   Play (the round ? button).
3. **The 2-Minute Brush,** at least once on a phone, all the way through:
   - the first time, the question about Apple Health before the timer starts (iPhone, iPad, Mac);
     try "Not Now" once, then the small red heart on the brush screen to bring it back;
   - pause and resume; lock the phone halfway and come back (the time keeps going);
   - the small "Floss ›" button: tap it, then tap again within 3 seconds;
   - on the "Ready to floss?" card try each of Start Flossing, Skip and Hub;
   - the voice coach: turn it off and on with the speaker button;
   - **the rinse:** in Settings turn on "💧 Fluoride Rinse Step" (a grown-up question may appear),
     brush again, and check a "Ready to rinse?" card waits after floss.
4. **A city stage (Dive):** steer with the thumbstick and by touching the teeth; lift your thumb
   mid-drive (it should stop); drive into the pink gum walls (you should not get through); Floss
   (tap, and drag the ring to aim), Zip through a narrow gap, Scan and Surge; pause; finish a
   city (the show should play, then the score). Try more than one city.
5. **iPhone and iPad only:**
   - **Home Screen widgets:** touch and hold an empty spot on the Home Screen until the icons
     jiggle, tap Edit (or +) at the top, search for MouthLife, and add "Today" and "This Week".
     After a brush, check they update. Also try adding "MouthLife" to the Lock Screen.
   - **Reminders:** in Settings, "⏰ Brush Reminders": turn them on and check one arrives.
   - **Apple Watch,** if you have one: the watch app should appear; try a brush there.
6. **Mac only:** steer with the mouse (click a tooth and drag); right-click to floss; check the
   hints say "click" (not "touch"); resize the window.
7. **Browser and Android:** "Add to Home Screen", open it from the icon, then turn on airplane
   mode and play again.
8. **Languages:** in Settings switch to Spanish, French, German and Japanese; look for words that
   are cut off or run over buttons.
9. **Sync Code:** in Settings, copy your Sync Code on one device and restore it on another; your
   progress should come across.
10. **Feel:** is it smooth? Does the device get hot? Is anything confusing or frustrating?

## Results table (please send this back)

One row per check above, with **pass**, **fail** or **could not try**, and a note for every
fail. For each bug: the device and system, steps to reproduce, what you expected, what happened,
how bad it is (blocker, major, minor, polish), and a screenshot or short screen recording.

Then a short summary: what worked well, what did not, and your impressions.

## Please do not

- Post reviews or ratings of MouthLife anywhere (store reviews tied to a paid test break the
  stores' rules).
- Include anyone's personal details in recordings or notes.
