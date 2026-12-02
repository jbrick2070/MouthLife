# Scoping prompt: MouthLife in XR (Quest, Vision Pro and others)

Paste everything below the line into a new session (Claude, Codex or agy). It is written to produce a
decision document, not code. Harden the result afterwards with `/kibitz` or the local round-table.

---

You are scoping a native 3D / XR version of **MouthLife** for head-mounted devices. Work in the
repository at `/Users/jab/MouthLife`. Read `AGENTS.md`, `CLAUDE.md`, `native-apple/README.md`,
`docs/duo-plan.md` and skim `src/engine/sim` and `native-apple/Sources/MouthLifeCore` before you
write anything. Do not write app code; write `docs/xr-plan.md` and nothing else.

## What MouthLife is today (verify against the code)

- A 3D game and a 2-minute tooth-brushing timer, for all ages (never frame it as only for
  children). Free: no ads, no accounts, no tracking, no in-app purchases; everything stays on the
  device and works offline. Eight languages (en, es, fr, de, pt-BR, ja, ko, zh-Hans).
- **Apple edition** (`native-apple/`): Swift 6, SceneKit + custom Metal shaders, SwiftUI overlays,
  AVAudioEngine music and synth, AVSpeechSynthesizer voice coach, CoreMotion tilt, CoreHaptics,
  HealthKit (write-only Toothbrushing). Shared, tested logic in `MouthLifeCore` (sim, config,
  layout maths, translations). Apple Watch app, widgets, iPhone Duo layouts and hinge effects.
- **Web edition** (`src/`): TypeScript + Vite 6 + Three.js r174, an offline PWA; the same game sim
  in TypeScript. **Android** is a Capacitor wrapper of the web build.
- Both editions share byte-compatible `ML2:` Base64URL Sync Codes, so progress moves between them.
- Content: five city stages plus a rescue stage (a scrubber, HYDRA-1, cleaning plaque, flossing,
  scanning, a surge), procedural teeth and gums, vector city skylines, a finale with a GPU stardust
  simulation, the Starlight Sparkle prize tooth, a guided brush/floss/rinse coach with voice in eight
  languages, and Suno-made music.

## The question

How should MouthLife come to XR headsets, and in what order? **Meta Quest 3 / 3S is probably the
biggest audience**; Apple Vision Pro is the prestige platform; also consider Android XR (e.g. Samsung
Galaxy XR), Pico, PC VR (SteamVR) and WebXR in headset browsers. Check the current device line-up,
sales estimates and store rules as of December 2026; cite sources and flag anything you could not
verify.

## Answer these, with evidence

1. **What MouthLife is in XR.** Which experiences are worth it, and which are not:
   - the city stages as a tabletop mixed-reality game (a mouth on your real table);
   - a walk-in, room-scale mouth for learning;
   - the brushing coach.

   Be honest about wearing a headset while brushing at a sink: is it practical, unsafe or
   pointless? If so, say what replaces it (for example, practising technique on a giant model with
   hand tracking). Propose the smallest version that still feels like MouthLife.
2. **Architecture options**, each with cost, reach, performance, how much existing code it reuses,
   and long-term upkeep:
   - (a) WebXR from the existing Three.js edition: Quest Browser and visionOS Safari, packaged as a
     PWA for the Meta Horizon Store;
   - (b) Unity with OpenXR, plus PolySpatial for visionOS;
   - (c) Godot 4 with OpenXR, plus a separate RealityKit app for Vision Pro;
   - (d) fully native: RealityKit / visionOS for Apple, and the Meta Spatial SDK or OpenXR via the
     Android NDK for Quest;
   - (e) any hybrid.

   For shared game logic, compare reusing `MouthLifeCore` (Swift, and Swift on Android/Quest),
   reusing the TypeScript sim, and porting to C++/Rust. Recommend one path, and give a fallback.
3. **Requirements per store.** Meta Horizon Store (technical requirements and VRCs, performance,
   comfort ratings, age rating via IARC, minimum account age, privacy policy and data-use
   disclosures), visionOS App Review, Google Play for Android XR, Pico Store, Steam. Turn each into a
   checklist we can tick off.
4. **Performance and art budgets.** Frame rates (72/90/120 Hz), draw calls, triangle and texture
   budgets, shader cost (can the stardust compute simulation run on a Quest 3?), foveated rendering,
   thermal limits, and how today's procedural meshes and Metal shaders translate.
5. **Input, comfort and accessibility.** Hand tracking, controllers, and gaze-and-pinch on Vision
   Pro. Seated and standing play, one-handed play, no artificial locomotion in tight spaces,
   Reduce Motion as comfort settings, subtitles for the voice coach, and contrast.
6. **Continuity.** Keep `ML2:` Sync Codes compatible so a player's progress moves between phone,
   web and headset; keep the offline, no-account, no-tracking promise on every store.
7. **Languages and wording.** All eight languages from day one. The owner's rule: a wording change
   ships only when two frontier models agree (Gemini Neon leads on translation).

## Stage 1: think big (owner, 1 December)

This is stage 1, so the sky is the limit. The limits above (the smallest version, reuse of today's
stacks, one developer, the listed experiences and platforms) are defaults, not walls. Where a bolder
idea is clearly better, put it in the plan with the proof of its worth: who it serves, what it costs
in weeks and money, the risks, and how the prototype spike would test it. Keep an "ambitious" track
beside the safe one. An idea that departs from one of the owner's promises (free, offline, no
accounts, no ads or tracking, all ages, eight languages, `ML2:` Sync Codes) is shown openly as an
option with its case and its cost, and goes under "Questions for the owner"; it is never assumed.

## Deliverable: `docs/xr-plan.md`

- **Recommendation first:** platform order, stack, and why. Then the options table.
- **A 2-week prototype spike plan:** the riskiest assumptions first, such as performance on a
  Quest 3, hand-tracked scrubbing feel, and WebXR versus native.
- **Phased plan:** each phase with a scope, milestones, acceptance checks, the hardware to buy or
  borrow, rough effort in weeks for one developer working with AI agents, and cost (devices, store
  fees, any engine licences).
- **Per-store requirement checklists** and a **risk register** (technical, store review, comfort,
  age ratings, privacy).
- **Questions for the owner,** each with your recommended answer.

Keep it plain and specific, cite sources for every external fact, and mark guesses as guesses.
