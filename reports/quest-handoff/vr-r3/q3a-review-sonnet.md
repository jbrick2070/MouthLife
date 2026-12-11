# Q3a exact-diff review (d9c7b17..ef790ca), reviewer: Sonnet

VERDICT: GO WITH CHANGES. One must-fix (stray overlay quads), three should-fix, a few nits. Read-only review: nothing was built or run.

Verified clean: all changes are inside src/quest, tests/quest*, scripts/quest (nothing in shared web code). Every TEST_HOOKS use in src/quest is an `if (TEST_HOOKS) {...}` statement; no `TEST_HOOKS && x` expressions. Wording is all-ages; the reticle star is five-point; nothing goes off-device. I re-derived the cab maths (headingToYaw, yawOf, cabRigPose, cabToCartridge, cartridgeToCab, snap direction, mapStick with the 60% strafe, driveMagnitude saturation at 0.8 and 1.25 m/unit, eye height 1.0 m with the 0.8 m floor and low-pass) and found no error.

## MUST-FIX

1. Stray overlay quads draw in the wrong views. src/quest/cockpit/CabShell.ts:171-186 (makeOverlay, setOverlay), src/quest/main.ts:439, 443, 541.
   One overlay mesh is added to each of xrCamera, cabCamera and previewCamera. setOverlay() sets `visible = on` on all of them, and all three live in the scene graph (rig, cabFrame and room), so three.js draws all three through whichever camera is rendering. The overlay shader uses the plane's local xy as the angle, so it is only correct for the camera it is parented to.
   Failure in the headset: while driving (vignette > 0), cabCamera's overlay sits 1 m ahead of the calibrated eye, pointing along the preview look (pitch -0.22 by default). It is cab-fixed, not head-locked. It stacks on the real vignette. It darkens a wedge when the head looks 45 degrees or more off cab-forward, and it offsets the clear circle about 12.6 degrees down. That is a comfort bug in the exact feature built for comfort.
   Failure in the desktop preview: xrCamera's overlay sits at the rig origin, which is 0.2 m below the enamel in the cab. While the vignette is on, it draws a dark wall 1 m ahead over the top of the view.
   The smoke dark-share checks (smoke.mjs:2354, 2395) cannot see it. They compare ordering under IWER with the head fixed, and fade-only cases come out the same because alpha is uniform.
   Fix: show only the active camera's overlay. Either use layers (overlay on layer N, enabled only on the camera that draws it) or set per-overlay `visible` each frame (xr overlay when presenting; cab overlay when not presenting and in the cab; preview overlay when not presenting and at the table). Add a smoke check with the head yawed about 60 degrees while driving at Full: the dark share on the side the head faces must match the same pose with the vignette off, other than the real vignette.

## SHOULD-FIX

2. Reticle draws outside the Porthole window. CabShell.ts:155-160 (depthTest false, renderOrder 950); main.ts seatCab calls showReticle regardless of glass mode.
   The Porthole pod is an opaque sphere, and the world is only seen through the 45 degree hole. The reticle ignores depth, so a destination outside the window draws as a teal ring on the pod's inner wall. That breaks "the world outside is still" and points at nothing.
   Accepted as a deviation for Canopy (a no-depth reticle over the dash or a pillar is fine). Not accepted for Porthole.
   Fix: in Porthole, hide the reticle (or clamp it to the rim) when its direction from the eye is more than 22.5 degrees from the window axis. A depth-tested reticle with the pod writing depth would also work.

3. Floor disc is coplanar with the enamel. CabShell.ts:122-125 (floor at y = -1.0 from the calibrated eye; the eye is 1.0 m above probeY, which is the sampled terrain height).
   The disc sits exactly on the terrain at the seat and draws first with depth writes. Expect z-fighting or shimmer in a 0.6 m circle when looking down. On a slope the flat disc also pokes through or sinks under the terrain.
   Fix: drop it below the enamel (-1.03 or so), or remove it, or use polygonOffset. Judge it on the headset in Q4.

