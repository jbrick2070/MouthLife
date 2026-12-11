# MouthLife for Quest: merged design (draft for the owner)

5 December 2026. Merged from two independent round-2 designs, Fable (`fable-design-r2.md`) and
Astra (`astra-design-r2.md`), both in this folder, after the owner's decisions below. No code yet.
Next step after the owner's answers: an independent review of this design, then the two-week trial.

## Owner decisions (fixed)

- **A standalone Quest app** with its own Horizon Store listing, for Quest 3 and 3S. One save on
  the headset. No Sync Codes, no backup file, no link to the phone, Mac, web or Windows apps.
  Uninstalling loses progress, and that is accepted.
- **Built from the web code** (`src/`, WebXR), unless the trial shows the web build cannot hold
  72 frames a second on a Quest 3S.
- **Two parts:** the city game, riding HYDRA-1 (with the tabletop view), and **Practice**: pick up
  a virtual toothbrush and floss and clean big virtual teeth. No real brushing or flossing on the
  headset, passthrough included.
- **Every city at launch,** and new cities added later work in VR without VR-specific work.
- **Practice earns rewards** in the Quest save and is called Practice everywhere.
- **No Windows PC VR app.** Budd and anything from Brush Up stay out unless GamesThatWork says yes
  in writing.

## 1. The city game

**Tabletop is the default.** The city sits on your real table in passthrough; you steer HYDRA-1
from above with a controller or one hand. It is the comfortable way to play everything, and the
fallback whenever the cockpit is too much.

**The cockpit, "the Canopy" (Fable's design, with Astra's rules).** Choose Ride inside and a cab
builds around your real chair: dash, canopy ribs and a pane of glass. The city is drawn only inside
the glass, so your real room stays still around it, which does the job of a comfort vignette. The
glass has three sizes: Porthole (about 45 degrees, where everyone starts), Canopy (about 90 by 60,
the intended experience) and Dome (full VR, opt-in).

Comfort rules both designers agree on:
- The cab never rolls, pitches, bobs, shakes or zooms. Camera shake and zoom punch are off in VR.
- Turning is snap only (30 or 45 degrees); smooth turning is not offered at first.
- Nothing moves until you push the stick. Two steady speeds (Cruise and Full).
- A Floss Zip or a knock-back is a quick blink: you see the thread catch, then the far side.
- The finale plays in front of the parked cab; its camera path is never applied to you.
- A small live model of the city on the dash shows the zone bar and where you are. Lift it to go
  back to the table at any moment, even mid-zip, on the same run.

**Every city.** Both designers walked all six maps (Toronto, New Orleans, Tokyo, Accra, Station
Aurora, Pulp Rescue). The tabletop and cockpit work from each city's existing map data: start
point and heading, walls, gaps, zones, helpers and finale. A new city needs no VR authoring. In tight
spots the cockpit narrows its glass and drops to Cruise, and you can always stop, snap, or go back
to the table. An automatic check runs on each city (clear space ahead of the start, how much of the
map is tight, every object has a tabletop model), plus the existing reachability tests.

## 2. Practice: brush, floss, rinse on big virtual teeth

Seated and dry, at a workbench in front of you. Home's mouth becomes the practice model, about six
times life size, turned so the teeth you are working on face you.

**Brushing.** The controller is the brush handle (hands use a guided brush). Plaque comes off where
the bristles pass; the gumline clears fastest at about 45 degrees with short strokes; pushing too
hard splays the bristles and blushes the gum, as a picture of "gentle", not a measurement.
The payoff is **Astra's reveal**: lift the brush, choose See inside, and the model opens on a
hinge to show where your bristles actually went, including the inside surfaces of back teeth that
most people miss.

**Flossing.** Two tools, as in the other apps: a floss pick in one hand (default), or string floss
held between two controllers or two pinches. For each gap: line up, ease through the contact with a
small saw (a fast push makes the gum flinch pink for a moment; nothing is lost), curve the floss into
a C around one tooth and stroke, dip just under the gum edge, do the same on the neighbouring tooth,
lift out. A see-through section of gum shows the curve below the gum line, and the pair of teeth
opens like a book at the end so you see both walls you cleaned. It is honest that it cannot teach
real floss tension.

