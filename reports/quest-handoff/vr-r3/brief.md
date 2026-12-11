# MouthLife for Quest: what is the best game? (open brief)

You are one of two designers working independently. You will not see the other design. Do not
write code and do not change any repository file. A read-only copy of the latest MouthLife work is
at `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/ml-latest`.
Read `AGENTS.md`, `docs/GDD_AND_ARCHITECTURE.md`, `docs/xr-plan.md` (stops after section 5) and
`docs/xr-implementation-plan.md`, then the code you need: `src/` (web edition: sim in
`src/engine/sim/`, cities in `src/worlds/`, coach in `src/config/brushCoach.ts`).

## The question

The owner is making a standalone MouthLife app for Meta Quest 3 and 3S. Earlier design rounds
assumed the player rides inside HYDRA-1's cockpit, or steers it on a tabletop city. **The cockpit
was the owner's own idea, and they are not attached to it.** They ask: **what would be the best
game experience for a player in a headset, while still teaching the values of brushing?**

Start from a blank page. Treat the cockpit and the tabletop as two candidates among many. Propose
at least five genuinely different game concepts, including ones you invent. For example (do not
limit yourself to these): steering HYDRA-1 on a tabletop city; riding in its cockpit; being shrunk
and moving through a city on foot or by tool; being a giant who tends the whole mouth-city with
your hands; a rhythm or timing game; a defence or strategy game against plaque and acid; a
two-handed tool game; a puzzle or builder game; something that uses the room around you.

Judge each concept on:
- **Fun in a headset:** would a player choose to come back? What does VR give it that a phone
  cannot?
- **Teaching:** which brushing values does play itself teach, not just text? For example plaque
  builds up and hardens over time, the gumline matters, between the teeth needs floss, gentle beats
  hard, two minutes and every surface, acid after snacks, fluoride, rinse. Honest, non-preachy,
  never punishing.
- **Comfort:** seated, standing, sickness risk, Meta comfort rating.
- **All ages,** one hand or two, hands or controllers, accessibility.
- **Reuse:** how much of the existing game (cities, sim, finales, music, art, languages) it keeps,
  and what is new. Bigger change is allowed if it is clearly better; say what it costs.
- **Performance** on a Quest 3S at 72 frames a second, and whether it works from the web code
  (WebXR) or needs a native engine.

Then recommend one direction (or a combination) and design it in detail.

## Fixed decisions (do not change)

- A standalone Quest app with its own store listing and one save on the headset. No Sync Codes, no
  backups, no link to the other apps. Uninstalling loses progress.
- **Every city at launch** (all cartridges in `src/worlds/`), and the owner may add more cities;
  your game must work for every city layout without VR-specific work per city.
- The app also has **Practice**: the player picks up a virtual toothbrush and floss and cleans big
  virtual teeth (seated, dry), with rewards in the Quest save, called Practice. It stays. You may
  say how your game and Practice should connect.
- **No real brushing or flossing on the headset,** passthrough included. No camera images used.
- All ages: never frame it as mainly for children. Non-punitive. Nothing leaves the device. Every
  language the apps ship. Art: never a four-point sparkle; MouthLife uses five-point stars.
- No characters or assets from other games (in particular not Budd from Brush Up).

## What to deliver

One Markdown document, about 3,000 to 5,000 words:

1. Summary and your recommendation in a few paragraphs.
2. The concepts compared: a table, then a short paragraph on each.
3. The recommended game in detail: a session from putting the headset on to the end; the core
   loop; controls on controllers and hands; how each city plays; the finale; how play teaches each
   brushing value (a table: value, mechanic, what the player feels).
4. How it connects to Practice and Home.
5. Comfort and accessibility.
6. What existing code it reuses (name files) and what is new; WebXR or native.
7. Risks, and what the owner's two-week Quest trial should prototype to choose between your top two
   concepts.
8. Questions for the owner (only decisions only they can make).

Mark your guesses as (guess). Say how sure you are of any outside fact about Quest, WebXR or Meta.

## Owner additions (read these too; they override anything above)

1. **Floss pick only** in Practice (no string floss).
2. **Rewards:** badges are good, but the real reward is the end-of-city finale animations: the
   player gets to fly through them. Extend the finales for VR and make them the payoff of each
   city. Design that.
3. **Tabletop or cockpit is open.** The owner cannot picture either. Tell them what the coolest
   experience would be and why, in plain words they can picture.
4. **Rich and immersive above all.** The owner wants a very high-quality, rich, immersive look and
   asks whether that needs Unreal Engine. WebXR from the web code is no longer assumed. Compare
   WebXR (Three.js), Godot 4, Unity and Unreal Engine 5 for this game on Quest 3 and 3S: visual
   ceiling on that hardware, what it costs to rebuild the game (the sim and cities are TypeScript
   today, with a Swift twin), how new cities would be added, team skills, licence terms for a free
   app, and the risk. Recommend one, and say what the two-week trial should compare to decide. Be
   honest about how sure you are; name real Quest games as evidence only where you are confident.