4. Reticle versus the real zip: small timing and pose skew. main.ts reticleFor (about line 880) runs before clock.frame(), using the start-of-frame probePos and last frame's rig matrix (readControllers uses the rig pose from last frame's seatCab). Pressing A is taken by a later sim step, which re-evaluates from HYDRA-1's new position. Near the assist angle or entry distance, the marker and the real zip can differ for one frame. The smoke test checks exact equality only on a stationary seat. Also, an A press is not tied to the reticle of the frame it was pressed in (QuestInput.command reads this.flossAim at step time).
   Fix: accept and document, or latch flossAim and its dest on the press edge. At minimum add a test that presses A during motion within about 0.2 u of the entry-distance boundary and asserts the zip endpoint equals the displayed one or falls back to the smart aim.

## NITS

5. CabMotion.arrivals (cabMotion.ts:75) grows without bound in the shipping build, and DashPanel.glyphMetrics (getImageData of the whole text box) ships although only the hook calls it. Neither name is in the smoke testOnly regex (smoke.mjs:63), so the "no test-only names in dist" check would not notice them. Cap arrivals (keep the last 8, or only record under a flag), and move glyphMetrics behind TEST_HOOKS or the regex.

6. Comfort-affecting behaviour mentioned but not built: "culling on in cab and off at the table" is not in this diff. The design puts it in Q3b (quest-cockpit.md line 138), so it is acceptable, but make sure the report says Q3a has no cab culling.

7. The occlusion allowance (smoke.mjs ~1960: non-cab first hit within 1 unit of the target) lets any non-cab mesh up to 1 m (at scale 1) in front of a bristle tip or patch pass. The cab-shell exclusion is strict, which is the part that matters. Accepted, but tighten to about 0.25 for the tuft tips if the bristle double row allows it.

8. The eye-floor checks cannot fail by construction at the unit level: tests/questCab.test.ts passes `cabEyeY(eye, ground, ground, ...)`, so the max() holds trivially. The Aurora sim route (same file) and the smoke hill (smoke.mjs:2293) are the real checks. The smoke eyeLog clearance is computed from the eyeY handed to the pose, not from the rendered eyes. The parked check does confirm the eyes sit at the seat, so this is acceptable. A frame-between-steps check from the rendered eyes would be stronger.

9. Minor behaviour: (a) A reversal within 0.1 s of letting go flips the velocity direction at the current ramp level (DriveRamp uses lastDrive replaced on push). (b) Reduce Motion is read only at city mount (main.ts showCity), so toggling it mid-run has no effect until a new city. (c) A player who ran passthrough first and then VR stays at the table (view is only reset by showCity), so "normal starts in the cab" holds only for a fresh city. (d) Knock-back blink effectively never fires in play (a real bump counts about 1.13 u, under 1.5 m at all three scales; the test records this). That is by design and documented; make sure the owner knows the threshold is a safety net.

## Deviations judged

- Reduce Motion rounds start at the table: accept (matches Astra's must-fix 2).
- Reticle without depth test over the dash or a pillar: accept for Canopy, not for Porthole (finding 2).
- Vignette follows the drawn seat speed and ignores blink jumps: accept (it is the better signal, and a held, paused or finished run goes to rest).
- Keys Shift = Full, Z/C snap, M map room: accept. They are cockpit-only keys with no web twin and do not clash with E, Q, R or Space.
- Zip arrival 1 mm: accept (the test pins HYDRA-1's own landing, and the sim's step lands exactly).
- Occlusion allows 1 unit: accept with nit 7.
- Skyline lights via the test-only skylineLightPoints hook: accept (it is in the smoke regex, so the dist check will catch a leak).
- New hook fields and getters: accept (all hook-only, all behind `if (TEST_HOOKS)`).
- Tight-space Full cap not built: accept; it is in the design comfort table, not in the brief. Flag it to the owner as still open.

## Checked and fine

Blink ordering (closed frame drawn, then the seat moves, then it opens; heading and head tracking kept; Y mid-zip waits closed and arrives once); knock counting along the knock direction beyond the commanded drive; neutral-wait both ways, including snap disarm and Y held as a baseline, not a new press; same session id, clock and awards across Y (the Pulp Rescue test); passthrough is table-only (Y ignored in AR); the floss reticle comes from the exported tryStartCapillaryZip and is hidden on cooldown, mid-zip, obstruction (wall or crown), off-street, out of range and no-zip, with no-aim A carrying a null aim; the dash is 0.75 m at 20 degrees below, Latin cap at least 14 mm (46 px at 2048 px/m) and CJK at least 18 mm, mipmaps and anisotropy on, long lines wrap; QuestStage hides the hull and dome in the cab and the stage cockpit depth cue starts at 25 m.
