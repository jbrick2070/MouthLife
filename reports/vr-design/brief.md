# MouthLife VR: design brief (independent designer)

You are one of two designers working independently on the same brief. You will not see the other
design. Do not write code and do not change any file in the repository. Read the repository to
ground your design in what exists.

## The repository

A read-only copy of the latest MouthLife work is at:
`/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/ml-latest`

Read first: `AGENTS.md` (the rules every edition keeps), `docs/GDD_AND_ARCHITECTURE.md` (the game),
`docs/xr-plan.md` (the stage 1 XR research; the file stops after section 5, and section 4 is about
HYDRA-1's camera), `docs/xr-implementation-plan.md` (the two-week Quest trial), and
`docs/xr-scoping-prompt.md`. Then look at the code you need: the web edition in `src/` (TypeScript,
Three.js; the sim in `src/engine/sim/`, cities in `src/worlds/`), the Apple edition in
`native-apple/`, and the Apple Watch / Wear OS brush-along (`docs/wearos-plan.md`,
`docs/watch-face-plan.md`) for how the real 2-minute brushing ritual works today.

## What the owner asked for

The owner has a Meta Quest 3 (not yet unboxed). In their words: a VR experience "like you're inside
of the HYDRA-1", and also "the toothbrush simulation", which "will probably require more
creativity". Design both.

### Part 1: inside HYDRA-1

The player sits in HYDRA-1's cockpit, first person, travelling through a MouthLife city (start with
Toronto). Design the cockpit, what the player sees out of it, how they steer, scrub, floss-zip and
rinse from inside, how the city's zones, helper spots, plaque and the skyline finale read from that
seat, and how the player can switch to (or start from) the tabletop view the XR research
recommends. Comfort is the hard part: HYDRA-1 turns as it steers, zips and moves fast, which are
known sickness triggers. Say exactly how your design keeps a seated player comfortable (fixed
cockpit frame, turning, speed, vignettes, snap options, what the Meta comfort ratings would call
it) and what the comfortable fallback is.

### Part 2: the toothbrush simulation

This is the creative part. MouthLife is both an arcade game and a real brushing companion (the
2-Min Brush, the watch brush-along, rewards for real brushing). Decide what a toothbrush simulation
in a headset should be, and why. Consider at least: practice brushing on a big model mouth with a
controller or tracked hand as the brush; brushing your real teeth with the headset on in
passthrough (a virtual mirror, coaching overlays, timing by quadrant); a giant mouth you stand in;
something better that you invent. Judge each on fun, honest teaching value, comfort, hygiene and
safety (toothpaste, water and a headset; a brush near the face), what Quest hand and controller
tracking can really do, privacy (nothing leaves the device; say whether you would use Meta's
passthrough camera access and why not if not), and how it keeps arcade play separate from real
brushing records and rewards. Pick one direction and design it in detail; keep the others as short
alternatives.

## Rules that hold

- MouthLife is for all ages. Do not frame it as mainly for children, and do not use adult/child
  wording beyond the platform's standard age settings.
- Non-punitive, Apple-simple, nothing leaves the device, every language the app ships, both
  editions stay alike (web edition for Quest first, native Apple for Vision Pro later).
- Art: never a four-point sparkle; MouthLife uses five-point stars.
- Quest 3 first, Quest 3S must also work; target 72 frames a second at 72 Hz. WebXR from `src/` is
  the recommended first path; say if your design changes that.
- Meta's Mixed Ages and age-category rules apply.

## What to deliver

One design document in Markdown, about 3,000 to 5,000 words, with these sections:

1. Summary: the experience in a paragraph each for Part 1 and Part 2, and your one recommendation.
2. Part 1, inside HYDRA-1: the session from putting the headset on to the score; cockpit layout and
   instruments; controls on Touch controllers and on hands; comfort design; how the existing sim,
   cities, finale and audio are reused (name files); what must be new.
3. Part 2, the toothbrush simulation: the options weighed (a table), the chosen design in detail
   (flow, teaching, timing, feedback, rewards, safety, privacy), and what tracking it needs.
4. How the two parts fit with each other and with the tabletop view, Home and the existing apps.
5. Accessibility (seated, one hand, low vision, hearing, reduced motion, languages).
6. Risks and unknowns, with how the two-week Quest trial should test each.
7. Changes you would make to the two-week trial plan.
8. Questions for the owner (only decisions only they can make).

Mark your own guesses as (guess). Cite repository files by path. Where you rely on an outside fact
about Quest, WebXR or Meta policy, say so and how sure you are.
