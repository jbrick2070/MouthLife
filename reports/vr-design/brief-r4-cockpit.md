# MouthLife Quest: cockpit-first redesign (round 4)

Context: read /private/tmp/mouthlife-quest/docs/quest-plan.md (the agreed plan; branch `quest`) and
/Users/jab/MouthLife/reports/vr-design/merged-design.md. Slices Q0–Q2 are built in
/private/tmp/mouthlife-quest/src/quest/: a made world (starry sky, a table), the city at identity
under a scaled player rig (~64x), a fixed-step loop driving the shared WorldSession, input (left stick
drives HYDRA-1 with forward = head-to-board bearing, right trigger scrub, A Floss Zip, B rinse/Surge,
X/left trigger Disclose, a right-controller aim ray onto the board), a world panel (zone bar + goal),
and the Quest save. The look from the table: /private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/q2/dev/drive-after-seal.png

New owner decision (2026-12-06): the tabletop alone "doesn't seem very immersive". **Riding inside
HYDRA-1's cockpit is now the main way to play.** The table becomes the overview / map. Everything
else in plan §1 stands (standalone Quest 3/3S app, all cities, new cities need no VR-specific work,
finale flight as reward, Practice with brush + floss pick, made world default + passthrough option,
all-ages, 10+, comfort matters, Unity-vs-WebXR comparison at Q5).

Design, concretely and grounded in the code (cite files):
1. The cockpit experience: scale (how big is HYDRA-1 vs the player, eye height above the enamel),
   what you see (cockpit frame, windows, dashboard showing the zone bar/goal/meters, the skyline
   rising around you), how the city reads at that scale (the enamel grid is 64x64-ish cells; what
   detail must be added so the ground isn't a blurry texture up close — plaque, colonies, domes,
   germs at street scale), and what makes it thrilling rather than a slow tour.
2. Comfort for a moving vehicle in VR (it moves at ~8 units/s in the sim): locomotion model (smooth
   with vignette? speed in m/s at cockpit scale? acceleration curves, snap turn vs vehicle yaw,
   a fixed cockpit frame as rest frame), seated and standing, what Meta's comfort guidance implies.
   Name defaults and options.
3. Controls in the cockpit: how steering works now (stick relative to the vehicle, not head-to-board),
   how scrub / Floss Zip (it needs an aim or smart aim) / rinse / Surge / Disclose are triggered and
   aimed from inside; hand presence (grab a joystick/levers on the dash vs plain buttons).
4. Where the table fits: a map you can pull up (on the dash? a hand-held tablet? stand up out of the
   hatch?) and/or a mode switch. How entering/leaving the cockpit works.
5. What from Q0–Q2 survives unchanged, what changes (rig scale, input mapping, panel), and a revised
   slice order from Q3 so the owner's first headset day (Q4) can try the cockpit. Keep the review
   protocol (acceptance checks first, pre-code review, separate coder, review, QA).
6. Risks: motion sickness, rendering cost at street scale on Quest 3S (draw calls, fill rate, the
   world-space shaders), readability of text, how a city with no art still works.

Be specific and opinionated; keep it under ~1,800 words. Use five-point stars, never four-point
sparkles, in any art notes. Never imply the game is mainly for children.
