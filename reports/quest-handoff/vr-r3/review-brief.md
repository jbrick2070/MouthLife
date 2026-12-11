# Review: MouthLife for Meta Quest, final design and coding plan

You are an independent reviewer. The repository with the plan is at `/private/tmp/mouthlife-quest`
(branch `quest`). Read `docs/quest-plan.md` in full, then check it against the code it names
(`src/engine/sim/WorldSession.ts`, `src/engine/render/SceneManager.ts`,
`src/engine/render/CartridgeMeshBuilder.ts`, `src/engine/render/CitySkylineBackdrop.ts`,
`src/engine/render/FinaleStage3D.ts`, `src/ui/CityFinaleOverlay.ts`, `src/worlds/`,
`src/config/brushCoach.ts`, `vite.config.ts`, `package.json`, `AGENTS.md`). Do not change any file.

Section 1 lists the owner's decisions. They are fixed: do not argue with them, only flag a real
contradiction or a fact that makes one impossible.

Review for:
1. **Correctness against the code:** is the architecture in section 3 true to how these modules
   work (for example, can `WorldSession` and `buildCartridgeStageGroup` really be used outside
   `SceneManager`; what in `EnamelBiophysicsMaterial` or the skyline assumes the flat camera; what
   `FinaleStage3D` really needs for Q6)?
2. **The first three code slices, Q0 to Q2:** are their exits testable without a headset and
   sufficient? What is missing (files, risks to the existing web build, test approach, whether to
   use an XR emulator such as Meta's IWER in tests)? Name concrete files and functions.
3. **WebXR on Quest facts** the plan relies on (say how sure you are).
4. Anything in the design that would make the game worse or teach brushing wrongly.

Reply in Markdown with: a verdict line (**AGREE**, **AGREE WITH CHANGES** or **DISAGREE**), then
**Must fix before coding** (numbered, each with the plan section and the change), then **Should
fix**, then **Notes**. Keep it under 1,500 words. Only list must-fixes that are real.