**Ways to play.**
- **Free Brush and Free Floss:** no clock; where the technique is learned.
- **Practice Ritual:** the coach's own order and timing (two-minute brush by quadrant, the
  45-second floss step, the rinse), with the same Start Flossing and Start Rinse cards. In the
  timed floss step a ghost pick leads the route; "Study this contact" pauses the clock to work one
  gap properly.
- Rinse is a short virtual cup-and-swish demonstration; hands stay dry.

## 3. Rewards (the designers differ; see question 3)

- **Fable:** a finished Practice Ritual pays what the 2-Min Brush pays in the other apps: 50
  Fluoride Ions (more with floss and rinse), a Practice Stamp, a supply beacon and an Overdrive run,
  with the same two-a-day cap. Free play pays nothing. Technique never changes the pay, only the
  shine and up to three five-point stars. The existing balance needs no retuning.
- **Astra:** two permanent cosmetic emblems for HYDRA-1's tools (one for a brushing reveal, one for
  a floss contact), no currency, no daily limits. Anything in the Hub that today only real brushing
  unlocks is moved to city play.
- **Both:** no streaks, no missed days, no notifications; every upgrade can also be earned by
  playing cities, so Practice is never required; nothing is stored about how you brushed.

**My recommendation:** Fable's loop, because it keeps the Hub, beacons and Overdrive working as
they do today and gives Practice a real reason to come back, plus Astra's two emblems as a visible
badge on HYDRA-1.

## 4. First release

- One free Horizon Store app, Quest 3 and 3S, offline after install, Mixed Ages age handling.
- Every city with tabletop and cockpit (Pulp Rescue: see question 4), score, upgrades, finales,
  music, history and the Starlight Sparkle.
- Practice: brushing and flossing (pick and string), Free play and the Practice Ritual, rewards.
- Every language the apps ship, in-world How to Play, captions, Reduce Motion, one-handed play,
  seated play, recenter, pause and recovery when the headset comes off.
- Not included: Sync Codes, backups, the real 2-Min Brush, Health, watches, widgets.

## 5. The two-week trial

On the owner's Quest 3, with a Quest 3S borrowed or bought before choosing a release path.

| Days | Work |
| --- | --- |
| 1–2 | Unbox and set up the Quest. Place a city on the table, enter and exit, recenter, offline launch. A plain cab with one forward drive. |
| 3–4 | Toronto: controller drive, snap, scrub, Floss Zip blink, back to the table. The three glass sizes. |
| 5 | Load every city on the table. Brushing with the See inside reveal; one floss contact with pick and string. **Gate:** does the web build hold 72 fps on the 3S with headroom? |
| 6–8 | If it passes: ride New Orleans (reverse direction), Tokyo (north–south gaps) and Station Aurora (tight core); the Practice Ritual and reward probe; save survives an app update. If it fails: the Godot comparison instead (see question 2). |
| 9–10 | Installed app offline, Mixed Ages handling, headset-off recovery, a full finale; repeat the weakest comfort and teaching cases after one fix. Decide tabletop, cockpit and Practice separately. |

## 6. Questions for the owner

1. **Store comfort rating.** Meta gives the whole app one rating. If the cockpit makes it
   "Moderate" instead of "Comfortable", do you hold the cockpit back one release? Both designers say
   yes.
2. **Godot comparison.** Skip it if the web build passes the day-5 performance check? Fable: yes.
   Astra: keep it anyway, to know the native option's cost.
3. **Rewards.** Fable's full 2-Min Brush rewards, or Astra's two emblems only (or both, as
   recommended)?
4. **Pulp Rescue.** Cockpit too (Astra), or tabletop only in the first release because its
   90-second clock is harder at cockpit speed (Fable)?
5. **Timed floss default.** In the Practice Ritual, does the floss step move on with the clock
   (ghost pick leading), or wait at each gap ("Take your time")? Fable: timed, decide after the trial.
6. **Testers.** Can you arrange four to six people of different ages (with their or their family's
   agreement) for comfort testing, and borrow or buy a Quest 3S?
