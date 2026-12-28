# MouthLife v3 Alpha · December 28, 2026

The five-city victory still ends with the original credits. Choose **Keep exploring** to board HYDRA-II. The report shows the route, marks places you’ve finished and puts the dental discovery ahead of the score. Baltimore is the last stop.

| Stop | What to try | What the player discovers |
| --- | --- | --- |
| **Geyser Reef** · `world_6` | Choose either loop, pick up fluoride at the bend and sweep back through the acid pools. Both reefs reconnect. | [Sea urchins have five teeth](https://www.amnh.org/research/science-conservation/projects/case-studies/echinoderms). [Microscopy showed how tiny chips leave a fresh cutting edge](https://www.mccormick.northwestern.edu/news/articles/2019/09/research-reveals-self-sharpening-mechanism-in-sea-urchin-teeth-espinosa.html). |
| **Prism Vault** · `world_8` | Cross three required gates through four rooms. Look back after the drop for a shielded helper. | The changes in direction echo [research on crystal orientation and crack deflection in enamel](https://pubmed.ncbi.nlm.nih.gov/31558712/). |
| **Baltimore · Lantern Canals** · `world_7` | Make a circuit of the offset canal locks. Keep moving along the tender banks and look for College Wharf. | The [Baltimore College of Dental Surgery opened in 1840](https://www.dental.umaryland.edu/about/). The [University of Maryland School of Dentistry traces its roots to the world’s first dental college](https://www.dental.umaryland.edu/departments--divisions/orthodontics-and-pediatric-dentistry/orthodontics/). |

The reef and vault are fictional settings. Baltimore’s canal course is an imagined harbor. The field notes distinguish them from the real discoveries. The order of play is intentional. World IDs stay stable for saves.

## Current progress

**Review baseline** — `6a63af60` is the Alpha commit tested in the Baltimore replay below and the snapshot for the independent Fable and Gemini Helium reviews on the 5080. The last gameplay change was `e24b1462`. Only this report has changed since the review snapshot. Neither review result was available for this checkpoint. This checkpoint involved no packaging, submissions or deployments.

**Platform checks** — The previous test and build results still apply to the same source. No failing local gate is known. These are the remaining verification gaps.

| Platform | Evidence checked | Still open |
| --- | --- | --- |
| macOS | Unsigned Release build, Swift tests | Signed app launch and distribution checks |
| iOS | Unsigned Release build. The shared Swift suite passed 946 core, 23 watch and 2 widget tests. | Physical iPhone performance and controls, signing and archive validation |
| Android | 43 phone and 299 Wear tests, previous debug signatures | Release signing and device tests. Review the Kotlin, deprecated API and SDK XML warnings. |
| Windows | 62 tests. The 160 web files still match the previous scratch receipt. | The receipt omits the source revision. Verify a traceable build, installation and certification on Windows. |

**Baltimore at 844 × 390** — Chrome on this Mac used Metal with simulated touch. I alternated fresh sessions on the same commit. Each cell compares a full terrain rebuild with the existing terrain reuse path, in that order. Neither path can reuse terrain on the first dive. Values are medians in milliseconds. The first city frame includes the dive animation.

| Route | Pairs | Stage geometry | Shader preparation | Setup | First city frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| First dive | 12 | 21.75 → 21.05 | 9.45 → 9.20 | 40.60 → 41.40 | 754.90 → 754.20 |
| Restart on Low | 12 | 8.45 → 5.35 | 6.35 → 6.60 | 20.05 → 17.65 | 748.05 → 747.75 |
| Restart on Ultra | 12 | 10.15 → 4.60 | 6.55 → 6.35 | 22.30 → 16.85 | 748.30 → 747.70 |
| All restarts | 24 | 9.30 → 5.30 | 6.45 → 6.35 | 21.50 → 17.30 | 748.30 → 747.75 |
| Return via Hub | 8 | 10.15 → 5.55 | 8.45 → 9.25 | 21.85 → 20.35 | 740.55 → 748.95 |

With the pause menu’s Restart button, geometry was faster on all 24 comparisons and total setup was faster on 17. The median paired setup saving was 3.50 ms. Shader preparation varied by a median of +0.05 ms per pair. The first city frame moved by less than a millisecond. Returning through the Hub was different. Shader preparation took longer in six of eight pairs, and the first city frame arrived a median 5.30 ms later by paired comparison. This small sample warrants a closer look before any change to the renderer. The animation and its cue times are unchanged.

**First lock** — All 800 WebGL frames matched the prior Alpha reference across Low and Ultra at 1× and 2×, with terrain reuse enabled and disabled. The 84 checks of the ship, controls and scenery also matched. HYDRA-II landed at (10, 13.8) every time. Local timing logs are in `reports/vr-gate/overnight-local/dive28/`. The previous Reef comparison is in `tip28/Reef-Landing.html` beside that folder.

**Next playtest** — Measure the offscreen glow pass on return through the Hub and compare it with a pause-menu restart in Baltimore. On restart, median time in that pass was 3.65 ms. Total shader preparation took a median 6.35 ms. Compare Low and Ultra separately and check the first lock at both zooms. Preserve the check for shader errors on the first draw. Keep the independent reviews separate from local development and leave packaging for a later request.

## What changed

The first four gameplay commits cover the new cities (`14feff7d`), flight and progression (`2d1b883b`), Quest (`60ac0f39`) and the earned HYDRA-II emblem (`40d84f6d`).

- **Progression.** The standard phone and desktop game opens the reef after all five original cities, the vault after the reef, and Baltimore after the vault. Existing clears survive. A fifth clear in any order leads to the new route. Quest keeps its existing **Choose Any City** option, so its players can visit early and earn the usual first-clear stamps.
- **HYDRA-II.** The detailed original hull now carries mirrored swept foils, gold trim, paired ion ports and twin wakes. The same model data drives Three.js and SceneKit. The first zip through each gap in a bonus dive adds up to six percentage points of Surge. Returning through the same gap gives no second bonus. The ceiling stays at 100%. The reward resets at the next dive. The original five cities retain their craft and scoring rules.
- **A keepsake.** HYDRA-II’s left wing turns mint at the reef, its cockpit lights violet in the vault and its right wing turns gold in Baltimore. The finished ship appears beside “You found all three stories!” on the report. Checkmarks convey the same progress without color. The game reads existing clears, so the emblem survives replay and sync. Returning to an already cleared stop is labeled Replay.
- **Flat-screen visuals.** Three original recursive skies frame twelve new 3D landmarks and vehicles. Each new city has its own signs, lighting, enamel reflections, distance haze, victory colors and themed crystal climb. At medium or higher quality, locally drawn cut gems appear as the model textures load. A ring shows the landing at a reachable zip and the meter shows the extra charge. Reduce Motion suppresses moving exhaust. The new visuals are in Alpha only.
- **Quest.** The cockpit lenses take the city’s color and signal a new charge. The far mouth anchors the zip sound. The arrival label waits out the transition fade, the active zone has a dark outline behind its white rim, and the nearest 25 metres remain clear. One-handed mode avoids sending the same vibration twice to one pad. Reduce Motion gives one gentle landing cue. The flight uses the earned bonus grade without adding a sixth campaign cusp. Headset settings have larger targets for coarse pointers.
- **Compatibility.** The Apple cartridge file was regenerated from TypeScript with `npx vite-node scripts/cartridge-native.ts --write`. Toronto’s cartridge, the five-cusp ending, the hands-free routine, spoken lines, Health prompt, ML2 format, zoom guards and `mouthlife-shell-v8` remain in place. The new labels and stories use the existing language catalogs. Store version numbers were left alone.
- **Music.** The six songs from the [second set of briefs](docs/music/v3-alpha-suno-take-two.md) now play in journey order on the flat editions and on the website’s Quest build. Each bonus flight has its own track and uses the existing camera timing. Standalone Quest keeps its synthesized score.

### Low graphics and the first canal lock

On Low, all three new stops keep the recursive sky behind the drawn buildings, plus cut gems on colonies and beacons (`c4040051`). The spiked ring on sugar helps distinguish it from a yellow colony in Prism Vault. The browser draws the sugar rings in a single batch on Low and holds them still with Reduce Motion. The Apple game already had those rings.

A Low start uses a 1024 × 256 sky, one quarter of the pixels in the original 2048 × 512 strip. It uses the same compressed source file. The browser keeps the first loaded image until you leave the city, even if quality changes. If the browser starts offline, the drawing stays visible and the next quality change retries the image.

| Low graphics in Chrome at 390 × 844 | Draw calls before → after | Triangles before → after |
| --- | ---: | ---: |
| Geyser Reef | 39 → 38 | 76,182 → 77,192 |
| Prism Vault | 38 → 37 | 74,866 → 76,140 |
| Baltimore | 41 → 40 | 84,704 → 85,978 |

These samples are from the opening seconds before the crystal upgrade below. The reduced-motion desktop run showed the same counts. Accra and Toronto kept their original counts. The browser loaded the sky without a 3D city kit on Low. These measurements describe rendering work at one point in play. They do not predict frame rate.

A foreground tooth hid one wing of HYDRA-II at College Wharf on both phone renderers. The ship now faces the first lock with both wings in sight (`ec88d7b7`). The Quest route starts at the same point and retains its own view toward the riverboat. In the new regression test, the opening three seconds of auto-scrub leave the gums calm. Move toward the gap and the zip hint appears.

### Finding HYDRA-II behind a tooth

As you approach a lock, the foreground tooth used to hide the brush. On the three new flat-screen dives, the hidden part of the ship now appears in teal on the enamel with a dark outline and a gold brush tip (`9a5b9cb7`). The outline follows your steering so you can see where the brush points. The camera, solid walls and floss range stay the same. The effect has no flashing or automatic animation.

The web and Apple shaders use the same shape. We checked the effect on phone and desktop, including Low, Medium, Ultra, Reduce Motion and 2× zoom. On the iPhone 17 simulator, a separate test copy placed the ship at the crossings in each city. Those placements were for testing. The Star Dock update below later changed the vault’s starting position. Browser checks also tapped the on-screen Floss control out and back at the southwest reef gap, the vault drop and the pier. Each first crossing added six percentage points of Surge. The return added none.

| Chrome at 390 × 844, Medium | Pixels changed by the outline | Draw calls with and without |
| --- | ---: | ---: |
| Geyser Reef, facing west beside the island | 6,835 | 39 |
| Prism Vault, approaching the drop | 2,732 | 43 |
| Baltimore, approaching the first lock | 2,426 | 45 |
| Baltimore, beside the lock wall | 5,766 | 44 |
| Accra | 0 | 30 |
| Toronto | 0 | 24 |

Each comparison used three renders of one frame, switching the outline off and back on. The first and last renders matched pixel for pixel. The count includes a pixel if a color channel changed by more than 24 out of 255. All counted changes lay within 92 pixels of the ship’s center. The effect adds work to nearby wall pixels, so a real phone is still needed to measure sustained performance. Browsers that fall back to the shared enamel shader can play without the outline.

### Seeing where a zip leads

In the three HYDRA-II cities, the gold arrow on the Zip prompt points through the gap. It reverses when you land. When the landing ring would touch the controls, it fades out over the last 16 pixels of travel and leaves four pixels clear. The arrow stays visible even at 2× zoom. The ring still marks the real exit wherever it fits. The camera, touch targets, manual aim and charge rules are unchanged (`56a85bf2`).

At 390 × 844 the controls started at y = 750. At the vault drop the lower rim would have reached y = 802 at 1× and gone off screen at 2×. It stayed hidden at both zooms. The first Baltimore landing remained visible with its rim at y = 690.

- The browser showed the correct arrow at all 11 gaps in both directions at 1× and 2×, covering 44 approaches. Toronto and Accra retained their original prompts.
- At the reef, vault and pier, the browser crossed and returned at 320 × 568, 390 × 844, 844 × 390 and 1280 × 720. The first crossing added six points of Surge. Going straight back earned no second bonus.
- In Spanish and German at 320 × 568, the test used click-only activation on the prompt and a touch on Floss to return. The prompt and its accessible direction were translated. Actual screen reader speech and navigation remain untested.
- The iPhone 17 simulator showed the vault at both zooms, the upward return, the westbound reef crossing and the first canal lock. A separate debug copy placed the ship at each approach.
- The initial full web run caught a change in the order of the frame timing arguments. Restoring their original positions satisfied the existing quality governor check. No assertions were relaxed.

### Reading the next move on a small phone

On a 320 × 568 screen, Prism Vault used to show just “Crack…” between Zoom and the timer. The full instruction now fits above the zone bar in the three new cities (`b8867ac8`). The same layout applies to phones held sideways. The objective gets 290 pixels across instead of 52 in the 320-pixel example. Home, Pause and Zoom keep their positions. The optional auto-scrub indicator has its own space so it cannot cover the clock.

The browser check put seven goals in copies of the rendered HUD at 14 viewport sizes, three text sizes and ten languages. All 2,940 combinations fit without clipping or overlapping the clock, cleanliness percentage or zone bar. We also played the three crossings out and back with Larger text in Spanish and German. In both languages the vault instruction fit on two lines, and the Zip prompt stayed clear of the controls at both zooms.

### Taking HYDRA-II into the next world

The browser flight now holds Earth in view until the cut, then comes down behind HYDRA-II (`45bb43a2`). In a 390 × 844 phone viewport at 1×, the old camera lost both subjects near the cut. As the reef appeared, the ship’s center was 401 pixels below the screen. It now lands in view at y = 504. The vault and Baltimore start at y = 466 and 385. The 1.35-second flight ends at the usual playing angle. Reduce Motion goes straight to the stage. The original five approaches, Apple flight and Quest transition are unchanged.

Look for the mint wing you earned at the reef when you enter the vault. On the way to Baltimore, the violet cockpit lights up too. The emblem comes from the victory report and travels with a short clue on phones. Desktop shows the whole challenge. The next move takes priority over the arrival message. On a fresh device, the first movement reminder waits for the zip and its reward to finish.

- We sampled 90 frames across three cities, two zooms and three screen sizes, including both sides of the cut. Twelve further samples checked Reduce Motion at 320 × 568. We seeded the first four clears, forced test wins and skipped the shows. The buttons took us from the original ending through all three arrivals to a Baltimore replay.
- The browser layout checks covered 1,350 arrivals and 1,350 Pause headers across 15 sizes, three text settings and ten languages. The German vault name used to run 55 pixels under Resume on a 320 × 568 screen with Larger text. The title now wraps above the controls when needed (`7e151001`). All combinations fit. In separate play checks the Spanish and German movement reminders fit after a real zip earned six points of Surge. The full vault instructions also translate in Pause.

### What the geyser changed

The reef now calls out its own eruptions and tells you when a spring or Surge coats the brush (`7e151001`). Watch the brush timer run down, then check how much armor you kept. On phones the detailed browser readout is in Pause. The native iPhone app shows both numbers while you play. The reef no longer borrows Accra’s hibiscus and Miswak prompts. Neither the coating rules nor the score changed.

- In Chrome we checked English at phone and desktop sizes, German at 320 × 568 and French at 390 × 844. We positioned the craft on a spring, moved away, waited for the eruption, sent a blocked-scrub event and filled the meter to try Surge by touch or keyboard. Armor rose to 6%, stayed there after the nine-second brush expired and reached 18% on Surge. Accra kept its original feedback.
- A temporary iPhone 17 simulator showed the reef’s idle badge and eruption. A separate debug launch placed the craft on a spring to check the active timer. The simulator also opened Accra with its original craft. The position override was confined to a disposable copy.
- The helper callout test caught an early city lookup while the HUD was connecting its event handlers. The HUD now consults the current city when a relevant event arrives. The original test and the full repeat passed.

### Flying the ship you earned

In the flat-screen game, HYDRA-II now wears the three colors from the victory report during play and in the 3D victory flight (`08f35115`). Finish Geyser Reef for a mint left wing. Prism Vault fits a faceted violet rim around the cockpit glass. Baltimore turns the right wing gold. Turn toward the camera and the wings trade places on screen. Replay the reef after Baltimore to see all three together. The braces now reach from the wings into the hull.

Each part follows its own saved discovery. An unlocked city alone leaves it unpainted. The report still names the three stops and marks each clear with a check. The colors are decorative and give no extra power. We kept the glass, the Surge Core, the jets and the brush clear of the new trim.

On this Mac, open `reports/vr-gate/overnight-local/alpha-preview.html` for the picture gallery. Its HYDRA-II tab shows the game at 2× with the craft facing away, using a test save for each step of the journey. The gallery is local to this checkout.

| Chrome at 390 × 844, Medium | Pixels changed by earned colors | Draw calls with and without |
| --- | ---: | ---: |
| First vault dive after the reef | 1,328 | 37 |
| First Baltimore dive after the vault | 1,360 | 39 |
| Baltimore replay with all three discoveries | 2,134 | 39 |
| Back at the reef with all three | 3,903 | 37 |

We drew the same frame with the earned colors, without them and with them restored. A change counted when any color channel differed by more than 24 out of 255. In 33 comparisons the restored frame matched exactly. Draw calls and GPU geometry and texture counts stayed level. The vault rim adds 32 triangles to the existing wing mesh, bringing it to 1,592. The two wing colors add none.

- The checks included all eight combinations of clears, a reset, Toronto and Accra. We also compared 24 launches against the earlier build at 320 × 568 on Low, 390 × 844 on Medium and 1280 × 720 on Ultra. Draw calls matched on each pair. Keyboard steering with Reduce Motion turned the ship while the jets stayed off.
- The browser test at phone size used the next-city buttons and forced wins to follow the marks from the fifth city through Baltimore and Replay. The iPhone 17 simulator used the app’s debug win option. We checked both wing colors and the cockpit on the reef replay at Low and Medium, then verified Toronto still used the original craft.
- Two tests inspect the source of the Apple launch calls. The new marks argument changed the text they check. The updated checks still require the quality choice and pause reset before mounting the stage, and distinguish the arcade and rescue calls.

### Remembering the way back

Try a gap in Geyser Reef, then turn around (`cf52ea7f`). The arrow now points back with a check beside it. The check means you’ve crossed that gap during this dive. The first crossing in either direction shows a count, even with a full meter. Cross every gap in one dive to see “All gaps explored!” There are four on the reef, three in the vault and four in Baltimore. Exploring every gap is optional. The count resets when you dive again. Scores, saves and win conditions are unchanged.

In the HYDRA-II cities, the browser now says “Surge Full” only when the meter is full. We caught the old message at 30.36% on the reef. On the same return trip with HYDRA-II the meter now stays at 30% without that message. A trip back through plaque still counts toward Surge. We saw 3.24 points in the vault and 3.12 in Baltimore. Both displayed +3. An independent review flagged a case where breaking a dome could hide the last crossing. A regression test now covers that combination. The toast celebrates the crossing and a separate label confirms the dome broke.

- **Browser play.** We placed the craft at the approaches, then used the Zip prompt and Floss controls for 54 crossings in phone and desktop viewports. In a separate run with a full meter, we tapped through all 11 gaps both ways. Each counted once and gave no extra charge. We also checked 44 approaches across two directions and two zoom settings. Toronto and Accra kept their original prompts.
- **Readability.** In Chrome at 320 × 568 with Larger text, all ten languages fit the return prompt, count and completion message. We tapped through Baltimore’s first lock and previewed the final message in the same spot. Chrome’s accessibility tree exposed the direction and crossed status together, then removed the hidden button when we moved away. A screen reader on a physical phone remains to be checked.
- **Apple.** The Swift tests covered the same 11 gaps in both directions and reset on replay. An isolated debug build on a temporary iPhone 17 simulator placed the craft at one opening per city and fired Floss at five seconds. The check and crossing count appeared in all three. The test positioning and timing stayed in the scratch copy.

The local gallery now includes **First crossing**, **Return trip**, **All gaps** and **iPhone return**.

### The crystals on a phone

Low graphics used to show blue shards even after you earned HYDRA-II. Now the reef, vault and canals each have a tall cluster of lilac crystals inside the spiked ring (`37dc297b`). The ring and the way Floss breaks the sugar stay the same. Open **Crystals on Low** and **Before on Low** in the local gallery to compare the same views in the phone browser. **iPhone crystals** and **iPhone before** show the native game.

We reused the existing Quest model. It has 600 triangles per cluster, compared with 200 for the old shards and 3,000 on Medium. The compact mesh and two 512 × 512 textures total 115,800 bytes. Starting on Low loads those three files without fetching the full ship, germ or colony models. The first browser build imported the files directly from Quest and failed the isolation test. The browser now ships its own copies. A new test checks that they match the files used by Quest and Apple byte for byte.

| Crystal comparison before the Star Dock change, Chrome at 390 × 844 on Low | Draw calls before → after | Triangles after | Added triangles |
| --- | ---: | ---: | ---: |
| Geyser Reef | 38 → 38 | 78,392 | 1,200 |
| Prism Vault | 37 → 37 | 77,740 | 1,600 |
| Baltimore | 40 → 40 | 87,578 | 1,600 |

- **Play.** We positioned HYDRA-II near each of the 11 crystals and tapped Floss at 2× zoom. Each tap removed the target and its ring. We checked both phone sizes, desktop, normal and reduced motion, and compared the Low result with Medium and Ultra. Toronto and Accra kept their original Low shapes.
- **Recovery.** A blocked texture, a damaged mesh and a simulated shader failure each left the old shards and ring visible. A late load stayed out of Toronto. A fresh dive restored the crystals. Switching Low → Medium → Low showed one set at a time. After three trips to the vault, each return Home reported the same 73 geometries and 27 textures.
- **Apple.** On an iPhone 17 simulator we compared all three cities before and after the change. Removing the compact normal map from a temporary test app brought back the old shards on Low. Medium still drew its full model. Physical phone performance remains unmeasured.

### Your first cut in Prism Vault

At Star Dock, the first shield used to sit at the bottom right of the phone screen, partly hidden behind the Floss button. Now you arrive with the mint wing you earned at the reef, looking straight through a blue glass dome at a gold gem (`7a4fc21c`). You can take a moment to look around without the brush bouncing off the shield.

**Try three taps of Floss without moving.** The first tap opens the middle. The next two turn the ship left and right to cut the sides. The thin gold edges show where the glass broke. Move up to the ring and Floss around the edges before scrubbing. The local gallery has **At Star Dock**, **Three taps** and **iPhone glass** views.

- **Aim.** After the first cut, Smart Floss used to fire through the same opening. In the vault it now keeps a useful heading or finds intact armor ahead (`ceaad376`, `7a4fc21c`). It checks how far the shockwave at the end of the thread can reach. Manual aim, the priority of zips and crystals, cast length, cooldown and scoring stay the same.
- **Reach.** A separate grid check sampled 10,248 follow-up decisions around the four domes. It compared the chosen directions with the remaining armor and applied every suggested cast. All 3,610 unchanged headings and 3,478 turns hit armor. In 3,160 cases the helper found no viable shot and left aim alone. A single-cell check also passed at the exact 6.25-unit reach and just inside and outside it.
- **Play.** At the new starting position, the three inputs broke 218, 20 and 20 armor cells. We used the on-screen button at 320 × 568 and 390 × 844, repeated the larger phone test at 2× and used E on desktop. The tests covered normal and reduced motion. The browser kept Earth or the ship in view in all 30 sampled flight frames. At 2× the outer wing tips can extend past the sides of a narrow screen.
- **Glass.** The four vault shields now share one draw call on the web. On Low the old version showed only a floor marking. Medium drew 4,320 triangles for the four rounded shells. The faceted version uses 648 across all four and skips the draw after the last break. Station Aurora keeps its own animated glass.
- **Recovery.** A simulated shader failure left the full floor marking visible. We changed quality during loading, left for Toronto during a delayed load, broke all four shields with Surge using test placements and a refilled meter, and switched between Aurora and the vault three times. Geometry and texture counts settled at the same values on each return.
- **Apple.** The first simulator pass showed intact glass above a cut in the floor. SceneKit now refreshes the shared surface texture when armor changes. We saw the openings on Low with Reduce Motion and on Medium with normal motion. A temporary iPhone 17 simulator build supplied the three presses at 6, 8 and 10 seconds.
- **Quest.** The cockpit route now starts at the same dock and looks between the dome and the satellite. The glass artwork above is for the flat-screen game. The existing headset renderer keeps its own shells.

| Same approach to Star Dock in Chrome at 390 × 844 | Draw calls before → after | Triangles before → after |
| --- | ---: | ---: |
| Low | 40 → 41 | 81,426 → 82,074 |
| Medium | 39 → 39 | 127,158 → 123,486 |

We measured the full frame from the same spot on the way to the shield, at x = 10 and z = 23.55. A real phone still needs a sustained frame-rate check.

### When the reef erupts

At the bend in Coral Hook, look for the blue gem in the pink pool. At 12 seconds, five coral jets arc around the gem as the acid returns (`9efc13d9`). The spray leaves the center open so you can keep steering. Seal a district and its geysers fall quiet. On this Mac, see **Geyser burst** and **Reef on iPhone** in the gallery.

- The five basins use the same clock as the acid wash. The initial acid and the small puddles left by germs give no false signal. Pausing freezes the spray. Reduce Motion holds one shape and fades it in and out. The existing text and sound still cover off-screen pools.
- Chrome showed the first natural burst at 12 seconds on Low. Other runs shortened the wait to compare the same moment across screen sizes, zoom levels and quality settings. We tested the center and both ends of the reef, stood inside a pool, sealed the middle and then all three districts, and paused through a burst.
- The whole web effect costs one extra draw for up to 1.6 seconds per wash, with 1,200 triangles and no new textures. At the same spot on Medium, Chrome at 390 × 844 went from 39 calls to 40. Repeated bursts and city changes kept resource counts stable. A failed shader warm-up left the existing cues intact. A late load went away after a switch to Toronto.
- The first iPhone simulator captures showed square edges around the spray. The corrected SceneKit shader blends the droplets with the background. We checked the rising and falling jets on Medium and the same still pose at two points in a wash on Low. A temporary build positioned the ship, advanced the first burst and held the simulation for each capture. The simulator logged SceneKit type warnings also seen on the previous build.
- The spray is specific to the flat game. Quest retains its own renderer. No changes to acid strength, pulse timing, fluoride duration, scoring or saves.

### Rolling germs on Low

The germs that emerge from sugar after the credits now have faces inside ridged green wheels on Low (`a7e9352e`). Each wheel turns as the germ travels. Reduce Motion stops the spin. On the reef, wait a moment for the first germ to come out of the sugar. Try lining it up with the crystal and tapping Floss once. The original five cities keep their Low graphics.

Open **Rolling germs** or **iPhone germs** in the local gallery for a side-by-side look at the old beads, the new wheel and Medium. We used the existing 900-triangle Quest model. Its mesh and two shared 512 × 512 textures add 150,008 bytes to the flat game. On both web and Apple the wheel uses the same axle height and ground clearance as the larger model.

- **What we saw.** The germs spawned in all three cities. For repeatable comparisons we also placed one beside the ship and held the camera still. We compared 1× and 2× views, watched the wheel turn, checked the icy tint when stunned, and repeated with Reduce Motion. On the iPhone 17 simulator, a test copy held one germ in view per city. A second copy without its normal map restored the old beads and kept the new crystals.
- **Cost.** Chrome at 390 × 844 on Low drew one fewer batch and 20 fewer triangles with a single germ in each city. With 12 germs placed on the reef, total draw calls went from 41 to 40 and triangles from 89,450 to 89,210. The new model used one extra geometry and two textures. These counts do not measure the cost of shading on a physical phone.
- **Recovery.** We blocked a texture, damaged a mesh and simulated a shader failure in separate browser tests. Each time, the original beads remained visible and the crystals still loaded. A late wheel stayed out of Toronto. Going Low → Medium → Low kept one model per germ. On three trips back from the vault, Home returned to 74 geometries and 27 textures each time. Two tests failed on the first run because their shared test scene skipped initialization. It now starts with empty slots for both models. A separate test checks independent retries and disposal.

### What your Floss hit

One phone capture showed “Floss cut 1 plaque bridge!” after breaking a crystal. The message used the score counter, which combines crystals and bridges. A germ alone could also produce “No hit”. The three HYDRA-II stages now announce a shattered crystal in the live status message. If one cast hits several targets, only the actual bridges count toward the bridge message. A germ pop no longer triggers a miss hint (`7ff0cb1e`). Scoring, Surge awards, zip progress and dome priority stay the same. The native Apple game did not use the incorrect bridge message.

- The **One Floss tap** gallery shows a crystal and a stunned germ lined up for a single hit. We positioned the ship and the germ, then used the on-screen button or the E key in all three cities. Each cast shattered the crystal and popped one germ. The translated status fit in English at 390 × 844 and 1280 × 720, Japanese at 320 × 568 and Spanish at 390 × 844.
- From the normal starting point in Geyser Reef, we tapped Floss once without steering. All ten language settings showed the crystal message and the correct rounded gain of 19 Surge at 320 × 568 with Larger text. The two lines fit without overlap.
- In a separate phone pass with a full meter, four casts in a row hit a crystal, a germ, empty space and a test bridge. Only the empty cast gave the miss hint. Only the last one named a bridge. The regression test also covers a bridge and crystal together, a brush hit and a zip through armor.

### A flower for every helper

On your first trip beyond the credits, look back after you scrub a glowing ring. The crystal gives way to a flower with pearl petals, a gold center and a fine gold band (`e686d2ab`). The tips match the discovery you can earn for HYDRA-II. They’re mint on the reef, violet in the vault and amber in Baltimore. The original five cities keep their own look.

- **Playing it.** We placed the ship next to a sleeping helper in each new city and steered with the virtual stick. Each patch started at zero, crossed the existing 85% threshold and produced one restoration and one flower. We repeated the route in Chrome at phone and desktop sizes. Reduce Motion kept the model still. At 320 × 568 and 390 × 844 the three sleeping targets matched the earlier Low captures byte for byte.
- **On Apple.** We compared Low and Medium in all three cities on an iPhone 17 simulator running iOS 27.3. An isolated copy held the camera still and showed restored colonies. The old bright ring covered the gold band, so it now disappears when the flower is ready. Removing a texture brought back the ring and shards. SceneKit logged a texture type warning during simulation. Both tiers rendered the petals and rim. Physical phone performance remains unmeasured.
- **Drawing cost.** The Low flower uses the existing 500-triangle Quest mesh and two 512 × 512 maps, 73,580 bytes together. In matched 390 × 844 Chrome views, one restored helper saved 52 triangles in every city with the same draw count. With all nine helpers restored on the reef, draws fell from 38 to 37 and triangles from 77,168 to 76,700. The new batch holds two more textures.
- **Stress and recovery.** A test scene held 16 flowers, 12 germs, three crystals and a geyser burst together through Low, Medium and Low again. The skyline kept its loaded buildings until exit. A fresh reef started with nine sleeping helpers. When we blocked a texture, corrupted a mesh or simulated a failed shader warmup, the original crystal and halo stayed visible. A late download stayed out of Toronto. Three returns from the vault settled at 74 geometries and 27 textures on Home.

### Where the next Colony arrow points

When we scrubbed a patch in Prism Vault, we saw a navigation problem. An arrow to a distant colony sat across the flower we had just earned. In the three HYDRA-II cities, edge arrows now move clear of the nearest visible flower within four world units (`e83723e4`). If no other position fits, the browser keeps the arrow in place so you still know where to go. Pins on visible targets keep their anchors.

At 390 × 844 and 2× zoom, the upper arrow moved from rows 336–357 to 249–270. Both arrows stayed visible at 1× and 2× in the two portrait viewports. The 844 × 390 landscape and 1280 × 720 desktop checks kept the same positions as before. At 320 × 568 with Larger text, the arrows cleared the flower in all ten language settings at both zoom levels. See **City flowers**, **Before and after**, **iPhone flowers** and **Next colony** in the local gallery.

One run during the Apple builds exceeded the 40 ms wayfinding test limit and timed out a Vitest worker. The six wayfinding checks passed in isolation and both complete reruns passed with the existing limits. The arrow change affected the browser HUD and its tests only.

### The three victory fireworks on a phone

At 11 seconds, Geyser Reef draws a spiral, Prism Vault draws a diamond and Baltimore lights a lantern. The right point of the diamond used to leave the frame during the camera sweep. In `e7f1074d` the new emblems drift gently toward the center as they approach the edge of a portrait screen. Web and native Apple share this adjustment. It preserves the shape, camera movement and timing. The original five celebrations keep their existing positions.

A test projects the horizontal bounds of each new outline every 50 ms while it is visible in six portrait sizes, with Reduce Motion on and off. It caught the cropped diamond and a second problem on the reef with reduced motion. In a temporary iPhone 17 simulator, a test copy of the game held the vault at 11 seconds with each setting, the reef at 11.8 with reduced motion and Baltimore at 11. All three emblems fit in the captured frames.

### WebGL work saved during victory

In `e14aab88`, a single-city scene builds just the props it uses. Empty bead and meteor batches stay idle, and the renderer uploads only the active part of each buffer. The tunnel used to send 16,800 bytes of tooth data every frame before the tunnel even opened. The shared credits still have all the props.

These are bytes sent through WebGL `bufferSubData` in one sampled frame before and after the change. The test ran Chromium with software WebGL at 390 × 844 on Low. The figures measure upload volume. A physical phone is still needed to check frame pacing.

| Victory | 11 s · fireworks | 18 s · skyline | 28.8 s · tunnel |
| --- | ---: | ---: | ---: |
| Geyser Reef | 73,392 → 56,304 | 17,312 → 224 | 17,568 → 9,120 |
| Prism Vault | 29,008 → 11,944 | 17,312 → 224 | 17,568 → 9,120 |
| Baltimore | 78,656 → 58,756 | 21,872 → 224 | 22,128 → 9,120 |

The comparison used test wins, a held clock, fixed caption transitions and repeatable stardust. All 57 captured frames matched pixel for pixel after the upload optimization at 390 × 844 Low, 320 × 568 Low with reduced motion and 1280 × 720 Medium. The separate framing fix changed only four of those captures, all new-city portraits at 11 seconds. The number of bytes uploaded stayed the same across all 95 sampled combinations after that fix. The local gallery passed 40 views at two screen sizes.

### A lighter trip through the credits into HYDRA-II

On the first Station Aurora win, the game prepares all five skylines so the credits can visit them without stopping the song. Their meshes used to store the same corner for each triangle touching it. In `9d9de254` a window shares corners within its face and within its walls. The darker edges, separate lights and moving parts keep their own shading. The waterfront also calculates the outline and lighting of a repeated prop once for all 15 placements.

| Scene on Low | Geometry bytes before | Geometry bytes after, including indices | Triangles in both |
| --- | ---: | ---: | ---: |
| All five credit cities | 3,920,880 | 1,629,244 | 32,674 |
| Geyser Reef | 764,400 | 311,860 | 6,370 |
| Prism Vault | 416,040 | 181,642 | 3,467 |
| Baltimore | 699,480 | 295,374 | 5,829 |

The five city meshes went from 98,022 vertices to 35,830. At 390 × 844 on Low, cumulative WebGL `bufferData` uploads for the combined show by the fifth credit sample fell from 6,630,336 to 4,338,700 bytes. The buffer figures exclude temporary JavaScript arrays, textures and driver overhead. Rebuilding the five reliefs in isolation took a median 9.1 ms before and 6.5 ms after across 22 timed iterations following three warmups.

Four pairs of fresh Chromium launches alternated the builds at 390 × 844 on Low, with the default GPU stardust active. Each started with four cities cleared in a test save, forced Station Aurora’s first win, used both Skip buttons, chose **Keep exploring** and triggered a reef victory. Median setup time for the five reliefs went from 15.6 to 12.2 ms. The median longest frame gap behind the opening victory card went from 157.15 to 153.4 ms. The same measure stayed close to 30 ms during the move from the invitation to the reef (29.9 vs 30.25 ms). The reef victory’s skyline setup fell from 2.85 to 1.85 ms. Building the room reflection map alone still took 28.45 ms during the Station Aurora setup. These small samples use software WebGL on the Mac. They cannot establish a device frame rate.

A separate visual pass held the show clock and captions and used repeatable stardust at 390 × 844 Low, 320 × 568 Low with Reduce Motion and 1280 × 720 Medium. It included all five flyovers, all three new cities and an extra modeled Accra run with the mountain range. Expanding the indices reproduced every sampled vertex attribute in triangle order. All 67 held screenshots matched. Of three live invitation screenshots, the reduced-motion one matched and two differed in the running background or score. All three offered the same route and advanced to the reef, vault and Baltimore.

The change affects the flat web renderer and its tests. The verified Swift and unsigned Release results from `e7f1074d` still cover the unchanged native tree. Both Quest builds were rebuilt and each matched its preceding 172 files byte for byte. The WebXR results below cover those identical files.

### A shorter wait for the victory scene

In `f6f529f1` the city card has 260 ms to cover the game before the renderer prepares the stage. That allows 20 ms after its 240 ms fade. The renderer hides the new canvas until it is ready and gives the browser a turn before the first hidden draw. The minimum card time stays at 300 ms. The show clock and song still wait for that draw. The reflection map keeps its original resolution, blur and lighting.

| Opening on Low | Reflection setup before | Card to clock before → after | Longest frame gap before → after |
| --- | ---: | ---: | ---: |
| Station Aurora with credits | 31.3 ms | 451.0 → 401.0 ms | 162.0 → 119.1 ms |
| Geyser Reef | 26.8 ms | 435.9 → 394.3 ms | 148.2 → 95.4 ms |

These are rounded medians of four pairs of fresh Chromium launches at 390 × 844, alternating the order of the builds. Each test forced the first Station Aurora win, skipped into and out of the credits, chose **Keep exploring** and triggered the reef win. GPU stardust was active. A browser frame callback ran between preparation and the hidden draw on all eight new openings, compared with none before. Browser scheduling can vary. The reef reflection work itself still took about 26 ms. The measured gain came from starting work earlier and splitting the long task. Software WebGL on the Mac still showed gaps over 90 ms.

For the picture comparison we held the clock, captions and stardust at matching moments. All 128 victory and ending frames matched pixel for pixel across 390 × 844 Low, 320 × 568 Low with Reduce Motion, 1280 × 720 Medium and the extra Accra model check. These include the ship, prize, reflective water and five flyovers. The three live invitation captures differed in the running background or score. All three routes still led through the reef and vault to Baltimore.

We also held the two tasks apart to test Back, app suspension, motion changes, an interrupted opening, an ending replay and a lost WebGL context. The card stayed visible and WebGL loss continued in 2D. A subsequent show recovered 3D. An isolated no-WebGL launch and seeks in both tasks passed. This change only affects the flat web overlay and tests. Both Quest builds again matched their 172 files each. The previous WebXR, Swift and Apple Release checks still apply to the unchanged builds or sources.

### Less work while steering HYDRA-II

Even on Low, a spark effect sent all 400 slots to the GPU, or 30,400 bytes per active frame. In `49288f7e` the flat game sends only live sparks in the original blending order. It also limits updates for crystal shards and stage objects to the instances it draws. Quest still uses fixed slots. The spark count, motion settings and soundtrack are unchanged.

| Screen | WebGL buffer updates before → after | Reduction |
| --- | ---: | ---: |
| 390 × 844 Low | 637,052 → 110,600 bytes | 82.6% |
| 320 × 568 Low with Reduce Motion | 615,164 → 105,356 bytes | 82.9% |
| 1280 × 720 Medium | 613,472 → 98,420 bytes | 84.0% |

Each row totals `bufferSubData` across five sampled frames per new city. We steered, scrubbed, wrapped a burst across the end of the pool and triggered a crystal break. The first prototype put sparks on the wrong side of the wake. Warming one parked spark restored the original depth. An Accra retest also exposed a difference in the random samples reaching the renderer. With a separate repeatable stream for graphics, the 45 new-city frames and 15 Accra controls matched pixel for pixel in both the browser screenshots and WebGL canvas. Draw counts and live particle states matched. A separate run checked empty batches, Low through Ultra, a lost WebGL context, the pause and the return to play.

| 390 × 844 Low | Median bytes per live frame before → after | Median launch to first render call before → after |
| --- | ---: | ---: |
| Geyser Reef | 38,660 → 6,436 | 79.9 → 86.1 ms |
| Prism Vault | 43,524 → 7,044 | 44.8 → 48.1 ms |
| Baltimore | 43,524 → 7,120 | 50.5 → 44.7 ms |

In three live runs per build, we measured updates between 1.6 and 3.9 seconds in Chromium with software WebGL on the Mac. Median frame spacing stayed around 16.7 ms. The benefit was lower upload volume.

The launch column comes from four more pairs of fresh sessions, alternating which build went first. The reef and vault took about 6 and 3 ms longer respectively, while Baltimore started about 6 ms sooner. The ranges overlapped in every city. At the reef, mounting the stage took 36.2 ms, including 6.3 ms for shader preparation. That leaves much of the opening wait outside the stage builder. The unchanged Apple sources retain the previous Swift and unsigned Release results.

### A quicker start for the three dives

In `6a3f1ca0` the game fills the playable surface and walls one row at a time. It checks fissures, tender margins, floss gaps and domes only where each can reach. Every cell still uses its centre to decide which features apply. The camera, controls and dive timing are unchanged.

| Stop | Surface grid on Low | Launch at 390 × 844 | Launch at 320 × 568 | Launch at 1280 × 720 |
| --- | ---: | ---: | ---: | ---: |
| Geyser Reef | 23.3 → 3.2 ms | 82.6 → 74.9 ms | 83.8 → 76.1 ms | 77.4 → 72.2 ms |
| Prism Vault | 13.6 → 2.2 ms | 51.1 → 36.6 ms | 51.2 → 40.2 ms | 37.4 → 30.7 ms |
| Baltimore | 21.6 → 3.3 ms | 47.1 → 41.5 ms | 49.1 → 39.9 ms | 40.5 → 36.2 ms |

**Launch** measures the median wait from requesting a city to its first render call in Chromium with software WebGL on the Mac. We alternated builds across six pairs at 390 × 844 Low and four pairs each at 320 × 568 Low with Reduce Motion and 1280 × 720 Medium. Every fresh session opened the reef first and then visited the vault, Baltimore and Accra.

**Surface grid** shows the median from three separately timed runs per build at 390 × 844. Before the change, the reef’s grid took longer than the enamel floor (14.4 ms), sculpted teeth (1.2 ms), gum (1.5 ms), skyline (2.7 ms) or shader checks (6.6 ms). Other work varied. The floor took 18.4 ms on the second build, so only part of the grid savings reached the player.

The 72 held frames included Accra as a comparison. All stage pictures matched pixel for pixel. Two early Earth views differed until the test stopped the clock before the first Home frame. All eight follow-up views matched in the browser and on the WebGL canvas. A separate comparison with `1915859d` covered all nine maps, 600 generated edge cases and repeat loads. Across 1,363,456 cells, the maps, counters and texture bytes matched through flossing, fluoride and zone sealing. The Apple sources are unchanged, so their previous Swift and Release results still apply.

### Faster enamel shading at city entry

The reef’s floor and gum took 19.1 ms to build on Low. Diagnostic runs took 9.8 ms with wall shading omitted and 15.7 ms with tooth seams omitted. In `98935b51` both effects remain. Each column reuses the horizontal distance to nearby walls and the strength of the seam. On the reef this cut full wall distance calculations from 142,545 to 2,365 and seam calculations from 26,276 to 452.

| Stop | Floor and gum on Low | Launch at 390 × 844 | Launch at 320 × 568 | Launch at 1280 × 720 |
| --- | ---: | ---: | ---: | ---: |
| Geyser Reef | 19.1 → 8.8 ms | 75.6 → 67.6 ms | 70.0 → 66.8 ms | 73.0 → 64.1 ms |
| Prism Vault | 8.4 → 4.4 ms | 39.7 → 38.3 ms | 42.9 → 37.9 ms | 31.2 → 29.0 ms |
| Baltimore | 10.9 → 5.4 ms | 40.0 → 34.0 ms | 37.7 → 38.5 ms | 36.7 → 31.3 ms |

Floor and gum times are medians of three instrumented runs at 390 × 844. The launch columns use separate runs in Chromium with software WebGL on the Mac. We alternated builds for six pairs on Low at 390 × 844 and four pairs each with Reduce Motion on Low at 320 × 568 and Medium at 1280 × 720 with normal motion. The first render call came sooner in 32 of 42 comparisons. At 320 × 568, Baltimore’s median was 0.8 ms slower, with each build ahead twice.

All 72 held frames matched pixel for pixel in both the page and the WebGL canvas, including Accra as a control. All 1,246 geometry buffers matched byte for byte across 88 builds covering the nine maps, sculpted teeth with and without the arch, fallback ridges and boundary cases. The unchanged Apple sources retain the previous Swift and Release results.

### Entering the next city

The extra work followed the second dive even when we opened Prism Vault first. On Low, the fins, jet wash and crystal rings need their own checks after they first appear. We kept those checks. Each dive also linked the same two skyline programs again, one for the screen and one for the glow.

In `21f8d104` the renderer keeps a single untextured material until the next city finishes its shader checks. The renderer releases the old geometry, lights and pictures as soon as you leave. Reusing the material itself changed the draw order and shifted some colors by up to two values out of 255 in two desktop views of the vault. Giving each city its own material restored the draw order while preserving the linked programs. At startup and on Low, the hidden shadow check also needs only a 1 × 1 target in place of 1024 × 1024. Medium and Ultra stages use their normal 1024 and 2048 maps.

| Stop | Shader check at 390 × 844 | Launch at 390 × 844 | Launch at 320 × 568 | Launch at 1280 × 720 |
| --- | ---: | ---: | ---: | ---: |
| Geyser Reef | 7.6 → 7.7 ms | 69.3 → 69.6 ms | 69.1 → 69.7 ms | 65.8 → 68.5 ms |
| Prism Vault | 13.3 → 10.8 ms | 44.6 → 40.5 ms | 43.2 → 36.9 ms | 29.6 → 27.1 ms |
| Baltimore | 7.1 → 3.9 ms | 38.0 → 33.0 ms | 38.7 → 35.6 ms | 34.1 → 28.1 ms |

These medians compare the preceding Alpha with this change in Chrome using software WebGL on the Mac. We alternated builds across six pairs on Low, four on Low with Reduce Motion and four on Medium respectively. Every run opened the reef, the vault and then Baltimore. The two later stops each saved two links in all 14 pairs and kept every draw. Their shader checks finished sooner in 28 of 28 comparisons. From requesting a city to its first render call, 27 of 42 launches were quicker. The vault and Baltimore started sooner in 21 of 28 pairs. The reef had no prior skyline to reuse. Its median rose by 0.3 ms on the larger phone layout, 0.6 ms with Reduce Motion and 2.7 ms on desktop. An earlier prototype took 2.75 ms longer to enter the vault at 320 × 568. The final build entered 6.35 ms sooner at that size.

In a separate test, we opened the vault first at 390 × 844 on Low. Median launch times were 68.6 → 68.8 ms across eight pairs before the detailed surface arrived and 66.1 → 67.8 ms across four pairs after it arrived. Neither first-launch comparison showed a speedup. Both builds still linked two skyline programs when the vault was the first city.

All 72 held views across the three new cities and Accra matched pixel for pixel in the page and the canvas. We checked both software WebGL and Chrome’s Metal backend on the Mac. The 144 images on each render path matched their own baseline. After each of three circuits, Home showed 62 geometries, 19 textures and 77 programs on each renderer. A forced context loss paused the dive and the skyline programs rebuilt on restore. An intentionally broken offscreen shader stopped play and focused the single Reload button. The Swift suite and both unsigned Apple Release builds ran again for this pass.

### The painted ship on Low

In `ef8fc566`, the web, Android and Windows editions use a [compact export](docs/graphics-refresh.md#hydra-ii-on-low) of Jeffrey’s existing Meshy hull. The orange stripe, rinse tank and brush now travel with the wings in Geyser Reef, Prism Vault and Baltimore. The 4,800-triangle hull fits the 16,000-triangle Apple model’s bounds exactly. Two 768 × 768 maps bring the download to 412,114 bytes including geometry. A second Blender export matched all three files byte for byte. No credits were spent. On this Mac, open `reports/vr-gate/overnight-local/facetsky/Meshy-HYDRA-II.html` for 45 pairs of game captures.

- **Playing.** At the vault entrance, 38 draws became 36. All 45 Low views in software WebGL and 24 on Chrome’s Metal backend saved two draws, 154 triangles and three buffer writes each. The painted model and Surge light replace the old body and moving brush. The wake appears on zips and Hydro-Sonic sweeps. The 41 control views of Toronto, Aurora and Medium desktop matched in both the canvas and page screenshots. At both phone sizes, at 2×, on Ultra and with the desktop keyboard, three Floss inputs still cut 218, 20 and 20 armor cells from rest.
- **Finishing.** We triggered test wins on both phone sizes and desktop. The painted ship was drawn during all three flybys and summit scenes. Reduce Motion skips the flyby and still shows the ship at the summit. No additional hull request was made for a victory. With the normal map blocked, the fallback flew the entire show. The original credits and music cues are unchanged.
- **Recovery.** Missing or corrupt files, a rejected warm-up, a late delivery into Toronto, leaving during upload and switching quality all kept a usable ship. Across three circuits the resource counts on Home matched for each city. Prism Vault left 74 geometries, the reef and Baltimore 73 each. All three left 27 textures. The run released 13 warmed or tested hulls and all 26 maps.
- **Rendering.** In Chrome on this Mac using Metal, 390 × 844 on Low, the median times per rendered frame were Geyser Reef 0.60 → 0.60 ms, Prism Vault 0.44 → 0.44 ms, Baltimore 0.46 → 0.50 ms. We alternated the order of the builds over 12 pairs per city, rendering 30 frames of the same turn with a GPU readback at the end of each batch. The test measures rendering work. Physical phone frame pacing remains unmeasured.
- **Other editions.** Native Apple keeps its full Meshy model. Quest keeps its separate cockpit and table view. IWER showed both eyes and the loaded skyline models in all three cities. A regression test steps the game after entering the cockpit and checks that the outer shell stays hidden. We reran Swift, both unsigned Release builds and the selected headless Quest rounds. No hardware session or store release was part of this check.

### Can you see the first lock?

In Chrome on Metal we checked 1,560 views across eight cities. At each of two zoom settings, we sampled the spawn, nine common positions and both ends of every crossing. Layouts included a 320 × 568 phone, a 390 × 844 phone with regular and enlarged HUD text, a sideways phone, a tablet and desktop. These are render tests. We measured the share of paintable ground in the band from the HUD to the controls using the surface mask and terrain depth, excluding ships, prompts and objects from the measurement. The share estimates framing, not the fraction of targets that are reachable.

| 1× start before camera work | Toronto | New Orleans | Tokyo | Geyser Reef | Prism Vault | Baltimore |
|---|---:|---:|---:|---:|---:|---:|
| Sideways phone, 844 × 390 | 50% | 55% | 61% | 70% | 49% | 18% |
| Desktop, 1280 × 720 | 59% | 72% | 69% | 81% | 64% | 21% |
| Portrait, 390 × 844 | 72% | 75% | 70% | 68% | 58% | 36% |

Baltimore’s long banks brought the near teeth right up to the brush. At 1280 × 720 the teeth took 56% of the band. The first steeper camera tests uncovered more ground but cropped out the green bridge. A trial lowering only the teeth still left the sideways phone behind the first cities. The final version pairs a higher view with lower crowns. In Prism Vault a wider shot revealed the violet target but hid the ship at the middle wall. Test the target inside the arrival card at both phone sizes before changing that camera.

### The view over College Wharf

In `3327b4b1` the flat game looks over Baltimore’s banks from a higher fixed position in landscape. The dive and gameplay use the same angle. The sculpted teeth and fallback ridges in the middle of the board are 35% shorter in both orientations. Their feet, widths, the outer arch, the collision boxes and the controls stay put. Swift mirrors both geometry changes and the camera. Quest keeps the original table and cockpit. On web, Android and Windows, the landscape Zip button sits beside the lock and the wide desktop arrival sits above the wings.

| Baltimore at 1× | Ground before → after | Teeth before → after |
|---|---:|---:|
| 844 × 390 | 18.49% → 50.17% | 44.56% → 19.30% |
| 1280 × 720 | 21.42% → 56.61% | 55.54% → 22.52% |
| 390 × 844 | 36.30% → 42.60% | 27.24% → 22.42% |

- In 108 matched 1× views, ground increased and the teeth occupied less space every time. At 2×, 97 views gained ground, ten were unchanged to two decimal places and the southeast corner on desktop lost 1.98 percentage points. On the sideways phone, the gum and unpaintable share at launch grew from 13.25% to 29.93% as the skyline receded. There is room to improve the edges.
- We placed the ship at each approach and clicked or tapped the live Zip prompt in both directions through all four locks at both zooms. The 48 crossings completed on simulated 844 × 390 and 568 × 320 touch screens on Low and a 1280 × 720 desktop on Ultra. We stepped the game clock to isolate the crossings. In two more runs from the unmodified spawn we dragged the movement pad on the sideways phone and used S on desktop. We tapped or clicked Zip at z 8.93 and landed across the first lock at z 13.8 in both cases. The separate completion bot finished Baltimore in 233.0 seconds with 100% clean.
- An early test caught a resource leak when the shared stage builder read a broken host ID during a failed Quest mount. The flat camera now reads its host from the mounted cartridge. The test suite covers both camera paths, the transition, projected landing markers, street props, sculpted and fallback footprints, and Quest resource cleanup after a failed mount. On this Mac open `reports/vr-gate/overnight-local/wharf/Baltimore.html` to compare the captures, including the original cities. Apple builds were checked without a physical device.

### Keeping the wings clear at the harbor

In `3f505b41` the side rows leave 1.80 world units from the closest ship center to the enamel. The wings sweep about 1.73 units in a turn. Each bank now has eight sculpted molars spaced around the lanterns. Only the decorative side rows moved. The walls, steering, aim, lock positions, Quest table and earlier stages are unchanged.

In landscape, the camera slows near either side and leaves extra room for the wings at 2×. The angle stays fixed. Turning the phone during entry now updates the landing view. Eight changes of size or orientation during the dive finished with zero measured drift. On smaller desktops the timer has room beside the city details, and the keyboard controls leave the middle open for the green bridge.

| View of Baltimore | Previous Alpha | This pass |
| --- | ---: | ---: |
| 844 × 390, start at 1× | 50.17% | 52.93% |
| 844 × 390, northwest at 2× | 17.97% | 34.81% |
| 844 × 390, northeast at 2× | 23.56% | 39.33% |
| 1280 × 720, southeast at 2× | 51.52% | 54.32% |
| 568 × 320, southeast at 2× | 64.86% | 51.54% |

These percentages measure paintable ground in the strip between the upper panel and lower controls, before drawing the ship and items. The 844 × 390 opening originally showed 18.49%. Toronto, New Orleans and Tokyo show 50.39%, 55.30% and 61.12% there. All seven other cities matched their recorded starting terrain shares in 21 phone and desktop comparisons.

- **Visibility.** We compared 18 staged positions at both zooms in 11 landscape configurations, including Low, Medium, Ultra, reduced motion and 125% text. A depth check measured how much of the ship the teeth hid. Coverage fell in all 88 corner views. On 844 × 390, the worst corner went from 7.84% hidden to 0.11%. Projected overlap with lower buttons, shortcuts or the pad fell from 159 of 396 sampled views to zero. This checks sampled poses and control bounds. The top panel and temporary messages can still touch the tips of the wings.
- **Tradeoffs.** The ground area between panels grew in 308 landscape samples, stayed level in 44 and shrank in 44. On the shortest phone, more pink gum shows at the south edge to keep the brush clear of the controls. The 768 × 600 desktop gained room between panels, from 116 to 339 pixels at the pier. The portrait camera stayed fixed. Ground area held steady in all 144 portrait samples, but the pad still covers up to 29.4% of the ship at 320 × 568. Local comparison files are under `reports/vr-gate/overnight-local/quay/`. Open `Harbor.html` for the views or run `python3 matrix.py` there for the counts.
- **Play.** Ten browser runs included English, German and Spanish. Each used the zoom button, placed the craft at each approach, then tapped or clicked Zip through all four locks in both directions at 1× and 2×. All 160 crossings landed. We also steered from spawn to the first lock using the touch stick and the keyboard in separate runs. The iPhone 17 simulator showed the opening in both landscape directions at 1×, plus landscape and portrait at 2×. These are simulator and browser checks. We did not test physical devices.
- **Builds.** The final production and test Quest bundles matched the ones used for the WebXR checks byte for byte. The existing music, victory timings, saves, brushing routine and Health prompts stayed unchanged.

### Steering along the south wall in portrait

At the southwest corner in Baltimore, a 320 × 568 phone used to hide 29.4% of HYDRA-II under the controls at 1×. In `8dfc64c2` the camera keeps following the ship a little farther south and eases to a stop. The browser uses the measured top of the controls. Apple uses the height of its controls and the device’s safe area. The angle, zoom settings, teeth, collisions and steering rules stay fixed.

| Southwest corner | Ship under controls before, 1× / 2× | After | Gap above controls now, 1× / 2× |
| --- | ---: | ---: | ---: |
| Phone, 320 × 568 | 29.4% / 11.8% | 0% / 0% | 20 / 32 px |
| Phone, 390 × 844 | 4.0% / 0% | 0% / 0% | 29 / 45 px |
| Touch tablet, 768 × 1024 | 10.5% / 2.6% | 0% / 0% | 42 / 64 px |
| Keyboard, 768 × 1024 | 20.4% / 20.9% | 0% / 0% | 39 / 86 px |

The controls overlapped the ship in **48 of 324 upright views before the change and none afterward**. The tests cover 18 positions at both zooms across nine configurations, including larger text, safe area insets, reduced motion and Low through Ultra graphics. They count the hull and wings, excluding the spray and scrub arc. The closest edge of the ship cleared the control row by at least 20 CSS pixels in these settled views.

The 844 × 390 phone and the 1280 × 720 desktop matched **all 72 earlier landscape measurements**. On the phone, the first green lock is visible at 1× with 52.93% ground, between Toronto’s 50.39% and New Orleans’ 55.30%. Tokyo shows 61.12%. The start and first crossing also matched the earlier portrait captures. Upright, Baltimore still has less open ground at the start than those three cities.

The camera shows **more of the pink bank** at the southwest wall. On the 320 × 568 screen, paintable ground between the panels went from 40.41% to 34.08% at 1×. In a turn the outer wing tips can still extend past the sides of a narrow screen, especially at 2×. Across 192 staged headings at the two corners, control overlap fell from 188 samples to zero. The teeth covered none of the ship in the new samples.

The stick and keyboard took the ship from spawn to the first lock. **All 112 test crossings worked** across the four locks, covering both directions at 1× and 2×. We held the stick south at three places along the wall, including both corners, and sampled every other frame. The controls overlapped the ship in 590 of 792 samples before the change and zero afterward. The ship reached identical coordinates in every matched sample. Mouse aim, steering and release passed at both desktop orientations. Separate iPhone 17 simulator builds started the craft in the same southwest corner on Low at 1× and Ultra at 2×. The brush cleared the stick in both. These checks do not cover every transient camera effect or a physical handset.

The first run hit timing limits in three tests with browser captures and simulator builds running alongside the suite. The complete suite passed after separating those jobs, with the same limits. Production and test Quest files matched the earlier WebXR run byte for byte, so its 177 headless and 56 production checks still apply.

### Seeing the first target in Prism Vault

**Try this at 2×.** At Star Dock, look straight ahead for a gold gem inside blue glass. The pale crystal near the skyline is farther down the lane. Make three cuts from the start. Move closer, clear the remaining glass and sweep around the ring to restore the helper. One straight pass cleared 23% of its patch in the test route.

In `3fd16cc9` the camera backs up along the same sight line and eases back to the usual framing before the first gate. The arrival hint moves to the side or above the thumb controls. The iPhone and Mac share the camera adjustment. The native phone also makes room for the opening and controller messages. The stage geometry, Floss range, speed, saves and Toronto lesson are unchanged.

| First look | Gold gem behind HUD before, 1× / 2× | Now, 1× / 2× | Paintable ground now, 1× / 2× |
| --- | ---: | ---: | ---: |
| Phone, 844 × 390 | 0% / 100% | 0% / 0% | 48.57% / 55.04% |
| Phone, 568 × 320 | 0% / 100% | 0% / 0% | 58.28% / 65.43% |
| Phone, 320 × 568 | 0% / 91% | 0% / 0% | 56.36% / 59.33% |
| Phone, 390 × 844 | 0% / 0% | 0% / 0% | 50.60% / 51.85% |
| Desktop, 1280 × 720 | 94% / 44% | 0% / 0% | 63.99% / 69.83% |

The percentages estimate overlap with the projected rectangle around the gem. In the 30 matched arrivals the number with overlap went from 18 to zero. Across 28 layouts at both zooms, including large type, simulated safe areas, French and German, the gem and ship cleared the panels on arrival and after the hint faded. The 390 × 844 phone initially showed the gem, but clipped both wings at 2×. Both now fit. The local preview in `reports/vr-gate/overnight-local/iris/Dock.html` has 90 comparisons and separate native simulator pairs. The screenshots stay on the Mac.

**Framing tradeoff.** The wider view shows more of the sides and the bank below the ship. At 844 × 390 and 2×, paintable ground between the panels went from 76.74% to 55.04%. Toronto, New Orleans and Tokyo showed 68.27%, 75.11% and 72.29% at that zoom. At 390 × 844 and 1×, the pink bank takes 16.10% of the band, up from 4.62%. On narrow screens at 2× the farther sugar crystal can still sit behind the top panel. Baltimore matched the earlier camera and ground measurements at both zooms, including 52.93% ground at 1×.

**Playing the opening.** A mouse parked on the Floss button used to turn the ship away after the first hit. In the Vault, mouse aim now follows the playfield and leaves the heading alone over controls. Repeated clicks cleared 218, 20 and 20 armored cells. Moving back onto the field restored manual aim in all 12 checks. The Surge gain replaces the previous gain, and in `0c10f349` the combo label also leaves room for the gem. During stationary cuts, the number of samples with a label over the gem fell from 124 of 150 to zero. The second adjustment took that number from 229 of 330 to zero on the approach. All 300 stationary samples across the expanded set were clear.

**Verification.** Ten continuous runs from spawn crossed the first gate using the stick or keyboard. All 1,350 sampled ship positions, headings and camera positions matched before and after the label adjustment. Separate checks covered 96 crossings of the three gates in both directions, ten resizes mid-flight and Low and Ultra views in an iPhone 17 simulator. The initial Swift run caught an obsolete assertion about how the app routes the controller greeting. We updated it to require the translated opening hint and reran the full suite. Both Quest builds matched the previously verified files byte for byte, so the earlier 177 headless checks and 56 production checks still apply.

### When to Floss and when to scrub

**Try this at Star Dock.** Tap Floss three times. Move toward the gold gem until the goal says “Floss around the edges!” Stop there, tap three more times and sweep a circle around the ring. If you overshoot, turn toward the last piece of glass. Surge can also clear it.

The first three cuts removed 258 of the local dome’s 392 armored cells. The old message told players to scrub as soon as any cell broke. In `1d65717c` the goal checks the center, rim and helper at each of the four Vault domes. It switches to the ring only when the local shell is gone, even if the other rooms are still shielded. The newest brush or Floss result replaces the previous one in the same spot. The reward stays off the flower and shows what fit in the meter. On the browser route that was +21 Surge. The iPhone simulator route earned +23.

| Playtest | Result |
| --- | --- |
| Three cuts, then straight north | Across five browser layouts at both zooms the contradictory prompts dropped from 513 frames to zero. All 1,350 samples matched on position, aim, camera and cleaning. All ten flights crossed the first gate. |
| Stop at z = 21.81 and clear the rim | The last three cuts removed 122, 6 and 6 cells. The goal changed on the last cut and again when the helper returned at 85.58% clean. The 12 paired trips matched in all 2,328 sampled movement frames. |
| Stop late at z = 20.58 | Six runs left six armored cells to the right of HYDRA-II. Turning right after a miss cleared them on the next cut. The turn hint vanished on the hit. Two Synergy labels briefly appeared together after the recovery. |
| Fit and accessibility | In ten languages, 4,200 goal layout checks and 100 status checks passed. The control labels still use the active binding. The iPhone 17 simulator showed the new sequence in landscape on Low and portrait on Ultra with scripted inputs. In portrait, the existing cleanliness label still shortens when the multiplier grows. |
| Framing and travel | The gem and ship stayed clear of the panels in all 32 opening and settled views across the Vault and Baltimore. The 844 × 390 Baltimore view still had 52.93% and 60.57% paintable ground at 1× and 2×. All 96 crossing checks passed across the three gates and both directions. |

On this Mac the gallery at `reports/vr-gate/overnight-local/shelltips/StarDock.html` holds 90 matched comparisons. The first full web run caught a helper test whose mock HUD lacked a session. The fixture now supplies a city and checks the Vault and original labels separately. The rerun passed. The rebuilt Quest bundles passed 177 selected checks, including IWER, and all 56 production checks. The new instructions apply to Prism Vault on flat screens. Station Aurora keeps its original dome prompts. Quest keeps its own cockpit. Movement, saves, the original lessons, music and victory timing stayed the same.

### Finding the last piece at Star Dock

**Try it at 2×.** Tap Floss three times, move past the near edge of the ring, then tap twice more. Look just beyond the orange wing. Turn right and tap Floss to clear the gold-edged piece. Scrub the ring to bring back the helper.

The last six cells still blocked the brush even when the glass dome contributed no visible pixels there. In `a3de4f2f`, the floor shows turquoise glass with a gold edge and dark outline over the remaining armor. As you approach an open dome, the liquid distortion fades to reveal the actual cells. The highlight uses the existing surface sample and adds no draw pass. The basic web fallback keeps the old floor if the stage shader cannot load.

| Matched playtest | Result |
| --- | --- |
| 844 × 390 landscape, Low, 2× | Contrast within the last piece rose from 3.81∶1 to 12.22∶1. We divided the 90th percentile of luminance by the 10th over the filtered footprint, adding 0.05 to each before division. All 14 views more than doubled this measure. |
| 390 × 844 portrait, Ultra, 2× | The outermost cell was off the right edge. The camera now stays back until the ship reaches the dome. The armor ends 14 pixels inside the frame. The first camera trial briefly reversed near the south limit. The Web and Swift camera tests caught it and passed after the correction. |
| Playable space at the last cut | At 844 × 390 the clear strip between panels held 59.74% and 71.97% paintable ground at 1× and 2×. Both were unchanged. At 390 × 844 and 2× the wider framing traded 1.41 percentage points of ground for the full target, leaving 86.59%. |
| Clearing the glass | All 14 late turns and ten right-clicks on the visible piece succeeded. In separate render tests, each endpoint lit up alone and both showed together. Clearing the last cell left no highlight. Surge cleared all 24 staged openings across four domes, two zooms and three graphics settings. |
| Controls and progression | All 4,126 matched movement samples agreed on position, heading and local cleaning. All 12 guided runs restored the helper. Ten rotations or resizes kept the dive aligned. All 96 crossing checks passed. The scripted iPhone 17 simulator showed the glass on Low in landscape and Ultra in portrait. |

**Baltimore follow-up.** The launch checks found no HUD overlap with the ship or first gem in 32 views. The first Baltimore gem lay beyond the right edge in 12 of the 16 Baltimore views, including both portrait zooms. At 844 × 390 it fits at 1×. The 2× camera still crops the gem and lock. The sideways launch kept 52.93% and 60.57% paintable ground, compared with 50.39–61.12% and 68.27–75.11% in Toronto, New Orleans and Tokyo. The two Synergy labels after the recovery turn also remain a follow-up.

On this Mac, `reports/vr-gate/overnight-local/rimlight/Glass.html` has 95 matched pairs. A browser launch stalled during simulator testing and passed on restart. One mixed-input test left the mouse on the playfield and the next touch run took a different heading. Returning the pointer to the controls between runs kept the scripted route repeatable. Switching from mouse to touch mid-session merits a separate check. The depth comparison excludes the transparent shell, which the first diagnostic had counted as a solid tooth.

### Seeing the first Baltimore lock

**Try it in landscape.** Tap 2×. The green bar is below HYDRA-II, between the two foreground teeth. Push down until the arrow appears, then tap Zip. The blue gem on the right is a second route you can take from the start.

At College Wharf the camera now holds the entrance in view until you move past it. At 2× this means less magnification for the first few seconds if you go straight to the lock. The close view returns with distance, so waiting at the pier never moves the camera. The pitch, heading, tooth geometry, crossing endpoints and controls are unchanged. Web and Apple use the same camera math in `5bb7d3bb`. The browser also moves the Zip prompt clear of the wing and wraps keyboard hints beside the stick.

| Matched check | Result |
| --- | --- |
| 844 × 390, Low, 2× | The blue gem moved from x = 851–967 to 633–690. The lock moved from y = 679–734 to 349–366. The hull spans x = 331–445 and y = 111–214. At 1× the measured ship, gem and bridge bounds stayed identical. |
| Phone and desktop | In 72 matched launch and settled views the gem extended off screen 56 times and the lock 36 times before the change. Both counts fell to zero. Across 136 revised views in 34 conditions, the ship and targets cleared the frame and the visible controls. A further 338 samples followed the zoom button in and out. |
| Playable ground between the panels | At 844 × 390, 1× stayed at 52.93% and 2× went from 60.57% to 57.73%. Toronto, New Orleans and Tokyo span 50.39–61.12% at 1× and 68.27–75.11% at 2×. The wider view trades some ground for the way through the teeth. |
| Upright phone | At 390 × 844, paintable ground rose from 42.60% to 48.55% at 1× and fell from 54.11% to 48.22% at 2×. At 2× the teeth occupy 16.83%, gum 7.02% and the background 27.93%. The first three cities show 74.80–87.10% paintable ground there. Check how long the wider shot is useful in actual play. |
| Steering and Zip | Ten trips from spawn reached the far side. All four locks worked both ways at both zooms in 13 browser configurations, including German and Spanish. Twelve paired mouse aims and eight mid-dive resizes passed. An initial test assumed Baltimore ignores a mouse over the HUD. That rule is specific to Prism Vault. Baltimore retained its prior behavior. |
| Desktop and Apple | At 640 × 521 the movement hint covered the crossing. At 1180 × 521 the welcome covered a wing. Both now clear the action. The iPhone 17 simulator showed both choices in landscape on Low and portrait on Ultra at both zooms. |

On this Mac, `reports/vr-gate/overnight-local/pierlight/Baltimore.html` contains 76 before-and-after pairs, including four from the simulator. The gallery check decoded all 152 images.

### Switching between touch and mouse

Near the first Baltimore helper, resting a thumb in the middle of the stick could swing the brush almost 180° away from the helper. The input manager kept aiming at the last mouse location even after a finger took over. Starting a thumbstick or canvas drag now releases passive mouse aim. A held mouse button still aims until it lifts. A fresh mouse movement or canvas click aims immediately. The same rule covers pen drags. Tapping another HUD button leaves mouse aim alone.

- **At College Wharf** on 844 × 390 the idle turn on lift fell from 172.9° at 1× and 179.8° at 2× to zero at both zooms. After 23 fixed steps with the stick centered, the cleaned area around the helper rose from 18.75% and 18.27% respectively to 25% at both zooms. The route, scrub rates and collisions stayed the same.
- **Switching inputs** passed on the three extra cities, Toronto, New Orleans and Tokyo. We tested both zooms in six configurations covering 568 × 320, 844 × 390, 390 × 844 and 1280 × 720, with Low, Ultra and Reduce Motion represented. Moving the mouse again restored aim in all 72 cases. Twelve touch-only routes and twelve mouse and keyboard checks retained their previous results. On this Mac, `reports/vr-gate/overnight-local/hybrid/Steering.html` shows 72 before-and-after pairs.
- **Framing** stayed fixed across 108 paired camera positions at arrival, approach and rest. At rest by the helper at 2×, Baltimore showed 58.89% playable ground between panels in landscape, within the original three cities’ 46.14–90.09% range. In portrait it showed 30.65% ground, 14.54% gum, 28.15% teeth and 26.66% sky. The first three cities showed 61.55–84.47% ground there. The lock is off screen from the gem. The portrait approach still clips up to 74 of 4,844 ship pixels behind a tooth. The desktop touch layout in New Orleans still covered 34 of 45,213 ship pixels during one approach. We excluded the transparent Prism shell from the solid tooth check.
- **A continuous trip** reached the Baltimore gem by touch, changed aim with the mouse, returned by touch and zipped through the first lock. In muted Chrome the 61.84-second harbor track wrapped and continued with a measured signal on both sides of the loop. Listening on a physical phone remains open.

### Music for the new stops

[Six new Suno prompts](docs/music/v3-alpha-suno-take-two.md) in `b456c95c` give HYDRA-II two taps on glass. A marimba answers at the reef, bowed vibraphone in the vault and a cornet at the harbor. Each victory marks the shape that appears at 11 seconds. All six prompts fit under 1,000 characters each. The local copy page passed 21 checks at three sizes using a test clipboard. No account was opened and no audio was generated.

### Soundtrack check

Jeffrey supplied eight 48 kHz stereo WAVs. File hashes and decoded samples identified one exact duplicate of **Lanterns on the Water**. The two versions of **The Spiral Opens** are different. We used the 28.40-second take and kept the 102.40-second alternate locally. All three dives play in full. The Reef and Vault victories repeat short passages. The Baltimore victory keeps the opening and ending with a cut in the middle. The original files are untouched.

The six game files use one AAC encode from lossless edits at a target of 192 kbps. The original backgrounds used 128 kbps. The six new files add 10.35 MiB and measure −16.4 to −16.0 LUFS integrated with peaks no higher than −2.5 dBTP. Apple’s decoder returned all 1,440,000 frames of each victory, and all 22 recordings matched byte for byte across the production web folder and the unsigned iOS and macOS apps.

In a Chrome test build at 844 × 390 we entered each extra city, played through the loop boundary and triggered a win. Each win started its own 30-second stereo buffer. A separate local website build streamed all three pairs in emulated Quest 3 sessions. Those checks verify playback and timing. Listening for a distracting splice or a missed cue over the game effects still needs an ear check.

### Journey time and the three finishes

The three extra cities add 16 minutes 35 seconds at par, taking the campaign from 25:15 to 41:50 of play. Including three unskipped 30-second victories adds 18:05 altogether. This comparison excludes travel, menus and loading. The original five-city credits still play once. New ideas for the existing 30-second window include a geyser lifting HYDRA-II at seven seconds, a prism splitting the wing lights at fourteen, and lanterns tracing Baltimore’s harbor to the college as the three discoveries meet at twenty-six. These visual changes are proposals. The recordings use the existing cue times.

### Twelve new landmarks and vehicles

**Each bonus city has its own four Meshy models.** In `89c887e0`, the three skylines and their victory scenes use the new art on Medium and Ultra. Quest shows it around the cockpit and in the flight. Low and missing assets keep the drawn skyline. All twelve tasks succeeded on the first attempt for 360 credits in total.

- **Geyser Reef** has a turquoise tower framed in enamel, coral-tipped thermal vents, a shell-roofed lodge and a shell skiff. The Quest flight rises between two towers.
- **Prism Vault** has a crystal gate, a domed observatory, an enamel spire and a light ferry. Ferries cross on the guideways. The Quest flight passes through three open diamonds at different heights.
- **Baltimore** has a fictional waterfront dental college with a tooth above the columns, painted brick rowhouses, a lantern bridge and a Chesapeake skipjack. The college greets portrait players. The Quest pilot passes under the bridge and approaches the college on the bank.

The [asset record](docs/vr-assets.md#bonus-city-models-december-27-2026) lists each prompt, task, checksum and triangle count. The original 4K GLBs and a turnable gallery of the actual game files are on the development Mac under `Documents/MouthLife v3 Alpha/City models`. No paid retries. The twelve finished full meshes use 59,700 triangles in total. A stage loads one city at a time. The Quest kit adds middle distance meshes and shares one texture between the cockpit and the flight.

We moved the ferries behind the edge of the playfield, corrected the footing of simplified models and used lighter copies at the sides of the cockpit. The checks cover actual rendered placements on all three paths, both mesh distances, skyline clearance, flight path clearance and Swift placement parity. Byte comparisons confirmed the six new files in each unsigned Apple app match the web copies.

In Chrome on Metal, 48 before-and-after comparisons matched for camera, ship position, visible area, playfield and controls. These cover arrival and settled frames for three stages, two zooms, 844 × 390 Medium, 390 × 844 Low and Ultra, and 1280 × 720 Medium. Neither foreground teeth nor the control deck covered ship pixels in these samples. The HUD can cover part of the scenery in landscape. All nine victories checked across phone portrait, landscape and desktop selected the correct model kit. Bonus victories keep their existing 30-second timing without a campaign flyby, extra medal or second credits sequence.

The local website build used `MOUTHLIFE_VR_PAGE=1` to stream the existing music. The standalone build deliberately has no recorded tracks. IWER loaded the correct city and victory recordings in the website build. Each flight had 61 stereo samples, every half-second plus the last frame sampled at 29.95 seconds. No new shader programs appeared after warm-up. Peak counts for each measure are independent. Limits are 120 calls, 400,000 triangles and 56 scene programs.

| City | Flat kit and texture, bytes | Quest kit and texture, bytes | Peak calls | Peak stereo triangles | Peak scene programs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Geyser Reef | 1,624,432 | 2,051,252 | 34 | 284,968 | 25 |
| Prism Vault | 1,784,078 | 2,059,878 | 30 | 180,820 | 25 |
| Baltimore | 2,069,226 | 2,447,158 | 36 | 204,824 | 25 |

### Keeping the first crossing in sight

At College Wharf, stopping near the blue gem used to pull the first green bar off the bottom of a landscape phone and off the left of a portrait phone. The browser and native Apple cameras now hold the view over the hill, start following HYDRA-II sideways just before the gem, then move closer as it leaves. Zoom still works while you turn. The opening pose, pitch, teeth, controls and crossing endpoints are unchanged. Small desktop windows now place the keyboard tips clear of the green bar and give the sound button room to stay on the first line.

| View at the blue gem | Before | After | Toronto, New Orleans and Tokyo |
| --- | ---: | ---: | ---: |
| 844 × 390 · 1× | 62.34% | 54.22% | 40.52–61.88% |
| 844 × 390 · 2× | 58.89% | 58.85% | 46.14–90.09% |
| 390 × 844 · 1× | 42.93% | 51.39% | 59.57–74.40% |
| 390 × 844 · 2× | 30.65% | 51.72% | 61.55–84.47% |
| 1280 × 720 · 1× | 63.92% | 50.06% | 48.33–75.16% |
| 1280 × 720 · 2× | 59.51% | 54.10% | 54.85–96.47% |

The table measures paintable ground between the panels after steering directly toward the first helper. At 390 × 844 and 2×, the share covered by teeth fell from 28.15% to 15.96%, gum fell from 14.54% to 6.17% and sky fell from 26.66% to 26.15%. The upright shot still shows less ground than the first three cities. On desktop the ship appears smaller and more gum is visible, especially at 1×. The wider view keeps the way back in sight.

- **Touch and Zip** — In Chrome on Metal, we drove east, lifted, returned west, moved down and tapped Zip. The full bridge fit in the viewport in 418 of 418 checks at 1× and 2× across 11 configurations. In the actual pictures, green bridge pixels were visible in 198 of 198 samples, up from 166. On 844 × 390 Low at 2× the bridge moved from rows 543–578 to 353–368. All 4,378 recorded steps matched for position, heading, helper cleaning and restoration.
- **Going farther** — Another 16 trips reached the center of the hill before turning back. All 336 pre-Zip samples kept the bar in frame. Together with 22 keyboard trips and the first 22 touch trips, all 60 landed at the intended far endpoint. Teeth could still cover up to 2.32% of the measured ship silhouette on the touch routes.
- **Desktop** — At 640 × 521 with text at 125%, the Full Screen tip covered the crossing during development. At 768 × 600 the tall header clipped the upper wing. The final 22 keyboard routes across 11 window and text settings showed no overlap with the measured buttons, hints or header. A separate 32-point mouse aiming check stayed within 0.001 world units. Near-square windows brought the bridge bounds close to the pad. In the 701 × 700 picture, the visible green pixels cleared the round pad by 15 pixels.
- **Apple and captures** — A temporary iPhone 17 simulator build started beside the helper for four paired views. Both zooms showed the crossing in Low landscape and Ultra portrait. This was a framing check, with touch travel tested in Chrome. On the development Mac, `reports/vr-gate/overnight-local/quayturn/College-Wharf.html` has 56 pairs. All 112 pictures decoded. The gallery is excluded from the game and Git.

### What the camera sees on the first turn

As you steered, the renderer kept sending the whole arch, floor and gum to the GPU. The three HYDRA-II cities now leave out complete teeth, rows and buildings beyond the edges of the view. Every pass checks its own camera, including the sun’s shadow pass. The visible models retain their original detail. The first five stages, moving boats, Quest cockpit, native Apple renderer and victory flights keep their earlier paths.

**Measured in Chrome on Metal** — We replayed the same frozen scene twice in the new build, once with full buffers and once with shorter draws. The 288 pairs cover eight positions, both zooms, three cities, three screen sizes and two quality settings. Submitted triangles fell from 55,730,728 to 42,512,624. Baltimore saved 30.8%, Geyser Reef 22.5% and Prism Vault 17.1%. All 288 pixel comparisons and draw counts matched.

| View | Mean triangles per frozen frame, full → trimmed | Median draws in motion | 95th percentile frame interval in motion, before → after |
| --- | ---: | ---: | ---: |
| 844 × 390 Low | 83,572 → 58,847 | 48 | 18.3 → 18.2 ms |
| 844 × 390 Ultra | 257,562 → 213,209 | 58 | 18.2 → 18.3 ms |
| 390 × 844 Low | 83,570 → 50,290 | 48 | 18.5 → 17.2 ms |
| 390 × 844 Ultra | 240,235 → 185,169 | 58 | 17.6 → 17.1 ms |
| 1280 × 720 Low | 83,572 → 56,925 | 48 | 18.3 → 18.3 ms |
| 1280 × 720 Ultra | 412,545 → 321,239 | 114 | 18.3 → 18.3 ms |

- **Timing and memory** — We ran the moving route separately in `f299f8cf` and `b991b153` with Baltimore first. The first render on landscape Low still started about 70 ms after launch. The table measures the turn from 1.7 to 3.3 seconds. Peak geometry and texture counts held at 97 and 28 on Low and 104 and 29 on Ultra. New buffer uploads per three-city route stayed at 8,424,452 and 14,998,388 bytes respectively. These measurements establish a reduction in submitted geometry. They do not establish faster loading, lower total memory or a higher frame rate.
- **Sight lines** — Separate runs can differ in the spray behind the ship. We waited for the full arch and compared masks for ground, gum, teeth and sky in 108 views including Toronto, New Orleans and Tokyo. All matched. In landscape, playable ground averaged 63.46% between the controls in the three new stops and 60.31% in the reference cities. All 126 Baltimore crossing samples matched the prior route. Six out of six touch runs landed at (10, 13.8).
- **Farther east** — A longer turn exposed an existing issue in portrait. At 2× the ship crossed the screen edge in 19 of 36 moving samples, peaking near x = 19.89. At 1× it stayed inside in all 36. The two builds agreed on both counts.
- **Victories** — We triggered all three wins at each screen size, inspected the flybys and summits and checked the transition at 30 seconds. All nine shows remained visible at 29.9 seconds and reached the report after 30.01. These were visual timing checks with muted playback.

On this Mac, `reports/vr-gate/overnight-local/harborlight/Harborlight.html` holds 144 before-and-after pairs, the crossing, the victory scenes and the portrait issue. The gallery loaded every pair at both desktop and phone width.

### Turning back past College Wharf

On a portrait phone at 2×, holding east beyond the first blue gem put the bow outside the screen just as the player needed to turn. The browser and native Apple cameras now catch up sideways in the upper canal. Past the gem the view eases back along the same sight line, with more room on narrow phones. The adjustment fades as the ship leaves this stretch. Steering, aim, 1× and landscape keep their previous behavior.

| Moving views with part of the hull outside the screen | Before | After | Smallest side clearance afterward |
| --- | ---: | ---: | ---: |
| 844 × 390 Low | 0 | 0 | 238 px |
| 390 × 844 Low | 18 | 0 | 33 px |
| 390 × 844 Ultra with Reduce Motion | 16 | 0 | 33 px |
| 320 × 812 Low with Reduce Motion | 25 | 0 | 9 px |
| 360 × 820 Low | 18 | 0 | 27 px |
| 320 × 568 Low | 14 | 0 | 29 px |
| 768 × 1024 Medium | 10 | 0 | 58 px |
| 800 × 820 Medium | 0 | 0 | 41 px |
| 1280 × 720 Ultra | 0 | 0 | 303 px |

- **The turn** — We started with landscape, then compared 77 moving samples at each zoom per layout in Chrome on Metal. The old and new runs matched on position, facing and progress at the first gem. Neither teeth nor controls covered the hull in the new turn samples. We counted solid ship pixels just outside each side and excluded the wake and brush arc. That narrower definition gives 18 of 36 clipped samples on the original 390 × 844 Low close-up, with up to 12.08% of the ship missing. The new run had zero.
- **The tradeoff** — During those 36 samples the visible ground between the panels fell from 39.31% to 34.48%. Teeth rose from 18.73% to 23.93%, gum fell from 16.99% to 14.25% and sky rose from 24.98% to 27.34%. The extra teeth frame the bottom of the picture. The next crystal at x = 23 fit inside the viewport at frame 84 instead of 95 at 60 Hz. At 1× it fit at frame 83 in both builds.
- **The crossings** — On the shorter trip back from the first gem the full green bar stayed inside the viewport in 342 of 342 checks. All 18 touch runs landed at (10, 13.8). In a separate check we turned the phone sideways and back, placed the ship at the eastern lock and tapped Zip. Both zooms reached (39, 12.8) in both builds. All 32 desktop pointer checks passed.
- **The rest of the canal** — Three longer runs changed zoom while crossing the upper lane both ways, including two runs with Reduce Motion. Of 2,223 samples, 1,374 previously came within eight pixels of a side or crossed it. None did afterward. Ship position, facing and zoom matched throughout. Across 108 opening, approach and resting views of the three new cities and Toronto, New Orleans and Tokyo, only the Baltimore portrait close-up changed.
- **Apple** — The iPhone 17 simulator showed the bow cut off before and fully in frame afterward near x = 19.7 at 2× in Ultra portrait. We also checked 1× and Low landscape at both zooms. A temporary build held the turn for comparison. The simulator changes stayed out of the app. The TypeScript and Swift tests cover 30, 60 and 120 Hz, three widths and five zoom positions. The previous nine victory timing checks still apply. The victory cameras and cues are unchanged.

On this Mac, open `reports/vr-gate/overnight-local/bow/Baltimore.html` directly. It includes the turn, the crossing, the next crystal and the iPhone comparisons. All 480 images loaded at desktop and phone widths.

### First dive and return visit

In the first Low runs at 844 × 390, building the enamel and gum took 15.4–17.9 ms. Turning and centering the blank planes took 1.6–1.8 ms and calculating the normals for lighting took 4.3–4.6 ms. The three new cities now position the vertices in one pass and accumulate the normals directly into the mesh on flat screens. They keep the same triangles, colors and lighting. This adds no terrain cache. In six separate pairs with timers around just the two surfaces, their combined construction time fell from 15.85 to 11.8 ms on first entry and 9.7 to 5.2 ms on return.

| View and quality | Pairs | Stage construction, first dive | Stage construction, return | Launch to first render, first dive | Launch to first render, return |
| --- | ---: | ---: | ---: | ---: | ---: |
| 844 × 390 Low | 18 | 30.9 → 27.6 ms | 21.9 → 15.1 ms | 67.8 → 67.5 ms | 39.5 → 34.2 ms |
| 844 × 390 Ultra | 6 | 31.5 → 27.4 ms | 18.9 → 14.8 ms | 69.7 → 65.2 ms | 34.2 → 33.9 ms |
| 390 × 844 Low | 6 | 31.5 → 26.5 ms | 21.6 → 14.2 ms | 70.2 → 64.8 ms | 39.0 → 32.1 ms |
| 1280 × 720 Ultra | 6 | 31.9 → 28.2 ms | 16.5 → 11.1 ms | 68.2 → 65.8 ms | 26.2 → 21.0 ms |
| 844 × 390 Low with Reduce Motion | 6 | 32.5 → 28.1 ms | 19.2 → 11.0 ms | 69.8 → 67.4 ms | 37.8 → 30.8 ms |

The timing columns show medians. We alternated builds in 42 pairs of fresh Chrome sessions on Metal. Each opened one city, returned Home and opened it again. Baltimore ran first, then we rotated the starting city. The test requests a stage from an unlocked save. Timings begin at that request and exclude choosing the city.

- **Setup** — Stage construction includes the teeth and skyline. It was quicker on 39 of 42 first dives and 41 of 42 returns. The first render started sooner on 30 first dives and 38 returns. At 844 × 390 Low the full setup went from 61.0 to 60.0 ms on first entry and 37.7 to 32.5 ms on return. The return shader check went from 11.6 to 13.4 ms.
- **When the ship responds** — That first render normally shows the globe. At 844 × 390 Low the first city frame on return finished at 746.0 → 743.8 ms and the first motion at 1,374.7 → 1,372.3 ms. We applied the same stick input as soon as the dive handed back control. The normal flight showed no consistent gain in time to move. On desktop Ultra the first movement after a fresh launch came about 12 ms later in the median of six pairs. With Reduce Motion the city appears immediately. On return the first city frame finished at 38.3 → 31.6 ms and the first movement at 40.8 → 34.2 ms.
- **Frame spacing and models** — At 844 × 390 Low the median 95th percentile interval was 18.2 → 18.3 ms on first entry and 18.2 → 18.2 ms on return. In all 24 Ultra visits per build the skyline models were present before the first city frame. The final geometry and texture counts matched in all 84 pairs of visits. The measurements cover 1.9 seconds after launch.
- **Visual checks** — All 1,702 index and attribute buffers across 115 stage builds matched the preceding Alpha byte for byte, including all nine maps, fallback walls, sculpted teeth, both views and 60 extra cases with varied dimensions. Initially, 15 of 462 canvas captures differed during steering on desktop Ultra. A repeat showed a difference of two spray particles on a turn. We reset the particle pool and seeded the effects at each update in the test harness. With the same spray, all 462 canvas pairs matched exactly, including the 336 views of the new stops. In 10 of the 264 full-page pairs, up to 41 pixels differed in the top 81 rows around the HUD. At frame 44 in the first three cities the camera briefly shows just stars behind the controls in both builds. The new stops kept the globe or stage in view.
- **Controls** — A separate touch test selected each city on the globe, tapped Dive, steered, paused and returned Home. All seven dives per build passed across regular and reduced motion. All six first-lock runs landed across the canal. All 32 desktop aiming checks passed. The 108 views of the opening, approach and stop at both zooms matched on position, ship clearance and shares of ground, gum, teeth and sky. At the first Baltimore gem, the playable share at 844 × 390 remained 54.22% at 1× and 58.85% at 2×.

Open `reports/vr-gate/overnight-local/launch/Launch.html` on this Mac to compare the frames and timings. The gallery also includes Toronto, New Orleans and Tokyo for reference.

### The first turn and the second dive

The flat game used to link programs for HYDRA-II’s wings and the crystal rings as the city came into view. The jets waited until the first movement. Their off-screen versions had to link during the next stage check. They now start together when the meshes appear, usually while the globe is still on screen. The game still draws and checks hidden objects. Quest handles its own cockpit and shader setup.

In 18 pairs of fresh Chrome sessions on Metal, each build followed the same two-dive route. Nine routes went Home and replayed the city, three used Restart in Pause and six changed cities. We alternated build order. Phone layouts used touch input on the globe, in the menus and on the stick. Desktop used the game’s launch command and virtual stick. The times below are medians in milliseconds. The first two columns of timings measure time inside the renderer. The last column starts at the second launch and ends when the renderer finishes its first frame.

| View and quality | Pairs | First city frame | First movement frame | Second dive shader checks | Second dive to first frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| 844 × 390 Low | 6 | 20.9 → 15.5 | 4.7 → 2.5 | 12.6 → 6.8 | 33.7 → 28.4 |
| 844 × 390 Low with Reduce Motion | 4 | 9.4 → 9.2 | 0.4 → 0.4 | 12.1 → 7.5 | 30.6 → 26.3 |
| 1280 × 720 Ultra | 4 | 18.7 → 12.5 | 9.2 → 4.6 | 4.1 → 3.5 | 24.1 → 21.4 |
| 390 × 844 Low | 2 | 21.2 → 14.0 | 5.1 → 2.5 | 13.1 → 8.4 | 38.1 → 34.5 |
| 844 × 390 Ultra | 2 | 17.6 → 14.5 | 4.6 → 2.4 | 12.6 → 7.3 | 36.8 → 30.9 |

- **What improved** — Both the first city frame and the first moving frame cost less in all 14 normal dives. With Reduce Motion the player sees the city immediately. The median time from launch to that first city frame fell from 62.5 to 58.5 ms on the first visit and from 30.6 to 26.3 ms on the second. Shader checks on return were faster in 17 of 18 pairs. Normal dives still take 1.35 seconds.
- **What it costs** — Across the 14 normal starts the globe’s first frame took 2.7 → 3.9 ms of rendering time. The median 95th percentile frame interval stayed at 18.4 ms. The touch runs held two to four more programs on the first visit. Program counts matched by the second visit. Geometry and texture counts matched at the end of every visit.
- **Driver checks** — In separate traces, Baltimore’s Low replay retained all 131 safety draws and 1,830,020 bytes of buffer uploads while shader links during the check fell from three to zero. The same three links disappeared on restarting Reef and changing from Prism to Baltimore. Ultra on a touch screen saved two. Across 17 visits both builds made 2,242 safety draws and uploaded 35,480,372 bytes each. One live Ultra restart had two fewer particle triangles. Frame comparisons used the same animation clock in both builds.
- **Recovery** — Forced failures in the screen and hidden off-screen programs each paused play, displayed one error card and focused Reload. After a simulated loss of graphics during a Baltimore dive, the game stayed paused through recovery. Resuming restored steering, the jets and all six programs. Three more circuits through Reef, Prism, Baltimore and Accra, a second recovery and changes between Low, Medium and Ultra passed.
- **Visual checks** — All 462 paired 3D frames matched pixel for pixel. Of 264 screenshots, 251 matched exactly. The remaining 13 differed by at most 41 pixels each in the top controls. All 108 framing comparisons at both zooms matched, including the gum, clear space and sight lines in Toronto, New Orleans and Tokyo. In Baltimore at 844 × 390, playable ground filled 54.2% of the measured area at 1× and 58.9% at 2×. The teeth covered none of the ship. All six crossings and 32 desktop aiming checks passed.

Open `reports/vr-gate/overnight-local/glint/Dive.html` on this Mac for the paired captures and timings.

### When the city comes into view

During Baltimore’s first reveal, the renderer would stop between draws to check shaders for bridges, germs, the ship and the crystal rings. It now checks the ready screen programs together just before the first view. It selects each mesh’s current program, leaves hidden objects and unfinished links to the usual checks and stops if graphics fail. HYDRA-II’s flat brush sweep shows both faces in one pass. The original ship and Quest keep their own rendering.

We alternated the two builds across 30 pairs of Chrome sessions on Metal. Each layout started twice in each new city, then repeated a city or changed stops. Phone layouts used touch controls, including eight restarts from Pause. Desktop used the game’s launch command and virtual stick. Each timing is a median in milliseconds. The first three timing columns measure the time inside the renderer. The last includes the time from launch through the first city frame.

| View and quality | First city frame | First moving frame | City frame on return | Launch to first city frame |
| --- | ---: | ---: | ---: | ---: |
| 844 × 390 Low | 16.4 → 8.8 | 2.5 → 2.6 | 4.5 → 3.9 | 763.1 → 754.6 |
| 844 × 390 Low with Reduce Motion | 9.4 → 9.6 | 0.5 → 0.5 | 1.0 → 0.9 | 63.0 → 63.7 |
| 1280 × 720 Ultra | 14.1 → 12.1 | 4.9 → 4.2 | 3.1 → 3.3 | 755.5 → 755.7 |
| 390 × 844 Low | 15.6 → 9.1 | 2.1 → 2.1 | 3.8 → 4.6 | 761.5 → 755.5 |
| 844 × 390 Ultra | 14.2 → 13.8 | 2.2 → 2.2 | 2.9 → 3.6 | 761.0 → 760.3 |

- **First visits** — The first view after the globe took less rendering time in 21 of 24 pairs. Its median went from 14.8 to 10.9 ms. The number of first city renders exceeding a 60 Hz frame budget fell from 4 to 0. The median 95th percentile frame interval stayed at 18.2 ms. Return visits and first movement showed little overall change. Reduce Motion still cuts straight to the city and skips the grouped checks. The normal flight still lasts 1.35 seconds.
- **Where the time went** — In separate 844 × 390 Low traces, Baltimore kept all ten program checks. Nine now ran before drawing. Time spent reading driver logs fell from 5.9 to 1.8 ms in Baltimore, 6.6 to 2.3 ms on Reef and 9.2 to 2.6 ms in Prism. Baltimore uploaded the same 555,552 buffer bytes in both builds. On Ultra, the skyline still caused a wait and the results varied more.
- **Pictures and controls** — All 462 3D frame pairs matched exactly at both zooms. Of 264 full screenshots, 251 matched exactly. The remaining differences involved at most 41 pixels each in the top controls. The brush sweep saved 294 submissions across the matched frames. All 60 isolated comparisons of both sides of the sweep matched at rest, while scrubbing and while steering. All 108 framing comparisons against the previous build, six Baltimore crossings and 32 desktop aiming checks passed. The camera, playable ground, gum and clear space stayed the same in the three new cities and in Toronto, New Orleans and Tokyo.
- **Recovery and memory** — Broken screen and hidden glow shaders each paused the game and focused Reload on one error card. The ship, controls and all six effect programs recovered after forced graphics loss during a dive. Repeated city and quality changes passed. At Home after visiting Accra, the renderer kept two additional programs for the sweep. The totals held at 79 programs, 62 geometries and 19 textures across three circuits.

Open `reports/vr-gate/overnight-local/rise/Reveal.html` on this Mac to compare the captures and timings.

### The skyline on approach

In Baltimore the renderer made 17 draw calls on a landscape phone and 68 on desktop before the browser checked the skyline shader. Its program was already linked. In a diagnostic run, waiting for the GPU just before the check shifted nearly all the delay to that wait. On Medium and Ultra the game now checks one visible piece of the remaining skyline alongside HYDRA-II before drawing. The other pieces share that shader. It skips hidden layers, empty geometry and unfinished programs. Reduce Motion still cuts straight to play.

We compared the change with `4603a47e` in 30 pairs of fresh Chrome sessions using Metal on this Mac, alternating which build ran first. Each layout started once at each zoom in each new city. We then repeated a city, changed cities or restarted from Pause. Phones used touch controls. Desktop used the launch command and virtual stick. The table uses medians in milliseconds. We repeated the landscape phone timings after excluding Low from the early check. For portrait Ultra, desktop Ultra and Reduce Motion we kept the measurements from just before that exclusion. We also ran six more desktop pairs afterwards and checked the final pictures in every layout. The three-frame total adds rendering time for the previous frame, the first city frame and the next frame. With Reduce Motion the first city frame is the first frame, so only two contribute.

| Layout | First city frame | Three-frame total | First moving frame | City frame on return |
| --- | ---: | ---: | ---: | ---: |
| 844 × 390 Ultra | 13.6 → 10.1 | 15.8 → 13.0 | 2.1 → 2.2 | 3.3 → 3.1 |
| 1280 × 720 Ultra | 12.2 → 9.6 | 14.4 → 12.1 | 5.3 → 4.4 | 3.1 → 3.6 |
| 390 × 844 Ultra | 14.2 → 10.8 | 16.3 → 12.4 | 2.2 → 2.4 | 3.6 → 3.4 |
| 844 × 390 Low | 9.2 → 9.9 | 11.6 → 11.7 | 2.4 → 2.2 | 4.9 → 4.6 |
| 844 × 390 Low with Reduce Motion | 9.6 → 9.3 | 10.0 → 9.8 | 0.3 → 0.4 | 1.0 → 0.9 |

- **Low quality.** In the Low trace the skyline was already the first draw. An early check gave mixed results across two trials. In one, the median dropped from 10.1 to 9.8 ms. In the second, it rose from 8.6 to 9.7 ms. The final version leaves that rendering path alone. Its fresh Low sample was 0.7 ms slower on the first city frame.
- **First visits.** The first city render took less time in 17 of 18 Ultra pairs. The three-frame total fell from 15.2 to 12.5 ms. The median interval to the next frame rose from 16.4 to 16.7 ms overall and from 16.4 to 17.5 ms on the landscape phone. The shorter render did not improve overall frame pacing. The median time from launch to the first city view went from 759.1 to 757.2 ms.
- **Desktop follow-up.** We repeated all six desktop pairs with the order reversed. Across all 12, the first city render fell from 12.2 to 9.8 ms. Median rendering time for the first moving frame was 5.2 → 4.5 ms. The 95th percentile interval between frames stayed at 18.2 ms. From the reveal through steering, neither desktop build had a gap above 25 ms.
- **Skyline checks.** With full models at both zooms in Baltimore, the driver log check took 2.3–2.4 ms at 844 × 390 and 3.0–3.4 ms at 1280 × 720. It took at most 0.1 ms after the change. All four delayed model tests drew the city first and brought in the models later. Both builds submitted the same number of draws and uploaded the same number of buffer bytes in each paired trace. Only the diagnostic script read back a pixel to measure the wait.
- **A stopped clock on failure.** We deliberately broke the skyline shader. In the earlier Alpha and the first test build, a failed off-screen check at launch opened Reload and then started a mission behind the card. The clock reached 2.67 seconds. The game now stops the launch before the dive sound and mode change. In the final build we tested from Home, Pause and the report, in Pulp Rescue and during the first visible city frame. Each case produced one card, focused Reload and kept the timer still with the stick held. Recovery after graphics loss during flight and switching quality during repeated visits also passed.
- **The view and controls.** All 462 paired 3D views matched pixel for pixel, including both zooms, the three new cities and the Toronto, New Orleans and Tokyo reference views. Of 264 full screenshots, 253 matched exactly. In the other pairs at most 41 pixels differed, all in the top 125 pixels of the screen. All 400 focused tests passed. The 108 framing checks, six Baltimore crossings and 32 desktop aiming checks were unchanged.

Open `reports/vr-gate/overnight-local/windowlight/Skyline.html` on this Mac for the paired views and timings.

### Steering toward the first lock

The first time the turquoise circle appeared, the renderer stopped to validate separate shaders for its front and back. The ring and its arrows lie flat and their vertex colors are all white. HYDRA-II can draw both faces in one pass and use the brush sweep’s shader. The material still supplies the changing color and opacity. Returning to the original cities restores the previous settings. The Quest table keeps its own defaults.

We tested a first version that kept the white vertex colors. It reduced the time to draw the marker but increased median shader warm-up time from 8.9 to 11.3 ms. With the final change the warm-up measured 8.9 → 8.9 ms against `30201eb7`.

For each version we alternated builds in 42 pairs of fresh Chrome sessions using Metal on this Mac. Each layout had three pairs at each zoom. A second trip in each session used either the globe or Restart from Pause. We steered right from Baltimore’s dock using touch controls on the phone layouts and the virtual stick on desktop. These medians measure milliseconds spent in the renderer. The three-frame total includes the frames immediately before and after the first marker. The interval column measures elapsed time to the start of the next frame.

| View | First marker | Three frames | Interval | Marker on return |
| --- | ---: | ---: | ---: | ---: |
| 844 × 390 Ultra | 14.5 → 1.6 | 18.4 → 4.8 | 17.2 → 15.0 | 1.9 → 1.7 |
| 844 × 390 Low | 16.8 → 1.4 | 20.3 → 4.3 | 18.4 → 15.4 | 1.7 → 1.5 |
| 390 × 844 Low | 16.4 → 1.5 | 19.7 → 4.7 | 31.7 → 14.6 | 1.5 → 1.8 |
| 1280 × 720 Ultra | 2.8 → 2.5 | 6.2 → 6.9 | 15.7 → 15.9 | 2.6 → 2.6 |
| 390 × 844 Ultra | 14.7 → 1.5 | 17.7 → 4.9 | 16.5 → 15.0 | 1.8 → 2.1 |
| 844 × 390 Low with Reduce Motion | 8.6 → 0.5 | 9.3 → 1.3 | 16.3 → 16.2 | 1.2 → 1.4 |
| 844 × 390 Medium | 14.1 → 1.5 | 17.3 → 4.8 | 16.0 → 15.2 | 1.8 → 1.8 |

- **First trips.** The first marker took less time in 35 of 36 paired phone runs. Across those layouts the median was 14.5 → 1.5 ms. The number of marker frames that took longer than a 60 Hz frame budget changed from 6 to 0. The 95th percentile interval over the full trip was 18.1 → 18.1 ms. The cost of drawing the city on arrival was 9.8 → 9.3 ms.
- **Desktop.** The marker itself went from 2.8 to 2.5 ms. Its three-frame total rose from 6.2 to 6.9 ms. We saw no consistent improvement in desktop frame pacing.
- **What the renderer did.** In seven separate traces the marker used the same program as the sweep every time, including on Reduce Motion. The first marker no longer triggered either driver log check. Its draw count fell from two to one on phones and from four to two on desktop Ultra, where the glow adds another pass. In five more touch runs we drove to the first lock, tapped Zip and landed on the other side. The first frame with floss on screen took 3.2–3.9 ms.
- **Repeat trips.** Median time to draw the first marker on return was 1.8 → 1.7 ms across all layouts. Program, geometry and texture counts at the end of each trip matched the previous build.
- **At the gaps.** We staged approaches to all 11 gaps in both directions at both zooms in seven layouts. We disabled enemy knockback in these staged comparisons to hold the starting positions. The timing runs and the six separate stick-driven Baltimore crossings kept normal collisions. All 308 taps or clicks per build reached the intended bank. The marker brightened in range, disappeared in transit and pointed back on landing. The crossing status and accessible direction descriptions matched.
- **Pictures.** In the final comparison, 1,231 of 1,232 paired 3D frames at the gaps matched exactly, including all 924 with a visible marker. The new version saved 1,056 marker draws in these frames. All 112 isolated comparisons from above and below matched. Another 462 paired 3D frames matched on arrival and while steering, including Toronto, New Orleans and Tokyo. Of the 516 full screenshots, 353 matched exactly. Full screenshots also capture the interface fading and pulsing on the browser’s clock. For example, the opacity of “Closer to Zip” varied on the reef. Framing and aiming matched across 108 held views and 32 desktop aiming checks.
- **Recovery.** A forced graphics reset before the first lock restored the marker. A deliberately broken screen shader paused play and focused Reload when the first hint appeared. City switches, tier changes, an interrupted dive and the earlier checks for faults at launch also passed.

The first desktop run had two mismatched frames on the reef. On approach, one copy still showed the drawing while the other had the models. After we allowed 2.4 seconds to load the models, both frames matched. A different frame varied on landing in the vault, including between two runs of the unchanged baseline. We repeated all 176 desktop frames with the build order reversed. The reef frame in mid-crossing differed again while the marker was hidden. Across three runs each build produced both pixel hashes for that frame. Comparing the two raw buffers showed a difference of one pixel out of 921,600. Positions, geometry counts, timing and control states agreed throughout the final comparison.

Open `reports/vr-gate/overnight-local/lock/FirstLock.html` on this Mac for paired pictures of the approaches and landings, plus the timing tables.

### Shaping the enamel before the dive

The game now shapes the ground one column at a time. All 65 points in a column have the same east–west position. On the three new flat stages, that rules out most hills and grooves before measuring their exact distances. The remaining ones stay in map order. Across the three maps that cuts the number of hill and groove checks from 276,705 to 51,675. We kept the same mesh resolution, collision sampling and lighting. The original stages and Quest still sample the full list.

In separate 844 × 390 profiles on Low and Ultra, all 12 first trips and 12 returns had the sculpted teeth ready. On first entry, the time for ground shape and shading fell from 5.7 to 3.5 ms, including the column setup. On return it fell from 5.2 to 2.9 ms. That calculation was quicker in 22 of 24 comparisons. On the first trip, the full floor including normals went from 8.7 to 7.2 ms. Several other steps took longer in the same profiles. The gum went from 1.3 to 1.7 ms, the teeth from 2.4 to 2.9 ms and the skyline from 3.6 to 4.0 ms.

For the main comparison with `efa42f9e`, we alternated fresh Chrome sessions using Metal on this Mac. Each layout had six pairs, one per city and zoom. We selected a city on the globe, pressed Dive, steered right, went Home and repeated. Times below are medians in milliseconds. Stage construction excludes shader warm-up. The last two columns measure elapsed time from Dive on the first visit.

| Layout | Build stage | Rebuild on return | First render starts | First city frame ends |
| --- | ---: | ---: | ---: | ---: |
| 844 × 390 Low | 24.6 → 24.1 | 14.6 → 13.2 | 51.3 → 53.5 | 758.2 → 754.8 |
| 844 × 390 Ultra | 24.2 → 24.4 | 14.7 → 13.2 | 50.0 → 53.5 | 755.7 → 757.7 |
| 844 × 390 Medium | 23.9 → 21.0 | 15.4 → 13.6 | 52.5 → 46.8 | 756.5 → 757.2 |
| 844 × 390 Low, Reduce Motion | 22.6 → 25.1 | 11.9 → 12.2 | 47.8 → 52.7 | 57.2 → 62.6 |
| 390 × 844 Low | 23.5 → 22.4 | 15.8 → 12.1 | 52.4 → 50.2 | 755.0 → 755.0 |
| 390 × 844 Ultra | 23.4 → 24.9 | 15.2 → 11.6 | 50.4 → 55.1 | 757.1 → 755.2 |
| 1280 × 720 Ultra | 22.7 → 20.4 | 12.8 → 8.9 | 48.4 → 45.8 | 755.5 → 757.1 |

- **What changed on screen.** The stage took less time to build in 23 of 42 first trips and 29 of 42 returns. Median first-trip setup through the start of the dive went from 42.5 to 43.9 ms. Shader warm-up alone went from 8.9 to 9.4 ms. The first city frame finished at 755.9 → 755.5 ms. The 95th percentile frame interval was 18.2 → 18.1 ms. Every Medium and Ultra trip had its models at the reveal. Graphics resource counts matched on all 84 pairs of visits.
- **A second check.** The median time to load the world, before the new code ran, rose from 4.4 to 5.0 ms. To check the variation, we also ran 18 pairs at 844 × 390 in fresh contexts in one browser. These launched the city directly and steered as soon as the dive ended. Stage construction fell from 18.6 to 17.1 ms on entry and from 14.2 to 12.5 ms on return. The first movement came at 1369.3 → 1369.0 ms on entry and 1367.2 → 1377.9 ms on return.
- **Reduce Motion.** The city replaces the globe without the flight. The first six touch pairs showed a slower reveal (57.2 → 62.6 ms) and later movement (147.5 → 180.5 ms). In the direct test with the stick applied automatically, the reveal went from 59.8 to 56.1 ms. We repeated the touch test in 12 more pairs, reversing the order of the builds between sets. The reveal measured 64.4 → 60.8 ms, with first movement at 164.5 → 164.2 ms. From the first touch move event to the end of the first moving frame we measured 0.8 → 0.8 ms. Across all 18 touch pairs the first movement measured 164.2 → 172.4 ms. We saw no consistent gain in control response.
- **Pictures and controls.** All 2,242 geometry buffers in 151 stage builds matched byte for byte, including the original cities, Quest, fallback walls, varied dimensions and overlapping grooves. All 462 paired 3D frames matched exactly. Of 264 full screenshots including the interface, 252 matched exactly. The other 12 differed by at most 41 pixels each, all in the top 81 rows. All 108 framing checks, six crossings and 32 aiming checks matched. At Baltimore’s first crystal, the playable share between controls at 844 × 390 stayed at 54.22% at 1× and 58.85% at 2×.
- **Late teeth.** In 12 more paired launches we held the molar download until the ship was on screen. The sculpted arch replaced the temporary ridges, kept the same floor and freed the old geometry once. All 36 paired 3D views matched, covering both zooms on Low and Ultra before delivery, after the swap and while steering. The ten failure and recovery checks passed.

**A problem during the crossing.** The start and the landing looked clear. Stepping through both directions at the first Baltimore lock showed the same brief crop in both builds. At 844 × 390 the ship touched the bottom edge on steps 10–14 at 1× and 9–17 at 2×. At 1280 × 720 it touched for four and seven steps. It stayed within the frame at 390 × 844. On the way back at 2× in the 844 × 390 browser viewport, teeth covered 49.2% of the ship’s silhouette on step 9. All 696 paired simulation steps agreed on position, camera and coverage. We left the camera unchanged in this pass.

We also staged approaches from both banks of all 11 gaps at 844 × 390 on Low and Ultra, with enemy knockback disabled for repeatability. We projected the ship’s vertices for 43 steps after each tap. The bounds of the projected ship matched across all 3,784 outlines. At both zooms, the bow went below the bottom edge in the downward direction at all four Baltimore locks and at `prism_drop` in Prism Vault. Geyser Reef stayed within the frame. Use `reports/vr-gate/overnight-local/berth/outline.cjs` to replay the staged approaches.

Open `reports/vr-gate/overnight-local/berth/Enamel.html` on this Mac for the pictures, framing comparisons and timings. Choose **First lock** to see the crop and the return trip. Once the crossing is clear, profile `useAppStageLook` and `bindGridBuffer` separately. Together with the surrounding setup they took 3.7 ms on first entry and 0.1 ms on return.

### Keeping the bow and wings in sight

At Baltimore’s first lock the camera was still catching up as the ship reached the far bank. In `05928ce8` the flat camera catches up along the crossing without turning or changing zoom. Only the two teeth beside each north–south opening sit lower. Their feet and collision boxes stay put. Swift and the web share those rules. The browser holds the wings level and places the Zip button and Surge reward beside the route when there is room. Quest keeps its own camera, teeth and ship pose.

**Compared with `47c2f042` in Chrome on this Mac**

| Check | Before | After |
| --- | ---: | ---: |
| First lock at 844 × 390, steps touching the bottom at 1× / 2× | 5 / 9 | 0 / 0 |
| First lock at 1280 × 720, same test | 4 / 7 | 0 / 0 |
| First lock at 390 × 844, same test | 0 / 0 | 0 / 0 |
| Cropped hull outlines in 3,784 samples across all 11 gaps | 224 | 0 |
| Edge hits in 2,520 close views of the five vertical crossings | 499 | 0 |
| Overlaps with the top HUD or controls in those close views | 285 | 0 |

- The movement pad and Zip button produced the same course through all 696 paired steps at the first lock. For all 11 gaps we also staged both directions with knockback disabled, two zooms, Low and Ultra at 844 × 390, and 43 steps after each tap. The outline follows the hull, brush and foils. It excludes the jet and translucent sweep. At that point the sweep still reached y = 397.7 at the bottom of the Prism drop at 2×.
- In the close views we checked the first 20 steps and a settled frame. These included 568 × 320 and 844 × 390 with Reduce Motion, 390 × 844, 844 × 390 on Low and Ultra, and 1280 × 720. One wing pixel met a tooth in one portrait sample. In 420 more samples at 844 × 390 without the model files for the ship and teeth, the fallback cleared the edges and controls.
- All 60 desktop aim checks hit within 0.000001 world units, including the first step after landing. A point beside the Prism landing that had projected below the screen at y = 752 now appears at y = 506 on a 720-pixel display. After landing the ship can turn toward the mouse again. In the desktop test the resting heading varied with the new camera and button positions, while all 280 in-flight headings matched. The 32 earlier mouse steering checks matched exactly.
- In 462 paired arrival and steering frames across the three new cities and Toronto, New Orleans and Tokyo, the only changes to the 3D images were in 88 Baltimore views. All 108 held views kept the same camera, ship and gem positions. At Baltimore’s 1× landscape start, playable ground in the space between the controls rose from 52.93% to 53.57%. Gum went from 28.85% to 28.86%.
- In four paired iPhone 17 simulator views on iOS 27.3, the wings stayed visible over the lowered teeth. Separate debug copies placed the ship at the bank, fired Floss and held the simulation mid-crossing so the camera could settle. Both cities were checked northbound at 2× and southbound at 1×, with Low and Ultra split between the two directions. These portrait stills check the models. The moving camera checks used the browser and matching Swift and TypeScript tests at 30, 60 and 120 steps per second.
- The 509 focused tests passed. The full gates follow. The twelve existing Meshy models and soundtrack are unchanged.

### Steering south after a landing

At the bottom of the Prism Vault drop, the old camera lost eight pixels of the faint sweep while the ship was still. Holding Scrub and moving south at 2× pushed the actual brush head off the screen for 37 of 41 samples. At Baltimore’s first lock it happened in 22 of 41. Both fell to zero on the 844 × 390 Low run. The sweep now stops at or above y = 382, including in Overdrive.

The camera and its aim point move south together just enough to keep the sweep in view. The brush fits between the thumb controls in landscape, above them in portrait and above the shortcut row on desktop. The camera leaves space even while idle so tapping Scrub or turning in place does not steer the view. The city flight uses the same framing on arrival, including when the keyboard hints wrap. This applies to flat HYDRA-II arcade play. The Quest cockpit, original campaign, victory cues, music and models are unchanged.

| Matched browser checks against `8d40c21e` | Before | After |
| --- | ---: | ---: |
| Ship or brush head below the screen in 12,852 southbound frames | 3,246 | 0 |
| Edge of the translucent sweep below the screen in those frames | 5,513 | 0 |
| Views with ship pixels touching a lower control, out of 864 | 116 | 0 |
| Views with ship pixels touching the top panel, out of 864 | 20 | 20 |
| Sweep touching the keyboard row in 1,804 separate landing samples | 274 | 0 |

- We started on four Baltimore lanes, two Prism routes and three reef paths. Chrome on the Mac replayed 119 steps per route at 60 steps per second using touch or keyboard controls, both zooms and fixed starts with knockback off. The tests covered 844 × 390 Low and Ultra, 568 × 320 with Reduce Motion, 390 × 844, 1024 × 768 and 1280 × 720. Positions, headings, heights, scrub input and the sum of the cleaning grid values matched at every step. The separate landing runs included Overdrive with Bass.
- Between the panels at 844 × 390 Low, median playable ground went from 58.09% to 58.22%, gum from 9.95% to 10.22% and empty space stayed at zero. At 1280 × 720 the same figures were 64.74% to 64.72%, 8.85% to 9.41% and zero. At 390 × 844 they were 67.72% to 64.87%, 4.79% to 4.92% and 9.29% to 8.66%. A tooth at a closed wall still hides up to 40.2% of the ship in portrait. Its outline shows the stop. The translucent edge reached the Scan button’s bounding box in 239 landing samples, up from 87, mainly on the smallest phone. In 46 it also reached Surge.
- In all 3,784 frames across the 11 gaps the projected ship stayed inside the screen. All 2,520 close crossing views and 420 fallback views cleared the edges and controls. The first lock retained the same path for 1,194 steps. All 288 mouse targets were within 0.000001 world units and the 32 steering checks matched. After rotating during 12 city flights, the final camera position and aim matched the first playable frame.
- The ship followed the same path in 462 arrival and steering samples. The camera changed only at 2× in the reef and vault. In Toronto, New Orleans and Tokyo, all 126 comparison frames kept the same camera, draw and triangle counts. Of 72 full screenshots there, 68 matched byte for byte and the others differed by at most 39 pixels each. All 54 held reference views matched. Of 54 held views in the three new cities, only the six 2× reef views changed.
- Separate iPhone 17 simulator builds on iOS 27.3 held step 133 in landscape after a scripted crossing or reef walk. The logged ship position and heading matched in all four pairs. At 2× the whole brush was visible in Baltimore and Geyser Reef on Low and had room below it in Prism Vault on Ultra. The Prism 1× Low camera stayed put.
- Across 12 fresh browser sessions at 844 × 390, median first visit and return times were 2.6 ms and below timer resolution for `useAppStageLook`, and 0.35 ms and 0.05 ms for `bindGridBuffer`. The full `buildCartridgeMesh` took 18.9 ms and 9.55 ms. These are nested measurements on this Mac. Recheck mesh construction in isolation before optimizing it.
- A focused check flagged a change to the existing Overdrive scale expression in the Quest renderer. We kept that expression intact. All 528 focused checks then passed. All ten graphics recovery and failure checks passed. Two Quest focus timing checks failed while the Mac was also capturing gameplay and running simulator builds. The smoke runner repeated the IWER round in isolation and both passed. The pause held the simulation still for 14 XR frames on that run.

### Keeping HYDRA-II clear of the score on hills

In Prism Vault, steer south from (29, 18.8) at 2×. The orange wing used to disappear behind the score as the ship climbed. The flat camera now lifts just enough for the turning wings and moves back when the brush needs space below. The eye and aim point move together. Turning the ship or showing a temporary message does not steer the camera. This change leaves the five original levels, Quest cockpit, saves, ritual, Health, soundtrack and victory timing alone.

| Ship touching the score panel in matched views against `cee7311d` | Before | After |
| --- | ---: | ---: |
| 844 × 390 Low and Ultra, 768 views | 221 | 0 |
| 568 × 320 Low with Reduce Motion, 384 views | 145 | 0 |
| 390 × 844 Low, 384 views | 0 | 0 |
| 1280 × 720 Ultra and 1024 × 768 Medium, 768 views | 268 | 0 |
| Separate Overdrive and Bass passes, 1,152 views | 397 | 0 |
| Fallback models at 844 × 390, 384 views | 98 | 0 |

- **Hill replays** covered 16 routes across the three new cities, at both zooms, with knockback disabled. Chrome on the Mac compared ship pixels with the panel and control bounds at 12 points on each climb. The ship stayed in frame and the sweep cleared the bottom in 10,560 standard frames. Ship position, heading, brush input and the cleaning grid checksum matched on every step. The brush also stayed on screen when we replayed all 12,852 southbound frames. The 20 remaining score overlaps in 864 views fell to zero. The translucent sweep reached the Scan button’s bounding box in the same 239 of 1,804 landing samples.
- **The tradeoff** is more sky on the steep climbs. At 844 × 390 Low, median playable ground between the panels went from 60.6% to 55.6%, gum from 7.41% to 8.18% and space beyond the stage from 0.71% to 2.99%. At 1280 × 720 those figures were 68.06% to 62.97%, 6.24% to 7.39% and 0% to 0.54%. Portrait ground stayed near 65%, gum near 4.2% and space beyond the stage at 16.23%. On the earlier southbound routes, 844 × 390 Low ground went from 58.22% to 58.09% with no empty space.
- **The reef opening** now places the tip below the clock on wide screens. At four desktop sizes from 1000 × 560 to 1440 × 900, the tip entered a 32-pixel margin around the crystal in 20 of 80 views before and zero after. It touched the ship in 11 views before and zero after. We drove around the west end of the island from spawn at both zooms on two desktop sizes. The ship touched the score or tip in 19 of 148 views before and zero after. A forced start atop the hill at 1024 × 768 exposed a narrow overlap, so the tip also accounts for window height. The separate acid alert can still cross the canopy in that forced start.
- **Movement and aim** held across all 11 gaps. The ship stayed in frame through 3,784 crossing frames and cleared the controls in 2,520 close views and 420 fallback views. The 1,194 first-lock steps matched. All 12 rotations settled within floating-point precision. In 516 pointer checks, including 228 on the hills, aim was within 0.000001 world units. All 32 desktop checks at current target positions also met that mark. Reusing an old screen position after three more frames gave up to 0.031 units of error as the view moved. All steering and release checks passed.
- **Reference cities** kept the same camera, draw and triangle counts across 126 arrival and steering samples in Toronto, New Orleans and Tokyo. Of 72 screenshots, 69 matched exactly and the others differed by at most 39 pixels each. All 54 stationary reference views matched. In the new cities, the score and arrival tip cleared the ship through 720 individual steps, 3,300 frames during zoom changes and 480 views while turning in place.
- **Native Apple** uses the same two camera limits. On a landscape phone the scrub and armor labels now share a row where they fit. Long text can stack, and the Zip button keeps its place. Six matched iPhone 17 simulator pairs on iOS 27.3 held the same ship position and heading at step 133. The wings cleared the labels in Prism Vault, Baltimore and Geyser Reef, including the additional large accessibility text checks.
- **Before the reef update below**, a closed wall still obscured the ship. At 2× on 844 × 390 Low, a tooth still hid 45.7% of the ship at the west reef and 79.6% at the center with the fallback models. The blue outline remains visible. The comparison page includes these views at step 55.
- **Verification** included 530 focused tests and ten graphics recovery and failure checks. One overlapping run timed out in the Quest wall test and Vitest worker. The full repeat passed in 34.32 seconds at the usual timeouts. The final Quest builds matched all 356 files tested in the headless runs.

### Turning at the three Geyser Reef walls · `7481c9db`

Lowering the crowns makes it easier to see where the brush stops and which way to turn. Eight sculpted molars, or three ridges when the models are missing, are half as tall above their buried bases. They still form a visible barrier from the south. The ground footprint, collision, divider teeth, floss lanes, camera and Quest geometry are unchanged.

| Geyser Reef, 844 × 390 Low at 2× | Before | After |
| --- | ---: | ---: |
| Ship hidden at Coral Hook, previous hill replay | 45.7% | 0% |
| Ship hidden at Steam Garden, same replay | 14.4% | 0% |
| Ship hidden at Steam Garden with fallback models, same replay | 79.6% | 1.1% |
| Playable floor between the score and controls at the wall, mean of ten approaches | 51.8% | 82.1% |
| Gum in the same band | 5.0% | 5.4% |

- **Approach and turn.** Chrome on the Mac replayed touch or keyboard input from ten positions, with knockback suppressed. At 1× and 2× across nine display and model settings, the teeth cleared all 720 samples in the last 20 approach steps at x = 13 and 32. The hill replay in the table uses a different lead-in. Across all 3,600 approach samples, mean coverage of the solid craft fell from 15.54% to 1.14%. The number with more than a quarter hidden fell from 873 to zero. At the barrier the mean fell from 54.8% to 4.8%, and during turns from 48.8% to 0.6%. All 180 retreats cleared the teeth.
- **Limits.** At the inside corner near x = 45, a tooth still covers up to 21.7% at 2× on desktop. On one 568 × 320 turn, seven of 9,367 ship pixels previously hidden by a tooth fell under Scan. The phone controls stayed clear on the other sampled turns. The ship stopped at z = 13.94 in all 180 runs.
- **Framing.** At the wall the mean visible floor at 1× and 2× rose from 46% and 52% to 59% and 82% in landscape, from 39% and 33% to 47% and 49% in portrait and from 48% and 49% to 63% and 82% on desktop. Empty space stayed level. Six pairs on the iPhone 17 simulator running iOS 27.3 at step 173 matched position, heading and camera. The brush is visible at the west test point on Low and at the center on Ultra and with fallback teeth on Low. A corner can still hide its tip.
- **Regression checks.** Movement, cleaning, camera, draw calls and triangle counts matched across 20,142 reef steps. For the 1024 × 768 comparison the test synchronized the keyboard hint fade to the simulation clock. All 64 zip runs landed with the same 1,472 ship and wing measurements. All 228 moving pointer checks landed within one millionth of a world unit of the intended point. The 126 Toronto, New Orleans and Tokyo samples and 112 Baltimore and Prism Vault samples retained identical 3D output. Six of 136 screenshots differed by at most 41 pixels each around the overlays.
- **Verification.** The focused set passed all 531 tests and ten graphics failure and recovery checks. All eight Quest city views and the three reef cleaning captures matched the previous run byte for byte. The 356 files in the two Quest builds matched their checksums after the browser runs. This pass used the existing Meshy assets and spent no credits.

### Finding the spring after the west zip · `c2628533`

The old warning named a Saliva Spring and floated under a second message that crossed the wings. The new one tells the player to touch a spring or use Surge, with the current button or key where applicable. A gap result finishes on its own clock. Holding scrub keeps the action visible without announcing it on every stroke. Taking the spring replaces the warning with the nine-second fluoride reward.

Chrome on this Mac replayed the same simulated touch or keyboard and mouse input at 1× and 2× against `f118ba5a`. This count uses visible ship pixels under the status box or floating acid text. It includes all messages on the route, including the result of the zip.

| Sampled views with text over the ship | Before | After |
| --- | ---: | ---: |
| 844 × 390, Low, returning player | 17 / 156 | 0 / 156 |
| 844 × 390, Low, first visit | 36 / 156 | 0 / 156 |
| 390 × 844, Low, returning player | 7 / 156 | 0 / 156 |
| 1280 × 720, Ultra | 7 / 156 | 0 / 156 |
| 740 × 540, Medium, keyboard | 60 / 156 | 0 / 156 |

- **Play.** In all 42 runs from spawn, the zip, acid contact, collision, 12-second eruption and spring pickup occurred at the same steps as before. Another ten checks started on the north ledge. Position, cleaning and zip state matched in 6,358 samples. At 844 × 390 the open band averaged 62% and 72% playable floor, 10% and 7% gum and 5% and 1% background at the two zooms. Camera position, floor, gum and background matched the baseline at this size, 390 × 844 and 1280 × 720.
- **Smaller windows.** With the compact score strip and split keyboard controls, the gap between them at 740 × 540 grew from 87 to 302 pixels at the start. The camera follows those layout changes at four intermediate sizes. The cursor rests on a different part of the field after clicking the relocated zip at 740 × 540 and 1024 × 768. In 380 matched pointer targets the facing angles agreed and the worst aiming error was under one millionth of a world unit.
- **Accessibility.** Checks covered both motion settings, 640 large-text cases in ten languages and 24 browser accessibility snapshots. One polite status kept both phrases separate, including on a square tablet. No clipping or control collisions appeared in the language checks. Real screen reader speech needs a device check.
- **Limits.** At 390 × 844 and 2× the left edge of the projected model was 71.5 pixels outside the screen at step 226 and 88.1 at step 245, unchanged. In the 740 × 540 window the warning briefly covers part of the spring ring during the burst. The ring clears the warning on approach. Other controls can still graze the ship. The 568 × 320 east turn again put seven of 9,367 pixels behind Scan. The stick touched the ship in six samples at 800 × 800, and the zip prompt touched it twice at 740 × 540.
- **Regression checks.** The 252 matched entry frames for Toronto, New Orleans, Tokyo and all three new cities had identical 3D output. In 144 screenshot pairs, 13 had minor interface differences of at most 41 pixels each. All 619 focused tests passed. All eight Quest city images and three reef cleaning images matched the previous run byte for byte. No changes to native Apple gameplay, music, Meshy models or release settings.

### Across Geyser Reef · `2c58e8c0`

On narrow screens the camera trailed the ship through a gap. Even in landscape, a full-height tooth sometimes left only the blue outline of HYDRA-II visible. The camera now looks toward the landing as the ship approaches, still looking north from the south. It pulls back on narrow screens and leaves room above the controls on short ones. Eight teeth sit lower and the gum dips under the floss. The tall dividers and every collision box stay in place. These changes also show on the rotating reef in the report.

On the web, the ship rises half a unit at mid-crossing to clear the lip as it banks. The Zip button sits higher or toward the landing. The native ship stays level and its button stays in the HUD. No new models, music or credits were needed. Quest keeps its cockpit and its existing tooth and gum geometry.

| From spawn, compared with `d9c07e1a` | Before | After |
| --- | ---: | ---: |
| Runs with both sides of the landing ring on screen when ready | 5 / 38 | 38 / 38 |
| Frames with any part of the ship outside the screen | 1,487 / 7,228 | 0 / 7,228 |
| Sampled views with a tooth in front of any ship pixels | 420 / 1,696 | 0 / 1,696 |
| West crossing at 390 × 844, 2×, left edge at step 160 | 235.7 px outside | 95.2 px inside |
| Same run entering the pool at step 245 | 88.1 px outside | 70.9 px inside |

- **What was measured.** Chrome replayed the west and east routes with simulated touch or keyboard and mouse at both zooms, including Reduce Motion. Screen edges use the projected hull and wings, excluding spray and the brush effect. The tooth check compares depth masks before the outline effect. The controls and Zip label cleared the visible ship in all 1,696 samples. Movement, cleaning, acid contact, zip timing and recorded events matched. A parked desktop pointer can turn the idle ship differently after clicking the relocated button. With deliberate aim, all 304 target samples matched the previous headings and positions, with less than one millionth of a world unit of aim error.
- **Framing tradeoff.** At 844 × 390 the floor occupied 75% and 70% of the space between the HUD and controls at the first west gap at 1× and 2×. At 390 × 844 the wider view makes the craft smaller at the crossing. Floor occupied 55% and 59%, gum 15% and 10%, and uncovered background 6% and 4%. At the pool the floor filled 81% and 86%. Replaying the camera path at 30, 60 and 120 updates per second showed no horizontal reversal on the straight approaches.
- **All four crossings.** In 224 staged starts across 14 screen, motion and graphics profiles, both directions and both zooms, every ring appeared before the tap. The hull and wings stayed at least 24.7 pixels inside the screen across 9,632 travel and landing samples. When the main hull and molar files were blocked, the fallback craft stayed visible in both phone orientations. The iPhone 17 simulator matched six portrait poses, including Low with Reduce Motion, Ultra and the fallback teeth. The simulator used scripted inputs in a temporary build. It did not test physical touch.
- **Other scenes.** Camera positions and 3D output matched in all 210 sampled entry frames from Toronto, New Orleans, Tokyo, Prism Vault and Baltimore. Only minor HUD differences appeared in three of 72 original-city screenshot pairs. In separate staged crossings for the vault and canals, 446 of 448 rendered frames matched. In two desktop views at the vault entrance, the ship faced the mouse left at the previous reef button. The camera and ship position matched. Prism Vault clipped the ship in 108 portrait samples. Baltimore kept the ship in frame, though some landings fade near the controls. A staged reef victory reached the sea urchin field note in landscape and desktop views. All eight Quest city captures and three reef plaque captures matched the previous run byte for byte.

### Through the three gates of Prism Vault

In `fdcddbdb`, the camera looks across both ends of the first and last gaps before the ship banks. The teeth beside each opening sit lower, and the gum dips under the floss. The tall dividers stay up. The flat web ship rises half a unit at mid-crossing to clear its banking wing. The native ship already flies level. At the central drop, the camera pulls back before the turn and keeps the destination above the controls. On the web, the Zip button and the Surge and combo messages move away from the flight path. Android and Windows use this web layout.

**From Star Dock.** Chrome on Metal replayed the controls from spawn through all three gates and back through the last one, comparing `5f770492` with `fdcddbdb` at the same screen sizes. Each run covered 610 fixed steps. The counts below track any part of the hull or wings outside the screen, excluding spray and the brush effect.

| Screen | Clipped at 1× before → after | Clipped at 2× before → after | Smallest margin after, both zooms |
| --- | ---: | ---: | ---: |
| Landscape phone · 844 × 390 | 0 → 0 | 0 → 0 | 59 px |
| Portrait phone · 390 × 844 | 28 → 0 | 352 → 0 | 36 px |
| Tablet · 768 × 1024 | 17 → 0 | 245 → 0 | 72 px |
| Desktop · 1280 × 720 | 0 → 0 | 0 → 0 | 133 px |

- **What the table misses.** A ship inside the screen could still disappear behind a tooth. In all 20 original trips across 10 display and graphics profiles, a crown hid the whole visible ship at least once before the outline effect. That never happened after the change. All 80 approaches now showed the landing ring. In 2,880 sampled depth masks, the horizontal gates had zero tooth overlap. At the drop, teeth still grazed up to 1.66% of the ship. The thumb controls and active Zip prompt stayed clear. Temporary toasts and fading labels can still touch a wing.
- **The view.** At the four approaches on the 844 × 390 phone, the median share of the band between the HUD and controls occupied by floor rose from 58% to 64% at 1× and from 61% to 68% at 2×. At 390 × 844, the wider framing makes the ship smaller and shows more gum and the adjoining rooms. Floor fell from 67% to 52% at 1× and from 78% to 54% at 2×.
- **Turning and aiming.** Positions, zip events, acid warnings and cleaning progress matched. Clicking the relocated button left a parked desktop pointer at a different angle during idle frames. All 304 moving pointer samples aimed within 0.000001 world units of the intended point. The 228 comparable steering samples matched the earlier position and heading. In the earlier 390 × 844 desktop window, the target had gone offscreen at 2×. Eight additional trips changed zoom just before each zip, including Reduce Motion. The ship stayed in frame through all 32 changes.
- **Both directions.** With 156 staged departures across 13 profiles, the craft crossed the screen edge in 762 of 6,708 travel and landing samples before, zero after. All 156 rings appeared. Another 52 approach and return runs included four with the sculpted teeth and light hull unavailable. No frame lost the ship to a screen edge. Six matched iPhone 17 simulator views covered both zooms, Low, Ultra and fallback teeth. The final tablet adjustment has no effect at that phone’s aspect ratio.
- **Other scenes.** All 252 entry camera samples matched. The 210 reference renders from Toronto, New Orleans, Tokyo, Geyser Reef and Baltimore matched pixel for pixel with the same model load and particle state. Two of 512 additional reef and canal frames differed after a Vault click left the mouse in a new place. With the cursor parked at the same point, all 128 desktop frames matched. The staged final colony still led to the Vault celebration and “The Crack That Turned a Corner” on phone and desktop. The eight Quest city captures and three Vault plaque captures matched the prior run byte for byte.

### A clear flight path

In `ef19ec7a`, Baltimore and Prism Vault put short updates in the open corner on landscape phones. Combo, Surge and contact rewards stack above the controls. They leave space for the return ring, and a retired Zip prompt clears as soon as its space is needed. On a portrait phone the button for going back up a canal sits above the far rim. The camera still ignores temporary messages. No changes to scoring, sound, cue timing or input bindings.

- **At playing speed.** In ten trips at 1× and 2×, a temporary label overlapped the ship in 112 of 728 sampled frames before, zero after. The Baltimore return at 844 × 390 accounted for 13. The first Vault gate and climb accounted for 46 at 568 × 320, 18 at 844 × 390, 21 at 390 × 844 and 14 at 1280 × 720. These are paced Chrome replays on the Mac, with simulated touches or keyboard and mouse input.
- **Across the route.** In separate fixed-step runs, 748 of 4,452 sampled frames had a ship pixel inside a temporary label before, zero after. This counts each frame once, including label padding, with the whole ship rendered separately from its spray. A forced clock can exaggerate CSS fades. In Baltimore, a label or button covered the centre of a visible landing ring on 63 landscape phone frames, 22 portrait and 41 desktop before, zero after.
- **Framing and play.** Across 6,128 route frames and 2,752 paced frames, the camera, aim, movement, cleaning progress, crossings, active messages and timers matched `9ea61dca`. Floor, gum, teeth and empty rows above and below the lane matched on every sampled frame. The same small tooth overlaps remain, at most 1.53% of the ship. All 252 starting-view comparisons matched pixel for pixel in the 3D canvas, including Toronto, New Orleans, Tokyo and the reef.
- **Larger text.** All 600 status layouts across ten language settings kept the full text inside the safe area and clear of the top strip. All kept the same polite live region. In separate larger-text trips, the simulated 47 px safe insets at 844 × 390 had no ship overlaps. At 568 × 320 in Japanese, temporary overlaps fell from 182 to 3 of 296 samples. The fixed top strip also grazed the ship in ten samples. At 320 × 568 in German, temporary overlaps fell from 58 to 9 of 296. The remaining reward overlaps are in the vault. The Japanese return prompt cleared the ring centre by as little as 5 px. Two labels also touched each other on five German frames in Baltimore.
- **Checks.** The first full test run caught a CSS class string in the translation inventory. Restoring its original template fixed both failures without changing the language files. All 539 focused tests passed before the final gates below. The last CSS change targeted Larger Text on short phones. Both Quest builds remained byte-identical across all 356 files. Physical phones, controllers and headset comfort remain unverified. The native Apple HUD is unchanged.

### Larger Text on phones

In `85c48656`, the Vault’s Zoom button has a 46 × 40 px target on a 568 × 320 phone. It previously narrowed to 22.4 px in Japanese and German. The objective stays at the same type size. The strip leaves 138 px above the controls, up from about 123–125 px, with room for the wing to bank at the last gate. The return button wraps above the far rim. Long portrait rewards share the combo stack. When both sides fill up, the next combo can fit beside the objective. The approach hint uses its translation on the first frame. At 320 × 568 the Baltimore arrival now gives the German hint enough room for one line. That clears the closer-to-zip message off the wing as you approach the lock.

- **Phone replays.** Chrome on this Mac replayed 22 trips with 50 crossings at 1× and 2×. We checked every frame at the first Baltimore lock, on the first Vault climb and on three longer Vault routes through all gates and back across the last one. The German 844 × 390 test used 47 px safe insets. At 568 × 320 we tested Japanese with and without Reduce Motion and German with it. At 320 × 568 we tested German with both motion settings.
- **What changed on screen.** Of 7,492 matched frames, 244 had temporary messages over a ship pixel and 65 had the top strip over one. Both counts fell to zero. Label rectangles intersected the projected far rim’s bounds in 335 frames, each other in 39, and the simulated side insets in 180. Each count fell to zero. Bounds include padding. In ten separate paced trips, HUD contact fell from 75 to zero in 1,376 sampled frames. The paced check caught three brief approach overlaps in Baltimore that the fixed-step check missed during the fade.
- **What stayed stable.** Camera, aim, movement, cleaning, events, toast timing and landing projections matched `6d8ebbd0`. The 3D floor, gum, teeth and sky proportions across the full screen also matched. The shorter strip exposed more of the upper scene on short phones. Space below the field stayed the same. Teeth covered at most 1.47% of the ship in the Larger Text phone sample. At the intermediate Large setting, 30 ship overlaps fell to zero in 1,584 checks. Standard text stayed clear in 4,452 fixed-step and 728 paced samples. All 252 3D reference frames matched exactly, including Toronto, New Orleans and Tokyo.
- **Checks.** All 600 status layouts in ten languages kept their text, safe margins and polite announcements. Home, Pause and Zoom were at least 40 × 40 px across the tested compact layouts, including the 100% clean readout. All 542 focused tests passed. Both Quest builds matched the previous 356 files byte for byte, and all eleven city and plaque captures matched. After tightening the Baltimore arrival, we repeated the affected portrait runs, web and packaging checks and verified both Quest builds against the tested files. This change is for the flat web game and its Android and Windows packages. Apple’s native HUD and the Quest cockpit are unchanged.

### Prism Vault on tablets and small windows

At 2×, a pilot who turned right after landing could lose both the wing and the way back behind the score strip and two overlapping messages. In `bfc453c5`, the first gate’s status card ends at 120 px instead of 224 px on the 740 × 540 desktop. On the 768 × 1024 tablet it ends at 140 px instead of 201 px. Both readings use Japanese Larger Text.

- **Controls.** Large and Larger Text now share a compact layout between 701 and 999 px wide above 520 px tall. Home, Pause, Zoom, steering, sound, score, the timer, the zone meter and the full goal stay on screen. Landscape puts pH, sites, district totals and dome strength in Pause. Portrait retains the readings and gives the Floss button room for translated instructions. The advice row stays reserved while messages change.
- **Flight.** The return button fits beside the drop. Tablet rewards stay on the side opposite the room where they were earned. A crowd of rewards can use the other corner before it reaches the wings. The two main replays had 412 frames with overlapping messages and 52 with a message over the landing rim. Both fell to zero. Foreground teeth still grazed up to 1.47% of the ship in eight crossing frames across those runs, unchanged at that precision.
- **Wider checks.** On this Mac, 26 matched Chrome replays covered 100 crossings at 1× and 2×, including Baltimore at 844 × 390 with 47 px side insets. HUD contact with visible ship pixels fell from 5,347 frames to zero in 15,056 checks. Four additional paced replays sampled 736 frames and went from 304 contacts to zero. The visibility checks include label padding.
- **Movement and aiming.** Position, cleaning, crossing events and game timers matched throughout. The fixed-pointer keyboard replay at 740 × 540 preserved heading, camera and aim on all 1,220 frames. Clicking a relocated Zip button moved the pointer and changed the ship’s facing on some frames. The existing camera also follows the extra space on the tablet. At the desktop drop the landing ring came into view one frame earlier at 2×.
- **Verification.** All 543 focused tests passed. Across ten languages, 1,000 status layouts kept their text and polite announcements. The two main screens passed Pause, resume, steering and sound checks at each zoom. The 252 reference frames with standard text from Toronto, New Orleans, Tokyo and the three new cities matched the earlier 3D images byte for byte. The Quest builds matched all 356 previous file hashes and all 11 selected reference images. Music, victory timing, saves, brushing and Health behavior were unchanged.

### Room for the wings in landscape

This CSS change applies to single-player Prism Vault on the web, Android and Windows. The first gate looked clear until the ship banked right. The second combo covered a wing. At the drop, a long approach hint could jump into the middle of the crossing. In `7aa8a6ca`, the hints wrap beside the gap and the rewards stack nearer the screen edges. The meter gives back 8 px on both test screens. On the 1024 × 768 touch screen, a wider Floss control fits the instructions and lets Scan and Surge sit 12 px lower.

- **Two full routes.** At 1× and 2× in Japanese, the 740 × 540 mouse run went from 105 frames with an overlap to zero. The 1024 × 768 touch run went from 65 to zero. The camera and aim point matched throughout both runs. Teeth still grazed the ship for eight frames during crossings, covering at most 1.47% of it, unchanged.
- **Across sizes.** We replayed 132 crossings on 34 runs in Chrome on this Mac. Of 19,936 frames, 1,099 had controls or message boxes touching a visible ship pixel, including the padding. Ten had a message over a landing rim and six had labels touching each other. All three counts fell to zero. Four more paced runs sampled 736 frames and went from 42 ship overlaps to zero. A tablet browser recorded the first dome message one frame later in one paced run. Its text and game timer matched. The Baltimore lock stayed clear at 844 × 390 with 47 px reserved on each side.
- **Controls and framing.** Movement, cleaning, crossings and game timers matched. Clicking the relocated Zip prompt can change where the mouse points and which way the ship faces. With the pointer held still, heading, camera and aim matched for all 1,220 keyboard frames. The existing camera adjusted to the new strip height on the German desktop and the 1366 × 1024 tablet. The previous enlarged layouts kept the same button bounds and flight geometry across 4,880 more frames. Multiline Zip text now sits centered in its button.
- **Other checks.** Ten languages passed 2,040 status checks including polite announcements. Pause, resume, steering and sound worked at both zooms. The 252 reference frames from Toronto, New Orleans, Tokyo and the three bonus cities retained identical 3D output. All 543 focused tests passed. Quest matched the previous 356 file hashes and 11 reference images. The gate results and remaining device checks follow.

### Seeing the landing on a small phone

In `84a69b92`, Prism Vault gives the pilot more room on landscape screens 500–700 px wide and up to 520 px tall. The gap count sits beside the objective below 550 px. The return prompt clears the banking wing and the Surge reward stays clear of the camera cutout as it grows. This affects the flat game in browsers, Android and Windows.

- **At the drop.** In Chrome on this Mac, Japanese Standard text went from 388 frames with an overlap to zero at 532 × 320. Larger Text went from 1,086 to zero. Neither zoom lost a landing ring. Counting the full boxes, including padding, messages covered the landing rim in 270 frames before the change and zero afterward.
- **Along the route.** Across 72 matched runs with 284 crossings, 12,480 of 43,116 frames had a control or message over the ship before the change and none did afterward. The runs included 500 × 360 with 24 px side insets, 700 × 520 and the Baltimore lock at 844 × 390 with 47 px side insets. Four more paced runs went from 462 overlaps in 736 samples to zero. The first three cities and the three bonus cities retained identical 3D output in 252 reference frames at 844 × 390, 390 × 844 and 1280 × 720.
- **Movement and controls.** The shorter objective panel changes the camera framing. The flight path, cleaning, crossing events, timers and touch heading matched. In the paced runs, the browser reported some message changes up to two frames apart. The text matched. With a stationary mouse at 532 × 320, heading differed by at most 0.052° as the camera adjusted. At that size teeth still grazed the hull for eight frames in the two Japanese text sizes, covering at most 1.69%. All 2,640 status checks across ten languages passed. Pause, resume and all seven readings worked at both zooms. Long German compounds can still break midword in the narrow feedback column.
- **Verification.** All 544 focused tests passed. The first IWER focus check saw nine XR frames in one second with other browser tests running. The simulation stayed paused and released input. The harness repeated the round alone and passed with 23 frames. The Quest builds matched all 356 previous file hashes and 11 reference images. The IWER checks and timeouts stayed the same.

### Reading the last turn at 480 × 320

In `5dae1786`, the gap count moves beside the goal on narrow landscape screens in Prism Vault. Scan leaves enough space to bank at launch. The newest multiplier replaces the previous one, separate from the Zip reward. A fading message that would jump across the ship to make room finishes on its original side. These adjustments apply to the single-player flat game in the Vault at widths from 464 to just under 500 px. Below 464 px the previous layout remains.

- **At both zooms**, Japanese Standard text went from 802 frames with a control or message over the ship to zero in 2,440 frames across the two phone sizes. Larger Text went from 2,182 to zero. The check counts the whole message box, including its padding. At Standard size, feedback crossed the landing rim in 104 frames before and none after.
- **Across the route**, Chrome on this Mac replayed 88 runs with 348 crossings, including the Baltimore lock at 844 × 390. HUD overlap fell from 27,924 of 52,876 frames to zero. Four more paced runs went from 464 to zero in 736 sampled frames. No landing ring disappeared. Tooth edges still grazed the hull in 188 frames, covering at most 4.46% of it. In the Japanese Standard touch run at 480 × 320, the peak contact increased by one sampled pixel, from 12 to 13.
- **Controls and readability** — Flight paths, cleaning, timers, crossings and touch heading matched. At 480 × 320 with a stationary mouse, the shorter goal panel changed camera framing and the heading varied by at most 0.046°. In paced runs the same status messages appeared within two frames of the original timing. Pause, resume, the seven readings and 2,640 status checks in ten languages passed. Enlarged German messages can wrap across several short lines. Browsers with a hyphenation dictionary can mark word breaks.
- **Verification** — The two regression tests failed before the fix and passed afterward. All 546 focused checks passed. The first full test run overlapped eight browser replays. A worker timed out reporting results and Toronto wayfinding took 73 ms against a 40 ms limit. The entire suite passed after those replays finished, with the original limit. One Baltimore desktop screenshot differed by a single pixel on the first pass. On repeat, all 252 3D views across the first three and last three cities matched at both zooms. All 356 Quest files and 11 reference images matched the previous build. The IWER focus check held the simulation still for 26 XR frames.

### Replaying a HYDRA-II city

In `592fe5ab`, immediately replaying Geyser Reef, Prism Vault or Baltimore copies the enamel floor and gum before releasing the old stage. The same map and unchanged terrain are required. The copy starts with all rows visible. Plaque, materials, wall models and camera callbacks start fresh. The campaign and Quest keep their original setup. There is no persistent cache.

**What took time** — In six instrumented pairs of Baltimore dives on Chrome with Metal, building the two surfaces took a median 8.10 ms on first entry and 5.60 ms on return. A trial that built the grids directly made repeat setup slower, from 19.50 to 21.25 ms. I discarded that version.

**Matched runs** — With the other checks idle, I alternated the old and new builds in fresh browser sessions on this Mac. Each pair included first entry and a return through the Hub using the test launch control. The table shows medians in milliseconds. Setup includes copying, disposal and shader preparation.

| Screen and route | Pairs | First setup | Return setup | First city frame on return |
| --- | ---: | ---: | ---: | ---: |
| Baltimore 844 × 390 Low | 6 | 35.15 → 35.25 | 19.50 → 18.90 | 746.00 → 745.75 |
| Baltimore 844 × 390 Ultra | 6 | 35.95 → 32.80 | 20.00 → 16.95 | 748.45 → 748.70 |
| Baltimore 844 × 390 Low with Reduce Motion | 4 | 34.50 → 34.45 | 22.65 → 16.55 | 29.95 → 23.10 |
| Reef and Vault 390 × 844 Low | 4 | 32.45 → 33.60 | 19.05 → 18.50 | 746.50 → 744.20 |
| Reef and Vault 1280 × 720 Ultra | 4 | 32.75 → 33.25 | 12.10 → 12.45 | 744.00 → 738.90 |

- **What improved** — On return, `buildCartridgeMesh` was faster in all 24 pairs (median 9.90 → 6.70 ms). Full setup was faster in 16 pairs (18.70 → 16.95 ms, median paired saving 0.60 ms). Shader preparation rose from 8.45 to 9.85 ms. First setup was similar overall (34.05 → 34.30 ms). The desktop sample was slightly slower on return. The median of the 95th-percentile frame intervals held at 18.20 ms. The normal dive still takes the same time.
- **Pause and restart** — Using the actual controls at both zooms, median setup in Baltimore was 16.70 → 13.55 ms (20 of 24 faster). Across all three cities it was 16.25 → 11.50 ms (28 of 32 faster), a median paired saving of 2.55 ms. In this test the initial launch rose from 31.60 to 32.55 ms. A separate 18-visit check followed ten same-city transfers and 32 surface disposals through restarts, trips home and city switches.
- **What stayed in view** — A seeded replay matched all 336 sampled WebGL frames across the three new cities, Toronto, New Orleans and Tokyo. All 1,600 consecutive frames through the first lock matched in eight crossings. The ship landed at (10, 13.8) every time. The separately animated interface differed in 46 of 280 paired screenshots. Both zooms matched on 144 measurements of the floor, gum, teeth and empty space, 3,992 steering steps and 32 mouse aim checks. The small touch overlap in Geyser Reef and brief contact between teeth and the edge of the ship in Baltimore were present in both builds.
- **Checks** — Four new tests cover independent copies, terrain edits, a failed shader warm-up and the original stage paths. Fresh and replay comparisons each matched 1,702 buffers across 115 builds. All 550 focused tests passed. Eleven Quest city and plaque captures matched the previous Alpha. Local timings and captures are in `reports/vr-gate/overnight-local/dock28/`. These are browser measurements on this Mac. The data volume had about 4 GiB free during testing. I removed this run’s temporary package copies and preview builds.

### Geyser Reef · clearing the turns

In `6ee53651`, landscape touch screens at least 701 × 521 use the space at the sides for the stick and Floss. Scan and Surge sit beside Floss and stack at 720 px tall. The ring grows with the text. The short arrival direction gives the pilot a clearer view of the bend. In shallow windows with enlarged text, the segmented zone bar replaces the extra row of percentages. Home keeps its icon and accessible name. The Pulp Rescue countdown keeps its own row.

**What the player can see** — In matched Chrome runs on this Mac, I steered onto each ring, scrubbed, released and turned back. On a second route I tapped Floss, passed through the gap and reached the spring. I counted frames where the visible ship intersected the four control shapes. A separate count includes the top bar and status card. The floating zip and reward notices are excluded from both columns.

| Touch replay against `36931bba` | Paired frames | Controls over ship | Controls or status over ship |
| --- | ---: | ---: | ---: |
| Both turns, 32 configurations at 1× and 2× | 18,816 | 1,556 → 0 | 1,736 → 0 |
| Both crossings to the springs, 16 configurations at both zooms | 16,384 | 680 → 0 | 1,440 → 0 |
| Eight additional sizes and settings around the layout changes | 4,704 | 1,243 → 0 | 1,414 → 0 |
| Additional crossings with German and French Larger | 2,048 | 522 → 0 | 980 → 224 |

- **At the ring** — On the 1280 × 720 Ultra replay, releasing the stick at 2× used to leave 216 of 60,631 ship pixels behind it on the east turn and 2,281 of 61,701 behind the tools on the west turn. Neither fin touches a control now. The main 35,200 comparisons kept identical ship bounds and area, tooth overlap and full-frame proportions of floor, gum, teeth and open space. Steering differed by less than one millionth of a world unit. Every crossing reached the same landing and triggered fluoride at the same step.
- **Small-window tradeoff** — At 701 × 521 in German and 960 × 540 in French with Larger text, the landing marker appeared before six of eight taps, up from two. Both remaining misses were French at 2×. All eight trips worked. The shorter top bar lets the existing camera follow the ship up to 46 px higher after a zip. Teeth covered 0.47% of sampled ship pixels across these trips, up from 0.43%. Some status text and temporary notices can still cross a wing. No camera or input code changed.
- **Text and controls** — Ten languages, three text sizes and seven layouts gave 210 checks. Floss label overflows fell from 28 to zero. At 1280 × 720 the stick label stayed on screen at full left travel in every language. All four controls remained reachable and at least 44 px tall. Tap, diagonal aim and downward aim worked in every language. The fine-pointer touch laptop comparison matched across 588 frames.
- **Other stages and checks** — All 336 sampled 3D frames matched across Toronto, New Orleans, Tokyo and the three new stages after repeating the Ultra samples in isolation. The first concurrent pass differed on seven pixels across three images. All 1,600 frames through Baltimore’s first lock and 32 mouse aim checks matched. All 559 focused tests passed. The local gallery opens offline with 320 captures. These are simulated screens and inputs. Physical touch, headset and native device play remain unverified for this pass.

### Geyser Reef · leaving the gap

In `b486455e`, “Closer to Zip” waits until you turn back toward the gap you just crossed. The return button still works as soon as you land. The Surge gain and latest combo share the space around the meters, leaving the route open. The earlier multiplier clears as the new one arrives.

At 844 × 390 on Low, the old hint pointed back for eight steps at 60 Hz, from (46.19, 22) through (47.26, 22). It had already cleared by the release at (51.86, 22). At the first step, the Surge gain covered 436 pixels of the upper fin. In the new view the reward sits below the gap count.

| Same inputs as `a4b04c95` at both zooms | Paired frames | Zip prompt or floating reward over the ship | Reward over the zip prompt |
| --- | ---: | ---: | ---: |
| 92 trips to the springs across 23 screen and graphics settings | 23,552 | 2,618 → 0 | 1,002 → 0 |
| 16 return trips across four settings | 4,000 | 576 → 0 | 170 → 0 |

- **Direction** — All 736 steps with the old hint on departure cleared. Steering back restored the hint on the first step. All 16 return taps took HYDRA-II back to the original bank. Every active button kept its label, direction, pointer behavior and accessibility state.
- **Visibility** — Floating rewards covered the aiming point on 178 frames and the landing center on 84. Both fell to zero. The separate acid message still grazes a fin in the two Larger settings above. Its largest overlap was 242 of 13,329 visible ship pixels. All 330 arrival checks across ten languages and three text sizes fit.
- **Playback** — Chrome on this Mac used simulated touch. The camera, heading, movement, cleaning, spring timing, ship silhouette, visible teeth and ground measurements matched on both routes. During concurrent runs one pixel differed in the Baltimore 1× view at 1280 × 720 on Ultra. Repeating the wide run in isolation brought all 336 reference frames into agreement across Toronto, New Orleans, Tokyo and the three new cities. The 32 mouse aiming checks and 1,600 frames through the Baltimore lock also matched. Physical devices remain a separate check.

### Geyser Reef · room to land

In `e24b1462`, a Reef landing ring that would fade under a landscape control can shrink by up to 30% around the actual exit. The game checks the smaller rim against the deck and still fades it if space runs out. On shallow touch screens, Large and Larger text now share a fixed band for the acid warning. Removing 14 pixels of padding and gaps keeps the camera steady as the warning appears and clears. Button sizes, text sizes, the objective and the Rescue countdown stay intact.

| Matched touch runs against `0358acf4` | Paired frames | Frames with advice on the ship | Visible rings just before tapping |
| --- | ---: | ---: | ---: |
| 92 routes to a spring across 23 settings | 23,552 | 224 → 0 | 88 → 92 |
| 24 trips across the gap and back | 6,000 | 15 → 0 | 42 → 48 |

- **At the gap** — Before the eastbound tap at 2× on the French 960 × 540 screen, the old rim reached the controls at y = 402. The ring now appears at 44% opacity over the same destination. On the French 844 × 390 phone with simulated insets it went from hidden to 38%. Every visible rim cleared the controls by at least 10 pixels. The faintest ring at the moment of a tap reached 37% opacity.
- **At the acid pool** — After release at (51.86, 22), the advice used to cover 218 ship pixels in German and 227 in French. Both readings fell to zero. The full gap count and acid instruction fit in all 180 language and size checks. Another 330 arrival checks passed.
- **Framing and controls** — Across both zooms, the camera, route, heading, cleaning, ship mask and full-screen shares of ground, gum, teeth and background matched. The smaller meter exposed an extra strip of scenery in the two shallow windows. Every trip reached its spring or returned to its starting bank. All 336 reference renders across the three new cities and Toronto, New Orleans and Tokyo matched, as did 1,600 Baltimore lock frames and 32 mouse aiming checks.
- **Coverage** — These comparisons used Chrome with Metal on this Mac and simulated touch. Both Quest bundles changed, so I repeated the selected WebXR and production checks. All ten Quest city captures matched the previous run byte for byte. Physical phone and headset checks remain open.

## Verification

| Check | Result |
| --- | --- |
| TypeScript and web tests | TypeScript passed. All 7,040 tests in 330 files passed with the conditional translation check enabled. |
| Web and Quest builds | Both production builds succeeded. Vite warned about chunks above 600 kB in both. |
| Swift core | All 946 core, 23 watch and two widget XCTest cases passed. The separate Swift Testing runner found no additional cases. |
| Apple Release builds | Fresh unsigned iOS and macOS Release builds passed. Xcode warned that it skipped metadata extraction where AppIntents is absent. The final incremental builds on both platforms passed with zero warnings and zero errors. |
| Android phone and Wear OS | 43 phone and 299 Wear tests passed. Both isolated debug APKs built and their signatures verified. All 161 web files in the phone APK matched the production output byte for byte. Kotlin flagged deprecated APIs and test warnings in the unchanged Wear code. |
| Windows | 62 of 62 tests passed using the locked dependencies and NSIS toolset in an isolated cache. Verified all 173 staging inputs and 160 web files against the build. Scratch packaging intentionally omits the web service worker. |
| Headless WebXR | Rebuilt both Quest versions and reran the browser checks on the new bundles. All 186 selected checks for files, cities, keyboard, IWER and flight and all 56 production checks passed. The full headset suite remains open. |
| Stage traversal | All three 64 × 32 maps report “everything can be reached (walk + floss)”. Tests also check the 3/61/5/27 play bounds, connected west-to-east districts, wall clearances and slime dome clearance at every mouth. |

The appendix includes the current test and build outputs, the three stage maps and the full Swift run for this change.

### Simulated arcade runs

| Route | Walking regions with goals | Finish | Par | Clean |
| --- | ---: | ---: | ---: | ---: |
| Geyser Reef | 3 | 239.9 s | 330 s | 100% |
| Prism Vault | 4 | 191.5 s | 345 s | 100% |
| Baltimore | 4 | 233.0 s | 320 s | 100% |

### What was checked on screen

- In a fresh test profile, the phone viewport went from the fifth city through the original ending into the invitation. The next-city buttons opened the intended destinations and the last report showed three completed stops. These captures used the test build’s forced wins. Separate simulated play tests exercised the routes.
- Browser checks used 390 × 844 portrait and 1280 × 720 desktop viewports, plus a phone pass with reduced motion. All three bonus levels also launched in the native iPhone 17 simulator running iOS 27.3. The Low pass covered all three cities. The new Baltimore start was checked again on Low and Medium. Each temporary simulator was shut down and removed. No personal device was overwritten.
- The first city-switching check showed one extra GPU geometry after going back to Toronto. The renderer now disposes of the flight kit when leaving the journey. A regression test covers re-entry and disposal. The repeat trip through all eight cities started and ended at 51 geometries and 59 textures.
- One earlier combined run exhausted a Vitest worker’s response window during simulator startup. The repeat suite completed cleanly. The Quest zip round hit a 20-second timeout under load and passed on the harness’s isolated software retry. In the later nine-round run the Y-button landing check failed while the rounds ran in parallel. Its isolated retry passed at the same destination. Both subsequent single-round checks passed. No timeouts or assertions were relaxed.
- On the native simulator, the first two timed snapshots still showed the opening HUD under heavy host load. Baltimore already showed all three saved clears. The reef and vault reports were recaptured in a separate simulator run after the builds finished.
- During the accelerated browser transitions we saw canceled soundtrack requests. Playback and haptics still need a hands-on pass.

### Quest coverage

The test build covered stereo, passthrough, controllers, tracked hands, entry and exit, city changes, the flight, comfort and cockpit feedback. The production build also checked the removal of test hooks and the path from the prologue to the first city. These were selected rounds of the repository’s IWER suite. The optional full sweep and long soak remain open.

```sh
npm run build:quest:test
node scripts/quest/smoke.mjs --dist-test --jobs 2 --rounds 'files,preview,cities,keyboard,iwer,hands,flight,cab:lamps,cab:controls,cab:steering,cab:zip,cab:dash,cab:sky,cab:comfort,uikit'
node scripts/quest/smoke.mjs --dist-test --jobs 2 --rounds 'files,cities,keyboard'
node scripts/quest/smoke.mjs --dist-test --jobs 2 --rounds 'files,cities,keyboard,iwer,hands,cab:controls,cab:steering,cab:zip,cab:dash'
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/facets/last-cab
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'cab:zip'
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/tide/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/wheel/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/cast/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/bloom/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/petals/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/flights/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/steer/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/shore/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/enamel/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/prismload/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/shelltips/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer' --shots reports/vr-gate/overnight-local/citysound/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/newcities/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/harborlight/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/launch/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/glint/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/rise/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/windowlight/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/lock/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/berth/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/passage/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/sweep/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/crest/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/shoal28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/springs28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/zip28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/prism28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/pills28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/legible28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/window28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/wing28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/small28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/slim28/quest
node scripts/quest/smoke.mjs --dist-test --jobs 1 --rounds 'files,cities,keyboard,iwer,flight' --shots reports/vr-gate/overnight-local/dock28/quest
node scripts/quest/smoke.mjs --dist
```

### Notes for Jeffrey

The new goal row is confined to the three HYDRA-II cities. On the original Toronto and Accra screens at 320 × 568, some goals still end in an ellipsis. The next useful hands-on check is a real phone and headset session. Check thumb reach at the reef’s lower crossing, depth around the vault drop, haptic comfort, and the final wharf approach. Simulator frames and headless WebXR do not measure headset comfort or sustained phone frame rate. The Mac validated the Windows scratch inputs and hashes. The receipt marks the external web revision as unknown. Windows installation and certification remain untested. Android build tools flagged deprecated APIs, Kotlin plugin migration and an SDK XML version mismatch. The twelve Meshy generations used the approved 360 credits. The camera and keyboard changes used no additional credits.

Work stayed on `feat/overnight-cities-vr-polish`. Normal pushes targeted only [the Alpha branch](https://github.com/jbrick2070/MouthLife/tree/alpha). No store submission, Pages deployment or change to the live branch was made. The public mobile game does not yet contain these Alpha changes. On a phone with Low graphics, look for the lilac crystals, rolling green germs and flowers with gold centers in the three HYDRA-II cities. Existing internal package numbers appear in the logs below.

The command output below combines standard output and standard error. The headless tests log fallback messages when the image decoder is unavailable. The TypeScript command exited successfully with an empty log. The Windows command used the version pinned in the Windows lockfile and an isolated cache for the installer tools. The web checks used `MOUTHLIFE_RELEASE=1` to include the conditional translation assertion. The builds ran locally.

## Gate output appendices

### `npx tsc --noEmit`

<details>
<summary>tip28-type.log</summary>

```text
```

</details>

### `MOUTHLIFE_RELEASE=1 npm test`

<details>
<summary>tip28-npm.log</summary>

```text

> mouthlife-plaque-dimension@1.2.2 test
> vitest run


 RUN  v3.2.7 /Users/jab/MouthLife

stdout | tests/controlSessions.test.ts > A8: Surge auto-fire (session vectors) > seal reachability: world_1 near seal with an empty meter refills, auto-fires and seals
A8 seal reachability web world_1: steps 1790, Surge fired 5 times

stdout | tests/questCityRoutes.test.ts > Q3c.4 per-city timed mechanics and Gentle completion check > enumerates all shipped cartridges plus FUTURE_CITY through production modeFor() and maintains >= 1.5 u/s sweep in acid and along walls across Gentle, Cruise, and Full
Q3c.4 per-city wall-slide & acid ledger:
world_1     gentle acid=1.65 u/s  wall=interior slide=2.47 u/s (n=0.000, t=0.58, central divider west face (x=30.59))
world_1     cruise acid=1.89 u/s  wall=interior slide=3.18 u/s (n=0.000, t=0.74, central divider west face (x=30.59))
world_1     full   acid=3.86 u/s  wall=interior slide=6.51 u/s (n=0.000, t=1.52, central divider west face (x=30.59))
world_2     gentle acid=1.65 u/s  wall=interior slide=2.47 u/s (n=0.000, t=0.58, east divider east face (x=43.41))
world_2     cruise acid=1.89 u/s  wall=interior slide=3.18 u/s (n=0.000, t=0.74, east divider east face (x=43.41))
world_2     full   acid=3.86 u/s  wall=interior slide=6.51 u/s (n=0.000, t=1.52, east divider east face (x=43.41))
world_3     gentle acid=1.65 u/s  wall=interior slide=2.47 u/s (n=0.000, t=0.58, crossing wall south face (z=15.66))
world_3     cruise acid=1.89 u/s  wall=interior slide=3.18 u/s (n=0.000, t=0.74, crossing wall south face (z=15.66))
world_3     full   acid=3.86 u/s  wall=interior slide=6.51 u/s (n=0.000, t=1.52, crossing wall south face (z=15.66))
world_4     gentle acid=1.65 u/s  wall=interior slide=2.47 u/s (n=0.000, t=0.58, shore wall south face (z=17.91))
world_4     cruise acid=1.89 u/s  wall=interior slide=3.18 u/s (n=0.000, t=0.74, shore wall south face (z=17.91))
world_4     full   acid=3.86 u/s  wall=interior slide=6.51 u/s (n=0.000, t=1.52, shore wall south face (z=17.91))
world_5     gentle acid=1.65 u/s  wall=interior slide=2.47 u/s (n=0.000, t=0.58, core east wall east face (x=43.0))
world_5     cruise acid=1.89 u/s  wall=interior slide=3.18 u/s (n=0.000, t=0.74, core east wall east face (x=43.0))
world_5     full   acid=3.86 u/s  wall=interior slide=6.51 u/s (n=0.000, t=1.52, core east wall east face (x=43.0))
pulp_rescue gentle acid=1.65 u/s  wall=gum      slide=2.47 u/s (n=0.000, t=0.58, north gum boundary (z=4.0))
pulp_rescue cruise acid=1.89 u/s  wall=gum      slide=3.18 u/s (n=0.000, t=0.74, north gum boundary (z=4.0))
pulp_rescue full   acid=3.86 u/s  wall=gum      slide=6.51 u/s (n=0.000, t=1.52, north gum boundary (z=4.0))
world_6     gentle acid=1.65 u/s  wall=interior slide=2.47 u/s (n=0.000, t=0.58, reef tip south face)
world_6     cruise acid=1.89 u/s  wall=interior slide=3.18 u/s (n=0.000, t=0.74, reef tip south face)
world_6     full   acid=3.86 u/s  wall=interior slide=6.51 u/s (n=0.000, t=1.52, reef tip south face)
world_8     gentle acid=1.65 u/s  wall=interior slide=2.47 u/s (n=0.000, t=0.58, upper vault south face)
world_8     cruise acid=1.89 u/s  wall=interior slide=3.18 u/s (n=0.000, t=0.74, upper vault south face)
world_8     full   acid=3.86 u/s  wall=interior slide=6.51 u/s (n=0.000, t=1.52, upper vault south face)
world_7     gentle acid=1.65 u/s  wall=interior slide=2.47 u/s (n=0.000, t=0.58, west lock south face)
world_7     cruise acid=1.89 u/s  wall=interior slide=3.18 u/s (n=0.000, t=0.74, west lock south face)
world_7     full   acid=3.86 u/s  wall=interior slide=6.51 u/s (n=0.000, t=1.52, west lock south face)
future_city gentle acid=1.65 u/s  wall=gum      slide=2.47 u/s (n=0.000, t=0.58, north gum boundary (z=5.0))
future_city cruise acid=1.89 u/s  wall=gum      slide=3.18 u/s (n=0.000, t=0.74, north gum boundary (z=5.0))
future_city full   acid=3.86 u/s  wall=gum      slide=6.51 u/s (n=0.000, t=1.52, north gum boundary (z=5.0))

stdout | tests/controlSessions.test.ts > A8: Surge auto-fire (session vectors) > seal reachability: world_2 near seal with an empty meter refills, auto-fires and seals
A8 seal reachability web world_2: steps 2351, Surge fired 6 times

stdout | tests/controlSessions.test.ts > A8: Surge auto-fire (session vectors) > seal reachability: world_3 near seal with an empty meter refills, auto-fires and seals
A8 seal reachability web world_3: steps 2047, Surge fired 6 times

stdout | tests/controlSessions.test.ts > A8: Surge auto-fire (session vectors) > seal reachability: world_4 near seal with an empty meter refills, auto-fires and seals
A8 seal reachability web world_4: steps 4143, Surge fired 6 times

stdout | tests/controlSessions.test.ts > A8: Surge auto-fire (session vectors) > seal reachability: world_5 near seal with an empty meter refills, auto-fires and seals
A8 seal reachability web world_5: steps 4794, Surge fired 8 times

 ✓ tests/controlSessions.test.ts (16 tests) 6622ms
   ✓ A8: Surge auto-fire (session vectors) > seal reachability: world_1 near seal with an empty meter refills, auto-fires and seals  712ms
   ✓ A8: Surge auto-fire (session vectors) > seal reachability: world_2 near seal with an empty meter refills, auto-fires and seals  1117ms
   ✓ A8: Surge auto-fire (session vectors) > seal reachability: world_3 near seal with an empty meter refills, auto-fires and seals  1018ms
   ✓ A8: Surge auto-fire (session vectors) > seal reachability: world_4 near seal with an empty meter refills, auto-fires and seals  1572ms
   ✓ A8: Surge auto-fire (session vectors) > seal reachability: world_5 near seal with an empty meter refills, auto-fires and seals  1904ms
stdout | tests/questCityRoutes.test.ts > Q3c.4 per-city timed mechanics and Gentle completion check > Pulp Rescue (pulp_rescue): achieves mission:complete.won === true within 90 sim seconds at Gentle, Cruise, and Full
Q3c.4 Pulp Rescue timed check:
pulp_rescue gentle won=true in 86.5s / 90s (clean 100.0%)
pulp_rescue cruise won=true in 84.7s / 90s (clean 100.0%)
pulp_rescue full   won=true in 60.9s / 90s (clean 100.0%)

 ✓ tests/questCardFit.test.ts (8 tests) 7321ms
 ✓ tests/multiCityCartridges.test.ts (54 tests) 9426ms
   ✓ bonus city routes > runs the reef spray clock from actual washes and resets it across dives  470ms
   ✓ bonus city routes > Geyser Reef: the completion bot can seal every zone using real inputs  2315ms
   ✓ bonus city routes > Prism Vault: the completion bot can seal every zone using real inputs  2609ms
   ✓ bonus city routes > Lantern Canals: the completion bot can seal every zone using real inputs  2845ms
 ✓ tests/questCrossingBot.test.ts (4 tests) 9227ms
   ✓ 8-City Inter-Section Crossing Bot (real unmodified WorldSession) > reaches every walking area and visits every colony across all 8 cities by simply following the needle and pressing A on ready/glide  3258ms
   ✓ 8-City Inter-Section Crossing Bot (real unmodified WorldSession) > F3: crosses every gap in all 8 cities driven by FlossPull through QuestInput, with fireFlossRequested the only command field that differs  5525ms
   ✓ Cost-aware nextGoal, gate beacon, needle & crossing haptics > draws gate beacon in the existing columns batch (0 extra draws), stays visible when district is sealed, clears every wall by >= 1 m, tints needle, and pulses crossing haptics  428ms
 ✓ tests/questSparkShapes.test.ts (16 tests) 9099ms
   ✓ sparks in the cab > never loom: one that drifts past the eye gets smaller, and all of them together cover little of the view  2985ms
   ✓ foam round the brush > lies on the street in front of the brush and beside it, at most 12 clumps, and is pushed along  1514ms
   ✓ foam round the brush > lies on the street as it is drawn: in the grooves between teeth and on the gum folds  1045ms
   ✓ foam round the brush > is drawn on the street from its very first frame, whatever its slot last held  1062ms
   ✓ foam round the brush > is pushed as fast as the craft goes, though the game steps 60 times a second and the headset draws 72; a jump pushes nothing  512ms
   ✓ foam round the brush > under Reduce Motion lies still  592ms
   ✓ foam round the brush > takes over from the pale glow on the street in the cab; the table keeps its glow and has no clumps  364ms
 ✓ tests/cityStage.test.ts (64 tests) 9826ms
   ✓ the painted evening behind the stage > a sky that gets no answer does not hold the city back  2006ms
   ✓ the painted evening behind the stage > a sky that comes a little after a slow city still stands  2312ms
   ✓ work in small steps > gives the same mesh, and stops when it is no longer wanted  585ms
   ✓ the city files > a city on screen keeps its picture when another one is asked for, until it is gone  345ms
   ✓ a request that never ends > does not hold on to a stage the player has left  2224ms
 ✓ tests/toolChecks.test.ts (13 tests) 5535ms
   ✓ build-pages refuses to publish a test build > passes a published build  303ms
   ✓ build-pages refuses to publish a test build > fails on data-share-test-diary  328ms
   ✓ capture scripts never picture another checkout > refuses when its own server dies on a taken port, although the port answers  749ms
   ✓ capture scripts never picture another checkout > serves once its own server has announced itself and answers  336ms
   ✓ a code review passes only over checks that passed > passes a clean run  972ms
   ✓ a code review passes only over checks that passed > keeps a FAIL a FAIL  456ms
   ✓ a code review passes only over checks that passed > never passes "CHECKS RAN: tsc failed; vitest 3 files, 40 passed, 0 failed"  408ms
   ✓ a code review passes only over checks that passed > never passes "CHECKS RAN: tsc ok; vitest 3 files, 39 passed, 1 failed"  363ms
   ✓ a code review passes only over checks that passed > never passes "CHECKS RAN: tsc ok; vitest 3 files, 30 passed, 10 failed"  394ms
   ✓ a code review passes only over checks that passed > never passes "CHECKS RAN: tsc ok; vitest 3 files, 40 passed, 0 failed tests, 1 failed suite"  364ms
   ✓ a code review passes only over checks that passed > never passes "CHECKS RAN: tsc ok; vitest 3 files, 40 passed, 0 failed
Not checked: the browser rounds."  353ms
 ✓ tests/i18nScripts.test.ts (7 tests) 4738ms
   ✓ a translation run cannot empty a language > keeps every string when agy is signed out, and says so  786ms
   ✓ a translation run cannot empty a language > keeps every string when agy is not answering with JSON, and says so  693ms
   ✓ a translation run cannot empty a language > --redo replaces what arrives, keeps the rest and reports them  742ms
   ✓ a translation run cannot empty a language > --redo makes a fresh glossary and exits 0 when everything arrives  439ms
   ✓ a translation run cannot empty a language > does not take an error object for a glossary  572ms
   ✓ a translation run cannot empty a language > adapting another region does not take an error object for "no change"  702ms
   ✓ a translation run cannot empty a language > adapting keeps the old text for a broken answer, and takes the other region’s where nothing changes  803ms
 ✓ tests/androidReleaseGuard.test.ts (10 tests) 4428ms
   ✓ android-check-bundle.mjs and files Git does not know > keeps its existing pass and fail cases on a clean bundle  1064ms
   ✓ android-check-bundle.mjs and files Git does not know > reads --min-version-code as the highest PHONE code, and refuses any code in the watch band (wearos-plan §4)  1170ms
   ✓ android-check-bundle.mjs and files Git does not know > fails a bundle built with an untracked file in public/, naming the file  426ms
   ✓ android-check-bundle.mjs and files Git does not know > still fails once the untracked file is deleted, because the bundle carries it and Git never did  533ms
   ✓ android-check-bundle.mjs and files Git does not know > fails a bundle whose copy of a committed file differs from Git at its revision  462ms
   ✓ android-check-bundle.mjs and files Git does not know > fails while an untracked source file sits in src/, even if the bundle does not show it  405ms
   ✓ android-check-bundle.mjs and files Git does not know > ignores .gitignored files such as .DS_Store, in the checkout and in the bundle  366ms
 ✓ tests/questCabParts.test.ts (16 tests) 3838ms
   ✓ the livery atlas (G1.3) > leaves every face but the shelf and sill tops as they were (a white corner)  3476ms
 ✓ tests/questGumRidge.test.ts (3 tests) 2413ms
   ✓ the gum between two districts > lies low where the seam is open, with no hole in the street, and HYDRA-1 no longer goes through a wall of it  1405ms
   ✓ the gum between two districts > keeps its full ridge under the rows of teeth and at the gum round the board, and never steps  1006ms
 ✓ tests/questRun.test.ts (18 tests) 4947ms
   ✓ the Quest run and its save > a Pulp Rescue timeout: no ions, the companion lifted to the safe floor (never lowered); kept on reload  1393ms
   ✓ the Quest run and its save > discards a pre-erase normal finish, including shelf and rush records (flush before finish: true)  308ms
   ✓ the Quest run and its save > A10: nextWorldId follows cityAfterWin until all 5 are done (then offers a bonus city), null on loss/Pulp Rescue, and start city picks first unfinished  1495ms
 ✓ tests/questCabCity.test.ts (39 tests) 3110ms
   ✓ G1: Shared rideKit ref-counting, context restore, and QuestStage lifecycle > attachCity detaches drawn blocks, moves beams/glow behind rearZ, keeps fallback, and leaks nothing over 10 mounts  1635ms
 ✓ tests/questSurgeWave.test.ts (16 tests) 5107ms
   ✓ the Surge wave in the cab > rolls away from the cab in step with the game’s wave, over the ground, and never comes near the seat  1600ms
   ✓ the Surge wave in the cab > rolls on to its end when the run is won, by that very Surge or in the middle of it, and no painted ring comes back  388ms
   ✓ the Surge wave in the cab > under Reduce Motion the painted ring standing in for it holds one radius and only fades, in play and after the winning Surge  578ms
   ✓ the Surge wave in the cab > throws its drops only while it rolls: none pours out of a wave that waits in a pause  338ms
stdout | tests/completionBot.test.ts > completion bot, auto-scrub (A14-auto) > wins world_1 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin
A14-auto web world_1: steps 7746 (hold 7224), care warnings 0 (hold 0), care bonus 250 (hold 250), gum irritation 0 (hold 0)

(node:88879) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/questProps.test.ts (23 tests) 2078ms
   ✓ G3.2 the compact prop files > every shipped shape decodes within its cap (5,000 triangles for kit shapes, 20,000 for a landmark) and one material  1172ms
   ✓ G3 QuestStage payoffs and city replacement > deduplicates cleaning payoffs when a crumb and a mound share a cell, and clears bubbles on city replacement  336ms
 ✓ tests/hydraII.test.ts (41 tests) 1536ms
   ✓ HYDRA-II > tracks every gap in both directions even at full charge, then forgets it on a new dive  315ms
 ✓ tests/questMuseumArch.test.ts (11 tests) 1489ms
   ✓ Museum Arch Round 2 (world_1 giant hinged typodont) > gives free flanks outward normals, keeps upper jaw x >= 62 in z=[4.5..27.5], keeps gallery hFrac <= 0.52 (>=85%), and maintains tight arch contacts  998ms
 ✓ tests/qualityGovernor.test.ts (33 tests) 2205ms
   ✓ quality governor: no flipping between a level that is too slow and one that is fast enough > the wait doubles from a minute to ten minutes and then stays there  716ms
 ✓ tests/questWayfinding.test.ts (6 tests) 2000ms
   ✓ CityWayfinder: walking areas, gates, stubs, LOS, multi-hop costs, and hysteresis across all 9 worlds > guarantees clear line-of-sight from probe to waypoint across 500 sampled positions per city  1599ms
   ✓ CityWayfinder: walking areas, gates, stubs, LOS, multi-hop costs, and hysteresis across all 9 worlds > wobbling across the point where the best gap changes keeps the gap already chosen  327ms
stdout | tests/completionBot.test.ts > completion bot, auto-scrub (A14-auto) > wins world_2 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin
A14-auto web world_2: steps 8469 (hold 7359), care warnings 0 (hold 0), care bonus 250 (hold 250), gum irritation 0 (hold 0)

 ✓ tests/questGermPop.test.ts (8 tests) 2429ms
   ✓ a popped germ in the cab > throws its jelly out and away from the pilot, and it lands on the street  1785ms
stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick -1, still eligible false)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:334:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick -1, still eligible false)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick -1, still eligible false)
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick -1, still eligible false)
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on confirm (stick 1, still eligible false)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:334:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on confirm (stick 1, still eligible false)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on confirm (stick 1, still eligible false)
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on confirm (stick 1, still eligible false)
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick 1, still eligible true)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:334:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick 1, still eligible true)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick 1, still eligible true)
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick 1, still eligible true)
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

 ✓ tests/questSpringLook.test.ts (13 tests) 2187ms
   ✓ the spring models as shipped > stand with their foot in the street as it is drawn too, whose cracks lie lower than the game’s ground, in a soft shade that lies on it  799ms
stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on confirm (stick 0, still eligible false)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:334:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on confirm (stick 0, still eligible false)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on confirm (stick 0, still eligible false)
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on confirm (stick 0, still eligible false)
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick 0, still eligible true)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:334:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick 0, still eligible true)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick 0, still eligible true)
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Acid Rush launch from the painted Home card > checks the displayed city and completion on select (stick 0, still eligible true)
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

 ✓ tests/questStage.test.ts (46 tests) 1404ms
   ✓ QuestStage > switching city disposes every geometry, material and texture of the last one  376ms
stderr | tests/questHome.test.ts > H2: HomeWorld 10 mount/exit cycles dispose cleanly without leaking into CabPaint > leaves zero retained materials in CabPaint after 10 cycles
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:396:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHome.test.ts:422:24
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > H2: HomeWorld 10 mount/exit cycles dispose cleanly without leaking into CabPaint > leaves zero retained materials in CabPaint after 10 cycles
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > H2: HomeWorld 10 mount/exit cycles dispose cleanly without leaking into CabPaint > leaves zero retained materials in CabPaint after 10 cycles
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > opens on the first city not yet completed, already facing it
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:500:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:505:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > opens on the first city not yet completed, already facing it
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > opens on the first city not yet completed, already facing it
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > cannot point at, or touch, a city on the far side
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:512:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHome.test.ts > Home: the globe that turns > cannot point at, or touch, a city on the far side
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > cannot point at, or touch, a city on the far side
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > cannot point at, or touch, a city on the far side
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > uses only the pressing controller even with reversed ray order (false)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:555:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questHome.test.ts > Home: the globe that turns > uses only the pressing controller even with reversed ray order (false)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > uses only the pressing controller even with reversed ray order (false)
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > uses only the pressing controller even with reversed ray order (false)
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > uses only the pressing controller even with reversed ray order (true)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:555:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questHome.test.ts > Home: the globe that turns > uses only the pressing controller even with reversed ray order (true)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > uses only the pressing controller even with reversed ray order (true)
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > uses only the pressing controller even with reversed ray order (true)
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

 ✓ tests/stardustSim.test.ts (20 tests) 1789ms
   ✓ GPU stardust: the shared spec (the Swift twin pins the same numbers: StardustSimTests) > carries one table of shapes, the same in both editions (run npx vite-node scripts/stardust-shapes.ts --write)  848ms
   ✓ GPU stardust: what the player sees, on the CPU reference > keeps every mote out of the tooth after every step of the whole ending, finite and within reach  535ms
stderr | tests/questHome.test.ts > Home: the globe that turns > A/X can confirm the city with the left controller, without accepting another ray
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:589:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questHome.test.ts > Home: the globe that turns > A/X can confirm the city with the left controller, without accepting another ray
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > A/X can confirm the city with the left controller, without accepting another ray
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > A/X can confirm the city with the left controller, without accepting another ray
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > A/X can confirm the city with the right controller, without accepting another ray
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:589:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questHome.test.ts > Home: the globe that turns > A/X can confirm the city with the right controller, without accepting another ray
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > A/X can confirm the city with the right controller, without accepting another ray
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > A/X can confirm the city with the right controller, without accepting another ray
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > repaints a changed selection before Travel on button 0
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:615:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questHome.test.ts > Home: the globe that turns > repaints a changed selection before Travel on button 0
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > repaints a changed selection before Travel on button 0
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > repaints a changed selection before Travel on button 0
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > repaints a changed selection before Travel on button 4
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:615:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questHome.test.ts > Home: the globe that turns > repaints a changed selection before Travel on button 4
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > repaints a changed selection before Travel on button 4
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > repaints a changed selection before Travel on button 4
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > binds pinches to the initiating hand, preserves a direct fingertip, and guards a held pinch after a menu
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:636:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHome.test.ts > Home: the globe that turns > binds pinches to the initiating hand, preserves a direct fingertip, and guards a held pinch after a menu
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > binds pinches to the initiating hand, preserves a direct fingertip, and guards a held pinch after a menu
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > binds pinches to the initiating hand, preserves a direct fingertip, and guards a held pinch after a menu
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > eases round in under a second, and at once under Reduce Motion
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:666:7
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:666:7
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > eases round in under a second, and at once under Reduce Motion
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > eases round in under a second, and at once under Reduce Motion
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > reaches all six places with the card buttons
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at withHome (/Users/jab/MouthLife/tests/questHome.test.ts:476:19)
    at /Users/jab/MouthLife/tests/questHome.test.ts:678:5
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHome.test.ts > Home: the globe that turns > reaches all six places with the card buttons
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > reaches all six places with the card buttons
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > reaches all six places with the card buttons
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

stderr | tests/questHome.test.ts > Home: the globe that turns > keeps one globe, sky and sun, and turns the sun with the room
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at /Users/jab/MouthLife/tests/questHome.test.ts:699:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
    at runTest (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1574:12)

stderr | tests/questHome.test.ts > Home: the globe that turns > keeps one globe, sky and sun, and turns the sun with the room
home: the deck did not load; the furniture stands without it Error: HTTP 404 for /src/quest/assets/vr/vr_home_deck.webp
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:115:26

stderr | tests/questHome.test.ts > Home: the globe that turns > keeps one globe, sky and sun, and turns the sun with the room
home: the globe maps did not load; showing plain sea Error: HTTP 404 for /src/quest/assets/vr/vr_home_earth.webp
    at loadMap (/Users/jab/MouthLife/src/quest/places/earthGlobe.ts:139:22)
    at async Promise.all (index 0)
home: the station marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_station.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the rescue marker did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_rescue.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
home: the prize tooth did not load; keeping its stand-in Error: HTTP 404 for /src/quest/assets/vr/vr_home_tooth.mlp
    at /Users/jab/MouthLife/src/quest/places/prizeTooth.ts:55:26

stderr | tests/questHome.test.ts > Home: the globe that turns > keeps one globe, sky and sun, and turns the sun with the room
home: room props did not load; continuing with minimal orbital room Error: HTTP 404 for /src/quest/assets/vr/vr_home_bench.mlp
    at fetchPropPair (/Users/jab/MouthLife/src/quest/places/homeMarkers.ts:43:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:103:3)
    at /Users/jab/MouthLife/src/quest/places/HomeWorld.ts:142:43

 ✓ tests/questPlaceSky.test.ts (15 tests) 1998ms
   ✓ Home when nothing led there, as after the opening > stays dark until its sky is there, takes it to the GPU behind the dark, and then shows all of it  345ms
 ✓ tests/questRescueClock.test.ts (3 tests) 2244ms
   ✓ F6: VR clock for Pulp Rescue (flat unchanged at 90 s; VR 120 s and 1.15x par) > leaves the shared pulp_rescue cartridge untouched (90 s timeout, par 90, no rescueDurationSec field)  616ms
   ✓ F6: VR clock for Pulp Rescue (flat unchanged at 90 s; VR 120 s and 1.15x par) > gives a vrCartridge Pulp Rescue run 120 s, par 103.5 s, 20 s warning starting at 100 s, and VR par scoring  1627ms
 ✓ tests/questHome.test.ts (36 tests) 1683ms
   ✓ Home: the markers > frees every marker, glow and material it made, ten times over  600ms
stdout | tests/completionBot.test.ts > completion bot, auto-scrub (A14-auto) > wins world_3 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin
A14-auto web world_3: steps 8487 (hold 7195), care warnings 5 (hold 4), care bonus 125 (hold 150), gum irritation 0 (hold 0)

 ✓ tests/brushCamera.test.ts (42 tests) 467ms
 ✓ tests/questConvertRide.test.ts (1 test) 1460ms
   ✓ convertRide.mjs --only > replaces one textured model in a work folder that holds no city picture (the recipe in pagoda_top.py)  1459ms
 ✓ tests/questRideKits.test.ts (53 tests) 1755ms
 ✓ tests/androidWearBundle.test.ts (28 tests) 1492ms
   ✓ android-check-wear-bundle.mjs on a hand-made bundle > exits 1 naming each failure, for the wearqa debug manifest and for QA code in the dex  518ms
   ✓ android-check-wear-bundle.mjs on a hand-made bundle > exits 1 for a code Play has seen, and 2 for missing or phone-sized floors  639ms
 ✓ tests/questHomePrize.test.ts (7 tests) 1964ms
   ✓ the prize tooth > shows the player, who looks up at it, all five cusps and two roots apart, however it sways  1324ms
   ✓ its stars > are five-pointed, stand clear of the tooth however it sways, and all face the player  568ms
 ✓ tests/cityKitCopies.test.ts (17 tests) 1360ms
 ✓ tests/questD5WristAndHands.test.ts (8 tests) 865ms
   ✓ D5: InputRouter end-to-end hand-only play (drive, twist turn, scrub, quick-pinch floss, toolRay) > unlocks QuestInput.holdUntilNeutral on open tracked hands and seals Toronto District 1 at cab Cruise speed  839ms
 ✓ tests/questBrushPose.test.ts (22 tests) 1031ms
 ✓ tests/finaleModels.test.ts (45 tests) 921ms
stdout | tests/completionBot.test.ts > completion bot, auto-scrub (A14-auto) > wins world_4 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin
A14-auto web world_4: steps 8780 (hold 7112), care warnings 0 (hold 0), care bonus 250 (hold 250), gum irritation 0 (hold 0)

stderr | tests/questPrologue.test.ts > H3: PrologueWorld lifecycle, release guard, and Reduce Motion > completes 10 begin/exit cycles with zero CabPaint leaks and ignores held buttons on entry
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:128:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:137:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)

stderr | tests/questPrologue.test.ts > H3: PrologueWorld lifecycle, release guard, and Reduce Motion > completes 10 begin/exit cycles with zero CabPaint leaks and ignores held buttons on entry
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

 ✓ tests/serviceWorker.test.ts (68 tests) 1187ms
 ✓ tests/reviewFixes.test.ts (14 tests) 1424ms
   ✓ a model on its way to the GPU when the phone takes the graphics away > is made ready for the screen and the glow, and says whether its shaders run  530ms
   ✓ a model on its way to the GPU when the phone takes the graphics away > starts again once they are back, whether or not it noticed them go  308ms
   ✓ a model on its way to the GPU when the phone takes the graphics away > is not given up when the browser calls its shaders failed just before it tells that the graphics are gone  524ms
stderr | unknown test
models: orbit_aurora could not be loaded; the drawing is used Error: models: orbit_aurora is not an MLK1 file
    at decodeKitSteps (/Users/jab/MouthLife/src/engine/render/models/modelFile.ts:102:62)
    at decodeKitSteps.next (<anonymous>)
    at runInSteps (/Users/jab/MouthLife/src/engine/render/models/inSteps.ts:51:24)
    at readCityKit (/Users/jab/MouthLife/src/engine/render/models/cityKits.ts:83:20)

 ✓ tests/questRideSeas.test.ts (28 tests) 714ms
stderr | tests/questPrologue.test.ts > the enamel crystal > turns on from where it was after being held, without a snap
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:467:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)

stderr | tests/questPrologue.test.ts > the enamel crystal > turns on from where it was after being held, without a snap
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

stderr | tests/questPrologue.test.ts > the enamel crystal > keeps atoms and their tracks off the story card and the crystal off the samples, at every reach
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:580:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questPrologue.test.ts:580:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1863:10)

stderr | tests/questPrologue.test.ts > the enamel crystal > keeps atoms and their tracks off the story card and the crystal off the samples, at every reach
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

 ✓ tests/questPrologue.test.ts (17 tests) 714ms
 ✓ tests/questCabBody.test.ts (13 tests) 890ms
   ✓ the cockpit model in the shell > leaves every other part exactly as it was, reading the white of the picture  337ms
stdout | tests/questDrive.test.ts > driving Toronto through the Quest loop and input > a scripted sweep with the trigger held seals the first zone (district:sealed)
zone 1 sealed after 70.6 s of sim time

 ✓ tests/questDrive.test.ts (1 test) 1141ms
   ✓ driving Toronto through the Quest loop and input > a scripted sweep with the trigger held seals the first zone (district:sealed)  1140ms
 ✓ tests/webLateStage.test.ts (15 tests) 574ms
 ✓ tests/questPlacedSound.test.ts (5 tests) 758ms
   ✓ E2: SoundEngine.playAt and PlacedSoundPool spatialization > reuses 8 pooled panners across 1,000 sounds, assigns nearest 4 HRTF + rest equalpower, and evicts quietest when full  427ms
 ✓ tests/cityFinale.test.ts (48 tests) 812ms
   ✓ city finale drawings > generated Swift matches the drawings and finales (run npx vite-node scripts/skyline-native.ts --write)  595ms
 ✓ tests/questVrText.test.ts (7 tests) 988ms
   ✓ B5: VR translation layer, extraction, fillText guard, offline precache, and async redraw > passes both i18n-extract --check and --check --set vr, keeps the two string lists apart, and validates all 9 VR packs  547ms
 ✓ tests/worldSessionBrushSpeed.test.ts (4 tests) 26051ms
   ✓ F1: WorldSession.brushSpeed > gives identical completion-bot results across all 6 stages with brushSpeed: 0 as without the field  25971ms
 ✓ tests/watchSettlement.test.ts (114 tests) 825ms
 ✓ tests/questCabSkyline.test.ts (49 tests) 741ms
 ✓ tests/questRidePortal.test.ts (12 tests) 815ms
   ✓ the portal of teeth > hides the cut edge of every crown in the gum, from the first moment a tooth shows until the ring stands open  462ms
stdout | tests/completionBot.test.ts > completion bot, auto-scrub (A14-auto) > wins world_5 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin
A14-auto web world_5: steps 9147 (hold 7732), care warnings 0 (hold 0), care bonus 250 (hold 250), gum irritation 0 (hold 0)

stderr | tests/questOpeningShot.test.ts > the opening > starts dark and small with no atom in sight, and all of it is there five seconds later
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:171:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

(node:89485) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
stderr | tests/questOpeningShot.test.ts > the opening > is at its end before its first step under Reduce Motion, and still after it
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:199:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

 ✓ tests/citySkylines.test.ts (13 tests) 747ms
   ✓ city skylines for every stage > drawings stay inside the frame and are light enough to draw  564ms
stderr | tests/questOpeningShot.test.ts > the opening > is at its end before its first step under passthrough, and still after it
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:199:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

 ✓ tests/parentGate.test.ts (30 tests) 728ms
   ✓ the grown-up question: the sum and its four answers > offers four different answers above zero, in rising order, the right one among them  475ms
stderr | tests/questOpeningShot.test.ts > the opening > does nothing for a press on "skip" while its card is dark, and all of it once the card can be read
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:215:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questOpeningShot.test.ts > the opening > does nothing for a press on "next" while its card is dark, and all of it once the card can be read
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:215:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questOpeningShot.test.ts > the opening > is as deaf to A while its card is dark
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:238:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questOpeningShot.test.ts > the opening > is as deaf to B or Y while its card is dark
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:238:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20

stderr | tests/questOpeningShot.test.ts > the opening > leaves the shared sky lit for Home, however early the player goes
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:257:19
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questOpeningShot.test.ts > the opening > lets every atom out of the star's own disc, as the player sees it, at either reach
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:269:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at open (/Users/jab/MouthLife/tests/questOpeningShot.test.ts:164:18)
    at /Users/jab/MouthLife/tests/questOpeningShot.test.ts:269:21
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

 ✓ tests/questOpeningShot.test.ts (14 tests) 984ms
   ✓ the light on the sky, by the dome's own shader > dawns: nowhere does it come fast, and it settles slowly  366ms
 ✓ tests/stageGems.test.ts (13 tests) 366ms
stdout | tests/completionBot.test.ts > completion bot, auto-scrub (A14-auto) > wins pulp_rescue within 1.25x the hold steps, under a cap of 2x, and matches its auto pin
A14-auto web pulp_rescue: steps 4435 (hold 4077), care warnings 6 (hold 6), care bonus 100 (hold 100), gum irritation 0 (hold 0)

stdout | tests/questCabSpeeds.test.ts > Q3c.2 cab speed tiers and acid-clearing sideways floor > meets >= 1.1x sweep threshold (1.65 u/s) in acid across every tier, scale, and stick direction through real QuestInput + WorldSession
Q3c.2 cab speeds (target >= 1.65 u/s):
0.80 m/u gentle open forward  4.375 u/s (3.50 m/s)
0.80 m/u gentle open sideways 2.625 u/s (2.10 m/s)
0.80 m/u gentle open diag-fr  3.608 u/s (2.89 m/s)
0.80 m/u gentle acid forward  3.062 u/s (2.45 m/s)
0.80 m/u gentle acid sideways 1.838 u/s (1.47 m/s)
0.80 m/u gentle acid diag-fr  2.525 u/s (2.02 m/s)
0.80 m/u cruise open forward  5.625 u/s (4.50 m/s)
0.80 m/u cruise open sideways 3.375 u/s (2.70 m/s)
0.80 m/u cruise open diag-fr  4.638 u/s (3.71 m/s)
0.80 m/u cruise acid forward  3.938 u/s (3.15 m/s)
0.80 m/u cruise acid sideways 2.362 u/s (1.89 m/s)
0.80 m/u cruise acid diag-fr  3.247 u/s (2.60 m/s)
0.80 m/u full   open forward  9.200 u/s (7.36 m/s)
0.80 m/u full   open sideways 5.520 u/s (4.42 m/s)
0.80 m/u full   open diag-fr  7.587 u/s (6.07 m/s)
0.80 m/u full   acid forward  6.440 u/s (5.15 m/s)
0.80 m/u full   acid sideways 3.864 u/s (3.09 m/s)
0.80 m/u full   acid diag-fr  5.311 u/s (4.25 m/s)
1.00 m/u gentle open forward  3.500 u/s (3.50 m/s)
1.00 m/u gentle open sideways 2.357 u/s (2.36 m/s)
1.00 m/u gentle open diag-fr  2.984 u/s (2.98 m/s)
1.00 m/u gentle acid forward  2.450 u/s (2.45 m/s)
1.00 m/u gentle acid sideways 1.650 u/s (1.65 m/s)
1.00 m/u gentle acid diag-fr  2.089 u/s (2.09 m/s)
1.00 m/u cruise open forward  4.500 u/s (4.50 m/s)
1.00 m/u cruise open sideways 2.700 u/s (2.70 m/s)
1.00 m/u cruise open diag-fr  3.711 u/s (3.71 m/s)
1.00 m/u cruise acid forward  3.150 u/s (3.15 m/s)
1.00 m/u cruise acid sideways 1.890 u/s (1.89 m/s)
1.00 m/u cruise acid diag-fr  2.598 u/s (2.60 m/s)
1.00 m/u full   open forward  9.200 u/s (9.20 m/s)
1.00 m/u full   open sideways 5.520 u/s (5.52 m/s)
1.00 m/u full   open diag-fr  7.587 u/s (7.59 m/s)
1.00 m/u full   acid forward  6.440 u/s (6.44 m/s)
1.00 m/u full   acid sideways 3.864 u/s (3.86 m/s)
1.00 m/u full   acid diag-fr  5.311 u/s (5.31 m/s)
1.25 m/u gentle open forward  2.800 u/s (3.50 m/s)
1.25 m/u gentle open sideways 2.357 u/s (2.95 m/s)
1.25 m/u gentle open diag-fr  2.588 u/s (3.24 m/s)
1.25 m/u gentle acid forward  1.960 u/s (2.45 m/s)
1.25 m/u gentle acid sideways 1.650 u/s (2.06 m/s)
1.25 m/u gentle acid diag-fr  1.812 u/s (2.26 m/s)
1.25 m/u cruise open forward  3.600 u/s (4.50 m/s)
1.25 m/u cruise open sideways 2.357 u/s (2.95 m/s)
1.25 m/u cruise open diag-fr  3.043 u/s (3.80 m/s)
1.25 m/u cruise acid forward  2.520 u/s (3.15 m/s)
1.25 m/u cruise acid sideways 1.650 u/s (2.06 m/s)
1.25 m/u cruise acid diag-fr  2.130 u/s (2.66 m/s)
1.25 m/u full   open forward  7.360 u/s (9.20 m/s)
1.25 m/u full   open sideways 4.416 u/s (5.52 m/s)
1.25 m/u full   open diag-fr  6.069 u/s (7.59 m/s)
1.25 m/u full   acid forward  5.152 u/s (6.44 m/s)
1.25 m/u full   acid sideways 3.091 u/s (3.86 m/s)
1.25 m/u full   acid diag-fr  4.248 u/s (5.31 m/s)

 ✓ tests/stageWait.test.ts (52 tests) 662ms
 ✓ tests/questCabSpeeds.test.ts (5 tests) 873ms
   ✓ Q3c.2 cab speed tiers and acid-clearing sideways floor > meets >= 1.1x sweep threshold (1.65 u/s) in acid across every tier, scale, and stick direction through real QuestInput + WorldSession  810ms
 ✓ tests/questMouthModels.test.ts (42 tests) 454ms
 ✓ tests/questHomeDeck.test.ts (8 tests) 1011ms
   ✓ Home on its deck > keeps its furniture when only the deck's picture does not load, and has the deck the next time  318ms
 ✓ tests/questHomeBalloon.test.ts (9 tests) 663ms
 ✓ tests/questSweepArc.test.ts (7 tests) 309ms
 ✓ tests/webRenderLean.test.ts (15 tests) 598ms
   ✓ victory prop uploads > keeps all eight waterfronts and moving groups indexed and in bounds  343ms
stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in en
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

 ✓ tests/wearModule.test.ts (24 tests) 536ms
stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in de
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in es
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in fr
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in ja
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in ko
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in pt
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in zh
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in zh-HK
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

stderr | tests/questStoryCard.test.ts > the story card > fits every text on every page, whole and large, in zh-Hant
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:95:43
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

 ✓ tests/questBrushHead.test.ts (13 tests) 544ms
stderr | tests/questPlaceHands.test.ts > a held crystal and the glove > comes to rest past the fingertips, or on an open palm, and stays there as the hand moves
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

stderr | tests/questStoryCard.test.ts > the story card > does not move the text when another sample is chosen
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at pages (/Users/jab/MouthLife/tests/questStoryCard.test.ts:75:18)
    at /Users/jab/MouthLife/tests/questStoryCard.test.ts:138:20
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20

 ✓ tests/questStoryCard.test.ts (12 tests) 573ms
stderr | tests/questPlaceHands.test.ts > a held crystal and the glove > stands as far from the glove on a controller as from a bare hand's
prologue: hardness sample props did not load; keeping procedural markers TypeError: Cannot read properties of undefined (reading 'ok')
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:13)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

 ✓ tests/questIsolation.test.ts (16 tests) 476ms
stderr | tests/questPlaceHands.test.ts > a held crystal and the glove > holds still while the other hand is at it, and goes on to its place when that hand leaves
prologue: hardness sample props did not load; keeping procedural markers TypeError: Cannot read properties of undefined (reading 'ok')
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:13)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

stderr | tests/questPlaceHands.test.ts > a held crystal and the glove > turns with the wrist at once (Reduce Motion: false)
prologue: hardness sample props did not load; keeping procedural markers TypeError: Cannot read properties of undefined (reading 'ok')
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:13)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

stderr | tests/questPlaceHands.test.ts > a held crystal and the glove > turns with the wrist at once (Reduce Motion: true)
prologue: hardness sample props did not load; keeping procedural markers TypeError: Cannot read properties of undefined (reading 'ok')
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:13)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

 ✓ tests/questRideSkyline.test.ts (9 tests) 402ms
stderr | tests/questPlaceHands.test.ts > a held crystal and the glove > passes to a hand that closes where the crystal was seen, just after it was taken and once it is at rest
prologue: hardness sample props did not load; keeping procedural markers TypeError: Cannot read properties of undefined (reading 'ok')
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:13)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

 ✓ tests/questPlaceHands.test.ts (11 tests) 442ms
stderr | tests/questHomeCards.test.ts > Home's side cards > face the player, in view, and cover neither the globe nor a marker (normal reach)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHomeCards.test.ts:46:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHomeCards.test.ts > Home's side cards > face the player, in view, and cover neither the globe nor a marker (near reach)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHomeCards.test.ts:46:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHomeCards.test.ts > Home's city card > has the whole Travel button just under the Earth (normal reach, Acid Rush offered: false)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHomeCards.test.ts:85:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHomeCards.test.ts > Home's city card > has the whole Travel button just under the Earth (normal reach, Acid Rush offered: true)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHomeCards.test.ts:85:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHomeCards.test.ts > Home's city card > has the whole Travel button just under the Earth (near reach, Acid Rush offered: false)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHomeCards.test.ts:85:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHomeCards.test.ts > Home's city card > has the whole Travel button just under the Earth (near reach, Acid Rush offered: true)
painted sky: home did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at HomeWorld.begin (/Users/jab/MouthLife/src/quest/places/HomeWorld.ts:519:16)
    at /Users/jab/MouthLife/tests/questHomeCards.test.ts:85:17
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:861:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_1 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web toggle world_1: steps 7172 (hold 7224), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 21 times

stderr | tests/questHomeCards.test.ts > the opening's five samples > stand on one line, clear of the story card and of the crystal at its lowest (normal reach)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questHomeCards.test.ts:117:18
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questHomeCards.test.ts > the opening's five samples > stand on one line, clear of the story card and of the crystal at its lowest (near reach)
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at /Users/jab/MouthLife/tests/questHomeCards.test.ts:117:18
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:863:59
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

 ✓ tests/questHomeCards.test.ts (8 tests) 394ms
 ✓ tests/questGateLook.test.ts (8 tests) 587ms
 ✓ tests/streetProps.test.ts (10 tests) 547ms
   ✓ the street props > never come between the camera and a germ or a sugar crystal  504ms
 ✓ tests/questRideArrival.test.ts (14 tests) 489ms
 ✓ tests/questCabShell.test.ts (13 tests) 548ms
 ✓ tests/stageDrawRange.test.ts (8 tests) 464ms
 ✓ tests/finaleFraming.test.ts (40 tests) 529ms
 ✓ tests/controlStrings.test.ts (1918 tests) 512ms
 ✓ tests/questCloseUp.test.ts (11 tests) 454ms
stderr | tests/questCodeReviewFixes.test.ts > C7: Code review bug reproductions > Point 3: RideWorld.dispose closes its bitmap and loadRideKit closes decoded bitmap on decode failure
finale: the ending could not be built; opening the report instead Error: ride: toronto has no model city_hall
    at part (/Users/jab/MouthLife/src/quest/finale/RideWorld.ts:357:25)
    at new RideWorld (/Users/jab/MouthLife/src/quest/finale/RideWorld.ts:369:21)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:333:24)
    at async Promise.all (index 0)
    at async Promise.all (index 0)

 ✓ tests/questDash.test.ts (13 tests) 366ms
   ✓ the dash gauges > the rescue countdown in Pulp Rescue (flat 90 s and VR 120 s)  347ms
 ✓ tests/questCulling.test.ts (2 tests) 236ms
 ✓ tests/questDashFace.test.ts (7 tests) 471ms
 ✓ tests/questCodeReviewFixes.test.ts (12 tests) 562ms
 ✓ tests/openingArt.test.ts (4 tests) 441ms
 ✓ tests/questSkylineBatch.test.ts (11 tests) 447ms
 ✓ tests/i18n.test.ts (31 tests) 396ms
 ✓ tests/questGloveFingers.test.ts (21 tests) 674ms
 ✓ tests/questSkyLife.test.ts (22 tests) 645ms
   ✓ searchlights > taper from a narrow foot to a tip under 5° wide from anywhere on the board, where they have faded out  332ms
 ✓ tests/questGestures.test.ts (28 tests) 725ms
   ✓ F2: HandTrail memory cap (Rule 6) & writeGestureHand > never retains any sample older than HAND_MEMORY_SEC (1 s)  410ms
stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_2 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web toggle world_2: steps 8377 (hold 7359), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 21 times

(node:89814) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/questRideSky.test.ts (17 tests) 413ms
 ✓ tests/questCabRun.test.ts (3 tests) 499ms
   ✓ the map room on the same run > Y to the table and back: the sim never stops, one session, a held stick waits for rest both ways  345ms
 ✓ tests/clearedStorage.test.ts (116 tests) 209ms
stderr | tests/questPrologueHands.test.ts > taking the crystal with a pinch > takes it between the fingertips, well in front of the palm, and not by the palm alone
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at world (/Users/jab/MouthLife/tests/questPrologueHands.test.ts:73:13)
    at /Users/jab/MouthLife/tests/questPrologueHands.test.ts:103:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questPrologueHands.test.ts > taking the crystal with a pinch > takes it between the fingertips, well in front of the palm, and not by the palm alone
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

 ✓ tests/finaleTour.test.ts (13 tests) 276ms
 ✓ tests/pendingBrush.test.ts (67 tests) 293ms
stderr | tests/questPrologueHands.test.ts > taking the crystal with a pinch > does not move it on the frame it is taken or passed
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at world (/Users/jab/MouthLife/tests/questPrologueHands.test.ts:73:13)
    at /Users/jab/MouthLife/tests/questPrologueHands.test.ts:150:28
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questPrologueHands.test.ts > taking the crystal with a pinch > does not move it on the frame it is taken or passed
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

stderr | tests/questPrologueHands.test.ts > taking the crystal with a pinch > does not move it on the frame it is taken or passed, under Reduce Motion
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at world (/Users/jab/MouthLife/tests/questPrologueHands.test.ts:73:13)
    at /Users/jab/MouthLife/tests/questPrologueHands.test.ts:150:28
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questPrologueHands.test.ts > taking the crystal with a pinch > does not move it on the frame it is taken or passed, under Reduce Motion
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

stderr | tests/questPrologueHands.test.ts > the card while the crystal is held > ignores the taking hand whose ray rests on Next, and lets the other hand press it
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at world (/Users/jab/MouthLife/tests/questPrologueHands.test.ts:73:13)
    at /Users/jab/MouthLife/tests/questPrologueHands.test.ts:186:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questPrologueHands.test.ts > the card while the crystal is held > ignores the taking hand whose ray rests on Next, and lets the other hand press it
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

stderr | tests/questPrologueHands.test.ts > the card while the crystal is held > does not press what the other hand only points at, when this hand takes or passes the crystal
painted sky: prologue did not load; the plain sky stays Error: this platform cannot decode pictures
    at load (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:112:26)
    at Object.show (/Users/jab/MouthLife/src/quest/stage/paintedSky.ts:148:24)
    at createPlaceSky (/Users/jab/MouthLife/src/quest/places/placeSky.ts:96:18)
    at PrologueWorld.begin (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:468:16)
    at world (/Users/jab/MouthLife/tests/questPrologueHands.test.ts:73:13)
    at /Users/jab/MouthLife/tests/questPrologueHands.test.ts:201:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:1897:20
    at new Promise (<anonymous>)

stderr | tests/questPrologueHands.test.ts > the card while the crystal is held > does not press what the other hand only points at, when this hand takes or passes the crystal
prologue: hardness sample props did not load; keeping procedural markers Error: HTTP 404 for /src/quest/assets/vr/vr_sample_gold.mlp
    at fetchSamplePair (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:102:23)
    at async Promise.allSettled (index 0)
    at settleBatch (/Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:128:3)
    at /Users/jab/MouthLife/src/quest/places/PrologueWorld.ts:136:36

 ✓ tests/questPrologueHands.test.ts (8 tests) 256ms
(node:89824) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/lateBrush.test.ts (24 tests) 275ms
 ✓ tests/questHandsHints.test.ts (19 tests) 284ms
 ✓ tests/oralSurfaceGrid.test.ts (18 tests) 239ms
 ✓ tests/homeBalloonScene.test.ts (9 tests) 175ms
 ✓ tests/questCab.test.ts (25 tests) 291ms
 ✓ tests/musicAudio.test.ts (29 tests) 442ms
   ✓ music theory & theme selection > generateStep is deterministic, finite and in a safe register  340ms
 ✓ tests/graphicsRefresh.test.ts (21 tests) 461ms
 ✓ tests/questCabLamps.test.ts (14 tests) 256ms
stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > warms the ride through a target with the headset colour space, so the programs are the shown ones (E2)
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:739:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:739:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}

 ✓ tests/questRideCrystals.test.ts (4 tests) 243ms
stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > warms the ride through a target with the headset colour space, so the programs are the shown ones (E2)
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:739:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > watching the ending alone again clears an old touch on the city world, which that playback never flies
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:750:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:750:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:357:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:750:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > watching the ending alone again clears an old touch on the city world, which that playback never flies
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:750:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > keeps comfortOverlay in gameplayScene during curtain, moves it with rig in playing & sanctuary, and restores it on withGameplayRig, watch-twice, and exit()
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:783:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:783:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > keeps comfortOverlay in gameplayScene during curtain, moves it with rig in playing & sanctuary, and restores it on withGameplayRig, watch-twice, and exit()
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:783:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > keeps comfortOverlay in gameplayScene on exit() during curtain, a second begin() during curtain, or a failed compile
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:844:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:844:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > keeps comfortOverlay in gameplayScene on exit() during curtain, a second begin() during curtain, or a failed compile
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:844:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > keeps comfortOverlay in gameplayScene on exit() during curtain, a second begin() during curtain, or a failed compile
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:856:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:856:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:859:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:859:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > keeps comfortOverlay in gameplayScene on exit() during curtain, a second begin() during curtain, or a failed compile
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:856:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:859:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > keeps comfortOverlay in gameplayScene on exit() during curtain, a second begin() during curtain, or a failed compile
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:873:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:873:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}

stderr | tests/questFinaleVictory.test.ts > A3: comfortOverlay scene parenting & flight draw order > keeps comfortOverlay in gameplayScene on exit() during curtain, a second begin() during curtain, or a failed compile
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:873:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:20 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}

stderr | tests/questFinaleVictory.test.ts > A4: OverlayInputGuard.suspend, FinaleDirector.suspend, and away gating > freezes reportSec and blocks poke/haptics while presenting & away, but opens the report veil after leaving VR
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:1066:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:1066:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}

stderr | tests/questFinaleVictory.test.ts > A4: OverlayInputGuard.suspend, FinaleDirector.suspend, and away gating > freezes reportSec and blocks poke/haptics while presenting & away, but opens the report veil after leaving VR
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questFinaleVictory.test.ts:1066:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}

 ✓ tests/questFinaleVictory.test.ts (26 tests) 257ms
 ✓ tests/questStreamMusic.test.ts (12 tests) 261ms
 ✓ tests/questHaze.test.ts (13 tests) 303ms
 ✓ tests/questPanel.test.ts (13 tests) 328ms
(node:89872) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/questRinse.test.ts (1 test) 406ms
   ✓ Fluoride Surge on the Quest street > anchors only a successful pour at the firing heading and uses the existing wave and motion clocks  405ms
 ✓ tests/questSoundEngineDefaults.test.ts (10 tests) 487ms
 ✓ tests/questMounds.test.ts (25 tests) 509ms
 ✓ tests/pacerProps.test.ts (14 tests) 496ms
 ✓ tests/questEmblemStorm.test.ts (10 tests) 319ms
 ✓ tests/questUiKit.test.ts (13 tests) 463ms
   ✓ C1: Quest VR UI Kit typography, button rules, WCAG contrast, and 1.4x 10-language fit > fits every language’s longest string on every card slot at textSize = 1.4 using stubTextMeasure  426ms
stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_3 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web toggle world_3: steps 7422 (hold 7195), care warnings 4 (hold 4), care bonus 150 (hold 150), Surge fired 19 times

 ✓ tests/questZeroAlloc.test.ts (6 tests) 327ms
 ✓ tests/stageSurface.test.ts (15 tests) 34ms
 ✓ tests/chineseLocales.test.ts (36 tests) 152ms
 ✓ tests/questCabBlink.test.ts (10 tests) 100ms
 ✓ tests/controlsScreen.test.ts (43 tests) 175ms
 ✓ tests/careWarningPace.test.ts (2 tests) 136ms
 ✓ tests/msStoreListing.test.ts (5 tests) 233ms
 ✓ tests/questD4GrabStick.test.ts (9 tests) 174ms
 ✓ tests/questSkyGlow.test.ts (9 tests) 140ms
 ✓ tests/questScrubFeel.test.ts (13 tests) 148ms
stdout | tests/questColonySectors.test.ts > G4.3 ColonySectorSampler: four world-aligned sectors, empty=clean, 4 Hz cadence, worst-city bound > samples at 4 Hz (0.25 s interval) and records worst-city cells per tick across every shipped city + FUTURE_CITY
G4.3 colony sector cells/tick (worst=2080):
world_1: 10 sites, 2080 cells/tick
world_2: 10 sites, 2080 cells/tick
world_3: 10 sites, 2080 cells/tick
world_4: 10 sites, 2080 cells/tick
world_5: 10 sites, 2074 cells/tick
pulp_rescue: 3 sites, 624 cells/tick
world_6: 9 sites, 1872 cells/tick
world_8: 10 sites, 2080 cells/tick
world_7: 10 sites, 2080 cells/tick
future_city: 1 sites, 208 cells/tick

stdout | tests/questTightSpace.test.ts > Q3c.3 SpeedCapRamp and real WorldSession corridor speed check > audits narrow passages across all shipped cartridges + FUTURE_CITY and verifies Toronto north alley and Tokyo crossing gap approach-zip-release
Q3c.3 city narrow passages:
world_1: 3 narrow (0 walkable, 3 impassable alleys)
world_2: 3 narrow (0 walkable, 3 impassable alleys)
world_3: 3 narrow (0 walkable, 3 impassable alleys)
world_4: 3 narrow (0 walkable, 3 impassable alleys)
world_5: 2 narrow (0 walkable, 2 impassable alleys)
pulp_rescue: 1 narrow (0 walkable, 1 impassable alleys)
world_6: 4 narrow (0 walkable, 4 impassable alleys)
world_8: 3 narrow (0 walkable, 3 impassable alleys)
world_7: 4 narrow (0 walkable, 4 impassable alleys)
future_city: 0 narrow (0 walkable, 0 impassable alleys)

 ✓ tests/questTightSpace.test.ts (8 tests) 121ms
 ✓ tests/questColonySectors.test.ts (3 tests) 128ms
 ✓ tests/joinedText.test.ts (21 tests) 163ms
(node:89920) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/questCabControls.test.ts (8 tests) 84ms
 ✓ tests/inputLetGo.test.ts (76 tests) 126ms
 ✓ tests/modelFiles.test.ts (4 tests) 97ms
 ✓ tests/questSealFlight.test.ts (16 tests) 127ms
 ✓ tests/questD3Poke.test.ts (8 tests) 103ms
 ✓ tests/questPause.test.ts (8 tests) 82ms
 ✓ tests/finale3d.test.ts (6 tests) 186ms
(node:89934) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/ritualReliability.test.ts (33 tests) 199ms
 ✓ tests/noticeRemoved.test.ts (10 tests) 155ms
 ✓ tests/webReportAndSparks.test.ts (2 tests) 58ms
 ✓ tests/arrivalPrograms.test.ts (8 tests) 100ms
 ✓ tests/questGuide.test.ts (6 tests) 183ms
 ✓ tests/saveIntegrity.test.ts (55 tests) 51ms
 ✓ tests/worldSession.test.ts (7 tests) 255ms
 ✓ tests/questGumSingle.test.ts (1 test) 185ms
 ✓ tests/introCrystal.test.ts (5 tests) 44ms
 ✓ tests/questRig.test.ts (87 tests) 98ms
 ✓ tests/slimeDomes.test.ts (10 tests) 134ms
 ✓ tests/autoScrubUi.test.ts (19 tests) 185ms
 ✓ tests/gumAndTeeth.test.ts (2 tests) 53ms
 ✓ tests/testDiary.test.ts (18 tests) 74ms
stdout | tests/questShaderSmoothstep.test.ts > Quest shader smoothstep edges > lists every call it can’t decide from the text, and each is one already looked at
smoothstep calls with edges that aren't both literals (35):
  src/quest/cockpit/CabShell.ts:91 smoothstep(uInnerTan, uOuterTan, …)
  src/quest/cockpit/cabLamps.ts:333 smoothstep(${HALO_CORE.from.toFixed(2)}, ${HALO_CORE.to.toFixed(2)}, …)
  src/quest/finale/rideShaders.ts:64 smoothstep(foot - 0.05, foot + 0.04, …)
  src/quest/finale/rideShaders.ts:64 smoothstep(foot + 0.08, foot + 0.5, …)
  src/quest/finale/rideShaders.ts:65 smoothstep(foot, foot + 0.35, …)
  src/quest/finale/rideShaders.ts:235 smoothstep(uWave - 5.0, uWave + 7.0, …)
  src/quest/finale/rideShaders.ts:357 smoothstep(uWave - 5.0, uWave + 7.0, …)
  src/quest/finale/rideShaders.ts:395 smoothstep(uWave - 2.0, uWave + 3.0, …)
  src/quest/stage/ambientMotes.ts:49 smoothstep(${QUEST_POOL.reach[0].toFixed(2)}, ${QUEST_POOL.reach[1].toFixed(2)}, …)
  src/quest/stage/ambientMotes.ts:49 smoothstep(${QUEST_POOL.reach[2].toFixed(2)}, ${QUEST_POOL.reach[3].toFixed(2)}, …)
  src/quest/stage/ambientMotes.ts:65 smoothstep(${MOTE_FADE_M.near[0].toFixed(2)}, ${MOTE_FADE_M.near[1].toFixed(2)}, …)
  src/quest/stage/ambientMotes.ts:65 smoothstep(${MOTE_FADE_M.far[0].toFixed(2)}, ${MOTE_FADE_M.far[1].toFixed(2)}, …)
  src/quest/stage/cabSky.ts:82 smoothstep(${STAR_HIDE.from.toFixed(2)}, ${STAR_HIDE.to.toFixed(2)}, …)
  src/quest/stage/cabSky.ts:116 smoothstep(${SKY_BANDS.horizon0.toFixed(3)}, ${SKY_BANDS.horizon1.toFixed(3)}, …)
  src/quest/stage/cabSky.ts:117 smoothstep(${SKY_BANDS.mid0.toFixed(3)}, ${SKY_BANDS.mid1.toFixed(3)}, …)
  src/quest/stage/gumShader.ts:58 smoothstep(uQuestGumNear.z, uQuestGumNear.w, …)
  src/quest/stage/gumShader.ts:87 smoothstep(uQuestGumNear.x, uQuestGumNear.y, …)
  src/quest/stage/horizonHaze.ts:155 smoothstep(${HAZE_FADE_FROM.toFixed(4)}, 2.0, …)
  src/quest/stage/mounds.ts:309 smoothstep(0.0, ${MOUND_COLLAR.top.toFixed(2)}, …)
  src/quest/stage/mounds.ts:314 smoothstep(uDiscloseRadius - 1.5, uDiscloseRadius + 0.5, …)
  src/quest/stage/skyGlow.ts:68 smoothstep(uEnds.x, uEnds.x + uFeather, …)
  src/quest/stage/skyGlow.ts:68 smoothstep(uEnds.y - uFeather, uEnds.y, …)
  src/quest/stage/skyGlow.ts:68 smoothstep(0.0, uTopFeather, …)
  src/quest/stage/streetProps.ts:209 smoothstep(0.0, uGrow, …)
  src/quest/stage/streetProps.ts:210 smoothstep(aStar.z * 0.55, aStar.z, …)
  src/quest/stage/streetProps.ts:211 smoothstep(aStar.z * 0.45, aStar.z, …)
  src/quest/stage/streetShader.ts:206 smoothstep(uQuestNear.x, uQuestNear.y, …)
  src/quest/stage/streetShader.ts:298 smoothstep(0.0, uQuestGiveTune.w, …)
  src/quest/stage/streetShader.ts:327 smoothstep(uQuestGiveTune.y, qCrackMid, …)
  src/quest/stage/streetShader.ts:327 smoothstep(qCrackMid, uQuestGiveTune.z, …)
  src/quest/stage/streetShader.ts:334 smoothstep(0.0, uQuestGiveTune.w * 1.4, …)
  src/quest/stage/streetShader.ts:339 smoothstep(${QUEST_DENSE_PLAQUE.from.toFixed(2)}, ${QUEST_DENSE_PLAQUE.to.toFixed(2)}, …)
  src/quest/stage/streetShader.ts:415 smoothstep(${QUEST_POOL.reach[0].toFixed(2)}, ${QUEST_POOL.reach[1].toFixed(2)}, …)
  src/quest/stage/streetShader.ts:415 smoothstep(${QUEST_POOL.reach[2].toFixed(2)}, ${QUEST_POOL.reach[3].toFixed(2)}, …)
  src/quest/stage/streetShader.ts:529 smoothstep(${QUEST_SEAL_GOLD.whole.toFixed(1)}, ${QUEST_SEAL_GOLD.gone.toFixed(1)}, …)

 ✓ tests/questShaderSmoothstep.test.ts (5 tests) 143ms
stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_4 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web toggle world_4: steps 7324 (hold 7112), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 19 times

 ✓ tests/questReviewFixes.test.ts (27 tests) 65ms
 ✓ tests/controlModel.test.ts (102 tests) 32ms
(node:89964) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/reefSpray.test.ts (2 tests) 76ms
 ✓ tests/refusedNotice.test.ts (12 tests) 85ms
 ✓ tests/questSettingsTabs.test.ts (4 tests) 124ms
 ✓ tests/citySkylineModels.test.ts (37 tests) 123ms
 ✓ tests/questDashFrames.test.ts (10 tests) 68ms
(node:90006) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/questStartViews.test.ts (11 tests) 8ms
 ✓ tests/questCockpitSound.test.ts (4 tests) 71ms
 ✓ tests/questPlaytestFixes.test.ts (11 tests) 83ms
 ✓ tests/spriteModels.test.ts (22 tests) 103ms
 ✓ tests/questD1Controls.test.ts (10 tests) 86ms
 ✓ tests/questReticle.test.ts (11 tests) 117ms
 ✓ tests/profileErase.test.ts (28 tests) 91ms
 ✓ tests/homeDeck.test.ts (8 tests) 68ms
stderr | tests/questPlaceSession.test.ts > H1: bare-hand flight plaque targeting and launch-pinch guard > guards against the launch pinch skipping or toggling Views, then accepts fresh pinches
finale: the picture crystal-faces did not load; the flight goes without Error: [vitest] No "loadCrystalFaces" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:58
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:47)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questPlaceSession.test.ts:374:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}
finale: the picture arrival-new_orleans did not load; the flight goes without Error: [vitest] No "loadArrival" export is defined on the "../src/quest/finale/rideKit" mock. Did you forget to return it from "vi.mock"?
If you need to partially mock a module, you can use "importOriginal" helper inside:

    at VitestMocker.createError (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:284:17)
    at Object.get (file:///Users/jab/MouthLife/node_modules/vitest/dist/chunks/execute.B7h3T_Hc.js:330:16)
    at /Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:114
    at soft (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:29:32)
    at loadRidePictures (/Users/jab/MouthLife/src/quest/finale/ridePictures.ts:37:103)
    at build (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:321:25)
    at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:346:13)
    at /Users/jab/MouthLife/tests/questPlaceSession.test.ts:374:13
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
    at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
  codeFrame: 'vi.mock(import("../src/quest/finale/rideKit"), async (importOriginal) => {\n' +
    '  const actual = await importOriginal()\n' +
    '  return {\n' +
    '    ...actual,\n' +
    '    // your mocked methods\n' +
    '  }\n' +
    '})'
}

stderr | tests/questPlaceSession.test.ts > H1: bare-hand flight plaque targeting and launch-pinch guard > guards against the launch pinch skipping or toggling Views, then accepts fresh pinches
finale: the hosts keep their drawn faces [TypeError: Failed to parse URL from /src/quest/assets/ride/host_portraits.webp] {
  [cause]: TypeError: Invalid URL
      at new URL (node:internal/url:910:25)
      at new Request (node:internal/deps/undici/undici:13744:25)
      at fetch (node:internal/deps/undici/undici:14645:25)
      at fetch (node:internal/deps/undici/undici:19795:10)
      at fetch (node:internal/bootstrap/web/exposed-window-or-worker:85:12)
      at loadHostPortraits (/Users/jab/MouthLife/src/quest/finale/hostPortraits.ts:32:19)
      at FinaleSession.begin (/Users/jab/MouthLife/src/quest/finale/finaleSession.ts:311:14)
      at /Users/jab/MouthLife/tests/questPlaceSession.test.ts:374:13
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:155:11
      at file:///Users/jab/MouthLife/node_modules/@vitest/runner/dist/chunk-hooks.js:752:26 {
    code: 'ERR_INVALID_URL',
    input: '/src/quest/assets/ride/host_portraits.webp'
  }
}

 ✓ tests/questPlaceSession.test.ts (8 tests) 70ms
 ✓ tests/questCabPaint.test.ts (7 tests) 98ms
 ✓ tests/questPlayClock.test.ts (6 tests) 8ms
(node:90022) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/questD2Hands.test.ts (8 tests) 30ms
 ✓ tests/questCabAudio.test.ts (9 tests) 69ms
 ✓ tests/shipInPicture.test.ts (4 tests) 75ms
 ✓ tests/questBristles.test.ts (6 tests) 87ms
(node:90025) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/duoBrushFit.test.ts (2 tests) 63ms
 ✓ tests/questJourney.test.ts (3 tests) 18ms
 ✓ tests/eraseSave.test.ts (43 tests) 126ms
 ✓ tests/leftShiftUi.test.ts (7 tests) 16ms
 ✓ tests/finalePlayback.test.ts (47 tests) 133ms
 ✓ tests/questHomeEarth.test.ts (4 tests) 46ms
 ✓ tests/tokyoSky.test.ts (4 tests) 66ms
 ✓ tests/cartridgeNative.test.ts (12 tests) 30ms
(node:90053) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/zoomGuard.test.ts (17 tests) 24ms
 ✓ tests/duoSplit.test.ts (19 tests) 109ms
stdout | tests/questAcidRush.test.ts > I2: Acid Rush cartridge, isolation, bests, and Gentle completion > wins all 5 campaign cities in Acid Rush at Gentle within max(360 s, 1.5 * par)
I2 Acid Rush Gentle ledger:
rush world_1: won=true t=357.3s/466s sugars=6/6 sips=13 clean=100.0%
rush world_2: won=true t=375.7s/518s sugars=5/5 sips=17 clean=100.0%
rush world_3: won=true t=292.8s/518s sugars=6/6 sips=4 clean=100.0%
rush world_4: won=true t=426.5s/543s sugars=5/5 sips=20 clean=100.0%
rush world_5: won=true t=531.9s/569s sugars=6/6 sips=28 clean=100.0%

 ✓ tests/questAcidRush.test.ts (4 tests) 38273ms
   ✓ I2: Acid Rush cartridge, isolation, bests, and Gentle completion > wins all 5 campaign cities in Acid Rush at Gentle within max(360 s, 1.5 * par)  38256ms
 ✓ tests/questSessionLife.test.ts (24 tests) 41ms
 ✓ tests/questOverlayController.test.ts (12 tests) 101ms
 ✓ tests/questFireworks.test.ts (3 tests) 146ms
stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_5 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web toggle world_5: steps 7769 (hold 7732), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 20 times

 ✓ tests/accessibilityComfort.test.ts (24 tests) 89ms
(node:90092) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/watchLocalFields.test.ts (28 tests) 44ms
 ✓ tests/questMonoMix.test.ts (3 tests) 70ms
 ✓ tests/questInput.test.ts (28 tests) 95ms
 ✓ tests/controlScrubDefault.test.ts (69 tests) 45ms
 ✓ tests/controlRuntime.test.ts (88 tests) 211ms
 ✓ tests/questCaptions.test.ts (6 tests) 19ms
 ✓ tests/brushCoach.test.ts (42 tests) 27ms
 ✓ tests/questPrewarm.test.ts (7 tests) 43ms
 ✓ tests/brushResultCard.test.ts (12 tests) 32ms
 ✓ tests/controlsFollowUps212.test.ts (24 tests) 33ms
 ✓ tests/sideLayoutFraming.test.ts (12 tests) 12ms
stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins pulp_rescue within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web toggle pulp_rescue: steps 4077 (hold 4077), care warnings 6 (hold 6), care bonus 100 (hold 100), Surge fired 10 times

 ✓ tests/watchJournal.test.ts (26 tests) 53ms
 ✓ tests/privacyNotice.test.ts (13 tests) 32ms
 ✓ tests/controlsRemapWeb.test.ts (31 tests) 41ms
 ✓ tests/questLoop.test.ts (10 tests) 19ms
 ✓ tests/questStreet.test.ts (21 tests) 35ms
 ✓ tests/pauseMenuGamepad.test.ts (33 tests) 22ms
 ✓ tests/walletConcurrency.test.ts (13 tests) 52ms
 ✓ tests/questStartup.test.ts (12 tests) 82ms
 ✓ tests/questTuning.test.ts (5 tests) 39ms
(node:90137) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/tutorialGamepad.test.ts (15 tests) 16ms
 ✓ tests/questBatchBFixes.test.ts (4 tests) 14ms
 ✓ tests/questDashFacing.test.ts (4 tests) 33ms
 ✓ tests/chineseHongKong.test.ts (5 tests) 8ms
 ✓ tests/questCardText.test.ts (3 tests) 57ms
 ✓ tests/questAllCitiesThemes.test.ts (6 tests) 24ms
 ✓ tests/androidPhase1.test.ts (14 tests) 42ms
(node:90145) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/questRidePath.test.ts (12 tests) 24ms
 ✓ tests/agyFlatWebFixes.test.ts (10 tests) 37ms
 ✓ tests/webLegends.test.ts (34 tests) 23ms
 ✓ tests/controlSettings.test.ts (61 tests) 14ms
 ✓ tests/fkaLine.test.ts (19 tests) 45ms
 ✓ tests/questEraseSave.test.ts (11 tests) 21ms
 ✓ tests/questSky.test.ts (16 tests) 86ms
 ✓ tests/saveAndHabit.test.ts (7 tests) 19ms
 ✓ tests/inputAndLayoutReview.test.ts (9 tests) 9ms
 ✓ tests/questOfflineWorker.test.ts (20 tests) 33ms
 ✓ tests/questMotes.test.ts (4 tests) 60ms
 ✓ tests/questCoach.test.ts (11 tests) 13ms
 ✓ tests/graphicsFailure.test.ts (15 tests) 11ms
 ✓ tests/questPaintedSky.test.ts (11 tests) 62ms
 ✓ tests/questHostBadge.test.ts (5 tests) 25ms
 ✓ tests/gamepadAndHitStop.test.ts (13 tests) 13ms
 ✓ tests/guideTriggers.test.ts (82 tests) 112ms
 ✓ tests/rightClickFallback.test.ts (5 tests) 56ms
 ✓ tests/questSave.test.ts (6 tests) 27ms
 ✓ tests/flowerWayfinder.test.ts (4 tests) 14ms
 ✓ tests/questAgyFixes.test.ts (14 tests) 23ms
(node:90193) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/tutorial.test.ts (31 tests) 18ms
 ✓ tests/questInputRouter.test.ts (14 tests) 23ms
 ✓ tests/questCitySkyVeil.test.ts (7 tests) 15ms
 ✓ tests/cityAfterWin.test.ts (8 tests) 15ms
 ✓ tests/questPrewarmSteps.test.ts (13 tests) 12ms
 ✓ tests/missionReport.test.ts (4 tests) 7ms
 ✓ tests/finaleGamepad.test.ts (9 tests) 27ms
 ✓ tests/jaStyle.test.ts (18 tests) 15ms
 ✓ tests/syncResilience.test.ts (10 tests) 44ms
 ✓ tests/webStageRouting.test.ts (20 tests) 21ms
(node:90214) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/controlBindings.test.ts (5 tests) 24ms
 ✓ tests/questBatchCFixes.test.ts (10 tests) 15ms
 ✓ tests/controlSettingsIsolation.test.ts (5 tests) 13ms
 ✓ tests/controlsGuide.test.ts (55 tests) 11ms
 ✓ tests/firstCityCoach.test.ts (12 tests) 24ms
 ✓ tests/voiceCoach.test.ts (12 tests) 25ms
 ✓ tests/holdOptionsWeb.test.ts (20 tests) 20ms
 ✓ tests/nativeParityRules.test.ts (12 tests) 59ms
 ✓ tests/swapSticks.test.ts (12 tests) 54ms
stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_1 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web autoRepeatFire world_1: steps 8407 (hold 7224), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 21 times

 ✓ tests/brushDays.test.ts (14 tests) 8ms
 ✓ tests/clockHiddenGap.test.ts (3 tests) 91ms
 ✓ tests/rinseTilt.test.ts (9 tests) 9ms
 ✓ tests/questGum.test.ts (11 tests) 44ms
 ✓ tests/signBadge.test.ts (13 tests) 30ms
 ✓ tests/autoScrub.test.ts (9 tests) 12ms
 ✓ tests/questCabInput.test.ts (10 tests) 13ms
 ✓ tests/controlHoldOptions.test.ts (25 tests) 9ms
 ✓ tests/webGlobalKeys.test.ts (15 tests) 9ms
 ✓ tests/questPointerRay.test.ts (5 tests) 16ms
 ✓ tests/renderInterpolation.test.ts (3 tests) 17ms
 ✓ tests/questComfortPrefs.test.ts (5 tests) 57ms
 ✓ tests/questGestureIsolation.test.ts (3 tests) 14ms
 ✓ tests/nativeWatchJournal.test.ts (9 tests) 8ms
 ✓ tests/graphicsCardKeys.test.ts (4 tests) 10ms
stderr | tests/questXrGraphics.test.ts > graphics settings at session start > a scale set after the session starts is too late for its layer (why the order matters)
THREE.WebXRManager: Cannot change framebuffer scale while presenting.

 ✓ tests/questXrGraphics.test.ts (9 tests) 12ms
 ✓ tests/vrLink.test.ts (4 tests) 5ms
 ✓ tests/questFrameBurst.test.ts (8 tests) 9ms
 ✓ tests/dentalChart.test.ts (10 tests) 8ms
 ✓ tests/leftShift.test.ts (7 tests) 13ms
 ✓ tests/companionArch.test.ts (7 tests) 6ms
 ✓ tests/finaleClimbPath.test.ts (2 tests) 10ms
 ✓ tests/questMoments.test.ts (5 tests) 15ms
 ✓ tests/homeSky.test.ts (4 tests) 6ms
 ✓ tests/questXrSupport.test.ts (14 tests) 7ms
 ✓ tests/storeUpdateNotice.test.ts (9 tests) 10ms
 ✓ tests/scanDomes.test.ts (1 test) 11ms
 ✓ tests/landmarkContrast.test.ts (7 tests) 9ms
 ✓ tests/oralChemistrySim.test.ts (4 tests) 12ms
 ✓ tests/objectiveBreadcrumb.test.ts (18 tests) 9ms
 ✓ tests/questGermLook.test.ts (8 tests) 17ms
 ✓ tests/rinseBackdrop.test.ts (11 tests) 9ms
 ✓ tests/menuNav.test.ts (24 tests) 6ms
 ✓ tests/questFlash.test.ts (3 tests) 4ms
 ✓ tests/questBatchAFixes.test.ts (6 tests) 10ms
 ✓ tests/questFrameTimer.test.ts (6 tests) 9ms
 ✓ tests/questSmokeSealWait.test.ts (2 tests) 9ms
 ✓ tests/nativeGamepadWindowFocus.test.ts (6 tests) 9ms
 ✓ tests/charityInfo.test.ts (6 tests) 7ms
 ✓ tests/glowPass.test.ts (4 tests) 6ms
 ✓ tests/questHeadsetLink.test.ts (14 tests) 7ms
 ✓ tests/questHostPortraits.test.ts (6 tests) 16ms
 ✓ tests/finaleWarm.test.ts (7 tests) 6ms
 ✓ tests/musicTrackDeck.test.ts (8 tests) 5ms
 ✓ tests/collisionSystem.test.ts (7 tests) 13ms
 ✓ tests/cosmicGamepad.test.ts (4 tests) 8ms
 ✓ tests/reportGamepad.test.ts (7 tests) 7ms
 ✓ tests/questHandPoses.test.ts (8 tests) 6ms
 ✓ tests/companionTouch.test.ts (5 tests) 6ms
 ✓ tests/pointerOwner.test.ts (11 tests) 5ms
 ✓ tests/musicTracks.test.ts (7 tests) 13ms
 ✓ tests/rewardEconomy.test.ts (6 tests) 4ms
 ✓ tests/warmPictures.test.ts (4 tests) 4ms
 ✓ tests/qaParity.test.ts (4 tests) 6ms
 ✓ tests/questPage.test.ts (4 tests) 6ms
 ✓ tests/nativeCiWorkflow.test.ts (4 tests) 5ms
 ✓ tests/watchLink.test.ts (6 tests) 10ms
 ✓ tests/sunShadowPass.test.ts (3 tests) 5ms
 ✓ tests/controlMerge.test.ts (13 tests) 4ms
 ✓ tests/homeGamepad.test.ts (3 tests) 4ms
 ✓ tests/controlsLinks.test.ts (11 tests) 7ms
 ✓ tests/zoneBar.test.ts (7 tests) 5ms
 ✓ tests/questShelf.test.ts (2 tests) 7ms
 ✓ tests/questFlow.test.ts (5 tests) 6ms
 ✓ tests/homeBalloon.test.ts (4 tests) 4ms
 ✓ tests/appVersion.test.ts (1 test) 5ms
 ✓ tests/blockedStorageLabels.test.ts (1 test) 3ms
 ✓ tests/homeTopBarNarrow.test.ts (3 tests) 3ms
 ✓ tests/pointerSteer.test.ts (6 tests) 5ms
 ✓ tests/scoringEngine.test.ts (2 tests) 2ms
 ✓ tests/finaleSky.test.ts (4 tests) 14ms
stdout | tests/questCityRoutes.test.ts > Q3c.4 per-city timed mechanics and Gentle completion check > Gentle can finish every shipped city plus FUTURE_CITY (real winning routes through QuestInput + TightSpaceDetector)
Q3c.4 Gentle completion ledger (all 10 cities):
world_1     mode=ARCADE      won=true t=254.8s (par 270s) zips=1 domes=0 inf=0 surges=25 clean=100.0% mechanics={"alleys":"3","springs":"3","sugar":"4","acidClock":"absent","erosion":"absent","epsDomes":"absent","rescue":"absent"}
world_2     mode=ARCADE      won=true t=275.9s (par 300s) zips=2 domes=0 inf=0 surges=23 clean=100.0% mechanics={"alleys":"3","springs":"3","sugar":"3","acidClock":"absent","erosion":"absent","epsDomes":"absent","rescue":"absent"}
world_3     mode=ARCADE      won=true t=229.2s (par 300s) zips=2 domes=0 inf=0 surges=22 clean=100.0% mechanics={"alleys":"3","springs":"4","sugar":"4","acidClock":"22s","erosion":"absent","epsDomes":"absent","rescue":"absent"}
world_4     mode=ARCADE      won=true t=236.9s (par 315s) zips=2 domes=0 inf=39 surges=22 clean=100.0% mechanics={"alleys":"3","springs":"4","sugar":"3","acidClock":"absent","erosion":"4","epsDomes":"absent","rescue":"absent"}
world_5     mode=ARCADE      won=true t=348.9s (par 330s) zips=1 domes=8 inf=0 surges=26 clean=100.0% mechanics={"alleys":"2","springs":"4","sugar":"4","acidClock":"absent","erosion":"absent","epsDomes":"4","rescue":"absent"}
pulp_rescue mode=PULP_RESCUE won=true t=86.5s (par 90s) zips=0 domes=0 inf=0 surges=10 clean=100.0% mechanics={"alleys":"1","springs":"2","sugar":"2","acidClock":"absent","erosion":"absent","epsDomes":"absent","rescue":"90s"}
world_6     mode=ARCADE      won=true t=239.9s (par 330s) zips=3 domes=0 inf=35 surges=22 clean=100.0% mechanics={"alleys":"4","springs":"4","sugar":"3","acidClock":"absent","erosion":"5","epsDomes":"absent","rescue":"absent"}
world_8     mode=ARCADE      won=true t=191.5s (par 345s) zips=3 domes=15 inf=0 surges=24 clean=100.0% mechanics={"alleys":"3","springs":"4","sugar":"4","acidClock":"absent","erosion":"absent","epsDomes":"4","rescue":"absent"}
world_7     mode=ARCADE      won=true t=233.0s (par 320s) zips=3 domes=0 inf=0 surges=21 clean=100.0% mechanics={"alleys":"4","springs":"4","sugar":"4","acidClock":"absent","erosion":"absent","epsDomes":"absent","rescue":"absent"}
future_city mode=ARCADE      won=true t=181.4s (par 90s) zips=0 domes=0 inf=0 surges=21 clean=100.0% mechanics={"alleys":"absent","springs":"absent","sugar":"absent","acidClock":"absent","erosion":"absent","epsDomes":"absent","rescue":"absent"}

 ✓ tests/cosmicFocus.test.ts (3 tests) 2ms
 ✓ tests/questCityRoutes.test.ts (4 tests) 44115ms
   ✓ Q3c.4 per-city timed mechanics and Gentle completion check > enumerates all shipped cartridges plus FUTURE_CITY through production modeFor() and maintains >= 1.5 u/s sweep in acid and along walls across Gentle, Cruise, and Full  539ms
   ✓ Q3c.4 per-city timed mechanics and Gentle completion check > Tokyo (world_3) acid clock: witnesses a real sip and player-caused spring buffer + sugar crystal cutoff at Gentle, Cruise, and Full  2009ms
   ✓ Q3c.4 per-city timed mechanics and Gentle completion check > Pulp Rescue (pulp_rescue): achieves mission:complete.won === true within 90 sim seconds at Gentle, Cruise, and Full  3056ms
   ✓ Q3c.4 per-city timed mechanics and Gentle completion check > Gentle can finish every shipped city plus FUTURE_CITY (real winning routes through QuestInput + TightSpaceDetector)  38508ms
 ✓ tests/scrubGate.test.ts (3 tests) 2ms
 ✓ tests/brushIntro.test.ts (3 tests) 2ms
 ✓ tests/brushCheckpoint.test.ts (4 tests) 4ms
 ✓ tests/questHeadsetDoc.test.ts (1 test) 2ms
 ✓ tests/colonyCallout.test.ts (2 tests) 13ms
stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_2 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web autoRepeatFire world_2: steps 7937 (hold 7359), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 19 times

 ✓ tests/questSmokeSkyHold.test.ts (1 test) 2ms
stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_3 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web autoRepeatFire world_3: steps 7301 (hold 7195), care warnings 5 (hold 4), care bonus 125 (hold 150), Surge fired 20 times

stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_4 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web autoRepeatFire world_4: steps 7525 (hold 7112), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 20 times

stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_5 within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web autoRepeatFire world_5: steps 7989 (hold 7732), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 20 times

stdout | tests/completionBot.test.ts > completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins pulp_rescue within 1.25x the hold steps, under a cap of 2x, and matches its pin
A14-modes web autoRepeatFire pulp_rescue: steps 4363 (hold 4077), care warnings 5 (hold 6), care bonus 125 (hold 100), Surge fired 9 times

 ✓ tests/completionBot.test.ts (28 tests) 49084ms
   ✓ completion bot, hold mode (A14-hold) > wins world_1 and matches its pin  2300ms
   ✓ completion bot, hold mode (A14-hold) > wins world_2 and matches its pin  2356ms
   ✓ completion bot, hold mode (A14-hold) > wins world_3 and matches its pin  2748ms
   ✓ completion bot, hold mode (A14-hold) > wins world_4 and matches its pin  2124ms
   ✓ completion bot, hold mode (A14-hold) > wins world_5 and matches its pin  3399ms
   ✓ completion bot, hold mode (A14-hold) > wins pulp_rescue and matches its pin  780ms
   ✓ completion bot, auto-scrub (A14-auto) > wins world_1 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin  3114ms
   ✓ completion bot, auto-scrub (A14-auto) > wins world_2 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin  2353ms
   ✓ completion bot, auto-scrub (A14-auto) > wins world_3 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin  2811ms
   ✓ completion bot, auto-scrub (A14-auto) > wins world_4 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin  2101ms
   ✓ completion bot, auto-scrub (A14-auto) > wins world_5 within 1.25x the hold steps, under a cap of 2x, and matches its auto pin  2590ms
   ✓ completion bot, auto-scrub (A14-auto) > wins pulp_rescue within 1.25x the hold steps, under a cap of 2x, and matches its auto pin  657ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_1 within 1.25x the hold steps, under a cap of 2x, and matches its pin  1714ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_2 within 1.25x the hold steps, under a cap of 2x, and matches its pin  2806ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_3 within 1.25x the hold steps, under a cap of 2x, and matches its pin  2790ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_4 within 1.25x the hold steps, under a cap of 2x, and matches its pin  2764ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins world_5 within 1.25x the hold steps, under a cap of 2x, and matches its pin  2287ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > toggle: wins pulp_rescue within 1.25x the hold steps, under a cap of 2x, and matches its pin  632ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_1 within 1.25x the hold steps, under a cap of 2x, and matches its pin  2541ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_2 within 1.25x the hold steps, under a cap of 2x, and matches its pin  2657ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_3 within 1.25x the hold steps, under a cap of 2x, and matches its pin  945ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_4 within 1.25x the hold steps, under a cap of 2x, and matches its pin  1086ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins world_5 within 1.25x the hold steps, under a cap of 2x, and matches its pin  1153ms
   ✓ completion bot, toggle and auto + repeat + auto-fire (A14-modes, A8) > autoRepeatFire: wins pulp_rescue within 1.25x the hold steps, under a cap of 2x, and matches its pin  372ms
 ✓ tests/questCabAssists.test.ts (10 tests) 50973ms
   ✓ pushing at walls and gap mouths > never shakes the cab: a held stick reverses her at most twice, at every mouth and outer corner of every level  33089ms
   ✓ pushing at walls and gap mouths > takes a diagonal push out of the notch and past the gap, where the raw stick stays stuck  4177ms
   ✓ the Press-A prompt and the glide > zips whenever the dash says to press A, in every level, whichever way the stick is held and at every speed  6661ms
   ✓ gaps need the floss > never lets her into another walking area without a zip, with the assists on and the stick held any way  6993ms

 Test Files  330 passed (330)
      Tests  7040 passed (7040)
   Start at  13:29:43
   Duration  51.98s (transform 7.50s, setup 1.74s, collect 65.76s, tests 378.95s, environment 49ms, prepare 15.33s)

```

</details>

### `npm run build`

<details>
<summary>tip28-build.log</summary>

```text

> mouthlife-plaque-dimension@1.2.2 build
> tsc --noEmit && vite build

vite v6.4.6 building for production...
transforming...
✓ 329 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                     2.04 kB │ gzip:   0.78 kB
dist/assets/kerb_lamp_bulb-ZEIZ2y1Q.mlp             2.12 kB
dist/assets/canine_stage-DAAZOX7G.mlp               4.39 kB
dist/assets/incisor_stage-CDZT88wh.mlp              4.39 kB
dist/assets/premolar_stage-BQ7DQWq8.mlp             5.11 kB
dist/assets/t-seal-pQuBkYae.jpg                     6.24 kB
dist/assets/molar_stage-BAE_QJuY.mlp                6.31 kB
dist/assets/t-plaque-DdmWe0k8.jpg                   7.73 kB
dist/assets/t-spring-DjGy5fFY.jpg                  11.09 kB
dist/assets/t-helper-asleep-BI0OjTTr.jpg           11.62 kB
dist/assets/t-acid-DA8fQS7g.jpg                    11.79 kB
dist/assets/t-slime-DszTsZnu.jpg                   12.17 kB
dist/assets/t-helper-awake-DgeSc3zY.jpg            12.54 kB
dist/assets/colony_light-CkqBupd-.mlp              13.08 kB
dist/assets/t-beacon-CsGN1hOV.jpg                  13.40 kB
dist/assets/sugar_light-DkcaiKBB.mlp               14.40 kB
dist/assets/t-sugar-09dEYaOv.jpg                   15.41 kB
dist/assets/t-dome-BERmzsYM.jpg                    16.38 kB
dist/assets/plaque_film-DK3eG_58.webp              17.00 kB
dist/assets/enamel_polish-TEz0HOvs.webp            17.54 kB
dist/assets/canine-5xKt0VUP.mlp                    20.47 kB
dist/assets/incisor-YjFl8tbv.mlp                   20.47 kB
dist/assets/tokyo-XjWP0cIJ.webp                    22.28 kB
dist/assets/toronto-q3IRHJ3v.webp                  22.86 kB
dist/assets/premolar-DUWN4vwA.mlp                  22.87 kB
dist/assets/kerb_lamp-BWfUH-AG.mlp                 24.58 kB
dist/assets/floss_pick_normal-k1oxSMxn.webp        25.95 kB
dist/assets/germ_light-B5BvW5pW.mlp                25.96 kB
dist/assets/new_orleans-B9WdL0BH.webp              26.91 kB
dist/assets/colony_light-DXMefmp1.webp             27.98 kB
dist/assets/brush-1-CgazQo9Y.jpg                   27.99 kB
dist/assets/dying_star-RUa0Cy3M.webp               28.12 kB
dist/assets/cities-HsvMa2F9.jpg                    28.52 kB
dist/assets/accra-DKMmKMpM.webp                    28.86 kB
dist/assets/molar-CjK1sB6j.mlp                     28.87 kB
dist/assets/brush-2-3KLHW53A.jpg                   28.91 kB
dist/assets/home-BolKI-1E.jpg                      30.86 kB
dist/assets/colony_light_normal-BfIXMApY.webp      32.52 kB
dist/assets/cleaner-B8B9qfQP.jpg                   33.49 kB
dist/assets/geyser_reef-ko4UDqbv.webp              35.35 kB
dist/assets/lantern_canals-DQGHuEbu.webp           35.52 kB
dist/assets/sugar_light_normal-D_Qc4H6-.webp       36.57 kB
dist/assets/sample_quartz-BhkPeucw.webp            38.10 kB
dist/assets/floss-1-I_ig3yCZ.jpg                   41.72 kB
dist/assets/sample_gold-Da8zmusp.webp              42.28 kB
dist/assets/floss-3-SVkvuETv.jpg                   44.47 kB
dist/assets/floss-2-BOEYNX3i.jpg                   45.29 kB
dist/assets/sample_iron-PKTP7YKW.webp              49.92 kB
dist/assets/scan-2-Bxu7GxAc.jpg                    49.92 kB
dist/assets/scan-1-BEKhL6c6.jpg                    51.59 kB
dist/assets/dive-3-DCUvexoB.jpg                    51.88 kB
dist/assets/orbit_aurora-BYPVqnvy.webp             52.37 kB
dist/assets/dive-2-P-py2dNy.jpg                    54.07 kB
dist/assets/surge-1-TYdn68By.jpg                   54.16 kB
dist/assets/surge-2-D3G0hSBa.jpg                   54.98 kB
dist/assets/surge-3-C2pLpioe.jpg                   55.01 kB
dist/assets/dive-1-CDzU2CNi.jpg                    56.39 kB
dist/assets/mouthlife-icons-Dn5-8SdN.ttf           60.31 kB
dist/assets/germ_light-BpkG7O0i.webp               60.31 kB
dist/assets/tokyo-BU2Q8bQz.webp                    60.45 kB
dist/assets/colony-BQwI3XF0.mlp                    62.30 kB
dist/assets/germ_light_normal-CaAJqNu8.webp        63.73 kB
dist/assets/sugar_light-UhHcrmrY.webp              64.83 kB
dist/assets/sugar-pQ4K-kv4.mlp                     66.11 kB
dist/assets/sample_quartz-Bp2DluwO.mlp             66.53 kB
dist/assets/sample_gold-BFbDw_qH.mlp               68.78 kB
dist/assets/toothbrush_normal-eCGmfUdj.webp        77.34 kB
dist/assets/sample_iron-2I7AstFI.mlp               77.38 kB
dist/assets/aurora_satellite-CIaPq0RZ.webp         80.80 kB
dist/assets/colony-CbWZCFN-.webp                   82.94 kB
dist/assets/prism_vault-Bw-iIbqw.webp              85.59 kB
dist/assets/floss_pick-BX3Ya2EV.mlp                86.34 kB
dist/assets/colony_normal-DDQMXHON.webp            86.77 kB
dist/assets/toothbrush-BgCfNvx2.mlp                95.32 kB
dist/assets/earth_map-cnEkIqNO.webp               100.02 kB
dist/assets/floss_pick-CeRqBAK3.webp              102.07 kB
dist/assets/sugar_normal-Ds_Sh76e.webp            115.55 kB
dist/assets/germ-BKmL1KP1.mlp                     117.98 kB
dist/assets/hydra1_light-B-6ZmIsg.webp            122.84 kB
dist/assets/toronto-Bvxqinsm.webp                 134.55 kB
dist/assets/home_earth_mask-C4c6LbWk.webp         134.77 kB
dist/assets/hydra1_light_normal-ClWNd3vy.webp     140.15 kB
dist/assets/hydra1_light-BZZRWaFQ.mlp             149.12 kB
dist/assets/new_orleans-0xMC_zZ9.webp             151.54 kB
dist/assets/accra-BpdfN_fW.webp                   173.00 kB
dist/assets/germ-ZIGRAxOK.webp                    180.40 kB
dist/assets/sugar-BeK4yBF-.webp                   182.46 kB
dist/assets/accra_canoe-CKI6lvjF.webp             183.30 kB
dist/assets/toronto_watertower-Dxozyxac.webp      200.16 kB
dist/assets/germ_normal-D_hd0kUM.webp             216.62 kB
dist/assets/toothbrush-99L1QR85.webp              221.65 kB
dist/assets/neworleans_riverboat-BwZSrpT6.webp    237.07 kB
dist/assets/home_earth-BGHzTTgr.webp              261.29 kB
dist/assets/earth-CTYWOjlR.webp                   300.13 kB
dist/assets/tokyo_vending-BX_8GsjZ.webp           308.64 kB
dist/assets/hydra1-DzkiQEoi.webp                  331.24 kB
dist/assets/accra_canoe-ndATrNS6.mlp              362.64 kB
dist/assets/tokyo_vending-CJbMnPOB.mlp            367.31 kB
dist/assets/aurora_satellite-Ba3FX6Jr.mlp         370.21 kB
dist/assets/toronto_watertower-Bt6obXF8.mlp       396.30 kB
dist/assets/hydra1-CZSfYVZ5.mlp                   431.34 kB
dist/assets/orbit_aurora-DVELi_At.webp            493.29 kB
dist/assets/hydra1_normal-pD4ef1y8.webp           507.68 kB
dist/assets/prism_vault-CVWZAoEP.mlk              620.26 kB
dist/assets/accra-BFVKQCcm.webp                   644.50 kB
dist/assets/neworleans_riverboat-BcnQFsRT.mlp     657.44 kB
dist/assets/new_orleans-CSIKOVMx.webp             659.92 kB
dist/assets/geyser_reef-C-59W8Wd.mlk              692.14 kB
dist/music/finale_lantern_canals.m4a              720.74 kB
dist/music/finale_toronto.m4a                     725.39 kB
dist/music/finale_prism_vault.m4a                 727.83 kB
dist/music/finale_aurora.m4a                      730.45 kB
dist/music/finale_geyser_reef.m4a                 732.07 kB
dist/music/finale_tokyo.m4a                       737.23 kB
dist/music/finale_new_orleans.m4a                 738.89 kB
dist/assets/lantern_canals-CXKl2WQp.mlk           740.73 kB
dist/music/finale_accra.m4a                       746.39 kB
dist/assets/geyser_reef-MwuRQDfj.webp             932.30 kB
dist/assets/orbit_aurora-B22Bt2dB.mlk             939.12 kB
dist/assets/toronto-SgdLt0ff.webp               1,032.24 kB
dist/assets/tokyo-C5nlHEqN.webp                 1,087.28 kB
dist/assets/accra-BImnzwvb.mlk                  1,109.64 kB
dist/assets/prism_vault-F7qCnW0n.webp           1,163.81 kB
dist/assets/lantern_canals-DD8N4KJ8.webp        1,328.49 kB
dist/music/finale_ending.m4a                    1,471.00 kB
dist/music/lantern_canals.m4a                   1,508.13 kB
dist/assets/new_orleans-FZtn6WYF.mlk            1,666.13 kB
dist/assets/toronto-CpWzh5Az.mlk                1,753.00 kB
dist/assets/tokyo-BagURlhn.mlk                  1,877.10 kB
dist/music/brush_along.m4a                      2,174.88 kB
dist/music/geyser_reef.m4a                      3,209.98 kB
dist/music/pulp.m4a                             3,330.20 kB
dist/music/new_orleans.m4a                      3,543.63 kB
dist/music/report.m4a                           3,653.58 kB
dist/music/accra.m4a                            3,777.80 kB
dist/music/prism_vault.m4a                      3,957.74 kB
dist/music/cosmic.m4a                           4,068.24 kB
dist/music/toronto.m4a                          4,219.59 kB
dist/music/sanctuary.m4a                        4,406.59 kB
dist/music/aurora.m4a                           4,472.01 kB
dist/music/tokyo.m4a                            4,834.85 kB
dist/assets/index-DnxVT2F5.css                    109.57 kB │ gzip:  22.16 kB
dist/assets/zh-CD5w3BZe.js                        107.24 kB │ gzip:  47.60 kB
dist/assets/zh-Hant-i59uyoBL.js                   107.50 kB │ gzip:  47.80 kB
dist/assets/zh-HK-CArJe6XG.js                     107.64 kB │ gzip:  47.84 kB
dist/assets/pt-BnDGOrpu.js                        113.91 kB │ gzip:  45.66 kB
dist/assets/de-DoWxObaN.js                        114.01 kB │ gzip:  45.69 kB
dist/assets/es-Li-5U8L5.js                        115.28 kB │ gzip:  45.81 kB
dist/assets/fr-BPggPnXK.js                        116.05 kB │ gzip:  45.95 kB
dist/assets/ko-Cyw-s9Gu.js                        120.65 kB │ gzip:  48.51 kB
dist/assets/ja-DE8KaJ0g.js                        128.09 kB │ gzip:  49.63 kB
dist/assets/three-D_00WAnK.js                     527.34 kB │ gzip: 132.69 kB
dist/assets/index-CyZHtGao.js                   1,427.86 kB │ gzip: 460.48 kB

(!) Some chunks are larger than 600 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 1.60s
```

</details>

### `npm run build:quest`

<details>
<summary>tip28-quest.log</summary>

```text

> mouthlife-plaque-dimension@1.2.2 build:quest
> tsc --noEmit && vite build --mode quest

vite v6.4.6 building for quest...
transforming...
✓ 450 modules transformed.
rendering chunks...
computing gzip size...
dist-quest/assets/ny-D0MTEeSy.webp                          4.89 kB
dist-quest/assets/ny-BzwST8Fh.webp                          5.19 kB
dist-quest/assets/wrapped_sweet-wz9qL9EM.mlp                5.52 kB
dist-quest/assets/ny-D1q_GIU7.webp                          7.37 kB
dist-quest/assets/vr_cab_brush_head-B_kZigPd.webp           8.26 kB
dist-quest/assets/vr_spring_water-DxThxI2c.mlp             10.22 kB
dist-quest/assets/py-DQUp_rVg.webp                         10.28 kB
dist-quest/assets/ny-BVM2Xafx.webp                         11.33 kB
dist-quest/assets/sugar_cubes-DXmpKMw_.mlp                 11.59 kB
dist-quest/sw.js                                           12.75 kB
dist-quest/assets/nz-BQ1hfE52.webp                         12.94 kB
dist-quest/assets/vr_colony_light-CkqBupd-.mlp             13.08 kB
dist-quest/assets/vr_sugar_light-DkcaiKBB.mlp              14.40 kB
dist-quest/assets/px-B3z-0Sdf.webp                         14.94 kB
dist-quest/index.html                                      15.08 kB │ gzip:   3.50 kB
dist-quest/assets/nz-D0_BZB-5.webp                         15.87 kB
dist-quest/assets/plaque_film-DK3eG_58.webp                17.00 kB
dist-quest/assets/nz-kk-EI2zn.webp                         19.01 kB
dist-quest/assets/py-B6W9QQkD.webp                         19.39 kB
dist-quest/assets/px-CPCk28yr.webp                         20.32 kB
dist-quest/assets/nx-CGoNwgrU.webp                         21.17 kB
dist-quest/assets/nz-CmSKR36Z.webp                         21.28 kB
dist-quest/assets/nx-B-kT6858.webp                         21.43 kB
dist-quest/assets/nz-JeY5J2zy.webp                         21.90 kB
dist-quest/assets/pz-o9x0Ckob.webp                         22.07 kB
dist-quest/assets/pz-Bt6yHppf.webp                         22.17 kB
dist-quest/assets/pz-H-JjRb_C.webp                         22.52 kB
dist-quest/assets/vr_cab_stick-B1F-PFw8.mlp                22.57 kB
dist-quest/assets/nz-DWR3Dxh2.webp                         22.91 kB
dist-quest/assets/py-CmQtTyaq.webp                         23.01 kB
dist-quest/assets/pz-CbKkgR81.webp                         23.06 kB
dist-quest/assets/pz-B9u9Atl6.webp                         23.82 kB
dist-quest/assets/nx-BlzIFRZZ.webp                         23.88 kB
dist-quest/assets/kerb_lamp-BWfUH-AG.mlp                   24.58 kB
dist-quest/assets/pz-BzW5EsvX.webp                         25.04 kB
dist-quest/assets/py-BtQ4HgOx.webp                         25.07 kB
dist-quest/assets/nz-ZmgQW6pj.webp                         25.14 kB
dist-quest/assets/nx-D3JsGH8I.webp                         25.48 kB
dist-quest/assets/px-CkWKFxDe.webp                         25.49 kB
dist-quest/assets/py-DTgmueNw.webp                         25.62 kB
dist-quest/assets/vr_cab_lever-BE56zBHR.mlp                25.62 kB
dist-quest/assets/vr_germ_light-B5BvW5pW.mlp               25.96 kB
dist-quest/assets/vr_spring-aMTxeX_j.mlp                   26.28 kB
dist-quest/assets/py-Da9bZBdl.webp                         26.50 kB
dist-quest/assets/py-zQSjlc0R.webp                         26.56 kB
dist-quest/assets/vr_cab_stick-B6SEvKBe.webp               26.57 kB
dist-quest/assets/px-B71EoYdn.webp                         26.83 kB
dist-quest/assets/py-bqh-4_ZV.webp                         26.98 kB
dist-quest/assets/crystal_faces-ydl2X5BP.webp              27.33 kB
dist-quest/assets/vr_colony_light-DXMefmp1.webp            27.98 kB
dist-quest/assets/nx-DqXwYg9n.webp                         28.09 kB
dist-quest/assets/px-C6xNvWue.webp                         28.31 kB
dist-quest/assets/nx-B_ySH_Wb.webp                         28.92 kB
dist-quest/assets/px-DdqeaV2R.webp                         29.59 kB
dist-quest/assets/vr_home_tooth-BOuLh58P.mlp               30.07 kB
dist-quest/assets/px-upqNCl00.webp                         31.44 kB
dist-quest/assets/vr_colony_light_normal-BfIXMApY.webp     32.52 kB
dist-quest/assets/ny-CgBRY6Fy.webp                         32.60 kB
dist-quest/assets/pz-CRdOX1Xh.webp                         32.93 kB
dist-quest/assets/ny-Lp4xmnyv.webp                         34.46 kB
dist-quest/assets/py-CcjmvO7f.webp                         34.59 kB
dist-quest/assets/pz-Bf4f8d_r.webp                         34.72 kB
dist-quest/assets/px-DyjHd3GW.webp                         35.40 kB
dist-quest/assets/vr_sugar_light_normal-D_Qc4H6-.webp      36.57 kB
dist-quest/assets/cab_relief-C_aDvseS.webp                 36.95 kB
dist-quest/assets/nz-Chd0NkDg.webp                         38.08 kB
dist-quest/assets/vr_sample_quartz-BhkPeucw.webp           38.10 kB
dist-quest/assets/spark_shapes-DGids4_V.webp               38.29 kB
dist-quest/assets/vr_spring_normal-BmCM11Fz.webp           38.44 kB
dist-quest/assets/ny-CODODd9m.webp                         38.76 kB
dist-quest/assets/vr_cab_glove-Bj0c_UB4.mlp                41.56 kB
dist-quest/assets/nx-XZKylcQb.webp                         41.58 kB
dist-quest/assets/district_gate-B-Cm4U6m.mlp               42.10 kB
dist-quest/assets/nx-Df54ac1e.webp                         42.17 kB
dist-quest/assets/vr_sample_gold-Da8zmusp.webp             42.28 kB
dist-quest/assets/vr_cab_boom-BzjQMXiX.mlp                 43.46 kB
dist-quest/assets/vr_cab_lever-DoROgFQS.webp               43.92 kB
dist-quest/assets/py-TO-oCSr8.webp                         46.56 kB
dist-quest/assets/vr_cab_brush_head-BFh-d4vK.mlp           47.99 kB
dist-quest/assets/vr_sample_iron-PKTP7YKW.webp             49.92 kB
dist-quest/assets/pz-CXCvvztE.webp                         51.62 kB
dist-quest/assets/nx-DGXjz-UN.webp                         53.63 kB
dist-quest/assets/px-BZuLiI87.webp                         53.86 kB
dist-quest/assets/vr_germ_light-BpkG7O0i.webp              60.31 kB
dist-quest/assets/nz-BOPQMkgW.webp                         60.89 kB
dist-quest/assets/vr_spring-Dmj1X0xR.webp                  61.38 kB
dist-quest/assets/vr_home_deck-BRoIIrsY.webp               62.36 kB
dist-quest/assets/vr_germ_light_normal-CaAJqNu8.webp       63.73 kB
dist-quest/assets/vr_sugar_light-UhHcrmrY.webp             64.83 kB
dist-quest/assets/vr_sample_quartz-Bp2DluwO.mlp            66.53 kB
dist-quest/assets/vr_home_rescue-MWelyfNv.webp             68.75 kB
dist-quest/assets/vr_sample_gold-BFbDw_qH.mlp              68.78 kB
dist-quest/assets/vr_home_lamp-DcDqDiwM.mlp                70.17 kB
dist-quest/assets/vr_cab_body-DBSeFdEw.mlp                 72.62 kB
dist-quest/assets/vr_home_station-BdJ69aFb.mlp             73.91 kB
dist-quest/assets/vr_home_lamp-Dv2XlLsm.webp               76.25 kB
dist-quest/assets/vr_cab_body-CJbqhL8Z.webp                77.16 kB
dist-quest/assets/vr_sample_iron-2I7AstFI.mlp              77.38 kB
dist-quest/assets/nz-DZwM57NF.webp                         77.90 kB
dist-quest/assets/vr_home_rescue-DlV3_DO7.mlp              78.96 kB
dist-quest/assets/aurora_satellite-CIaPq0RZ.webp           80.80 kB
dist-quest/assets/surge_strip-C7imjNhg.webp                83.52 kB
dist-quest/assets/pz-Doddrl6b.webp                         84.89 kB
dist-quest/assets/nx-WXMZIdT8.webp                         89.87 kB
dist-quest/assets/vr_home_bench-pcdfgAGM.mlp               89.97 kB
dist-quest/assets/vr_home_bench-BayhvrT4.webp              90.48 kB
dist-quest/assets/host_portraits-DvyrJ4it.webp             94.01 kB
dist-quest/assets/px-CKaxH1lv.webp                         94.77 kB
dist-quest/assets/vr_home_station-PaDpf2Ao.webp            96.23 kB
dist-quest/assets/district_gate-CAmbBbsD.webp              97.04 kB
dist-quest/assets/arrival_accra-BMRfFi7e.webp             102.99 kB
dist-quest/assets/arrival_new_orleans-Dw4ZVaT6.webp       108.96 kB
dist-quest/assets/vr_trophy_shelf-DVzq2OMv.webp           109.59 kB
dist-quest/assets/vr_germ-BKmL1KP1.mlp                    117.98 kB
dist-quest/assets/teeth-eiU1REUH.mlk                      122.90 kB
dist-quest/assets/vr_home_earth_mask-DfJhS1lc.webp        125.10 kB
dist-quest/assets/vr_cab_boom-hFXKENzP.webp               125.16 kB
dist-quest/assets/vr_cab_glove-CbDBer-h.webp              128.97 kB
dist-quest/assets/arrival_orbit_aurora-BDaI70jw.webp      133.78 kB
dist-quest/assets/arrival_tokyo-BADgXut0.webp             133.81 kB
dist-quest/assets/vr_home_plant-Dql52pSs.mlp              143.27 kB
dist-quest/assets/vr_home_plant-BtMIJMr4.webp             158.67 kB
dist-quest/assets/vr_germ-ZIGRAxOK.webp                   180.40 kB
dist-quest/assets/accra_canoe-CKI6lvjF.webp               183.30 kB
dist-quest/assets/toronto_watertower-Dxozyxac.webp        200.16 kB
dist-quest/assets/vr_germ_normal-D_hd0kUM.webp            216.62 kB
dist-quest/assets/neworleans_riverboat-BwZSrpT6.webp      237.07 kB
dist-quest/assets/vr_trophy_shelf-QpsSM_Uc.mlp            239.01 kB
dist-quest/assets/vr_home_earth-D3R8KyfF.webp             256.26 kB
dist-quest/assets/tokyo_vending-BX_8GsjZ.webp             308.64 kB
dist-quest/assets/accra_canoe-ndATrNS6.mlp                362.64 kB
dist-quest/assets/tokyo_vending-CJbMnPOB.mlp              367.31 kB
dist-quest/assets/aurora_satellite-Ba3FX6Jr.mlp           370.21 kB
dist-quest/assets/toronto_watertower-Bt6obXF8.mlp         396.30 kB
dist-quest/assets/orbit_aurora-B0OHvBDN.webp              497.85 kB
dist-quest/assets/accra-CWJ8ERi0.webp                     651.07 kB
dist-quest/assets/neworleans_riverboat-BcnQFsRT.mlp       657.44 kB
dist-quest/assets/new_orleans-D42iUC6m.webp               666.59 kB
dist-quest/assets/prism_vault-C9YVhwwE.mlk                896.06 kB
dist-quest/assets/geyser_reef-MwuRQDfj.webp               932.30 kB
dist-quest/assets/grand-B5VCrFml.webp                     966.40 kB
dist-quest/assets/toronto-BuigNUU4.webp                 1,038.56 kB
dist-quest/assets/tokyo-DXNBRbZa.webp                   1,094.07 kB
dist-quest/assets/lantern_canals-BLis5ICe.mlk           1,118.66 kB
dist-quest/assets/geyser_reef-C3T48-DU.mlk              1,118.96 kB
dist-quest/assets/prism_vault-F7qCnW0n.webp             1,163.81 kB
dist-quest/assets/orbit_aurora-pQyNpwpO.mlk             1,187.98 kB
dist-quest/assets/lantern_canals-DD8N4KJ8.webp          1,328.49 kB
dist-quest/assets/accra-Ba0Oal19.mlk                    1,479.61 kB
dist-quest/assets/toronto-DQV_lH9C.mlk                  2,230.07 kB
dist-quest/assets/new_orleans-_y9vzuR4.mlk              2,241.91 kB
dist-quest/assets/tokyo-BmJBl_3a.mlk                    2,244.58 kB
dist-quest/assets/grand-BmWdWzTG.mlk                    2,612.20 kB
dist-quest/assets/vr-zh-TLa0XdMF.js                        15.38 kB │ gzip:   6.89 kB
dist-quest/assets/vr-zh-HK-COY4JBu3.js                     15.41 kB │ gzip:   6.93 kB
dist-quest/assets/vr-zh-Hant-4_RZyWqE.js                   15.43 kB │ gzip:   6.94 kB
dist-quest/assets/vr-de-BUE8RoOm.js                        15.91 kB │ gzip:   6.48 kB
dist-quest/assets/vr-es-CcIY9-id.js                        15.92 kB │ gzip:   6.44 kB
dist-quest/assets/vr-pt-O6BYEll2.js                        15.96 kB │ gzip:   6.49 kB
dist-quest/assets/vr-fr-Y0VlwlTi.js                        16.17 kB │ gzip:   6.51 kB
dist-quest/assets/vr-ko-BHC8OmvD.js                        17.36 kB │ gzip:   7.12 kB
dist-quest/assets/vr-ja-Dovc_dje.js                        18.92 kB │ gzip:   7.36 kB
dist-quest/assets/zh-CD5w3BZe.js                          107.24 kB │ gzip:  47.60 kB
dist-quest/assets/zh-Hant-i59uyoBL.js                     107.50 kB │ gzip:  47.80 kB
dist-quest/assets/zh-HK-CArJe6XG.js                       107.64 kB │ gzip:  47.84 kB
dist-quest/assets/pt-BnDGOrpu.js                          113.91 kB │ gzip:  45.66 kB
dist-quest/assets/de-DoWxObaN.js                          114.01 kB │ gzip:  45.69 kB
dist-quest/assets/es-Li-5U8L5.js                          115.28 kB │ gzip:  45.81 kB
dist-quest/assets/fr-BPggPnXK.js                          116.05 kB │ gzip:  45.95 kB
dist-quest/assets/ko-Cyw-s9Gu.js                          120.65 kB │ gzip:  48.51 kB
dist-quest/assets/ja-DE8KaJ0g.js                          128.09 kB │ gzip:  49.63 kB
dist-quest/assets/quest-BvGnhcPx.js                       212.30 kB │ gzip:  71.97 kB
dist-quest/assets/three-DGekDhtr.js                       535.07 kB │ gzip: 135.81 kB
dist-quest/assets/main-DFKhs4dv.js                      1,204.60 kB │ gzip: 407.54 kB

(!) Some chunks are larger than 600 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 1.82s
```

</details>

### `cd native-apple && swift test`

<details>
<summary>tip28-swift.log</summary>

```text
Building for debugging...
[1 / 1]
Build complete! (0.51 sec)
Test Suite 'All tests' started at 2026-12-28 13:23:23.979.
Test Suite 'MouthLifeWidgetUITests.xctest' started at 2026-12-28 13:23:23.979.
Test Suite 'WidgetRenderTests' started at 2026-12-28 13:23:23.979.
Test Case '-[MouthLifeWidgetUITests.WidgetRenderTests testTodayAtEachMomentLanguageAndWithoutBackground]' started.
Test Case '-[MouthLifeWidgetUITests.WidgetRenderTests testTodayAtEachMomentLanguageAndWithoutBackground]' passed (0.212 seconds).
Test Case '-[MouthLifeWidgetUITests.WidgetRenderTests testWeekAndLockScreen]' started.
Test Case '-[MouthLifeWidgetUITests.WidgetRenderTests testWeekAndLockScreen]' passed (0.007 seconds).
Test Suite 'WidgetRenderTests' passed at 2026-12-28 13:23:24.199.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.219 (0.220) seconds
Test Suite 'MouthLifeWidgetUITests.xctest' passed at 2026-12-28 13:23:24.199.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.219 (0.220) seconds
Test Suite 'All tests' passed at 2026-12-28 13:23:24.199.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.219 (0.221) seconds
Test Suite 'All tests' started at 2026-12-28 13:23:24.354.
Test Suite 'MouthLifeWatchUITests.xctest' started at 2026-12-28 13:23:24.355.
Test Suite 'WatchA0LayoutTests' started at 2026-12-28 13:23:24.355.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testCaptureA0Faces]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testCaptureA0Faces]' passed (1.007 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneLayoutScalesWithTheScreen]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneLayoutScalesWithTheScreen]' passed (0.000 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneLeavesTheClockAndCornersClearAndFits]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneLeavesTheClockAndCornersClearAndFits]' passed (5.942 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneReadsTheRewardInWords]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneReadsTheRewardInWords]' passed (0.022 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneSmileFillsTheWidth]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneSmileFillsTheWidth]' passed (0.188 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneStatusFollowsTheIPhone]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneStatusFollowsTheIPhone]' passed (0.008 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneTextFollowsTheTextSize]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneTextFollowsTheTextSize]' passed (0.000 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneWordsFitInEveryLanguage]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testDoneWordsFitInEveryLanguage]' passed (0.086 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testNewWordsAreTranslated]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testNewWordsAreTranslated]' passed (0.000 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testRinseCurrentAndTimedConstellation]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testRinseCurrentAndTimedConstellation]' passed (0.049 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testRinseWhileSendingKeepsTheSmileBig]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testRinseWhileSendingKeepsTheSmileBig]' passed (0.626 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testScrollingDoneStaysBelowTheClock]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testScrollingDoneStaysBelowTheClock]' passed (0.770 seconds).
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testStageTitleHasNoButtonShape]' started.
Test Case '-[MouthLifeWatchUITests.WatchA0LayoutTests testStageTitleHasNoButtonShape]' passed (0.391 seconds).
Test Suite 'WatchA0LayoutTests' passed at 2026-12-28 13:23:33.446.
	 Executed 13 tests, with 0 failures (0 unexpected) in 9.090 (9.091) seconds
Test Suite 'WatchFaceRenderTests' started at 2026-12-28 13:23:33.446.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testBrushedQuartersTurnIvory]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testBrushedQuartersTurnIvory]' passed (0.002 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testEveryFaceRendersAtBothSizes]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testEveryFaceRendersAtBothSizes]' passed (0.288 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testFlossGapsRunFromBackRightToBackLeft]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testFlossGapsRunFromBackRightToBackLeft]' passed (0.000 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheBrushSweepsEveryToothInEverySurface]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheBrushSweepsEveryToothInEverySurface]' passed (0.995 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheCameraPassesTheMouthOnlyByTheBrushsReach]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheCameraPassesTheMouthOnlyByTheBrushsReach]' passed (0.004 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheFlossPathRunsRightToLeftOnScreen]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheFlossPathRunsRightToLeftOnScreen]' passed (0.000 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheOutsideBrushStaysPulledBack]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheOutsideBrushStaysPulledBack]' passed (0.058 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheOverviewKeepsTheWholeBrush]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheOverviewKeepsTheWholeBrush]' passed (0.008 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testThePulledBackMouthNeverHops]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testThePulledBackMouthNeverHops]' passed (0.024 seconds).
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheWholeBrushIsInViewCloseUp]' started.
Test Case '-[MouthLifeWatchUITests.WatchFaceRenderTests testTheWholeBrushIsInViewCloseUp]' passed (0.023 seconds).
Test Suite 'WatchFaceRenderTests' passed at 2026-12-28 13:23:34.850.
	 Executed 10 tests, with 0 failures (0 unexpected) in 1.403 (1.404) seconds
Test Suite 'MouthLifeWatchUITests.xctest' passed at 2026-12-28 13:23:34.850.
	 Executed 23 tests, with 0 failures (0 unexpected) in 10.493 (10.495) seconds
Test Suite 'All tests' passed at 2026-12-28 13:23:34.850.
	 Executed 23 tests, with 0 failures (0 unexpected) in 10.493 (10.496) seconds
Test Suite 'All tests' started at 2026-12-28 13:23:35.133.
Test Suite 'MouthLifeCoreTests.xctest' started at 2026-12-28 13:23:35.133.
Test Suite 'AppFeelTests' started at 2026-12-28 13:23:35.133.
Test Case '-[MouthLifeCoreTests.AppFeelTests testStageZoomSnapsOnTheFirstFrameAndUnderReduceMotion]' started.
Test Case '-[MouthLifeCoreTests.AppFeelTests testStageZoomSnapsOnTheFirstFrameAndUnderReduceMotion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.AppFeelTests testStageZoomTakesTheSameTimeAtAnyFrameRate]' started.
Test Case '-[MouthLifeCoreTests.AppFeelTests testStageZoomTakesTheSameTimeAtAnyFrameRate]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.AppFeelTests testSurgeCoreHoldsStillUnderReduceMotion]' started.
Test Case '-[MouthLifeCoreTests.AppFeelTests testSurgeCoreHoldsStillUnderReduceMotion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.AppFeelTests testWidgetIsHeldBackOnlyByAFirstPrologue]' started.
Test Case '-[MouthLifeCoreTests.AppFeelTests testWidgetIsHeldBackOnlyByAFirstPrologue]' passed (0.000 seconds).
Test Suite 'AppFeelTests' passed at 2026-12-28 13:23:35.134.
	 Executed 4 tests, with 0 failures (0 unexpected) in 0.001 (0.001) seconds
Test Suite 'AudioOutputGuardTests' started at 2026-12-28 13:23:35.134.
Test Case '-[MouthLifeCoreTests.AudioOutputGuardTests testFloatBufferBounds]' started.
Test Case '-[MouthLifeCoreTests.AudioOutputGuardTests testFloatBufferBounds]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.AudioOutputGuardTests testSourceRateMatchesKernelEvenOnUnusualRoutes]' started.
Test Case '-[MouthLifeCoreTests.AudioOutputGuardTests testSourceRateMatchesKernelEvenOnUnusualRoutes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.AudioOutputGuardTests testUnavailableOutputIsSkippedUntilAValidRouteAppears]' started.
Test Case '-[MouthLifeCoreTests.AudioOutputGuardTests testUnavailableOutputIsSkippedUntilAValidRouteAppears]' passed (0.000 seconds).
Test Suite 'AudioOutputGuardTests' passed at 2026-12-28 13:23:35.135.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'AuroraDomeTests' started at 2026-12-28 13:23:35.135.
Test Case '-[MouthLifeCoreTests.AuroraDomeTests testClearedDomeScan]' started.
Test Case '-[MouthLifeCoreTests.AuroraDomeTests testClearedDomeScan]' passed (1.075 seconds).
Test Case '-[MouthLifeCoreTests.AuroraDomeTests testPartialOverlapRepeatStrikesAllClearedNoScanAndRebake]' started.
Test Case '-[MouthLifeCoreTests.AuroraDomeTests testPartialOverlapRepeatStrikesAllClearedNoScanAndRebake]' passed (0.046 seconds).
Test Suite 'AuroraDomeTests' passed at 2026-12-28 13:23:36.255.
	 Executed 2 tests, with 0 failures (0 unexpected) in 1.120 (1.121) seconds
Test Suite 'BetaFeedbackTests' started at 2026-12-28 13:23:36.255.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testABrushUnderTwentySecondsIsNotKept]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testABrushUnderTwentySecondsIsNotKept]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAClockThatSteppedBackIsDue]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAClockThatSteppedBackIsDue]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testACoolDeviceOnFullPowerGetsUltra]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testACoolDeviceOnFullPowerGetsUltra]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testADiaryWithNowhereToWriteDoesNothing]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testADiaryWithNowhereToWriteDoesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testALaterLaunchCountsWhatAnEarlierOneLeft]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testALaterLaunchCountsWhatAnEarlierOneLeft]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAnAnsweringMainThreadIsNeverReported]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAnAnsweringMainThreadIsNeverReported]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testANoteCountsAsFullByTheSameGraceAsAFinishedStage]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testANoteCountsAsFullByTheSameGraceAsAFinishedStage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testANoteIsAlwaysOneLine]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testANoteIsAlwaysOneLine]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAnUnarmedWatchNeverPingsOrReports]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAnUnarmedWatchNeverPingsOrReports]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAQuietNoteIsWrittenButDoesNotReplaceTheLastNote]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAQuietNoteIsWrittenButDoesNotReplaceTheLastNote]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAStalledMainThreadIsReportedAtTwoTenAndThirtySeconds]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAStalledMainThreadIsReportedAtTwoTenAndThirtySeconds]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testASuspendedAppIsNotAHang]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testASuspendedAppIsNotAHang]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAWarmDeviceGetsMediumAndAHotOneLow]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAWarmDeviceGetsMediumAndAHotOneLow]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAWatchdogLineIsOnDiskAtOnceAndDoesNotReplaceTheLastNote]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testAWatchdogLineIsOnDiskAtOnceAndDoesNotReplaceTheLastNote]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testClearEmptiesTheDiary]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testClearEmptiesTheDiary]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testLaunchFunctionsResolveQualityOnceBeforeMountAndReuseInTransition]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testLaunchFunctionsResolveQualityOnceBeforeMountAndReuseInTransition]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testLeavingTheScreenForgetsAStallInProgress]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testLeavingTheScreenForgetsAStallInProgress]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testLowPowerModeGivesAtMostMedium]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testLowPowerModeGivesAtMostMedium]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testManyThreadsCanWriteAtOnce]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testManyThreadsCanWriteAtOnce]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testQualityNeverRisesAsTheDeviceGetsHotter]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testQualityNeverRisesAsTheDeviceGetsHotter]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testTheDiaryIsTrimmedToItsNewestLines]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testTheDiaryIsTrimmedToItsNewestLines]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testTheDiaryKeepsLinesInOrderAndRemembersTheLast]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testTheDiaryKeepsLinesInOrderAndRemembersTheLast]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testTheFirstNoteIsDueAtOnceAndThenEveryTenSeconds]' started.
Test Case '-[MouthLifeCoreTests.BetaFeedbackTests testTheFirstNoteIsDueAtOnceAndThenEveryTenSeconds]' passed (0.000 seconds).
Test Suite 'BetaFeedbackTests' passed at 2026-12-28 13:23:36.272.
	 Executed 23 tests, with 0 failures (0 unexpected) in 0.016 (0.017) seconds
Test Suite 'BrushCameraTests' started at 2026-12-28 13:23:36.272.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testArrivalBesideTheCard]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testArrivalBesideTheCard]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testArrivalFramingPerBeat]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testArrivalFramingPerBeat]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testArrivalInTheFreeBand]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testArrivalInTheFreeBand]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testBrushContactPerSurface]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testBrushContactPerSurface]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testBrushingJawsShowTheOppositeJawOnlyOnTheOutsideStep]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testBrushingJawsShowTheOppositeJawOnlyOnTheOutsideStep]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testBrushingLookPointLeansToTheContactOrSitsWide]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testBrushingLookPointLeansToTheContactOrSitsWide]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testBrushingTargetsAtEveryListedSecond]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testBrushingTargetsAtEveryListedSecond]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testCanalBanksStayBelowTheLandscapeView]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testCanalBanksStayBelowTheLandscapeView]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testCanalCameraEasesIntoBothBanksAndClearsTheControls]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testCanalCameraEasesIntoBothBanksAndClearsTheControls]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testCollegeWharfFramesBothTargetsThroughZoomAndRelease]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testCollegeWharfFramesBothTargetsThroughZoomAndRelease]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFingerLimitsAndGains]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFingerLimitsAndGains]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFirstLockStaysInViewAllTheWayToTheCollegeWharfHelper]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFirstLockStaysInViewAllTheWayToTheCollegeWharfHelper]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossArchZoomOutHoldsThenEasesIn]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossArchZoomOutHoldsThenEasesIn]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossCloseYawPerGap]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossCloseYawPerGap]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossCuesFollowBothWallsAndRestBetweenStages]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossCuesFollowBothWallsAndRestBetweenStages]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossGapMotionAndContact]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossGapMotionAndContact]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossJawsOpenOnlyWhileZoomedOut]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossJawsOpenOnlyWhileZoomedOut]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossLookPointLeansToTheFloss]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossLookPointLeansToTheFloss]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossRearContactIsVisibleAtTheWideOpening]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossRearContactIsVisibleAtTheWideOpening]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossTargetsThroughBothArches]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFlossTargetsThroughBothArches]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFoilClearance]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testFoilClearance]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testHomeFraming]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testHomeFraming]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testHomesArchFillsTheWidthUpright]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testHomesArchFillsTheWidthUpright]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testHomesEarthFillsTheFreeSky]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testHomesEarthFillsTheFreeSky]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testMovingPastCollegeWharfAndBackKeepsTheShipInFrameAndTheLockAtTheGem]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testMovingPastCollegeWharfAndBackKeepsTheShipInFrameAndTheLockAtTheGem]' passed (0.008 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testPatientRightIsScreenRightForEveryQuadrantAndForFloss]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testPatientRightIsScreenRightForEveryQuadrantAndForFloss]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testPausedOrStartCardGivesAStillLookPoint]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testPausedOrStartCardGivesAStillLookPoint]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testPortraitCanalSternClearsControlsAndApproachKeepsPace]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testPortraitCanalSternClearsControlsAndApproachKeepsPace]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testQuadrantZoomOutHoldsThenEasesIn]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testQuadrantZoomOutHoldsThenEasesIn]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testReduceMotionKeepsBrushingAndFlossStraightOn]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testReduceMotionKeepsBrushingAndFlossStraightOn]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testReefAndVaultApproachesFrameTheLandingAndBothWings]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testReefAndVaultApproachesFrameTheLandingAndBothWings]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRigOrbitEaseBackAndFollow]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRigOrbitEaseBackAndFollow]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRinseCameraAndTheTiltOfAHeldPhone]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRinseCameraAndTheTiltOfAHeldPhone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRinseClearanceAndFinishForBothClocks]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRinseClearanceAndFinishForBothClocks]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRinseDurationSwitchKeepsThePictureAndRespectsPause]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRinseDurationSwitchKeepsThePictureAndRespectsPause]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRinseSloshUsesTheGaugeDirection]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testRinseSloshUsesTheGaugeDirection]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testStageAndScoreScreen]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testStageAndScoreScreen]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testStarDockGemAndWingsThroughZoom]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testStarDockGemAndWingsThroughZoom]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testStarDockRimFitsTallPhones]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testStarDockRimFitsTallPhones]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testSweepFitsWhileSteeringSouthAfterLanding]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testSweepFitsWhileSteeringSouthAfterLanding]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testVaultFollowAndLevelDrop]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testVaultFollowAndLevelDrop]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testVerticalZipFraming]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testVerticalZipFraming]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BrushCameraTests testViewportFieldOfViewAndPortraitCutOff]' started.
Test Case '-[MouthLifeCoreTests.BrushCameraTests testViewportFieldOfViewAndPortraitCutOff]' passed (0.000 seconds).
Test Suite 'BrushCameraTests' passed at 2026-12-28 13:23:36.299.
	 Executed 43 tests, with 0 failures (0 unexpected) in 0.024 (0.027) seconds
Test Suite 'BrushDaysTests' started at 2026-12-28 13:23:36.299.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testABrushBeforeFiveDoesNotCancelTodaysReminders]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testABrushBeforeFiveDoesNotCancelTodaysReminders]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushDaysTests testAMorningBrushStaysAMorningBrushAfterFlyingWest]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testAMorningBrushStaysAMorningBrushAfterFlyingWest]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushDaysTests testAnEarlyMorningTimeEndsTheNightEarlier]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testAnEarlyMorningTimeEndsTheNightEarlier]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushDaysTests testRemindersCoverThirtyDaysAndStayQuietOnceBrushed]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testRemindersCoverThirtyDaysAndStayQuietOnceBrushed]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.BrushDaysTests testReversedTimesMeanTheSameToRemindersAndTheWidget]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testReversedTimesMeanTheSameToRemindersAndTheWidget]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BrushDaysTests testTheNewestSixBrushTimesAreKeptEachOnce]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testTheNewestSixBrushTimesAreKeptEachOnce]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushDaysTests testThePlanIsThirtyDaysLongAndStaysUnderTheSystemLimit]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testThePlanIsThirtyDaysLongAndStaysUnderTheSystemLimit]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.BrushDaysTests testTheTimeKeptIsWhenTheBrushingEnded]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testTheTimeKeptIsWhenTheBrushingEnded]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushDaysTests testTheWeekShowsSevenDaysOldestFirstAndCountsUpToTwo]' started.
Test Case '-[MouthLifeCoreTests.BrushDaysTests testTheWeekShowsSevenDaysOldestFirstAndCountsUpToTwo]' passed (0.000 seconds).
Test Suite 'BrushDaysTests' passed at 2026-12-28 13:23:36.304.
	 Executed 9 tests, with 0 failures (0 unexpected) in 0.004 (0.005) seconds
Test Suite 'BrushEndTimeTests' started at 2026-12-28 13:23:36.304.
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testABrushLeftOvernightIsPaidForTheEveningItWasBrushed]' started.
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testABrushLeftOvernightIsPaidForTheEveningItWasBrushed]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testABrushThatWasNeverLeftEndedNow]' started.
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testABrushThatWasNeverLeftEndedNow]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testAShortLockDatesTheEndOfBrushingNotTheReturn]' started.
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testAShortLockDatesTheEndOfBrushingNotTheReturn]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testEnteringRinseDatesFlossBeforeChangingTheClockOrUnpausing]' started.
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testEnteringRinseDatesFlossBeforeChangingTheClockOrUnpausing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testHowFarBackABrushIsDatedFollowsTheWatchRule]' started.
Test Case '-[MouthLifeCoreTests.BrushEndTimeTests testHowFarBackABrushIsDatedFollowsTheWatchRule]' passed (0.001 seconds).
Test Suite 'BrushEndTimeTests' passed at 2026-12-28 13:23:36.305.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.002 (0.002) seconds
Test Suite 'BrushResultCardTests' started at 2026-12-28 13:23:36.305.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testAGoodTryWithIonsSplitsAtTheBullet]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testAGoodTryWithIonsSplitsAtTheBullet]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testAMessageWithoutABulletIsAllHeadline]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testAMessageWithoutABulletIsAllHeadline]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testAShortWatchBrushKeepsItsOffer]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testAShortWatchBrushKeepsItsOffer]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testAShortWatchBrushKeepsThePhoneWordsBehindTheWatch]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testAShortWatchBrushKeepsThePhoneWordsBehindTheWatch]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testEdges]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testEdges]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testEveryLanguageKeepsTheEmojiAndTheBreak]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testEveryLanguageKeepsTheEmojiAndTheBreak]' passed (0.072 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testOnlyAGoodTryThatNeverReachedFlossInvitesFlossing]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testOnlyAGoodTryThatNeverReachedFlossInvitesFlossing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testOnlyAWordWithoutLettersOrDigitsIsAnIcon]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testOnlyAWordWithoutLettersOrDigitsIsAnIcon]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testOnlyTimedRinseDecoratesItsCardByLocalDay]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testOnlyTimedRinseDecoratesItsCardByLocalDay]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTheCardStaysEightSeconds]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTheCardStaysEightSeconds]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTheOfferExistsOnlyOnABrushCard]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTheOfferExistsOnlyOnABrushCard]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTheOfferRunsOutWithTheStartCardsWait]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTheOfferRunsOutWithTheStartCardsWait]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTheRinseSeal]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTheRinseSeal]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTranslationsSplitTheSameWay]' started.
Test Case '-[MouthLifeCoreTests.BrushResultCardTests testTranslationsSplitTheSameWay]' passed (0.000 seconds).
Test Suite 'BrushResultCardTests' passed at 2026-12-28 13:23:36.379.
	 Executed 14 tests, with 0 failures (0 unexpected) in 0.073 (0.074) seconds
Test Suite 'CareWarningPaceTests' started at 2026-12-28 13:23:36.379.
Test Case '-[MouthLifeCoreTests.CareWarningPaceTests testAcidCostsTwentyFiveThenTwentyFiveForEachFurtherSixTenths]' started.
Test Case '-[MouthLifeCoreTests.CareWarningPaceTests testAcidCostsTwentyFiveThenTwentyFiveForEachFurtherSixTenths]' passed (1.056 seconds).
Test Case '-[MouthLifeCoreTests.CareWarningPaceTests testGumAndAcidCountApartAndStartAfreshWithTheStage]' started.
Test Case '-[MouthLifeCoreTests.CareWarningPaceTests testGumAndAcidCountApartAndStartAfreshWithTheStage]' passed (0.463 seconds).
Test Suite 'CareWarningPaceTests' passed at 2026-12-28 13:23:37.898.
	 Executed 2 tests, with 0 failures (0 unexpected) in 1.518 (1.518) seconds
Test Suite 'ChineseHongKongTests' started at 2026-12-28 13:23:37.898.
Test Case '-[MouthLifeCoreTests.ChineseHongKongTests testHongKongCatalogIsBundledInStandardWrittenChinese]' started.
Test Case '-[MouthLifeCoreTests.ChineseHongKongTests testHongKongCatalogIsBundledInStandardWrittenChinese]' passed (0.010 seconds).
Test Case '-[MouthLifeCoreTests.ChineseHongKongTests testHongKongScreensAreWrittenAndItsVoiceSpeaksCantonese]' started.
Test Case '-[MouthLifeCoreTests.ChineseHongKongTests testHongKongScreensAreWrittenAndItsVoiceSpeaksCantonese]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseHongKongTests testHongKongSpokenCuesMatchTheAudioCheck]' started.
Test Case '-[MouthLifeCoreTests.ChineseHongKongTests testHongKongSpokenCuesMatchTheAudioCheck]' passed (0.000 seconds).
Test Suite 'ChineseHongKongTests' passed at 2026-12-28 13:23:37.909.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.010 (0.011) seconds
Test Suite 'ChineseLocaleTests' started at 2026-12-28 13:23:37.909.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testAppTargetsDeclareAllThreeChineseLocalizations]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testAppTargetsDeclareAllThreeChineseLocalizations]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testBestVoiceRanksTierBeforeQuality]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testBestVoiceRanksTierBeforeQuality]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testDetectionReadsTheScriptFirstThenTheRegion]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testDetectionReadsTheScriptFirstThenTheRegion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testNoFlagBesideAnyChineseEntry]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testNoFlagBesideAnyChineseEntry]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testTaiwanCatalogIsBundledAndTraditional]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testTaiwanCatalogIsBundledAndTraditional]' passed (0.018 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testTaiwanCopyHasNoSimplifiedCharacters]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testTaiwanCopyHasNoSimplifiedCharacters]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testTaiwanHasItsOwnCopyAndHongKongReadsItWhereItWritesTheSame]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testTaiwanHasItsOwnCopyAndHongKongReadsItWhereItWritesTheSame]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testThreeChineseLanguagesKeepTheOldCodeForSimplified]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testThreeChineseLanguagesKeepTheOldCodeForSimplified]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testTypesettingLanguageFollowsTheChineseVariant]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testTypesettingLanguageFollowsTheChineseVariant]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testVoicesAreMainlandTaiwanMandarinAndCantonese]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testVoicesAreMainlandTaiwanMandarinAndCantonese]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testVoiceTiersPutTheExactRegionFirstAndCantoneseLastForMandarin]' started.
Test Case '-[MouthLifeCoreTests.ChineseLocaleTests testVoiceTiersPutTheExactRegionFirstAndCantoneseLastForMandarin]' passed (0.000 seconds).
Test Suite 'ChineseLocaleTests' passed at 2026-12-28 13:23:37.930.
	 Executed 11 tests, with 0 failures (0 unexpected) in 0.021 (0.021) seconds
Test Suite 'CityAfterWinTests' started at 2026-12-28 13:23:37.930.
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testARescueLeadsNowhere]' started.
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testARescueLeadsNowhere]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testEachWinLeadsToTheNextCity]' started.
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testEachWinLeadsToTheNextCity]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testExtraJourneysKeepTheOriginalEndingAndFinishInBaltimore]' started.
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testExtraJourneysKeepTheOriginalEndingAndFinishInBaltimore]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testJourneyHasItsOwnOrderEvenWithManyStamps]' started.
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testJourneyHasItsOwnOrderEvenWithManyStamps]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testOnceAllFiveAreCleanItGoesOnInOrderAndStopsAtTheLast]' started.
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testOnceAllFiveAreCleanItGoesOnInOrderAndStopsAtTheLast]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testReplayingAFinishedCitySkipsTheOthersAlreadyFinished]' started.
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testReplayingAFinishedCitySkipsTheOthersAlreadyFinished]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testTheCityOfferedIsUnlockedByTheWin]' started.
Test Case '-[MouthLifeCoreTests.CityAfterWinTests testTheCityOfferedIsUnlockedByTheWin]' passed (0.000 seconds).
Test Suite 'CityAfterWinTests' passed at 2026-12-28 13:23:37.932.
	 Executed 7 tests, with 0 failures (0 unexpected) in 0.002 (0.002) seconds
Test Suite 'CitySkylineModelsAccraAuroraTests' started at 2026-12-28 13:23:37.932.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testEveryDistrictHasWindowsToLight]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testEveryDistrictHasWindowsToLight]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testEveryModelIsInTheKitAndBehindThePlayField]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testEveryModelIsInTheKitAndBehindThePlayField]' passed (0.133 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testFarCopiesStayInsideTheTriangleBudget]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testFarCopiesStayInsideTheTriangleBudget]' passed (0.142 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testOnlyReplacedPiecesLeaveTheDrawing]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testOnlyReplacedPiecesLeaveTheDrawing]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testTheMovingGroupsAreTheOnesTheNotesName]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsAccraAuroraTests testTheMovingGroupsAreTheOnesTheNotesName]' passed (0.002 seconds).
Test Suite 'CitySkylineModelsAccraAuroraTests' passed at 2026-12-28 13:23:38.213.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.281 (0.281) seconds
Test Suite 'CitySkylineModelsFinaleTests' started at 2026-12-28 13:23:38.213.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testAccrasMountainsHaveTheWebEditionsShape]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testAccrasMountainsHaveTheWebEditionsShape]' passed (0.010 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testBonusVictoriesUseTheirHostPlansOutsideTheCampaignCredits]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testBonusVictoriesUseTheirHostPlansOutsideTheCampaignCredits]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testEachModelFacesAlongTheReliefsCurve]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testEachModelFacesAlongTheReliefsCurve]' passed (0.455 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testEveryCityStandsModelsInItsEnding]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testEveryCityStandsModelsInItsEnding]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testEveryModelStandsOnTheWaterlineBehindTheShowAndTheProps]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testEveryModelStandsOnTheWaterlineBehindTheShowAndTheProps]' passed (0.398 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testLightFromStartModelsBelongToTheirCitys]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testLightFromStartModelsBelongToTheirCitys]' passed (0.435 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testOnlyTheBigBurstCitiesDropTheReflectionAtTheBurst]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testOnlyTheBigBurstCitiesDropTheReflectionAtTheBurst]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testOnlyTheStationStandsAnythingOnItsEdge]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testOnlyTheStationStandsAnythingOnItsEdge]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testReduceMotionChangesTheModelsOnlyWhenTheCameraCuts]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testReduceMotionChangesTheModelsOnlyWhenTheCameraCuts]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheEndingLeavesOutTheBareShapesTheCameraComesCloseTo]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheEndingLeavesOutTheBareShapesTheCameraComesCloseTo]' passed (0.198 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheHotAirBalloonsHaveTheWebEditionsShape]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheHotAirBalloonsHaveTheWebEditionsShape]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheModelsStayInTheirShareOfTheEndingsTriangleBudget]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheModelsStayInTheirShareOfTheEndingsTriangleBudget]' passed (0.453 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheMovingModelsKeepTheirDrawingsGroups]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheMovingModelsKeepTheirDrawingsGroups]' passed (0.006 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheNormalShowsModelTimesAreUnchanged]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheNormalShowsModelTimesAreUnchanged]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheRiverboatKeepsItsFullCopyAndTheBridgeMeetsTheWater]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheRiverboatKeepsItsFullCopyAndTheBridgeMeetsTheWater]' passed (0.119 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheStationHangsWhereTheDrawingDrewIt]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTheStationHangsWhereTheDrawingDrewIt]' passed (0.055 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTorontoStandsAsItDid]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsFinaleTests testTorontoStandsAsItDid]' passed (0.095 seconds).
Test Suite 'CitySkylineModelsFinaleTests' passed at 2026-12-28 13:23:40.441.
	 Executed 17 tests, with 0 failures (0 unexpected) in 2.227 (2.228) seconds
Test Suite 'CitySkylineModelsNewOrleansTokyoTests' started at 2026-12-28 13:23:40.441.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testBothCitiesHaveAPlanFromTheirOwnKit]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testBothCitiesHaveAPlanFromTheirOwnKit]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testEveryDistrictOfEveryStageHasWindowsToLight]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testEveryDistrictOfEveryStageHasWindowsToLight]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testEveryModelIsInTheKitAndBehindThePlayField]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testEveryModelIsInTheKitAndBehindThePlayField]' passed (0.195 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testFarCopiesStayInsideTheTriangleBudget]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testFarCopiesStayInsideTheTriangleBudget]' passed (0.192 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testOnlyReplacedPiecesLeaveTheDrawing]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testOnlyReplacedPiecesLeaveTheDrawing]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testWhatNoModelStandsInForKeepsMoving]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsNewOrleansTokyoTests testWhatNoModelStandsInForKeepsMoving]' passed (0.000 seconds).
Test Suite 'CitySkylineModelsNewOrleansTokyoTests' passed at 2026-12-28 13:23:40.832.
	 Executed 6 tests, with 0 failures (0 unexpected) in 0.391 (0.391) seconds
Test Suite 'CitySkylineModelsTests' started at 2026-12-28 13:23:40.832.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testALightCopyThatStopsShortOfItsFootIsLoweredToTouchIt]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testALightCopyThatStopsShortOfItsFootIsLoweredToTouchIt]' passed (0.625 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testBonusBuildingsStayNorthOfThePlayField]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testBonusBuildingsStayNorthOfThePlayField]' passed (0.133 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testEveryDistrictOfBothTorontoStagesHasWindowsToLight]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testEveryDistrictOfBothTorontoStagesHasWindowsToLight]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testEveryStageCityHasAPlan]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testEveryStageCityHasAPlan]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testEveryTorontoModelIsInTheKitAndBehindThePlayField]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testEveryTorontoModelIsInTheKitAndBehindThePlayField]' passed (0.100 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testFarCopiesStayInsideTheTriangleBudget]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testFarCopiesStayInsideTheTriangleBudget]' passed (0.105 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testOnlyReplacedPiecesLeaveTheDrawing]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testOnlyReplacedPiecesLeaveTheDrawing]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testPlacementsFollowTheStagesWidth]' started.
Test Case '-[MouthLifeCoreTests.CitySkylineModelsTests testPlacementsFollowTheStagesWidth]' passed (0.000 seconds).
Test Suite 'CitySkylineModelsTests' passed at 2026-12-28 13:23:41.799.
	 Executed 8 tests, with 0 failures (0 unexpected) in 0.966 (0.967) seconds
Test Suite 'CityStreetPropsTests' started at 2026-12-28 13:23:41.799.
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testBonusCitiesUseTheirOwnLitRoadsideDrawings]' started.
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testBonusCitiesUseTheirOwnLitRoadsideDrawings]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testBothRowsTurnToFaceTheStage]' started.
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testBothRowsTurnToFaceTheStage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testEveryCampaignCityHasALandmarkThatLoadsWithItsPicture]' started.
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testEveryCampaignCityHasALandmarkThatLoadsWithItsPicture]' passed (0.123 seconds).
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testOneLandmarkEachSideAtOneDepthAndLampsElsewhere]' started.
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testOneLandmarkEachSideAtOneDepthAndLampsElsewhere]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testTheLampAndItsBulbLoadAndTheBulbSitsOnThePost]' started.
Test Case '-[MouthLifeCoreTests.CityStreetPropsTests testTheLampAndItsBulbLoadAndTheBulbSitsOnThePost]' passed (0.002 seconds).
Test Suite 'CityStreetPropsTests' passed at 2026-12-28 13:23:41.927.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.128 (0.128) seconds
Test Suite 'CompanionTouchSystemTests' started at 2026-12-28 13:23:41.927.
Test Case '-[MouthLifeCoreTests.CompanionTouchSystemTests testEveryEntryPointWorksUnderTheLock]' started.
Test Case '-[MouthLifeCoreTests.CompanionTouchSystemTests testEveryEntryPointWorksUnderTheLock]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CompanionTouchSystemTests testRenderFillsMatchTheArraysAndKeepTheirCapacity]' started.
Test Case '-[MouthLifeCoreTests.CompanionTouchSystemTests testRenderFillsMatchTheArraysAndKeepTheirCapacity]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CompanionTouchSystemTests testRenderValuesKeepTheirShape]' started.
Test Case '-[MouthLifeCoreTests.CompanionTouchSystemTests testRenderValuesKeepTheirShape]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CompanionTouchSystemTests testRubbingWhileTheRendererStepsPaysEachSplatOnce]' started.
Test Case '-[MouthLifeCoreTests.CompanionTouchSystemTests testRubbingWhileTheRendererStepsPaysEachSplatOnce]' passed (0.028 seconds).
Test Suite 'CompanionTouchSystemTests' passed at 2026-12-28 13:23:41.957.
	 Executed 4 tests, with 0 failures (0 unexpected) in 0.029 (0.029) seconds
Test Suite 'CompletionBotTests' started at 2026-12-28 13:23:41.957.
Test Case '-[MouthLifeCoreTests.CompletionBotTests testAutoCommandExercisesBothSidesOfTheThreshold]' started.
Test Case '-[MouthLifeCoreTests.CompletionBotTests testAutoCommandExercisesBothSidesOfTheThreshold]' passed (0.074 seconds).
Test Case '-[MouthLifeCoreTests.CompletionBotTests testAutoRepeatFireWinsEveryStageAndMatchesItsPin]' started.
Test Case '-[MouthLifeCoreTests.CompletionBotTests testAutoRepeatFireWinsEveryStageAndMatchesItsPin]' passed (42.161 seconds).
Test Case '-[MouthLifeCoreTests.CompletionBotTests testAutoScrubWinsEveryStageWithinAQuarterMoreStepsThanHoldAndMatchesItsPin]' started.
Test Case '-[MouthLifeCoreTests.CompletionBotTests testAutoScrubWinsEveryStageWithinAQuarterMoreStepsThanHoldAndMatchesItsPin]' passed (46.099 seconds).
Test Case '-[MouthLifeCoreTests.CompletionBotTests testEveryModeIsPinnedInBothEditions]' started.
Test Case '-[MouthLifeCoreTests.CompletionBotTests testEveryModeIsPinnedInBothEditions]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CompletionBotTests testEveryStageIsPinnedInBothEditions]' started.
Test Case '-[MouthLifeCoreTests.CompletionBotTests testEveryStageIsPinnedInBothEditions]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.CompletionBotTests testHoldModeWinsEveryStageAndMatchesItsPin]' started.
Test Case '-[MouthLifeCoreTests.CompletionBotTests testHoldModeWinsEveryStageAndMatchesItsPin]' passed (36.977 seconds).
Test Case '-[MouthLifeCoreTests.CompletionBotTests testToggleModeWinsEveryStageAndMatchesItsPin]' started.
Test Case '-[MouthLifeCoreTests.CompletionBotTests testToggleModeWinsEveryStageAndMatchesItsPin]' passed (38.179 seconds).
Test Suite 'CompletionBotTests' passed at 2026-12-28 13:26:25.448.
	 Executed 7 tests, with 0 failures (0 unexpected) in 163.491 (163.491) seconds
Test Suite 'ControlBindingsTests' started at 2026-12-28 13:26:25.448.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testEveryRowRoundTripsBetweenCodeHIDAndKeyCode]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testEveryRowRoundTripsBetweenCodeHIDAndKeyCode]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testGameControllerKeyCodesAreHIDUsages]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testGameControllerKeyCodesAreHIDUsages]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testKeyCodesAreCarbonsVirtualKeys]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testKeyCodesAreCarbonsVirtualKeys]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testLegacyMacDefaults]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testLegacyMacDefaults]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testMacKeyboardReadsThePhysicalKey]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testMacKeyboardReadsThePhysicalKey]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testMacKeysAreReadByPhysicalCode]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testMacKeysAreReadByPhysicalCode]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testShiftNoLongerBlocksMacKeys]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testShiftNoLongerBlocksMacKeys]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testTableMatchesTheSharedFixture]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testTableMatchesTheSharedFixture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testUnknownKeysHaveNoUsage]' started.
Test Case '-[MouthLifeCoreTests.ControlBindingsTests testUnknownKeysHaveNoUsage]' passed (0.000 seconds).
Test Suite 'ControlBindingsTests' passed at 2026-12-28 13:26:25.457.
	 Executed 9 tests, with 0 failures (0 unexpected) in 0.009 (0.009) seconds
Test Suite 'ControlHoldOptionsTests' started at 2026-12-28 13:26:25.457.
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testA42BothEditionsPlayTheV2Defaults]' started.
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testA42BothEditionsPlayTheV2Defaults]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testDefaultsVersionMatchesTheWeb]' started.
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testDefaultsVersionMatchesTheWeb]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testFireWhenFullHoldBack]' started.
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testFireWhenFullHoldBack]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testTheResolverStoresFirstThenResetsScrubWithTheNewMode]' started.
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testTheResolverStoresFirstThenResetsScrubWithTheNewMode]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testToggleAutoScrubReadModifyWrite]' started.
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testToggleAutoScrubReadModifyWrite]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testTogglingTwiceComesBackToTheSameMode]' started.
Test Case '-[MouthLifeCoreTests.ControlHoldOptionsTests testTogglingTwiceComesBackToTheSameMode]' passed (0.000 seconds).
Test Suite 'ControlHoldOptionsTests' passed at 2026-12-28 13:26:25.459.
	 Executed 6 tests, with 0 failures (0 unexpected) in 0.002 (0.003) seconds
Test Suite 'ControlMergeTests' started at 2026-12-28 13:26:25.459.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testAutoOnPauseResumeStillScrubs]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testAutoOnPauseResumeStillScrubs]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testAutoOnSurvivesAStageMountAndAFocusOrControllerRelease]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testAutoOnSurvivesAStageMountAndAFocusOrControllerRelease]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testControllerStickCountsAfterItsDeadZone]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testControllerStickCountsAfterItsDeadZone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testHudStickAndPointerKeepScrubbingAsBefore]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testHudStickAndPointerKeepScrubbingAsBefore]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testKeyboardMovementScrubsOnlyWithAutoOn]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testKeyboardMovementScrubsOnlyWithAutoOn]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testSceneControllerKeepsTheSettingThroughResetStageInput]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testSceneControllerKeepsTheSettingThroughResetStageInput]' passed (0.006 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testSharedVectors]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testSharedVectors]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testTakeKeepsLevelsAndDropsEdges]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testTakeKeepsLevelsAndDropsEdges]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testUsesTheWebStickThresholdComparedWithGreaterThan]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testUsesTheWebStickThresholdComparedWithGreaterThan]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlMergeTests testWalkingWithAutoScrubCleansAndWithoutItDoesNot]' started.
Test Case '-[MouthLifeCoreTests.ControlMergeTests testWalkingWithAutoScrubCleansAndWithoutItDoesNot]' passed (2.743 seconds).
Test Suite 'ControlMergeTests' passed at 2026-12-28 13:26:28.211.
	 Executed 10 tests, with 0 failures (0 unexpected) in 2.751 (2.751) seconds
Test Suite 'ControlModelTests' started at 2026-12-28 13:26:28.211.
Test Case '-[MouthLifeCoreTests.ControlModelTests testActionsAndScopes]' started.
Test Case '-[MouthLifeCoreTests.ControlModelTests testActionsAndScopes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlModelTests testDefaultTables]' started.
Test Case '-[MouthLifeCoreTests.ControlModelTests testDefaultTables]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlModelTests testEdits]' started.
Test Case '-[MouthLifeCoreTests.ControlModelTests testEdits]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlModelTests testEffectiveTables]' started.
Test Case '-[MouthLifeCoreTests.ControlModelTests testEffectiveTables]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlModelTests testModelParse]' started.
Test Case '-[MouthLifeCoreTests.ControlModelTests testModelParse]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlModelTests testReadModifyWrite]' started.
Test Case '-[MouthLifeCoreTests.ControlModelTests testReadModifyWrite]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlModelTests testValidation]' started.
Test Case '-[MouthLifeCoreTests.ControlModelTests testValidation]' passed (0.002 seconds).
Test Suite 'ControlModelTests' passed at 2026-12-28 13:26:28.215.
	 Executed 7 tests, with 0 failures (0 unexpected) in 0.004 (0.005) seconds
Test Suite 'ControlRuntimeTests' started at 2026-12-28 13:26:28.215.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testGlyphFamilies]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testGlyphFamilies]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testLabels]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testLabels]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testLegends]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testLegends]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testMailbox]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testMailbox]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testMergeCommand]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testMergeCommand]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testPadButtons]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testPadButtons]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testRenderThreadProof]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testRenderThreadProof]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testResolver]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testResolver]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testResolverScrubByClass]' started.
Test Case '-[MouthLifeCoreTests.ControlRuntimeTests testResolverScrubByClass]' passed (0.001 seconds).
Test Suite 'ControlRuntimeTests' passed at 2026-12-28 13:26:28.227.
	 Executed 9 tests, with 0 failures (0 unexpected) in 0.011 (0.012) seconds
Test Suite 'ControlScrubDefaultTests' started at 2026-12-28 13:26:28.227.
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testADeliberateWriterReadsTheModeInForce]' started.
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testADeliberateWriterReadsTheModeInForce]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testScrubModeInForce]' started.
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testScrubModeInForce]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testScrubWrites]' started.
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testScrubWrites]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testStageControlsTogglesTheClassOfTheTokenPressed]' started.
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testStageControlsTogglesTheClassOfTheTokenPressed]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testTheGenericWriterMarksAScrubModeChange]' started.
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testTheGenericWriterMarksAScrubModeChange]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testTheResolverToggleTakesTheVersionAndTheClass]' started.
Test Case '-[MouthLifeCoreTests.ControlScrubDefaultTests testTheResolverToggleTakesTheVersionAndTheClass]' passed (0.001 seconds).
Test Suite 'ControlScrubDefaultTests' passed at 2026-12-28 13:26:28.230.
	 Executed 6 tests, with 0 failures (0 unexpected) in 0.002 (0.002) seconds
Test Suite 'ControlSessionTests' started at 2026-12-28 13:26:28.230.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA7AHoldAcrossALetGoStops]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA7AHoldAcrossALetGoStops]' passed (0.094 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA7FlossHeldOneSecondFiresAsOftenAsTheCooldownAllows]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA7FlossHeldOneSecondFiresAsOftenAsTheCooldownAllows]' passed (0.112 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA7TapModeGivesOne]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA7TapModeGivesOne]' passed (0.086 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA7ZipRuleOneZipPerHold]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA7ZipRuleOneZipPerHold]' passed (0.231 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8FiresOnTheFirstFullStepAndNeverTwiceForTheSameFill]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8FiresOnTheFirstFullStepAndNeverTwiceForTheSameFill]' passed (0.209 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8HeldBackAStoredAutoFireActsAsPress]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8HeldBackAStoredAutoFireActsAsPress]' passed (0.087 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8OverdriveStartsFullAndWaitsForThePlayer]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8OverdriveStartsFullAndWaitsForThePlayer]' passed (0.172 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8PressModeIsUnchanged]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8PressModeIsUnchanged]' passed (0.087 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8SealReachabilityInEveryCity]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testA8SealReachabilityInEveryCity]' passed (16.218 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testAModeChangeLetsGoOfTheLatchAndAHeldFloss]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testAModeChangeLetsGoOfTheLatchAndAHeldFloss]' passed (0.069 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testTheMacMergesControlsOnlyInTheStageStep]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testTheMacMergesControlsOnlyInTheStageStep]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.ControlSessionTests testTwoMinuteBrushCodeNeverReadsTheControlsLanes]' started.
Test Case '-[MouthLifeCoreTests.ControlSessionTests testTwoMinuteBrushCodeNeverReadsTheControlsLanes]' passed (0.012 seconds).
Test Suite 'ControlSessionTests' passed at 2026-12-28 13:26:45.612.
	 Executed 12 tests, with 0 failures (0 unexpected) in 17.381 (17.382) seconds
Test Suite 'ControlSettingsIsolationTests' started at 2026-12-28 13:26:45.612.
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testAChosenHoldStaysOutOfTheCodeAndTheSave]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testAChosenHoldStaysOutOfTheCodeAndTheSave]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testEraseSaveKeepsTheControlsSettings]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testEraseSaveKeepsTheControlsSettings]' passed (0.006 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testNeitherTheCodeNorTheStoredSaveMentionsTheControls]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testNeitherTheCodeNorTheStoredSaveMentionsTheControls]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testTheSaveCodeNeverReadsTheKey]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testTheSaveCodeNeverReadsTheKey]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testTheSyncCodeDecodesToTheSameSaveWithAndWithoutTheControlsKey]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsIsolationTests testTheSyncCodeDecodesToTheSameSaveWithAndWithoutTheControlsKey]' passed (0.003 seconds).
Test Suite 'ControlSettingsIsolationTests' passed at 2026-12-28 13:26:45.629.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.017 (0.017) seconds
Test Suite 'ControlSettingsTests' started at 2026-12-28 13:26:45.629.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testA4RmwEndToEndWithLeftShift]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testA4RmwEndToEndWithLeftShift]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testAChangeIsWrittenByReadModifyWrite]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testAChangeIsWrittenByReadModifyWrite]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testAddingLeftShiftIsWrittenByReadModifyWrite]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testAddingLeftShiftIsWrittenByReadModifyWrite]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testCorruptValueIsLeftAloneUntilAChange]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testCorruptValueIsLeftAloneUntilAChange]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testLeftShiftParseVectors]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testLeftShiftParseVectors]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testLeftShiftReadModifyWriteVectors]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testLeftShiftReadModifyWriteVectors]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testLivesUnderTheFrozenKey]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testLivesUnderTheFrozenKey]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testMissingKeyReadsAsAutoAndWritesNothing]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testMissingKeyReadsAsAutoAndWritesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testNeverWritesLayoutNoticeSeenAndWritesInAStableOrder]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testNeverWritesLayoutNoticeSeenAndWritesInAStableOrder]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testParseVectors]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testParseVectors]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testReadModifyWriteVectors]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testReadModifyWriteVectors]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testTheTwoSettingsChangeIndependently]' started.
Test Case '-[MouthLifeCoreTests.ControlSettingsTests testTheTwoSettingsChangeIndependently]' passed (0.000 seconds).
Test Suite 'ControlSettingsTests' passed at 2026-12-28 13:26:45.634.
	 Executed 12 tests, with 0 failures (0 unexpected) in 0.005 (0.005) seconds
Test Suite 'ControlsFollowUps212Tests' started at 2026-12-28 13:26:45.634.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testASpaceConflictOnAMacWarnsFirstThenOffersReplace]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testASpaceConflictOnAMacWarnsFirstThenOffersReplace]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testByDefaultTheKeycapReadsTheStoredSwapSticks]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testByDefaultTheKeycapReadsTheStoredSwapSticks]' passed (0.146 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testEnterShowsItsWarningEverywhereAndCancelChangesNothing]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testEnterShowsItsWarningEverywhereAndCancelChangesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testEveryLanePStringIsInTheCatalogAndNoLongerPending]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testEveryLanePStringIsInTheCatalogAndNoLongerPending]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testOnAMacSpaceShowsItsWarningAndUsePlacesIt]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testOnAMacSpaceShowsItsWarningAndUsePlacesIt]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testOnIPadAndIPhoneSpaceIsPlacedWithNoWarning]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testOnIPadAndIPhoneSpaceIsPlacedWithNoWarning]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testSwitchClearsOwnFlossSurgeAndScanKeysAndKeepsTheRest]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testSwitchClearsOwnFlossSurgeAndScanKeysAndKeepsTheRest]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheControllerGuideDrawsRStickWhenTheRightStickMoves]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheControllerGuideDrawsRStickWhenTheRightStickMoves]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheGuideGivesTheSwappedRowsWithSwapSticksOn]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheGuideGivesTheSwappedRowsWithSwapSticksOn]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheKeycapIgnoresTheStoreWhenTheCallerSaysSwapSticksIsOff]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheKeycapIgnoresTheStoreWhenTheCallerSaysSwapSticksIsOff]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheOptionNamesAreTheLabelsJoinedInCode]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheOptionNamesAreTheLabelsJoinedInCode]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testThePresetCopy]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testThePresetCopy]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testThePresetRowIsInTheFocusOrderAfterTheOptionsAndBeforeTheResets]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testThePresetRowIsInTheFocusOrderAfterTheOptionsAndBeforeTheResets]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testThePresetRowShowsOnlyUnderTheNewDefaults]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testThePresetRowShowsOnlyUnderTheNewDefaults]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheScreenDrawsThePresetRowAndTheWarningWords]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheScreenDrawsThePresetRowAndTheWarningWords]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheSwappedStickRowsHaveTheirEnglish]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheSwappedStickRowsHaveTheirEnglish]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheWarningWords]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testTheWarningWords]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testWhichWarningsShow]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testWhichWarningsShow]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testWithNoOwnKeysThePresetSwitchesAtOnceAndSaysSo]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testWithNoOwnKeysThePresetSwitchesAtOnceAndSaysSo]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testWithOwnKeysThePresetAsksFirstAndCancelChangesNothing]' started.
Test Case '-[MouthLifeCoreTests.ControlsFollowUps212Tests testWithOwnKeysThePresetAsksFirstAndCancelChangesNothing]' passed (0.000 seconds).
Test Suite 'ControlsFollowUps212Tests' passed at 2026-12-28 13:26:45.793.
	 Executed 20 tests, with 0 failures (0 unexpected) in 0.158 (0.159) seconds
Test Suite 'ControlsGuideTests' started at 2026-12-28 13:26:45.793.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testAPhantomControllerGivesTouchOnIPadUntilItIsTheLastGameplayInput]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testAPhantomControllerGivesTouchOnIPadUntilItIsTheLastGameplayInput]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testHowButtonsWork]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testHowButtonsWork]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testInputsAndWhereItOpens]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testInputsAndWhereItOpens]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testNativeEnvironmentIsTheControlsScreens]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testNativeEnvironmentIsTheControlsScreens]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testOptionsAndSteer]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testOptionsAndSteer]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testRows]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testRows]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testTheGuideSchemeOfEachInput]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testTheGuideSchemeOfEachInput]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testThePadNameComesFromTheFirstControllerWithAnExtendedGamepad]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testThePadNameComesFromTheFirstControllerWithAnExtendedGamepad]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testTodaysMacInputEqualsTheLegacyDefaults]' started.
Test Case '-[MouthLifeCoreTests.ControlsGuideTests testTodaysMacInputEqualsTheLegacyDefaults]' passed (0.016 seconds).
Test Suite 'ControlsGuideTests' passed at 2026-12-28 13:26:45.811.
	 Executed 9 tests, with 0 failures (0 unexpected) in 0.017 (0.017) seconds
Test Suite 'ControlsHowButtonsTests' started at 2026-12-28 13:26:45.811.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testEachChoiceRowIsACursorStopInOrder]' started.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testEachChoiceRowIsACursorStopInOrder]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testEachSectionsScrubRowUsesItsOwnMode]' started.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testEachSectionsScrubRowUsesItsOwnMode]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testFlossAndSurgeStoreTheirModesAndKeepTheRest]' started.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testFlossAndSurgeStoreTheirModesAndKeepTheRest]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testScrubStoresAllThreeModes]' started.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testScrubStoresAllThreeModes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testTheBlockShowsWhatIsInForce]' started.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testTheBlockShowsWhatIsInForce]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testTheChoiceWordsAndHelpLines]' started.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testTheChoiceWordsAndHelpLines]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testTheScreenDrawsAndStoresEveryChoice]' started.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testTheScreenDrawsAndStoresEveryChoice]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testTheWordsAreTranslatedAndNoLongerPending]' started.
Test Case '-[MouthLifeCoreTests.ControlsHowButtonsTests testTheWordsAreTranslatedAndNoLongerPending]' passed (0.001 seconds).
Test Suite 'ControlsHowButtonsTests' passed at 2026-12-28 13:26:45.816.
	 Executed 8 tests, with 0 failures (0 unexpected) in 0.005 (0.005) seconds
Test Suite 'ControlsLinksNativeTests' started at 2026-12-28 13:26:45.816.
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testEachSectionOpensTheTutorialOnItsScheme]' started.
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testEachSectionOpensTheTutorialOnItsScheme]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testEveryLanguageTranslatesTheLinks]' started.
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testEveryLanguageTranslatesTheLinks]' passed (0.008 seconds).
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testTheHubControlsSheetOpensAtFullHeight]' started.
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testTheHubControlsSheetOpensAtFullHeight]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testTheHubHasAControlsShortcutBesideHowToPlay]' started.
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testTheHubHasAControlsShortcutBesideHowToPlay]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testTheScreenOpensTheTutorialOnItsSectionAndComesBack]' started.
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testTheScreenOpensTheTutorialOnItsSectionAndComesBack]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testTheTutorialLinksToTheControlsScreen]' started.
Test Case '-[MouthLifeCoreTests.ControlsLinksNativeTests testTheTutorialLinksToTheControlsScreen]' passed (0.002 seconds).
Test Suite 'ControlsLinksNativeTests' passed at 2026-12-28 13:26:45.831.
	 Executed 6 tests, with 0 failures (0 unexpected) in 0.015 (0.015) seconds
Test Suite 'ControlsPadCursorTests' started at 2026-12-28 13:26:45.831.
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testEveryIdIsRegisteredByTheScreen]' started.
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testEveryIdIsRegisteredByTheScreen]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testMenuOrBClosesOnlyTheScreen]' started.
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testMenuOrBClosesOnlyTheScreen]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testNothingTheControllerMustReachIsASystemDialog]' started.
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testNothingTheControllerMustReachIsASystemDialog]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testTheCursorDrawsItsOwnOutlineScrollsAndMovesVoiceOver]' started.
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testTheCursorDrawsItsOwnOutlineScrollsAndMovesVoiceOver]' passed (0.012 seconds).
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testTheFocusOrderFollowsTheDesign]' started.
Test Case '-[MouthLifeCoreTests.ControlsPadCursorTests testTheFocusOrderFollowsTheDesign]' passed (0.000 seconds).
Test Suite 'ControlsPadCursorTests' passed at 2026-12-28 13:26:45.854.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.022 (0.022) seconds
Test Suite 'ControlsPauseCardTests' started at 2026-12-28 13:26:45.854.
Test Case '-[MouthLifeCoreTests.ControlsPauseCardTests testEveryLanguageTranslatesTheLine]' started.
Test Case '-[MouthLifeCoreTests.ControlsPauseCardTests testEveryLanguageTranslatesTheLine]' passed (0.008 seconds).
Test Case '-[MouthLifeCoreTests.ControlsPauseCardTests testTheCoordinatorWiresTheToggleToTheSetting]' started.
Test Case '-[MouthLifeCoreTests.ControlsPauseCardTests testTheCoordinatorWiresTheToggleToTheSetting]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsPauseCardTests testThePauseCardCarriesTheLineOnTheMacOnly]' started.
Test Case '-[MouthLifeCoreTests.ControlsPauseCardTests testThePauseCardCarriesTheLineOnTheMacOnly]' passed (0.004 seconds).
Test Suite 'ControlsPauseCardTests' passed at 2026-12-28 13:26:45.867.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.013 (0.013) seconds
Test Suite 'ControlsRemapTests' started at 2026-12-28 13:26:45.867.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAControllerCanChangeAKeyThroughEveryDialog]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAControllerCanChangeAKeyThroughEveryDialog]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAddPThenRemoveEscLeavesP]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAddPThenRemoveEscLeavesP]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAFullRowOffersNoAdd]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAFullRowOffersNoAdd]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAnActionWithNoDefaultCanBeSetAndEmptied]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAnActionWithNoDefaultCanBeSetAndEmptied]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAnOpenDialogOffersOnlyItsOwnIds]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testAnOpenDialogOffersOnlyItsOwnIds]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testButtonNamesChoicesAndBrands]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testButtonNamesChoicesAndBrands]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testCancelGoesOneStepBack]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testCancelGoesOneStepBack]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testCaptureListensOnlyInsideTheApp]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testCaptureListensOnlyInsideTheApp]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testConfirmResetWithoutTheQuestionDoesNothing]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testConfirmResetWithoutTheQuestionDoesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testEachRowIsOneAccessibleElementWithItsChipsAsActions]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testEachRowIsOneAccessibleElementWithItsChipsAsActions]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testEveryEditVectorRoundTripsThroughTheStoredValue]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testEveryEditVectorRoundTripsThroughTheStoredValue]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testEveryRemapStringIsInTheCatalogAndNoLongerPending]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testEveryRemapStringIsInTheCatalogAndNoLongerPending]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testEveryValidateVectorLandsWhereTheSharedCheckSays]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testEveryValidateVectorLandsWhereTheSharedCheckSays]' passed (0.024 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testMoveOpensAsFourDirectionRows]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testMoveOpensAsFourDirectionRows]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testReplaceIsWithheldWhereItWouldEmptyAnActionWithADefault]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testReplaceIsWithheldWhereItWouldEmptyAnActionWithADefault]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testResetAllResetsEveryControlOptionAndKeepsTheRest]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testResetAllResetsEveryControlOptionAndKeepsTheRest]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testResetThisRowResetsOneAction]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testResetThisRowResetsOneAction]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testResettingOneInputKeepsTheOther]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testResettingOneInputKeepsTheOther]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testSwapIsOfferedOnlyWhenChangingASlot]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testSwapIsOfferedOnlyWhenChangingASlot]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheDefaultsComeFromTheDefaultsVersion]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheDefaultsComeFromTheDefaultsVersion]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheFocusOrderWithRemapRows]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheFocusOrderWithRemapRows]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheLastKeyOfAnActionWithADefaultCannotBeRemoved]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheLastKeyOfAnActionWithADefaultCannotBeRemoved]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheListOffersOnlyWhatTheCheckAccepts]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheListOffersOnlyWhatTheCheckAccepts]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheModelAndResetFollowTheScreensVersion]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheModelAndResetFollowTheScreensVersion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheRemapCopy]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheRemapCopy]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheScreenRegistersEveryRowAndDialogControl]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheScreenRegistersEveryRowAndDialogControl]' passed (0.010 seconds).
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheShiftWarningNamesItsKeyAndCancelChangesNothing]' started.
Test Case '-[MouthLifeCoreTests.ControlsRemapTests testTheShiftWarningNamesItsKeyAndCancelChangesNothing]' passed (0.000 seconds).
Test Suite 'ControlsRemapTests' passed at 2026-12-28 13:26:45.923.
	 Executed 27 tests, with 0 failures (0 unexpected) in 0.054 (0.056) seconds
Test Suite 'ControlsScreenNativeTests' started at 2026-12-28 13:26:45.923.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testAListOfNamesReadsAsOneSentence]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testAListOfNamesReadsAsOneSentence]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testChipsCarryTheirSpokenNames]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testChipsCarryTheirSpokenNames]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testEveryLanguageTranslatesTheNativeStrings]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testEveryLanguageTranslatesTheNativeStrings]' passed (0.008 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testEveryRowHasAName]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testEveryRowHasAName]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testIPhoneTouchRowsNameTheHudsControlsAndTheWayWithoutAGesture]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testIPhoneTouchRowsNameTheHudsControlsAndTheWayWithoutAGesture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testSettingsPushesTheScreenAndKeepsTheAutoScrubToggle]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testSettingsPushesTheScreenAndKeepsTheAutoScrubToggle]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testStatusLinesAndTheFooter]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testStatusLinesAndTheFooter]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheDuoRowShowsOnlyAfterAFoldWasSeen]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheDuoRowShowsOnlyAfterAFoldWasSeen]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheMacKeyboardRowsComeFromTheLiveTable]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheMacKeyboardRowsComeFromTheLiveTable]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheMoveRowReadsWASDOrTheArrowKeys]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheMoveRowReadsWASDOrTheArrowKeys]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheNewXcodeFileIsInTheAppTarget]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheNewXcodeFileIsInTheAppTarget]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testThePauseCardOpensTheScreenAsASheetOnEveryOS]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testThePauseCardOpensTheScreenAsASheetOnEveryOS]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testThePictureCalloutsAreNumberedInTheDesignsOrder]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testThePictureCalloutsAreNumberedInTheDesignsOrder]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheScreenIsBuiltFromTheGuideModelAndStandardControls]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheScreenIsBuiltFromTheGuideModelAndStandardControls]' passed (0.006 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheTouchGuideMatchesTheHud]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheTouchGuideMatchesTheHud]' passed (0.007 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheTouchPictureIsDecorative]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheTouchPictureIsDecorative]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheTutorialPartsAreOpenedUpForTheScreen]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheTutorialPartsAreOpenedUpForTheScreen]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheWebKeepsItsOwnTouchWords]' started.
Test Case '-[MouthLifeCoreTests.ControlsScreenNativeTests testTheWebKeepsItsOwnTouchWords]' passed (0.000 seconds).
Test Suite 'ControlsScreenNativeTests' passed at 2026-12-28 13:26:45.952.
	 Executed 18 tests, with 0 failures (0 unexpected) in 0.029 (0.029) seconds
Test Suite 'DeferredHealthOfferTests' started at 2026-12-28 13:26:45.952.
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testCandidateKeepsLatestAndExpiresAtOneHourIndependentlyOfOfferFlag]' started.
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testCandidateKeepsLatestAndExpiresAtOneHourIndependentlyOfOfferFlag]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testDeferredOfferPersistsAcrossUnansweredPresentationAndRelaunch]' started.
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testDeferredOfferPersistsAcrossUnansweredPresentationAndRelaunch]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testEraseRetryRemovesKeysWrittenAgainSinceTheUnfinishedErase]' started.
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testEraseRetryRemovesKeysWrittenAgainSinceTheUnfinishedErase]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testEraseRunnerPersistsIntentReusesCutoffAndRetriesOnlyUnfinishedSteps]' started.
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testEraseRunnerPersistsIntentReusesCutoffAndRetriesOnlyUnfinishedSteps]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testEraseRunnerRefusesProgressWhenCutoffWriteFails]' started.
Test Case '-[MouthLifeCoreTests.DeferredHealthOfferTests testEraseRunnerRefusesProgressWhenCutoffWriteFails]' passed (0.000 seconds).
Test Suite 'DeferredHealthOfferTests' passed at 2026-12-28 13:26:45.953.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.001 (0.001) seconds
Test Suite 'DentalChartQuizL10nTests' started at 2026-12-28 13:26:45.953.
Test Case '-[MouthLifeCoreTests.DentalChartQuizL10nTests testQuizPromptNamesTheToothInSpanish]' started.
Test Case '-[MouthLifeCoreTests.DentalChartQuizL10nTests testQuizPromptNamesTheToothInSpanish]' passed (0.008 seconds).
Test Case '-[MouthLifeCoreTests.DentalChartQuizL10nTests testQuizPromptStaysEnglishByDefault]' started.
Test Case '-[MouthLifeCoreTests.DentalChartQuizL10nTests testQuizPromptStaysEnglishByDefault]' passed (0.000 seconds).
Test Suite 'DentalChartQuizL10nTests' passed at 2026-12-28 13:26:45.962.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.008 (0.008) seconds
Test Suite 'DentalChartSideTests' started at 2026-12-28 13:26:45.962.
Test Case '-[MouthLifeCoreTests.DentalChartSideTests testCrownNamesFollowTheMirror]' started.
Test Case '-[MouthLifeCoreTests.DentalChartSideTests testCrownNamesFollowTheMirror]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DentalChartSideTests testEveryCrownHasOneUpperAndOneLowerTooth]' started.
Test Case '-[MouthLifeCoreTests.DentalChartSideTests testEveryCrownHasOneUpperAndOneLowerTooth]' passed (0.000 seconds).
Test Suite 'DentalChartSideTests' passed at 2026-12-28 13:26:45.962.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'DiveSpendTests' started at 2026-12-28 13:26:45.962.
Test Case '-[MouthLifeCoreTests.DiveSpendTests testDiveRunTrackerHandlesBeaconsDuplicatesDelayedDeliveryRetryAndErase]' started.
Test Case '-[MouthLifeCoreTests.DiveSpendTests testDiveRunTrackerHandlesBeaconsDuplicatesDelayedDeliveryRetryAndErase]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DiveSpendTests testNativeUnspentBeaconDebitsEvenWithZeroSurgeDelta]' started.
Test Case '-[MouthLifeCoreTests.DiveSpendTests testNativeUnspentBeaconDebitsEvenWithZeroSurgeDelta]' passed (0.134 seconds).
Test Case '-[MouthLifeCoreTests.DiveSpendTests testWatchOverdriveArrivesDuringDive]' started.
Test Case '-[MouthLifeCoreTests.DiveSpendTests testWatchOverdriveArrivesDuringDive]' passed (0.133 seconds).
Test Suite 'DiveSpendTests' passed at 2026-12-28 13:26:46.230.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.268 (0.268) seconds
Test Suite 'DuoHingeMouthTests' started at 2026-12-28 13:26:46.230.
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testAJawGoingAwayKeepsItsGapWhileItFades]' started.
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testAJawGoingAwayKeepsItsGapWhileItFades]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testAJawThatIsNotShowingFadesInAtTheHingesGap]' started.
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testAJawThatIsNotShowingFadesInAtTheHingesGap]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testEasingMovesTowardTheTargetWithoutOvershoot]' started.
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testEasingMovesTowardTheTargetWithoutOvershoot]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testOnlyAPartlyOpenHingeShowsTheUpperJaw]' started.
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testOnlyAPartlyOpenHingeShowsTheUpperJaw]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testTheGapFollowsTheHinge]' started.
Test Case '-[MouthLifeCoreTests.DuoHingeMouthTests testTheGapFollowsTheHinge]' passed (0.000 seconds).
Test Suite 'DuoHingeMouthTests' passed at 2026-12-28 13:26:46.231.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.000 (0.001) seconds
Test Suite 'DuoSplitTests' started at 2026-12-28 13:26:46.231.
Test Case '-[MouthLifeCoreTests.DuoSplitTests testABookFoldSplitsSideBySideWithAClearGutter]' started.
Test Case '-[MouthLifeCoreTests.DuoSplitTests testABookFoldSplitsSideBySideWithAClearGutter]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DuoSplitTests testAStageInABookPlaysOnTheRightPageOrTheLeftForALeftHandedPlayer]' started.
Test Case '-[MouthLifeCoreTests.DuoSplitTests testAStageInABookPlaysOnTheRightPageOrTheLeftForALeftHandedPlayer]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DuoSplitTests testAStageInTabletopPlaysOnTheFlatPage]' started.
Test Case '-[MouthLifeCoreTests.DuoSplitTests testAStageInTabletopPlaysOnTheFlatPage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DuoSplitTests testATabletopFoldStacksTheUprightPageFirst]' started.
Test Case '-[MouthLifeCoreTests.DuoSplitTests testATabletopFoldStacksTheUprightPageFirst]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.DuoSplitTests testNoSplitWithoutAUsableFold]' started.
Test Case '-[MouthLifeCoreTests.DuoSplitTests testNoSplitWithoutAUsableFold]' passed (0.000 seconds).
Test Suite 'DuoSplitTests' passed at 2026-12-28 13:26:46.231.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.000 (0.001) seconds
Test Suite 'EnamelCrystalShapeTests' started at 2026-12-28 13:26:46.231.
Test Case '-[MouthLifeCoreTests.EnamelCrystalShapeTests testTheAtomsStayInsideAnUprightPhone]' started.
Test Case '-[MouthLifeCoreTests.EnamelCrystalShapeTests testTheAtomsStayInsideAnUprightPhone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.EnamelCrystalShapeTests testTheCrystalFitsTheOpeningsCameraBox]' started.
Test Case '-[MouthLifeCoreTests.EnamelCrystalShapeTests testTheCrystalFitsTheOpeningsCameraBox]' passed (0.007 seconds).
Test Case '-[MouthLifeCoreTests.EnamelCrystalShapeTests testTheGemsHighlightStaysDim]' started.
Test Case '-[MouthLifeCoreTests.EnamelCrystalShapeTests testTheGemsHighlightStaysDim]' passed (0.012 seconds).
Test Suite 'EnamelCrystalShapeTests' passed at 2026-12-28 13:26:46.251.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.019 (0.019) seconds
Test Suite 'FinaleFramingTests' started at 2026-12-28 13:26:46.251.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testARocketStillClimbsFromItsStartToItsBurst]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testARocketStillClimbsFromItsStartToItsBurst]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testAShellThatBloomsIntoTheEmblemIsDrawnInTowardsTheMiddle]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testAShellThatBloomsIntoTheEmblemIsDrawnInTowardsTheMiddle]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testOnlyTorontoAndOrbitAuroraHaveAnAurora]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testOnlyTorontoAndOrbitAuroraHaveAnAurora]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testSidewaysPhoneLiftsThePrizeAndTightensTheRingOnly]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testSidewaysPhoneLiftsThePrizeAndTightensTheRingOnly]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheFireworksBurnBehindThePartOfTheCityInThePicture]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheFireworksBurnBehindThePartOfTheCityInThePicture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheHeroShotFliesWithNoJumpAndHandsOverForTheSign]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheHeroShotFliesWithNoJumpAndHandsOverForTheSign]' passed (0.013 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheHeroShotStandsCloseAndFacesEveryBuilding]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheHeroShotStandsCloseAndFacesEveryBuilding]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheShowBeforeTheEmblemKeepsTheSharedFraming]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheShowBeforeTheEmblemKeepsTheSharedFraming]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheSignIsOneLargeEmblemThatFoldsIntoTheCoin]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testTheSignIsOneLargeEmblemThatFoldsIntoTheCoin]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testUnderReduceMotionTheFramingCutsWithTheShow]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testUnderReduceMotionTheFramingCutsWithTheShow]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testUnderReduceMotionTheHeroShotStandsStillAndCuts]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testUnderReduceMotionTheHeroShotStandsStillAndCuts]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testUprightTheClimbAndTheRingFillTheScreen]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testUprightTheClimbAndTheRingFillTheScreen]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testVaultDiamondFollowsThePortraitFrameAndHoldsBetweenCuts]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testVaultDiamondFollowsThePortraitFrameAndHoldsBetweenCuts]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testWithMotionTheFramingEasesWithNoJump]' started.
Test Case '-[MouthLifeCoreTests.FinaleFramingTests testWithMotionTheFramingEasesWithNoJump]' passed (0.002 seconds).
Test Suite 'FinaleFramingTests' passed at 2026-12-28 13:26:46.269.
	 Executed 14 tests, with 0 failures (0 unexpected) in 0.018 (0.018) seconds
Test Suite 'FinaleLevelTests' started at 2026-12-28 13:26:46.269.
Test Case '-[MouthLifeCoreTests.FinaleLevelTests testLowLevelHalvesTheFinaleSmoothingAndPhonesStayAt2X]' started.
Test Case '-[MouthLifeCoreTests.FinaleLevelTests testLowLevelHalvesTheFinaleSmoothingAndPhonesStayAt2X]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleLevelTests testOnlyTheLowLevelDoesWithoutBloomAndNoneGetsMore]' started.
Test Case '-[MouthLifeCoreTests.FinaleLevelTests testOnlyTheLowLevelDoesWithoutBloomAndNoneGetsMore]' passed (0.000 seconds).
Test Suite 'FinaleLevelTests' passed at 2026-12-28 13:26:46.269.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'FinalePathAndLightsTests' started at 2026-12-28 13:26:46.269.
Test Case '-[MouthLifeCoreTests.FinalePathAndLightsTests testAsManyLightsHangFreeAsOnTheWeb]' started.
Test Case '-[MouthLifeCoreTests.FinalePathAndLightsTests testAsManyLightsHangFreeAsOnTheWeb]' passed (0.062 seconds).
Test Case '-[MouthLifeCoreTests.FinalePathAndLightsTests testTheClimbsTubeShowsItsOutside]' started.
Test Case '-[MouthLifeCoreTests.FinalePathAndLightsTests testTheClimbsTubeShowsItsOutside]' passed (0.040 seconds).
Test Case '-[MouthLifeCoreTests.FinalePathAndLightsTests testThePathLiesOnTheRockAsOnTheWeb]' started.
Test Case '-[MouthLifeCoreTests.FinalePathAndLightsTests testThePathLiesOnTheRockAsOnTheWeb]' passed (0.013 seconds).
Test Suite 'FinalePathAndLightsTests' passed at 2026-12-28 13:26:46.384.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.115 (0.115) seconds
Test Suite 'FinaleShowTimeTests' started at 2026-12-28 13:26:46.384.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testAnOpeningFlightComesBeforeTimeZeroAndTheSongWaitsForIt]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testAnOpeningFlightComesBeforeTimeZeroAndTheSongWaitsForIt]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testASongThatWouldNotStartIsTriedAgainOnceASecond]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testASongThatWouldNotStartIsTriedAgainOnceASecond]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testBonusRecordingsFollowTheRouteAndResumeInStep]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testBonusRecordingsFollowTheRouteAndResumeInStep]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testBonusRecordingsLeaveOtherModesAndCampaignAlone]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testBonusRecordingsLeaveOtherModesAndCampaignAlone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testMacPointsAreTurnedBackForSceneKit]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testMacPointsAreTurnedBackForSceneKit]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testRepeatedPausesAddUp]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testRepeatedPausesAddUp]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testSkipJumpsTheClockToTheEnding]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testSkipJumpsTheClockToTheEnding]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testTheSongDueEitherSideOfTheHandOverToTheEnding]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testTheSongDueEitherSideOfTheHandOverToTheEnding]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testTimeIsZeroBeforeTheShowAndHoldsStillWhilePaused]' started.
Test Case '-[MouthLifeCoreTests.FinaleShowTimeTests testTimeIsZeroBeforeTheShowAndHoldsStillWhilePaused]' passed (0.000 seconds).
Test Suite 'FinaleShowTimeTests' passed at 2026-12-28 13:26:46.385.
	 Executed 9 tests, with 0 failures (0 unexpected) in 0.001 (0.001) seconds
Test Suite 'FinaleSkyStripsTests' started at 2026-12-28 13:26:46.385.
Test Case '-[MouthLifeCoreTests.FinaleSkyStripsTests testTheCreditsSkiesAreDecodedBeforeTheShow]' started.
Test Case '-[MouthLifeCoreTests.FinaleSkyStripsTests testTheCreditsSkiesAreDecodedBeforeTheShow]' passed (0.005 seconds).
Test Suite 'FinaleSkyStripsTests' passed at 2026-12-28 13:26:46.390.
	 Executed 1 test, with 0 failures (0 unexpected) in 0.005 (0.005) seconds
Test Suite 'FinaleSkyTests' started at 2026-12-28 13:26:46.390.
Test Case '-[MouthLifeCoreTests.FinaleSkyTests testEveryCityOnTheGroundHasItsEveningAndItJoinsUp]' started.
Test Case '-[MouthLifeCoreTests.FinaleSkyTests testEveryCityOnTheGroundHasItsEveningAndItJoinsUp]' passed (0.006 seconds).
Test Case '-[MouthLifeCoreTests.FinaleSkyTests testEveryShowWithTheCreditsLoadsEveryCitysSky]' started.
Test Case '-[MouthLifeCoreTests.FinaleSkyTests testEveryShowWithTheCreditsLoadsEveryCitysSky]' passed (0.004 seconds).
Test Suite 'FinaleSkyTests' passed at 2026-12-28 13:26:46.400.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.010 (0.010) seconds
Test Suite 'FinaleTourTests' started at 2026-12-28 13:26:46.400.
Test Case '-[MouthLifeCoreTests.FinaleTourTests testItFliesAsTheWebEditionDoes]' started.
Test Case '-[MouthLifeCoreTests.FinaleTourTests testItFliesAsTheWebEditionDoes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleTourTests testItHandsOverToTheShowExactly]' started.
Test Case '-[MouthLifeCoreTests.FinaleTourTests testItHandsOverToTheShowExactly]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleTourTests testItNeverJumps]' started.
Test Case '-[MouthLifeCoreTests.FinaleTourTests testItNeverJumps]' passed (0.012 seconds).
Test Case '-[MouthLifeCoreTests.FinaleTourTests testItsNotesEndBeforeTheShowsOwnMusic]' started.
Test Case '-[MouthLifeCoreTests.FinaleTourTests testItsNotesEndBeforeTheShowsOwnMusic]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FinaleTourTests testReduceMotionCutsBetweenStillViews]' started.
Test Case '-[MouthLifeCoreTests.FinaleTourTests testReduceMotionCutsBetweenStillViews]' passed (0.004 seconds).
Test Suite 'FinaleTourTests' passed at 2026-12-28 13:26:46.416.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.016 (0.016) seconds
Test Suite 'FinaleTunnelLightTests' started at 2026-12-28 13:26:46.416.
Test Case '-[MouthLifeCoreTests.FinaleTunnelLightTests testTheTunnelsTeethGlowAsTheWebsDo]' started.
Test Case '-[MouthLifeCoreTests.FinaleTunnelLightTests testTheTunnelsTeethGlowAsTheWebsDo]' passed (0.005 seconds).
Test Suite 'FinaleTunnelLightTests' passed at 2026-12-28 13:26:46.421.
	 Executed 1 test, with 0 failures (0 unexpected) in 0.005 (0.005) seconds
Test Suite 'FirstCityCoachTests' started at 2026-12-28 13:26:46.421.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testEveryStepHasAShortLineThatFitsAPhone]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testEveryStepHasAShortLineThatFitsAPhone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testIgnoresBadNumbers]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testIgnoresBadNumbers]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testIsForANewPlayerInCityOneOnlyOncePerDevice]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testIsForANewPlayerInCityOneOnlyOncePerDevice]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testMatchesCityOneItsFirstZoneHasHelperSpotsButNoFlossGap]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testMatchesCityOneItsFirstZoneHasHelperSpotsButNoFlossGap]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testStartsByAskingForASweepAndATouchIsNotASweep]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testStartsByAskingForASweepAndATouchIsNotASweep]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testTeachesFlossAtAGapWhereverThePlayerIsInTheList]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testTeachesFlossAtAGapWhereverThePlayerIsInTheList]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testTeachesSurgeOnlyOnceItIsFullAndThenSkipsScan]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testTeachesSurgeOnlyOnceItIsFullAndThenSkipsScan]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testTicksThingsOffInAnyOrderAndNeverUnticksThem]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testTicksThingsOffInAnyOrderAndNeverUnticksThem]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testWalksAFirstZoneInOrder]' started.
Test Case '-[MouthLifeCoreTests.FirstCityCoachTests testWalksAFirstZoneInOrder]' passed (0.000 seconds).
Test Suite 'FirstCityCoachTests' passed at 2026-12-28 13:26:46.422.
	 Executed 9 tests, with 0 failures (0 unexpected) in 0.001 (0.001) seconds
Test Suite 'FiveStarTests' started at 2026-12-28 13:26:46.422.
Test Case '-[MouthLifeCoreTests.FiveStarTests testFiveTipsOneUpEvenlyAroundWithValleysBetween]' started.
Test Case '-[MouthLifeCoreTests.FiveStarTests testFiveTipsOneUpEvenlyAroundWithValleysBetween]' passed (0.000 seconds).
Test Suite 'FiveStarTests' passed at 2026-12-28 13:26:46.422.
	 Executed 1 test, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'FrameMeterTests' started at 2026-12-28 13:26:46.422.
Test Case '-[MouthLifeCoreTests.FrameMeterTests testAMissedRefreshIsLateAndALongGapIsAStall]' started.
Test Case '-[MouthLifeCoreTests.FrameMeterTests testAMissedRefreshIsLateAndALongGapIsAStall]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FrameMeterTests testASteady60IsNotLateOnceTheMeterHasFollowedIt]' started.
Test Case '-[MouthLifeCoreTests.FrameMeterTests testASteady60IsNotLateOnceTheMeterHasFollowedIt]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FrameMeterTests testNothingBeforeTheFirstWindowStarts]' started.
Test Case '-[MouthLifeCoreTests.FrameMeterTests testNothingBeforeTheFirstWindowStarts]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FrameMeterTests testSmooth120HzHasNoLateFrames]' started.
Test Case '-[MouthLifeCoreTests.FrameMeterTests testSmooth120HzHasNoLateFrames]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FrameMeterTests testTheBackgroundStartsANewWindowAndCountsNothing]' started.
Test Case '-[MouthLifeCoreTests.FrameMeterTests testTheBackgroundStartsANewWindowAndCountsNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.FrameMeterTests testTheFramesOwnWorkAndTheMusicWaitAreKept]' started.
Test Case '-[MouthLifeCoreTests.FrameMeterTests testTheFramesOwnWorkAndTheMusicWaitAreKept]' passed (0.000 seconds).
Test Suite 'FrameMeterTests' passed at 2026-12-28 13:26:46.423.
	 Executed 6 tests, with 0 failures (0 unexpected) in 0.001 (0.001) seconds
Test Suite 'GraphicsModelsTests' started at 2026-12-28 13:26:46.423.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testAStagesTeethFillTheWallsAndTheArchIsOnlyForShow]' started.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testAStagesTeethFillTheWallsAndTheArchIsOnlyForShow]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testBaltimoreSideTeethClearBothFoilsAndLanterns]' started.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testBaltimoreSideTeethClearBothFoilsAndLanterns]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testEveryStageCrownCarriesAToothNumber]' started.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testEveryStageCrownCarriesAToothNumber]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testEveryToothFillsItsPlaceWithItsFacesOutward]' started.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testEveryToothFillsItsPlaceWithItsFacesOutward]' passed (0.054 seconds).
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testLoweredCrownsKeepTheirBuriedFeet]' started.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testLoweredCrownsKeepTheirBuriedFeet]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testTheAppShipsTheWebsOwnFiles]' started.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testTheAppShipsTheWebsOwnFiles]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testTheFarRowUsesTheCitysOwnModelsWithinItsBudget]' started.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testTheFarRowUsesTheCitysOwnModelsWithinItsBudget]' passed (0.274 seconds).
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testThePlaqueGridIsReadAsStoredEverywhere]' started.
Test Case '-[MouthLifeCoreTests.GraphicsModelsTests testThePlaqueGridIsReadAsStoredEverywhere]' passed (0.014 seconds).
Test Suite 'GraphicsModelsTests' passed at 2026-12-28 13:26:46.772.
	 Executed 8 tests, with 0 failures (0 unexpected) in 0.348 (0.348) seconds
Test Suite 'GroundUnderTests' started at 2026-12-28 13:26:46.772.
Test Case '-[MouthLifeCoreTests.GroundUnderTests testNeverBelowThePointUnderTheCentreAndEqualToItWithNoRadius]' started.
Test Case '-[MouthLifeCoreTests.GroundUnderTests testNeverBelowThePointUnderTheCentreAndEqualToItWithNoRadius]' passed (0.009 seconds).
Test Case '-[MouthLifeCoreTests.GroundUnderTests testOnTheFlankOfAHillTheFootprintReachesTheUphillGround]' started.
Test Case '-[MouthLifeCoreTests.GroundUnderTests testOnTheFlankOfAHillTheFootprintReachesTheUphillGround]' passed (0.000 seconds).
Test Suite 'GroundUnderTests' passed at 2026-12-28 13:26:46.780.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.009 (0.009) seconds
Test Suite 'GuideTriggersTests' started at 2026-12-28 13:26:46.780.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testAnAppStoreBuildIgnoresTheScreenshotArguments]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testAnAppStoreBuildIgnoresTheScreenshotArguments]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testEveryButtonPictureStatesItsScrubMode]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testEveryButtonPictureStatesItsScrubMode]' passed (0.027 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testEveryHomeEntryAndEveryDiveGoesThroughTheGuide]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testEveryHomeEntryAndEveryDiveGoesThroughTheGuide]' passed (0.010 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheAutoScrubKeyRefIsItsAction]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheAutoScrubKeyRefIsItsAction]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheCardsFollowTheScrubMode]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheCardsFollowTheScrubMode]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheControlsCardFollowsTheScrubMode]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheControlsCardFollowsTheScrubMode]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheEditionIsTheWebsAndEarlierEditionsAreOfferedAgain]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheEditionIsTheWebsAndEarlierEditionsAreOfferedAgain]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheGuideDrawsTheV2Keys]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheGuideDrawsTheV2Keys]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheGuideOpensOnTheControlsScreensInput]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheGuideOpensOnTheControlsScreensInput]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheGuideWorksByKeyboard]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheGuideWorksByKeyboard]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheHomeGuideAndTheControlsScreenReadOneRule]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheHomeGuideAndTheControlsScreenReadOneRule]' passed (0.006 seconds).
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheHomeOfferVectors]' started.
Test Case '-[MouthLifeCoreTests.GuideTriggersTests testTheHomeOfferVectors]' passed (0.000 seconds).
Test Suite 'GuideTriggersTests' passed at 2026-12-28 13:26:46.831.
	 Executed 12 tests, with 0 failures (0 unexpected) in 0.050 (0.050) seconds
Test Suite 'HomeBalloonTests' started at 2026-12-28 13:26:46.831.
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testItGrowsAndShrinksAtTheEnds]' started.
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testItGrowsAndShrinksAtTheEnds]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testItIsNeverDrawnTallerThanItsShareOfThePicture]' started.
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testItIsNeverDrawnTallerThanItsShareOfThePicture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testItPassesOnceAMinuteAndIsAwayInBetween]' started.
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testItPassesOnceAMinuteAndIsAwayInBetween]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testStillItComesInFromTheEdgeBesideTheEarthOrNotAtAll]' started.
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testStillItComesInFromTheEdgeBesideTheEarthOrNotAtAll]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testTheHatByDate]' started.
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testTheHatByDate]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testTheWayAlongItsPathAndStillUnderReduceMotion]' started.
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testTheWayAlongItsPathAndStillUnderReduceMotion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testTwoMeshesWithinTheBudgetOneUnitTall]' started.
Test Case '-[MouthLifeCoreTests.HomeBalloonTests testTwoMeshesWithinTheBudgetOneUnitTall]' passed (0.013 seconds).
Test Suite 'HomeBalloonTests' passed at 2026-12-28 13:26:46.845.
	 Executed 7 tests, with 0 failures (0 unexpected) in 0.013 (0.014) seconds
Test Suite 'HomeBesideDeckTests' started at 2026-12-28 13:26:46.845.
Test Case '-[MouthLifeCoreTests.HomeBesideDeckTests testNothingMovesUprightOrWithoutAPanel]' started.
Test Case '-[MouthLifeCoreTests.HomeBesideDeckTests testNothingMovesUprightOrWithoutAPanel]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeBesideDeckTests testTheArchStaysLevelInTheMiddleOfWhatThePanelLeaves]' started.
Test Case '-[MouthLifeCoreTests.HomeBesideDeckTests testTheArchStaysLevelInTheMiddleOfWhatThePanelLeaves]' passed (0.000 seconds).
Test Suite 'HomeBesideDeckTests' passed at 2026-12-28 13:26:46.845.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'HomeDeckTests' started at 2026-12-28 13:26:46.845.
Test Case '-[MouthLifeCoreTests.HomeDeckTests testAFlossOnlyRunPaysNothingAndKeepsNoNote]' started.
Test Case '-[MouthLifeCoreTests.HomeDeckTests testAFlossOnlyRunPaysNothingAndKeepsNoNote]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeDeckTests testLabelEdges]' started.
Test Case '-[MouthLifeCoreTests.HomeDeckTests testLabelEdges]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeDeckTests testSideBySideFrom480AtTwoToOne]' started.
Test Case '-[MouthLifeCoreTests.HomeDeckTests testSideBySideFrom480AtTwoToOne]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeDeckTests testSizes]' started.
Test Case '-[MouthLifeCoreTests.HomeDeckTests testSizes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeDeckTests testTheBrushLabelSplitsInEveryLanguage]' started.
Test Case '-[MouthLifeCoreTests.HomeDeckTests testTheBrushLabelSplitsInEveryLanguage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HomeDeckTests testWhatFollowsFloss]' started.
Test Case '-[MouthLifeCoreTests.HomeDeckTests testWhatFollowsFloss]' passed (0.000 seconds).
Test Suite 'HomeDeckTests' passed at 2026-12-28 13:26:46.845.
	 Executed 6 tests, with 0 failures (0 unexpected) in 0.000 (0.001) seconds
Test Suite 'HudZoneBarTests' started at 2026-12-28 13:26:46.845.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testASealedZoneIsFullWhateverItsCleanShareReads]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testASealedZoneIsFullWhateverItsCleanShareReads]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testGoalLinesWithoutKeyboardHintsAreWholeSentences]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testGoalLinesWithoutKeyboardHintsAreWholeSentences]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testTheGoalLineFromASnapshotMatchesTheLiveSession]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testTheGoalLineFromASnapshotMatchesTheLiveSession]' passed (0.625 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testThePhoneGoalLineKeepsJustTheGoal]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testThePhoneGoalLineKeepsJustTheGoal]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testTheSnapshotArrowPointsAtTheNearestTarget]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testTheSnapshotArrowPointsAtTheNearestTarget]' passed (0.356 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testTheSnapshotCarriesEveryGoalInput]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testTheSnapshotCarriesEveryGoalInput]' passed (0.213 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testTheSnapshotCountsEveryCleanedCellOnce]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testTheSnapshotCountsEveryCleanedCellOnce]' passed (0.424 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testToastsDropKeyboardHintsOnTouchScreens]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testToastsDropKeyboardHintsOnTouchScreens]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testZoneBarFillsTowardTheSealAndMarksWhereHydraIs]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testZoneBarFillsTowardTheSealAndMarksWhereHydraIs]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testZoneBarNeverLeavesZeroToOne]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testZoneBarNeverLeavesZeroToOne]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testZoneIndexGivesASharedEdgeToTheFirstZoneAndOffTheToothToTheNearest]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testZoneIndexGivesASharedEdgeToTheFirstZoneAndOffTheToothToTheNearest]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testZoneIndexNamesTheZoneAPointIsInside]' started.
Test Case '-[MouthLifeCoreTests.HudZoneBarTests testZoneIndexNamesTheZoneAPointIsInside]' passed (0.000 seconds).
Test Suite 'HudZoneBarTests' passed at 2026-12-28 13:26:48.466.
	 Executed 12 tests, with 0 failures (0 unexpected) in 1.620 (1.621) seconds
Test Suite 'HydraIITests' started at 2026-12-28 13:26:48.466.
Test Case '-[MouthLifeCoreTests.HydraIITests testCrossingHistoryTracksBothEndsEvenAtFullCharge]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testCrossingHistoryTracksBothEndsEvenAtFullCharge]' passed (1.875 seconds).
Test Case '-[MouthLifeCoreTests.HydraIITests testDockGoalTracksLocalArmorFromSnapshots]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testDockGoalTracksLocalArmorFromSnapshots]' passed (0.140 seconds).
Test Case '-[MouthLifeCoreTests.HydraIITests testHeadingPointsThroughEveryGapAndReversesOnArrival]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testHeadingPointsThroughEveryGapAndReversesOnArrival]' passed (0.243 seconds).
Test Case '-[MouthLifeCoreTests.HydraIITests testInlaysOnlyFollowIndividualClearsEvenWithMissingRecords]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testInlaysOnlyFollowIndividualClearsEvenWithMissingRecords]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.HydraIITests testLandingClearsTheControlsAtBothVaultZoomsAndStaysAtThePier]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testLandingClearsTheControlsAtBothVaultZoomsAndStaysAtThePier]' passed (0.721 seconds).
Test Case '-[MouthLifeCoreTests.HydraIITests testOnlyFirstVisitsChargeInEachDive]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testOnlyFirstVisitsChargeInEachDive]' passed (1.813 seconds).
Test Case '-[MouthLifeCoreTests.HydraIITests testReefArmorOutlastsTheBrushAndAccraKeepsItsOwnBadge]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testReefArmorOutlastsTheBrushAndAccraKeepsItsOwnBadge]' passed (0.160 seconds).
Test Case '-[MouthLifeCoreTests.HydraIITests testReefWashClockFreezesOnPauseAndResetsOnReplay]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testReefWashClockFreezesOnPauseAndResetsOnReplay]' passed (3.516 seconds).
Test Case '-[MouthLifeCoreTests.HydraIITests testVaultGoalsCheckAllFourRimsAndPartialSurge]' started.
Test Case '-[MouthLifeCoreTests.HydraIITests testVaultGoalsCheckAllFourRimsAndPartialSurge]' passed (0.483 seconds).
Test Suite 'HydraIITests' passed at 2026-12-28 13:26:57.418.
	 Executed 9 tests, with 0 failures (0 unexpected) in 8.951 (8.952) seconds
Test Suite 'IOSControllerTests' started at 2026-12-28 13:26:57.418.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheGlyphsAndTheSourceFollowTheStoredSettingsOnIOS]' started.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheGlyphsAndTheSourceFollowTheStoredSettingsOnIOS]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheInfoPlistDeclaresOnlyTheExtendedGamepadProfile]' started.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheInfoPlistDeclaresOnlyTheExtendedGamepadProfile]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheIOSViewportOwnsTheControllerThroughTheRoute]' started.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheIOSViewportOwnsTheControllerThroughTheRoute]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheOnePadOwnerIsBuiltForIOS]' started.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheOnePadOwnerIsBuiltForIOS]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.IOSControllerTests testThePauseCardAndTheControlsScreenTakeItOnIOS]' started.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testThePauseCardAndTheControlsScreenTakeItOnIOS]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSControllerTests testThePauseCardMountsItsCursorOnEveryOS]' started.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testThePauseCardMountsItsCursorOnEveryOS]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheStageRouteIsLiveOnlyWhenTheStageIsAtPlayInFront]' started.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testTheStageRouteIsLiveOnlyWhenTheStageIsAtPlayInFront]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSControllerTests testX14OnThePureCoreOnIPhoneAndIPad]' started.
Test Case '-[MouthLifeCoreTests.IOSControllerTests testX14OnThePureCoreOnIPhoneAndIPad]' passed (0.006 seconds).
Test Suite 'IOSControllerTests' passed at 2026-12-28 13:26:57.428.
	 Executed 8 tests, with 0 failures (0 unexpected) in 0.010 (0.010) seconds
Test Suite 'IOSKeyboardTests' started at 2026-12-28 13:26:57.428.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testA44TheAppFillsTheLabelAndThePendingEntryHasItsCaller]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testA44TheAppFillsTheLabelAndThePendingEntryHasItsCaller]' passed (0.007 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testA44TheControllerToastNamesTheControlsButton]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testA44TheControllerToastNamesTheControlsButton]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testA44TheLabelIsTheFirstPadSlotOfTheControlsActionInTheLiveTable]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testA44TheLabelIsTheFirstPadSlotOfTheControlsActionInTheLiveTable]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testA44TheTemplateIsTranslatedWholeThenFilled]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testA44TheTemplateIsTranslatedWholeThenFilled]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testAKeyHeldThroughALetGoNeedsAFreshPress]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testAKeyHeldThroughALetGoNeedsAFreshPress]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testAKeyPressCountsAsKeysInUseAndNotAsThePad]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testAKeyPressCountsAsKeysInUseAndNotAsThePad]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testARealSizeChangeLetsGoOfKeysAndPadButNotTheFinger]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testARealSizeChangeLetsGoOfKeysAndPadButNotTheFinger]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testCmdCtrlAndOptionKeepTheirShortcutsAndShiftNeverBlocks]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testCmdCtrlAndOptionKeepTheirShortcutsAndShiftNeverBlocks]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testKeyLegendsShowOnlyWithAKeyboardAttachedOrThePadLastUsed]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testKeyLegendsShowOnlyWithAKeyboardAttachedOrThePadLastUsed]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testLabelsAreLearnedOnlyWithNoModifiers]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testLabelsAreLearnedOnlyWithNoModifiers]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testResignLetsGoOfKeysAndPad]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testResignLetsGoOfKeysAndPad]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheConnectionToastShowsOnceAndNeverOverControlsAFinaleOrCapture]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheConnectionToastShowsOnceAndNeverOverControlsAFinaleOrCapture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheControlsScreenOffersKeyboardAndControllerOnIOS]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheControlsScreenOffersKeyboardAndControllerOnIOS]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testThePlayfieldHoldsTheSystemFocusWhileItOwnsTheKeyboard]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testThePlayfieldHoldsTheSystemFocusWhileItOwnsTheKeyboard]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testThePlayfieldTakesPressesOnLaneUIPressAsFirstResponder]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testThePlayfieldTakesPressesOnLaneUIPressAsFirstResponder]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheSamePhysicalKeysGiveTheSameTokensUnderEveryLayout]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheSamePhysicalKeysGiveTheSameTokensUnderEveryLayout]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheSizeGateLetsGoOnlyOnARealChange]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheSizeGateLetsGoOnlyOnARealChange]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheStageControlsRuntimeRunsOnIOS]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheStageControlsRuntimeRunsOnIOS]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheToastTextIsTheWebsTranslatedEnglish]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTheToastTextIsTheWebsTranslatedEnglish]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTodaysIOSKeysAreTheMacLegacyTable]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testTodaysIOSKeysAreTheMacLegacyTable]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testUIKeyCodesAreTheHIDUsageAndMapToTheirTokens]' started.
Test Case '-[MouthLifeCoreTests.IOSKeyboardTests testUIKeyCodesAreTheHIDUsageAndMapToTheirTokens]' passed (0.000 seconds).
Test Suite 'IOSKeyboardTests' passed at 2026-12-28 13:26:57.449.
	 Executed 21 tests, with 0 failures (0 unexpected) in 0.020 (0.021) seconds
Test Suite 'LaunchMotionTests' started at 2026-12-28 13:26:57.449.
Test Case '-[MouthLifeCoreTests.LaunchMotionTests testIntroNeverUsesSensorsIncludingOnReturningLaunch]' started.
Test Case '-[MouthLifeCoreTests.LaunchMotionTests testIntroNeverUsesSensorsIncludingOnReturningLaunch]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.LaunchMotionTests testOnlyForegroundHomeAndBrushUseTiltWithMotionEnabled]' started.
Test Case '-[MouthLifeCoreTests.LaunchMotionTests testOnlyForegroundHomeAndBrushUseTiltWithMotionEnabled]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.LaunchMotionTests testPhoneBundleDeclaresMotionPurpose]' started.
Test Case '-[MouthLifeCoreTests.LaunchMotionTests testPhoneBundleDeclaresMotionPurpose]' passed (0.000 seconds).
Test Suite 'LaunchMotionTests' passed at 2026-12-28 13:26:57.449.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'LeftShiftTests' started at 2026-12-28 13:26:57.449.
Test Case '-[MouthLifeCoreTests.LeftShiftTests testA27FlagsChangedSides]' started.
Test Case '-[MouthLifeCoreTests.LeftShiftTests testA27FlagsChangedSides]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.LeftShiftTests testAReleaseLetsGoBeforeTheSettingIsRead]' started.
Test Case '-[MouthLifeCoreTests.LeftShiftTests testAReleaseLetsGoBeforeTheSettingIsRead]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.LeftShiftTests testEveryLanguageTranslatesIt]' started.
Test Case '-[MouthLifeCoreTests.LeftShiftTests testEveryLanguageTranslatesIt]' passed (0.009 seconds).
Test Case '-[MouthLifeCoreTests.LeftShiftTests testLeftShiftScrubsOnlyWhenAdded]' started.
Test Case '-[MouthLifeCoreTests.LeftShiftTests testLeftShiftScrubsOnlyWhenAdded]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.LeftShiftTests testThePauseCardAndSettingsOfferIt]' started.
Test Case '-[MouthLifeCoreTests.LeftShiftTests testThePauseCardAndSettingsOfferIt]' passed (0.013 seconds).
Test Case '-[MouthLifeCoreTests.LeftShiftTests testThePlayfieldReadsLeftShiftFromFlagsChanged]' started.
Test Case '-[MouthLifeCoreTests.LeftShiftTests testThePlayfieldReadsLeftShiftFromFlagsChanged]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.LeftShiftTests testTheShiftWarningMovesFocusAndAnnouncesLikeTheWeb]' started.
Test Case '-[MouthLifeCoreTests.LeftShiftTests testTheShiftWarningMovesFocusAndAnnouncesLikeTheWeb]' passed (0.005 seconds).
Test Suite 'LeftShiftTests' passed at 2026-12-28 13:26:57.479.
	 Executed 7 tests, with 0 failures (0 unexpected) in 0.030 (0.030) seconds
Test Suite 'MenuNavigatorTests' started at 2026-12-28 13:26:57.479.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testAFreshPressIsNeededAfterEntry]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testAFreshPressIsNeededAfterEntry]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testAHeldConfirmDoesNotCarryIntoTheNextScreen]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testAHeldConfirmDoesNotCarryIntoTheNextScreen]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testCommandsGoToTheControlOrTheScreen]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testCommandsGoToTheControlOrTheScreen]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testNewIdsKeepTheCursorWhereItCan]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testNewIdsKeepTheCursorWhereItCan]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testRepeatTiming]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testRepeatTiming]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testSharedSamples]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testSharedSamples]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testTheCursorWrapsBothWays]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testTheCursorWrapsBothWays]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testThePadMapIsFixedAndNeverReadsTheRemapTable]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testThePadMapIsFixedAndNeverReadsTheRemapTable]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testTheRepeatRunsOnTheInjectedClockNotOnFrames]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testTheRepeatRunsOnTheInjectedClockNotOnFrames]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testTheStandardPadValuesGiveTheFixedMenuSample]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testTheStandardPadValuesGiveTheFixedMenuSample]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testX14OnThePureCore]' started.
Test Case '-[MouthLifeCoreTests.MenuNavigatorTests testX14OnThePureCore]' passed (0.000 seconds).
Test Suite 'MenuNavigatorTests' passed at 2026-12-28 13:26:57.482.
	 Executed 11 tests, with 0 failures (0 unexpected) in 0.002 (0.003) seconds
Test Suite 'ModelFileTests' started at 2026-12-28 13:26:57.482.
Test Case '-[MouthLifeCoreTests.ModelFileTests testBadFilesAreRefused]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testBadFilesAreRefused]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testCityPictureKeepsItsColoursUnderTheWindowLight]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testCityPictureKeepsItsColoursUnderTheWindowLight]' passed (0.223 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testEveryCityKitDecodes]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testEveryCityKitDecodes]' passed (1.003 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testEveryPropAndTheTeethDecode]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testEveryPropAndTheTeethDecode]' passed (0.145 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testKitTableOutsideTheFileIsRefused]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testKitTableOutsideTheFileIsRefused]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testLightColonySharesTheGroundedFlowersPaintCoordinates]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testLightColonySharesTheGroundedFlowersPaintCoordinates]' passed (0.045 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testLightGermCentersTheWheelOnTheAxle]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testLightGermCentersTheWheelOnTheAxle]' passed (0.045 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testLightSugarKeepsTheFullClustersFootprintAndFitsItsRing]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testLightSugarKeepsTheFullClustersFootprintAndFitsItsRing]' passed (0.044 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testPictureReadsTheSameWithAndWithoutRowPadding]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testPictureReadsTheSameWithAndWithoutRowPadding]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testShippedFilesMatchTheAssetList]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testShippedFilesMatchTheAssetList]' passed (0.012 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testTheAppCarriesTheCitiesWithoutWhatOnlyVRReads]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testTheAppCarriesTheCitiesWithoutWhatOnlyVRReads]' passed (1.053 seconds).
Test Case '-[MouthLifeCoreTests.ModelFileTests testTorontoHasItsLandmarks]' started.
Test Case '-[MouthLifeCoreTests.ModelFileTests testTorontoHasItsLandmarks]' passed (0.213 seconds).
Test Suite 'ModelFileTests' passed at 2026-12-28 13:27:00.268.
	 Executed 12 tests, with 0 failures (0 unexpected) in 2.786 (2.787) seconds
Test Suite 'MouthLifeCoreTests' started at 2026-12-28 13:27:00.268.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testAlleyWallsBlockProbeAndAllowCapillaryZip]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testAlleyWallsBlockProbeAndAllowCapillaryZip]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testAPolishBanksTheIdleIonsEarnedSinceTheLastCheck]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testAPolishBanksTheIdleIonsEarnedSinceTheLastCheck]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testATreatTimeAheadOfNowNeverBlocksTheTreatBonus]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testATreatTimeAheadOfNowNeverBlocksTheTreatBonus]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testBrushPhaseMirrorTimelineAndMultilingualCoachCopy]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testBrushPhaseMirrorTimelineAndMultilingualCoachCopy]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testBrushSweepingBeatsStationaryAndInterdentalBlocksBristles]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testBrushSweepingBeatsStationaryAndInterdentalBlocksBristles]' passed (0.066 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCityFinaleMatchesTheWebNumberForNumber]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCityFinaleMatchesTheWebNumberForNumber]' passed (0.052 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCitySkylineReaderBuildsTheSameShapesAsTheWeb]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCitySkylineReaderBuildsTheSameShapesAsTheWeb]' passed (0.017 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCitySkylineShapesPlacementAndLights]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCitySkylineShapesPlacementAndLights]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCitySkylineSkiesAndMotion]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCitySkylineSkiesAndMotion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCriticalPhAbrasionLockAndFluorapatiteShield]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testCriticalPhAbrasionLockAndFluorapatiteShield]' passed (0.052 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testDentalChartCharityAndWorldSessionStep]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testDentalChartCharityAndWorldSessionStep]' passed (0.088 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testDirtySubRectRgbaSyncParityAndEquilibriumChemistryFastPath]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testDirtySubRectRgbaSyncParityAndEquilibriumChemistryFastPath]' passed (0.534 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testEarlyTapThroughEarnsGoodTryTipAndKeepsFullRewardsForFullBrush]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testEarlyTapThroughEarnsGoodTryTipAndKeepsFullRewardsForFullBrush]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testEarlyTapThroughLabelsDropThePromisedAmounts]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testEarlyTapThroughLabelsDropThePromisedAmounts]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testFinale3DMatchesTheWebNumberForNumber]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testFinale3DMatchesTheWebNumberForNumber]' passed (0.192 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testFlossPaysFlossPlusRinseWhileTheRinseStepWaitsForAGrownUp]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testFlossPaysFlossPlusRinseWhileTheRinseStepWaitsForAGrownUp]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testGyroSloshCounterVsHandheldAndLiquidPhysics]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testGyroSloshCounterVsHandheldAndLiquidPhysics]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testHabitBankCapsAndCrossPlatformMl2SyncRoundTrip]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testHabitBankCapsAndCrossPlatformMl2SyncRoundTrip]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testImportedCountersAreClampedSoLaterRewardsCannotOverflow]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testImportedCountersAreClampedSoLaterRewardsCannotOverflow]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testImportMergesWithoutErasingNewerProgress]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testImportMergesWithoutErasingNewerProgress]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testL10nLoadsEveryBundledLanguageAndFallsBackToEnglish]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testL10nLoadsEveryBundledLanguageAndFallsBackToEnglish]' passed (0.077 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testL10nMatcherTranslatesExactPatternsNamesAndIconPrefixes]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testL10nMatcherTranslatesExactPatternsNamesAndIconPrefixes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testLeeuwenhoekRinseLawAndEpsDomeCracking]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testLeeuwenhoekRinseLawAndEpsDomeCracking]' passed (0.064 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testOralSurfaceGridDimensionsAndBoundsSafety]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testOralSurfaceGridDimensionsAndBoundsSafety]' passed (0.042 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testPurpleTotalCareMouthwashBonusStageAndRewards]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testPurpleTotalCareMouthwashBonusStageAndRewards]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testScoringBreakdownParFloorAndFluorapatiteGold]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testScoringBreakdownParFloorAndFluorapatiteGold]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testSmoothBaskAndNinetyDaySalivaStasisGuarantee]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testSmoothBaskAndNinetyDaySalivaStasisGuarantee]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testStartCardsAreWrittenInEveryLanguage]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testStartCardsAreWrittenInEveryLanguage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testStephanCurveAndSalivaSpringBuffering]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testStephanCurveAndSalivaSpringBuffering]' passed (0.018 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testStringFlossHasItsOwnLinesInEveryLanguage]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testStringFlossHasItsOwnLinesInEveryLanguage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testSupplyBeaconColourStandsOutFromPlaqueInEveryCity]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testSupplyBeaconColourStandsOutFromPlaqueInEveryCity]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testToothNamesTranslateInTheLanguagesOwnOrder]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testToothNamesTranslateInTheLanguagesOwnOrder]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTreatCascadeAndZeroPermadeathPulpRescue]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTreatCascadeAndZeroPermadeathPulpRescue]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTutorialFlipbookTakesTurnsAndFades]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTutorialFlipbookTakesTurnsAndFades]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTutorialGuideCardsAndControls]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTutorialGuideCardsAndControls]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTutorialGuidePicturesFieldGuidesAndControls]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTutorialGuidePicturesFieldGuidesAndControls]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTutorialOfferShowsOnFirstThreeLaunchesThenStops]' started.
Test Case '-[MouthLifeCoreTests.MouthLifeCoreTests testTutorialOfferShowsOnFirstThreeLaunchesThenStops]' passed (0.000 seconds).
Test Suite 'MouthLifeCoreTests' passed at 2026-12-28 13:27:01.478.
	 Executed 37 tests, with 0 failures (0 unexpected) in 1.208 (1.210) seconds
Test Suite 'NoticeRemovedTests' started at 2026-12-28 13:27:01.478.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testAStoredLayoutNoticeSeenIsKeptAsAnUnknownFieldAndNeverAdded]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testAStoredLayoutNoticeSeenIsKeptAsAnUnknownFieldAndNeverAdded]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testNoNoticeCodeIsLeftInEitherEdition]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testNoNoticeCodeIsLeftInEitherEdition]' passed (3.561 seconds).
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheAppHasNoNoticeAndTheCardResumesWithReturn]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheAppHasNoNoticeAndTheCardResumesWithReturn]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheAutoScrubPillShowsOnlyWithKeyLegendsInTheLegendsClass]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheAutoScrubPillShowsOnlyWithKeyLegendsInTheLegendsClass]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheCoordinatorKeepsTheKeyboardAndTheControllerApart]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheCoordinatorKeepsTheKeyboardAndTheControllerApart]' passed (0.010 seconds).
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheNoticeFilesAreDeleted]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheNoticeFilesAreDeleted]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheRetiredCopyFileIsGoneAndItsLinesStillTranslateThroughTheirTemplates]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheRetiredCopyFileIsGoneAndItsLinesStillTranslateThroughTheirTemplates]' passed (0.124 seconds).
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheStoredValueGivesEachClassItsOwnAutoScrub]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheStoredValueGivesEachClassItsOwnAutoScrub]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheStoreWritesTheValueAsItIs]' started.
Test Case '-[MouthLifeCoreTests.NoticeRemovedTests testTheStoreWritesTheValueAsItIs]' passed (0.003 seconds).
Test Suite 'NoticeRemovedTests' passed at 2026-12-28 13:27:05.184.
	 Executed 9 tests, with 0 failures (0 unexpected) in 3.705 (3.706) seconds
Test Suite 'PacerSessionClockTests' started at 2026-12-28 13:27:05.184.
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testAJumpAheadCarriesNothingAndAClockSetBackNeverRunsItBackwards]' started.
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testAJumpAheadCarriesNothingAndAClockSetBackNeverRunsItBackwards]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testFromOneFifteenToThreeMinutesLandsFifteenSecondsIntoTheRinse]' started.
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testFromOneFifteenToThreeMinutesLandsFifteenSecondsIntoTheRinse]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testStageEndsAreOneSixtyFiveOneNinetyFiveAndTwoTwentyFive]' started.
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testStageEndsAreOneSixtyFiveOneNinetyFiveAndTwoTwentyFive]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testSwitchingTheRinseLengthKeepsTheSameFractionDone]' started.
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testSwitchingTheRinseLengthKeepsTheSameFractionDone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testTwentySecondsLockedAtOneFiftyComesBackTenSecondsIntoFloss]' started.
Test Case '-[MouthLifeCoreTests.PacerSessionClockTests testTwentySecondsLockedAtOneFiftyComesBackTenSecondsIntoFloss]' passed (0.000 seconds).
Test Suite 'PacerSessionClockTests' passed at 2026-12-28 13:27:05.185.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.000 (0.001) seconds
Test Suite 'PadCaptureTests' started at 2026-12-28 13:27:05.185.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testABHeldAtTheStartCancelsOnlyOnAFreshPress]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testABHeldAtTheStartCancelsOnlyOnAFreshPress]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testAButtonHeldAtTheStartWaitsForItsReleaseWhileOthersCapture]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testAButtonHeldAtTheStartWaitsForItsReleaseWhileOthersCapture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testANotConnectedReadingChangesNothing]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testANotConnectedReadingChangesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testBCancels]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testBCancels]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testCaptureReadsTheViewPlayWillReadOnceTheOverrideExists]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testCaptureReadsTheViewPlayWillReadOnceTheOverrideExists]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testOneResultPerCapture]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testOneResultPerCapture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTheAThatOpenedCaptureIsNotCaptured]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTheAThatOpenedCaptureIsNotCaptured]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTheDPadAndTheStickPressesCapture]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTheDPadAndTheStickPressesCapture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTheMenusBCancelsEvenWhenTheUnmappedViewNamesItAnotherButton]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTheMenusBCancelsEvenWhenTheUnmappedViewNamesItAnotherButton]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testThePadOwnerCapturesForTheControlsScreen]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testThePadOwnerCapturesForTheControlsScreen]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTheScreenAsksForControllerCaptureAndShowsTheSourceNote]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTheScreenAsksForControllerCaptureAndShowsTheSourceNote]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTriggersCaptureThroughTheirHysteresis]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTriggersCaptureThroughTheirHysteresis]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTwoPressesInOneReadCaptureTheFirstPosition]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testTwoPressesInOneReadCaptureTheFirstPosition]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadCaptureTests testViewAndMenuAreValidTargets]' started.
Test Case '-[MouthLifeCoreTests.PadCaptureTests testViewAndMenuAreValidTargets]' passed (0.000 seconds).
Test Suite 'PadCaptureTests' passed at 2026-12-28 13:27:05.192.
	 Executed 14 tests, with 0 failures (0 unexpected) in 0.007 (0.007) seconds
Test Suite 'PadInputSourceTests' started at 2026-12-28 13:27:05.192.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testAReadingBecomesTheSameSampleAsTheMappedProfile]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testAReadingBecomesTheSameSampleAsTheMappedProfile]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testASwitchLetsGoAndAButtonHeldAcrossItNeedsAFreshPress]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testASwitchLetsGoAndAButtonHeldAcrossItNeedsAFreshPress]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testOverridesAreTheControllerHalfOfTheStoredModel]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testOverridesAreTheControllerHalfOfTheStoredModel]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheAdapterChoosesItsSourceAndReBaselinesOnCustomizationChanges]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheAdapterChoosesItsSourceAndReBaselinesOnCustomizationChanges]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheGlyphsAndTheNoteFollowTheSource]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheGlyphsAndTheNoteFollowTheSource]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheLiveInputNamesMapToTheStandardPositions]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheLiveInputNamesMapToTheStandardPositions]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheNamesAreTheFrameworksElementNames]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheNamesAreTheFrameworksElementNames]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheNoteShowsOnlyWhileTheUnmappedViewIsInUse]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheNoteShowsOnlyWhileTheUnmappedViewIsInUse]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheSamplerTakesAWholeSample]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheSamplerTakesAWholeSample]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheSourceIsMappedWithNoOverridesAndUnmappedWithOverrides]' started.
Test Case '-[MouthLifeCoreTests.PadInputSourceTests testTheSourceIsMappedWithNoOverridesAndUnmappedWithOverrides]' passed (0.000 seconds).
Test Suite 'PadInputSourceTests' passed at 2026-12-28 13:27:05.196.
	 Executed 10 tests, with 0 failures (0 unexpected) in 0.003 (0.003) seconds
Test Suite 'PadRouteTests' started at 2026-12-28 13:27:05.196.
Test Case '-[MouthLifeCoreTests.PadRouteTests testAHeldDirectionIntoTheControlsScreenMovesNothing]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testAHeldDirectionIntoTheControlsScreenMovesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testAnAHeldIntoTheControlsScreenActivatesNothing]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testAnAHeldIntoTheControlsScreenActivatesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testAStageAtPlayOwnsTheController]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testAStageAtPlayOwnsTheController]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testMenuOrBInControlsClosesOnlyControlsAndASecondMenuResumes]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testMenuOrBInControlsClosesOnlyControlsAndASecondMenuResumes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testNothingOwnsItWhileTheAppIsNotInFront]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testNothingOwnsItWhileTheAppIsNotInFront]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testOnResumeAHeldADoesNotFloss]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testOnResumeAHeldADoesNotFloss]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testTheControlsScreenLetsGoOnEntryAndTellsThePadOwnerWhereItIs]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testTheControlsScreenLetsGoOnEntryAndTellsThePadOwnerWhereItIs]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testTheControlsScreenOwnsItWheneverItsWindowIsKeyFromAnyEntry]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testTheControlsScreenOwnsItWheneverItsWindowIsKeyFromAnyEntry]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testTheMenuSampleComesFromTheStandardValuesWithTheFixedMenuButtonsOnly]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testTheMenuSampleComesFromTheStandardValuesWithTheFixedMenuButtonsOnly]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testTheMountedPauseCardOwnsItWhilePaused]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testTheMountedPauseCardOwnsItWhilePaused]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testThePadOwnerFeedsTheCursorOfTheScreenThatOwnsIt]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testThePadOwnerFeedsTheCursorOfTheScreenThatOwnsIt]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testThePauseCardRegistersControlsResumeAndExit]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testThePauseCardRegistersControlsResumeAndExit]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PadRouteTests testThePauseCardRegistersItsButtonsWithItsCursor]' started.
Test Case '-[MouthLifeCoreTests.PadRouteTests testThePauseCardRegistersItsButtonsWithItsCursor]' passed (0.001 seconds).
Test Suite 'PadRouteTests' passed at 2026-12-28 13:27:05.203.
	 Executed 13 tests, with 0 failures (0 unexpected) in 0.007 (0.008) seconds
Test Suite 'ParentGateTests' started at 2026-12-28 13:27:05.203.
Test Case '-[MouthLifeCoreTests.ParentGateTests testAWrongAnswerLocksTheQuestionForThirtySeconds]' started.
Test Case '-[MouthLifeCoreTests.ParentGateTests testAWrongAnswerLocksTheQuestionForThirtySeconds]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ParentGateTests testEveryWrongAnswerIsUsedAsOftenAsTheNext]' started.
Test Case '-[MouthLifeCoreTests.ParentGateTests testEveryWrongAnswerIsUsedAsOftenAsTheNext]' passed (0.032 seconds).
Test Case '-[MouthLifeCoreTests.ParentGateTests testFourDifferentAnswersInRisingOrderWithTheRightOneAmongThem]' started.
Test Case '-[MouthLifeCoreTests.ParentGateTests testFourDifferentAnswersInRisingOrderWithTheRightOneAmongThem]' passed (0.190 seconds).
Test Case '-[MouthLifeCoreTests.ParentGateTests testNoLockMeansNoWaitAndAWaitIsNeverLongerThanOneLock]' started.
Test Case '-[MouthLifeCoreTests.ParentGateTests testNoLockMeansNoWaitAndAWaitIsNeverLongerThanOneLock]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ParentGateTests testTheRightAnswerIsAsOftenFirstSecondThirdOrLast]' started.
Test Case '-[MouthLifeCoreTests.ParentGateTests testTheRightAnswerIsAsOftenFirstSecondThirdOrLast]' passed (0.029 seconds).
Test Case '-[MouthLifeCoreTests.ParentGateTests testTheSameRandomNumbersGiveTheSameQuestion]' started.
Test Case '-[MouthLifeCoreTests.ParentGateTests testTheSameRandomNumbersGiveTheSameQuestion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ParentGateTests testTheSumIsTwelveToNineteenTimesThreeToNine]' started.
Test Case '-[MouthLifeCoreTests.ParentGateTests testTheSumIsTwelveToNineteenTimesThreeToNine]' passed (0.006 seconds).
Test Suite 'ParentGateTests' passed at 2026-12-28 13:27:05.462.
	 Executed 7 tests, with 0 failures (0 unexpected) in 0.258 (0.259) seconds
Test Suite 'PauseCardCopyTests' started at 2026-12-28 13:27:05.462.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testEveryLanguageHasTheTextTheCardShows]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testEveryLanguageHasTheTextTheCardShows]' passed (0.011 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineFollowsThePresetTheLayoutAndARemap]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineFollowsThePresetTheLayoutAndARemap]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineIsTranslatedWholeThenFilled]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineIsTranslatedWholeThenFilled]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineNamesTheWasdLegendSlotsAndPausesFirstKey]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineNamesTheWasdLegendSlotsAndPausesFirstKey]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineNeverNamesRightClick]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineNeverNamesRightClick]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineShowsOnlyWhileAllFourHaveAKeyboardSlot]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testTheKeysLineShowsOnlyWhileAllFourHaveAKeyboardSlot]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testThePauseCardUsesTheLiveHintsAndCarriesTheControlsBlock]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testThePauseCardUsesTheLiveHintsAndCarriesTheControlsBlock]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testThePointerHintFallsBackToTheFixedRowsWithNoMouseFloss]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testThePointerHintFallsBackToTheFixedRowsWithNoMouseFloss]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testThePointerHintIsTranslatedWholeThenFilled]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testThePointerHintIsTranslatedWholeThenFilled]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testThePointerHintNamesFlossesFirstMouseButton]' started.
Test Case '-[MouthLifeCoreTests.PauseCardCopyTests testThePointerHintNamesFlossesFirstMouseButton]' passed (0.000 seconds).
Test Suite 'PauseCardCopyTests' passed at 2026-12-28 13:27:05.478.
	 Executed 10 tests, with 0 failures (0 unexpected) in 0.015 (0.016) seconds
Test Suite 'PlayfieldFocusTests' started at 2026-12-28 13:27:05.478.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testALiveStageTakesTheKeyboardBack]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testALiveStageTakesTheKeyboardBack]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testAMacKeyThatLandsElsewhereInPlayGoesToThePlayfield]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testAMacKeyThatLandsElsewhereInPlayGoesToThePlayfield]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testASheetLeavingIsWaitedForOnlyWhenNothingElseBlocks]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testASheetLeavingIsWaitedForOnlyWhenNothingElseBlocks]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testATextFieldKeepsItsTyping]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testATextFieldKeepsItsTyping]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testEachBlockerKeepsThePlayfieldFromTheKeyboard]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testEachBlockerKeepsThePlayfieldFromTheKeyboard]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testEveryFactStartsFalseAndNothingOwnsTheKeyboard]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testEveryFactStartsFalseAndNothingOwnsTheKeyboard]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testSpaceNeverPressesAFocusedButtonInPlay]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testSpaceNeverPressesAFocusedButtonInPlay]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTabShortcutsUnboundKeysAndTextKeepTheirOwnKeys]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTabShortcutsUnboundKeysAndTextKeepTheirOwnKeys]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTheIOSPlayfieldAsksTheRuleAndWaitsForALeavingSheet]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTheIOSPlayfieldAsksTheRuleAndWaitsForALeavingSheet]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTheMacPlayfieldAsksTheRule]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTheMacPlayfieldAsksTheRule]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTheMacPlayfieldTakesTheKeyboardBackAtEveryTrigger]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTheMacPlayfieldTakesTheKeyboardBackAtEveryTrigger]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTheOwnersPathEndsWithThePlayfieldTakingTheKeyboard]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testTheOwnersPathEndsWithThePlayfieldTakingTheKeyboard]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testThePauseCardLeavesNoSwiftUIFocusBehind]' started.
Test Case '-[MouthLifeCoreTests.PlayfieldFocusTests testThePauseCardLeavesNoSwiftUIFocusBehind]' passed (0.001 seconds).
Test Suite 'PlayfieldFocusTests' passed at 2026-12-28 13:27:05.487.
	 Executed 13 tests, with 0 failures (0 unexpected) in 0.009 (0.009) seconds
Test Suite 'PopBurstTests' started at 2026-12-28 13:27:05.487.
Test Case '-[MouthLifeCoreTests.PopBurstTests testABurstFliesOutFallsFadesAndEnds]' started.
Test Case '-[MouthLifeCoreTests.PopBurstTests testABurstFliesOutFallsFadesAndEnds]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PopBurstTests testReduceMotionOnlyFades]' started.
Test Case '-[MouthLifeCoreTests.PopBurstTests testReduceMotionOnlyFades]' passed (0.000 seconds).
Test Suite 'PopBurstTests' passed at 2026-12-28 13:27:05.487.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'PrizeFinishTests' started at 2026-12-28 13:27:05.487.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testEachGradeEarnsAFinishAndACityNotYetCleanedNone]' started.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testEachGradeEarnsAFinishAndACityNotYetCleanedNone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testPristineHasAFullSchoolPolishedAFewFaintMotesTheFinishedToothOneBigSwarm]' started.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testPristineHasAFullSchoolPolishedAFewFaintMotesTheFinishedToothOneBigSwarm]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testPuffScatterJoinAndRibbonsMatchAndHoldStillUnderReduceMotion]' started.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testPuffScatterJoinAndRibbonsMatchAndHoldStillUnderReduceMotion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testTheClimbEndsAtTheStarsSevenTwinklingRoundTheSummit]' started.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testTheClimbEndsAtTheStarsSevenTwinklingRoundTheSummit]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testTheFinishedToothFliesOverTheCitiesAtThreeQuartersItsSizeItsCreditUnderItsCrown]' started.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testTheFinishedToothFliesOverTheCitiesAtThreeQuartersItsSizeItsCreditUnderItsCrown]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testTheMotesSwimTheSameLoopsTwinkling]' started.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testTheMotesSwimTheSameLoopsTwinkling]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testTheSameMotesAreBuilt]' started.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testTheSameMotesAreBuilt]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testWhiteFinishesBrightenTowardPristineAndNeverTurnGold]' started.
Test Case '-[MouthLifeCoreTests.PrizeFinishTests testWhiteFinishesBrightenTowardPristineAndNeverTurnGold]' passed (0.000 seconds).
Test Suite 'PrizeFinishTests' passed at 2026-12-28 13:27:05.488.
	 Executed 8 tests, with 0 failures (0 unexpected) in 0.001 (0.001) seconds
Test Suite 'QAFixTests' started at 2026-12-28 13:27:05.488.
Test Case '-[MouthLifeCoreTests.QAFixTests testBrushKnockbackCannotPushAGermOntoTheGum]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testBrushKnockbackCannotPushAGermOntoTheGum]' passed (0.107 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testDamagedSyncCodesGetOnePlainMessage]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testDamagedSyncCodesGetOnePlainMessage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testDiveLabelNamesTheCityAndItsPlace]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testDiveLabelNamesTheCityAndItsPlace]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testFlossGapsLandOnTheToothSurface]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testFlossGapsLandOnTheToothSurface]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testGermsBounceOffTheGumEdge]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testGermsBounceOffTheGumEdge]' passed (0.124 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testHydraCannotDriveAlongTheGumRoundADivider]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testHydraCannotDriveAlongTheGumRoundADivider]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testHydraFacesEastUnlessTheStageSaysOtherwise]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testHydraFacesEastUnlessTheStageSaysOtherwise]' passed (0.133 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testMohsSpecimensMatchTheWeb]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testMohsSpecimensMatchTheWeb]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testPrologueRestoreKeepsTheCodesToothOnABrandNewSave]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testPrologueRestoreKeepsTheCodesToothOnABrandNewSave]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testScrubGatePlaysOnlyDuringALiveStage]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testScrubGatePlaysOnlyDuringALiveStage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testSmartFlossAimsAtAnIntactBridge]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testSmartFlossAimsAtAnIntactBridge]' passed (0.050 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testSoundEffectsStartAQuarterQuieterAndASavedOldDefaultMoves]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testSoundEffectsStartAQuarterQuieterAndASavedOldDefaultMoves]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testSpitBufferWidensTheRinseWave]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testSpitBufferWidensTheRinseWave]' passed (0.139 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testThreeFlossTapsFromStarDockReachTheCenterAndBothSides]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testThreeFlossTapsFromStarDockReachTheCenterAndBothSides]' passed (0.100 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testToothSeamsComeOnlyFromZoneBoundariesAndNarrowDividers]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testToothSeamsComeOnlyFromZoneBoundariesAndNarrowDividers]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testVaultKeepsExplicitAimAndDoesNotTurnBackwards]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testVaultKeepsExplicitAimAndDoesNotTurnBackwards]' passed (0.167 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testVaultOnlyRedirectsToReachableArmor]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testVaultOnlyRedirectsToReachableArmor]' passed (0.086 seconds).
Test Case '-[MouthLifeCoreTests.QAFixTests testVaultTapsCutTheCenterThenEachFlank]' started.
Test Case '-[MouthLifeCoreTests.QAFixTests testVaultTapsCutTheCenterThenEachFlank]' passed (0.392 seconds).
Test Suite 'QAFixTests' passed at 2026-12-28 13:27:06.791.
	 Executed 18 tests, with 0 failures (0 unexpected) in 1.302 (1.303) seconds
Test Suite 'RenderThreadReadsTests' started at 2026-12-28 13:27:06.791.
Test Case '-[MouthLifeCoreTests.RenderThreadReadsTests testHomesSkyIsOnlyTried]' started.
Test Case '-[MouthLifeCoreTests.RenderThreadReadsTests testHomesSkyIsOnlyTried]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.RenderThreadReadsTests testTheBeaconsStonesAreKeptNotAskedForEachFrame]' started.
Test Case '-[MouthLifeCoreTests.RenderThreadReadsTests testTheBeaconsStonesAreKeptNotAskedForEachFrame]' passed (0.006 seconds).
Test Suite 'RenderThreadReadsTests' passed at 2026-12-28 13:27:06.800.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.009 (0.009) seconds
Test Suite 'RightClickFallbackNativeTests' started at 2026-12-28 13:27:06.800.
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testLegacyDefaultsWithRightClickBoundLeaveItToTheTable]' started.
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testLegacyDefaultsWithRightClickBoundLeaveItToTheTable]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testLegacyDefaultsWithRightClickUnboundFallBackToFloss]' started.
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testLegacyDefaultsWithRightClickUnboundFallBackToFloss]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testNewDefaultsListRightClickAndRemovingItLeavesNoFallback]' started.
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testNewDefaultsListRightClickAndRemovingItLeavesNoFallback]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testTheLegendsReadTheSameRule]' started.
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testTheLegendsReadTheSameRule]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testTheViewportAndTheLegendsNameNoDefaultsVersion]' started.
Test Case '-[MouthLifeCoreTests.RightClickFallbackNativeTests testTheViewportAndTheLegendsNameNoDefaultsVersion]' passed (0.002 seconds).
Test Suite 'RightClickFallbackNativeTests' passed at 2026-12-28 13:27:06.803.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.003 (0.003) seconds
Test Suite 'SaveIntegrityTests' started at 2026-12-28 13:27:06.803.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testADayTheNewerSaveStillHoldsIsComparedHoweverOld]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testADayTheNewerSaveStillHoldsIsComparedHoweverOld]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testALongNameIsCutOnTheCodePathAndRepairsAtLoad]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testALongNameIsCutOnTheCodePathAndRepairsAtLoad]' passed (0.015 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testANameIsTrimmedExactlyAsTheWebTrimsIt]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testANameIsTrimmedExactlyAsTheWebTrimsIt]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testANameStopsAt24CharactersOr256Units]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testANameStopsAt24CharactersOr256Units]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testATreatLetGoAnHourAfterTheExportDoesNotRefundSpentIons]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testATreatLetGoAnHourAfterTheExportDoesNotRefundSpentIons]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testATreatOnTheOtherDeviceIsNewProgressUntilThisSaveLetsGoOfIt]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testATreatOnTheOtherDeviceIsNewProgressUntilThisSaveLetsGoOfIt]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testCloudCopyIsMergedEvenAtAHigherRevision]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testCloudCopyIsMergedEvenAtAHigherRevision]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testCodeWithABrushTenDaysBackThatNewerLacksStillBringsItsWallet]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testCodeWithABrushTenDaysBackThatNewerLacksStillBringsItsWallet]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testCodeWithNewProgressStillBringsItsBiggerWallet]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testCodeWithNewProgressStillBringsItsBiggerWallet]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testCountsOnlyAYearMonthDayKeyAsADay]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testCountsOnlyAYearMonthDayKeyAsADay]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDamagedSaveBytesAreKeptBeforeStartingFresh]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDamagedSaveBytesAreKeptBeforeStartingFresh]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDayKeysAreGregorianOnABuddhistCalendarDevice]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDayKeysAreGregorianOnABuddhistCalendarDevice]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDaysThatHaveNotHappenedCannotPushOutTheRealOnes]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDaysThatHaveNotHappenedCannotPushOutTheRealOnes]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDownloadedBackupJsonImports]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDownloadedBackupJsonImports]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDroppedImportLeavesSaveAndSuspensionIntactUntilVerifiedRetry]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testDroppedImportLeavesSaveAndSuspensionIntactUntilVerifiedRetry]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testEraseAllSavedDataLeavesNoCopyBehind]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testEraseAllSavedDataLeavesNoCopyBehind]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testEraseAllSavedDataReplacesANewerVersionSaveAndItsCopy]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testEraseAllSavedDataReplacesANewerVersionSaveAndItsCopy]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testEraseAllSavedDataVerifiedReportsBlockedCopyRemovalAndRetriesOnlyCopies]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testEraseAllSavedDataVerifiedReportsBlockedCopyRemovalAndRetriesOnlyCopies]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testErasePreservesSuspensionOnDroppedPrimaryWriteAndDoesNotDeleteCopy]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testErasePreservesSuspensionOnDroppedPrimaryWriteAndDoesNotDeleteCopy]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testEraseSaveWordsAreAlreadyInEveryLanguage]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testEraseSaveWordsAreAlreadyInEveryLanguage]' passed (0.070 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testImportAndCloudReconcileKeepThisDevicesPaidWatchSessions]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testImportAndCloudReconcileKeepThisDevicesPaidWatchSessions]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testKeepsTheFortyFiveLatestValidDays]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testKeepsTheFortyFiveLatestValidDays]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testLocalBrushCanRetryFailedWriteAndCannotPayTwiceAfterRestart]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testLocalBrushCanRetryFailedWriteAndCannotPayTwiceAfterRestart]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testMissingWatchAnswerDoesNotBlockANewerBrushInTheOutbox]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testMissingWatchAnswerDoesNotBlockANewerBrushInTheOutbox]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testNewerVersionSaveIsLeftExactlyAsStored]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testNewerVersionSaveIsLeftExactlyAsStored]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testOldCodeDoesNotRefundOnceABrushHasPrunedItsOldestDay]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testOldCodeDoesNotRefundOnceABrushHasPrunedItsOldestDay]' passed (0.007 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testOldSyncCodeDoesNotRefundSpentBalances]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testOldSyncCodeDoesNotRefundSpentBalances]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testOnlyAMissingSaveStartsANewStoredSave]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testOnlyAMissingSaveStartsANewStoredSave]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testPaidWatchSessionsAreStoredWithTheRewardAndReload]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testPaidWatchSessionsAreStoredWithTheRewardAndReload]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testPaidWatchSessionsKeepTheNewestFifty]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testPaidWatchSessionsKeepTheNewestFifty]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testPaidWatchSessionsNeverReachASyncCode]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testPaidWatchSessionsNeverReachASyncCode]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testSharesTheThirtyFiveDayRuleWithTheDailyLogPrune]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testSharesTheThirtyFiveDayRuleWithTheDailyLogPrune]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testVersionOneSaveIsCopiedBeforeItsFirstRewrite]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testVersionOneSaveIsCopiedBeforeItsFirstRewrite]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptNeverInventsAnAnswerForALegacyPaidIdWithMissingLedger]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptNeverInventsAnAnswerForALegacyPaidIdWithMissingLedger]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptRequiresPersistedReservationBeforePayment]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptRequiresPersistedReservationBeforePayment]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptRetriesDroppedRewardAfterRelaunchExactlyOnce]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptRetriesDroppedRewardAfterRelaunchExactlyOnce]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptRetriesFinalLedgerWriteWithoutPayingAgain]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptRetriesFinalLedgerWriteWithoutPayingAgain]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptWithheldWhenNewerSaveIsReadOnly]' started.
Test Case '-[MouthLifeCoreTests.SaveIntegrityTests testWatchReceiptWithheldWhenNewerSaveIsReadOnly]' passed (0.000 seconds).
Test Suite 'SaveIntegrityTests' passed at 2026-12-28 13:27:06.914.
	 Executed 38 tests, with 0 failures (0 unexpected) in 0.109 (0.111) seconds
Test Suite 'SceneAntialiasingTests' started at 2026-12-28 13:27:06.914.
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testIOSViewUsesTheSharedChoice]' started.
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testIOSViewUsesTheSharedChoice]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testMacViewIsMadeWithTheQualitysAntialiasing]' started.
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testMacViewIsMadeWithTheQualitysAntialiasing]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testMacViewUpdateWritesOnlyWhatChanged]' started.
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testMacViewUpdateWritesOnlyWhatChanged]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testQualityPicksTheAntialiasing]' started.
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testQualityPicksTheAntialiasing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testSprint17SceneAndUiContracts]' started.
Test Case '-[MouthLifeCoreTests.SceneAntialiasingTests testSprint17SceneAndUiContracts]' passed (0.008 seconds).
Test Suite 'SceneAntialiasingTests' passed at 2026-12-28 13:27:06.924.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.010 (0.010) seconds
Test Suite 'ScenePointerOwnerTests' started at 2026-12-28 13:27:06.924.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testACancelledTouchLetsGoLikeALiftedOne]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testACancelledTouchLetsGoLikeALiftedOne]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testAFingerLandsDrivesAndLifts]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testAFingerLandsDrivesAndLifts]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testAFingerLeftDownAfterTheOwnerLiftsDoesNotTakeOverByItself]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testAFingerLeftDownAfterTheOwnerLiftsDoesNotTakeOverByItself]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testAfterTheScreenLetsGoTheOldFingerNoLongerDrivesAndANewOneMayLand]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testAfterTheScreenLetsGoTheOldFingerNoLongerDrivesAndANewOneMayLand]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testAnOwnerThatVanishedWithoutLiftingDoesNotKeepTheNextTouchOut]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testAnOwnerThatVanishedWithoutLiftingDoesNotKeepTheNextTouchOut]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testARestingFingerKeepsTheSceneHoweverLongItRests]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testARestingFingerKeepsTheSceneHoweverLongItRests]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testASecondFingerNeitherTakesOverNorLetsGoOfTheFirst]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testASecondFingerNeitherTakesOverNorLetsGoOfTheFirst]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testNobodyOwnsTheSceneAtFirst]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testNobodyOwnsTheSceneAtFirst]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testReleaseAllDropsTheOwnerThoughItsFingerIsStillDown]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testReleaseAllDropsTheOwnerThoughItsFingerIsStillDown]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testTakeMakesAnOwnerWithoutAsking]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testTakeMakesAnOwnerWithoutAsking]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testTheOwnersIdentityBeginningAgainIsANewTouch]' started.
Test Case '-[MouthLifeCoreTests.ScenePointerOwnerTests testTheOwnersIdentityBeginningAgainIsANewTouch]' passed (0.000 seconds).
Test Suite 'ScenePointerOwnerTests' passed at 2026-12-28 13:27:06.926.
	 Executed 11 tests, with 0 failures (0 unexpected) in 0.001 (0.001) seconds
Test Suite 'ShaderGuardTests' started at 2026-12-28 13:27:06.926.
Test Case '-[MouthLifeCoreTests.ShaderGuardTests testEveryHardnessSampleSetsItsPicture]' started.
Test Case '-[MouthLifeCoreTests.ShaderGuardTests testEveryHardnessSampleSetsItsPicture]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ShaderGuardTests testFacingStaysWithinNoneAndOneBeforeAPower]' started.
Test Case '-[MouthLifeCoreTests.ShaderGuardTests testFacingStaysWithinNoneAndOneBeforeAPower]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.ShaderGuardTests testNothingMovesByTheSystemUptime]' started.
Test Case '-[MouthLifeCoreTests.ShaderGuardTests testNothingMovesByTheSystemUptime]' passed (0.032 seconds).
Test Suite 'ShaderGuardTests' passed at 2026-12-28 13:27:06.962.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.036 (0.036) seconds
Test Suite 'SharedEnamelPropertyTests' started at 2026-12-28 13:27:06.962.
Test Case '-[MouthLifeCoreTests.SharedEnamelPropertyTests testTheEnamelOwnsItsSurfaceMapAgainAfterTheDomesHaveShared]' started.
Test Case '-[MouthLifeCoreTests.SharedEnamelPropertyTests testTheEnamelOwnsItsSurfaceMapAgainAfterTheDomesHaveShared]' passed (0.003 seconds).
Test Suite 'SharedEnamelPropertyTests' passed at 2026-12-28 13:27:06.964.
	 Executed 1 test, with 0 failures (0 unexpected) in 0.003 (0.003) seconds
Test Suite 'ShipInPictureTests' started at 2026-12-28 13:27:06.964.
Test Case '-[MouthLifeCoreTests.ShipInPictureTests testAWideScreenIsLeftAlone]' started.
Test Case '-[MouthLifeCoreTests.ShipInPictureTests testAWideScreenIsLeftAlone]' passed (0.018 seconds).
Test Case '-[MouthLifeCoreTests.ShipInPictureTests testTheShipStaysWholeOnAnUprightScreen]' started.
Test Case '-[MouthLifeCoreTests.ShipInPictureTests testTheShipStaysWholeOnAnUprightScreen]' passed (0.028 seconds).
Test Suite 'ShipInPictureTests' passed at 2026-12-28 13:27:07.011.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.046 (0.047) seconds
Test Suite 'SkyStarTests' started at 2026-12-28 13:27:07.011.
Test Case '-[MouthLifeCoreTests.SkyStarTests testAFewStarsAreLargeAndMostAreFaint]' started.
Test Case '-[MouthLifeCoreTests.SkyStarTests testAFewStarsAreLargeAndMostAreFaint]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SkyStarTests testStarsFillTheWholeSky]' started.
Test Case '-[MouthLifeCoreTests.SkyStarTests testStarsFillTheWholeSky]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SkyStarTests testTheTwinkleIsSlightAndStillUnderReduceMotion]' started.
Test Case '-[MouthLifeCoreTests.SkyStarTests testTheTwinkleIsSlightAndStillUnderReduceMotion]' passed (0.000 seconds).
Test Suite 'SkyStarTests' passed at 2026-12-28 13:27:07.012.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.000 (0.001) seconds
Test Suite 'SolidSignsTests' started at 2026-12-28 13:27:07.012.
Test Case '-[MouthLifeCoreTests.SolidSignsTests testEveryShapeIsTheWebsShape]' started.
Test Case '-[MouthLifeCoreTests.SolidSignsTests testEveryShapeIsTheWebsShape]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.SolidSignsTests testShapesOnTopStandProud]' started.
Test Case '-[MouthLifeCoreTests.SolidSignsTests testShapesOnTopStandProud]' passed (0.008 seconds).
Test Case '-[MouthLifeCoreTests.SolidSignsTests testTheShapesAreCutIntoTrianglesWithoutLoss]' started.
Test Case '-[MouthLifeCoreTests.SolidSignsTests testTheShapesAreCutIntoTrianglesWithoutLoss]' passed (0.004 seconds).
Test Suite 'SolidSignsTests' passed at 2026-12-28 13:27:07.026.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.014 (0.014) seconds
Test Suite 'SparesTests' started at 2026-12-28 13:27:07.026.
Test Case '-[MouthLifeCoreTests.SparesTests testSparesAreUsedAgainBeforeAnythingNewIsMade]' started.
Test Case '-[MouthLifeCoreTests.SparesTests testSparesAreUsedAgainBeforeAnythingNewIsMade]' passed (0.000 seconds).
Test Suite 'SparesTests' passed at 2026-12-28 13:27:07.026.
	 Executed 1 test, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'Sprint17SceneHarnessTests' started at 2026-12-28 13:27:07.026.
Test Case '-[MouthLifeCoreTests.Sprint17SceneHarnessTests testCloneBeforeFallbackSkipsProceduralChildrenWhenAvailable]' started.
Test Case '-[MouthLifeCoreTests.Sprint17SceneHarnessTests testCloneBeforeFallbackSkipsProceduralChildrenWhenAvailable]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.Sprint17SceneHarnessTests testStationaryAcidPoolsQueryGroundOnceAcrossSixtyFrames]' started.
Test Case '-[MouthLifeCoreTests.Sprint17SceneHarnessTests testStationaryAcidPoolsQueryGroundOnceAcrossSixtyFrames]' passed (0.000 seconds).
Test Suite 'Sprint17SceneHarnessTests' passed at 2026-12-28 13:27:07.027.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.001 (0.001) seconds
Test Suite 'StageAutoScrubToggleTests' started at 2026-12-28 13:27:07.027.
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testRBOnTheControllerTogglesAndItsLabelNamesTheWayBack]' started.
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testRBOnTheControllerTogglesAndItsLabelNamesTheWayBack]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testTheActionFlipsScrubAndKeepsMovementGoing]' started.
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testTheActionFlipsScrubAndKeepsMovementGoing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testTheCoordinatorStoresRetablesAndToastsTheWayBack]' started.
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testTheCoordinatorStoresRetablesAndToastsTheWayBack]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testTheHudShowsTheScrubOnPillAndTheAutoScrubPill]' started.
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testTheHudShowsTheScrubOnPillAndTheAutoScrubPill]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testTheKeyboardMouseAndControllerForwardTheAction]' started.
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testTheKeyboardMouseAndControllerForwardTheAction]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testToggleModeComesBackAndItsLatchGoesOff]' started.
Test Case '-[MouthLifeCoreTests.StageAutoScrubToggleTests testToggleModeComesBackAndItsLatchGoesOff]' passed (0.000 seconds).
Test Suite 'StageAutoScrubToggleTests' passed at 2026-12-28 13:27:07.034.
	 Executed 6 tests, with 0 failures (0 unexpected) in 0.007 (0.007) seconds
Test Suite 'StageControlsTests' started at 2026-12-28 13:27:07.034.
Test Case '-[MouthLifeCoreTests.StageControlsTests testA26MacMouseButtonNumbers]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testA26MacMouseButtonNumbers]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testA42WithNoKeyLSemiQuoteEQRAndCXZFireFlossSurgeAndScan]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testA42WithNoKeyLSemiQuoteEQRAndCXZFireFlossSurgeAndScan]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testA42WithNoKeyMovingWithKeysScrubsTheStickAndDPadDoNotRTScrubsWhileHeld]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testA42WithNoKeyMovingWithKeysScrubsTheStickAndDPadDoNotRTScrubsWhileHeld]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testA42WithNoKeyPPausesOnTheMac]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testA42WithNoKeyPPausesOnTheMac]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testA42WithNoKeyRBTurnsTheControllersAutoScrubOnAndTheKeyboardsStaysOn]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testA42WithNoKeyRBTurnsTheControllersAutoScrubOnAndTheKeyboardsStaysOn]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testAFreshPressAfterALetGoDoesNotBringBackAKeyStillDown]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testAFreshPressAfterALetGoDoesNotBringBackAKeyStillDown]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testALaneLetGoKeepsTheOtherLanes]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testALaneLetGoKeepsTheOtherLanes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testALetGoClearsTheMailboxBeforeTheNextMerge]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testALetGoClearsTheMailboxBeforeTheNextMerge]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testASticksHeldThroughALetGoStaysStillUntilCentred]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testASticksHeldThroughALetGoStaysStillUntilCentred]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testAutoScrubToggleRetablesAndEveryLetGoKeepsIt]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testAutoScrubToggleRetablesAndEveryLetGoKeepsIt]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testEveryMacLetGoTriggerReachesTheOwner]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testEveryMacLetGoTriggerReachesTheOwner]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testImmediateActionsFromAStoredTableChangeNoInput]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testImmediateActionsFromAStoredTableChangeNoInput]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testLeftShiftScrubsFromTheStoredTableAndRightShiftDoesNothing]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testLeftShiftScrubsFromTheStoredTableAndRightShiftDoesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testLegacyKeysLDoesNothingEFlossesARepeatDoesNothing]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testLegacyKeysLDoesNothingEFlossesARepeatDoesNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testLegendSignals]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testLegendSignals]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testMouseFourBoundToSurgeSurges]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testMouseFourBoundToSurgeSurges]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testRightClickBoundToFlossRaisesNoSecondFloss]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testRightClickBoundToFlossRaisesNoSecondFloss]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testRightClickInTheLegacyGapIsUnboundAndOtherButtonsTooUntilBound]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testRightClickInTheLegacyGapIsUnboundAndOtherButtonsTooUntilBound]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testSpaceScrubsWhileHeldAndEscPauses]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testSpaceScrubsWhileHeldAndEscPauses]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheMacMouseButtonsGoThroughTheTable]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheMacMouseButtonsGoThroughTheTable]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheRuntimeTableIsTheEffectiveTableUnderTheDefaultsInForce]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheRuntimeTableIsTheEffectiveTableUnderTheDefaultsInForce]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheShipOneTogglesRetableTheStage]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheShipOneTogglesRetableTheStage]' passed (0.006 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheStageReadsTheScrubModeInForceForItsOwnVersion]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheStageReadsTheScrubModeInForceForItsOwnVersion]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheToggleRetablesAndAReleaseAlwaysEndsTheHold]' started.
Test Case '-[MouthLifeCoreTests.StageControlsTests testTheToggleRetablesAndAReleaseAlwaysEndsTheHold]' passed (0.000 seconds).
Test Suite 'StageControlsTests' passed at 2026-12-28 13:27:07.054.
	 Executed 24 tests, with 0 failures (0 unexpected) in 0.019 (0.020) seconds
Test Suite 'StageLegendTests' started at 2026-12-28 13:27:07.054.
Test Case '-[MouthLifeCoreTests.StageLegendTests testAFilledGoalLineTranslatesByPatternInGermanAndJapanese]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testAFilledGoalLineTranslatesByPatternInGermanAndJapanese]' passed (0.016 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testMacPrintableKeysAreNormalisedLikeTheLearnedLabels]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testMacPrintableKeysAreNormalisedLikeTheLearnedLabels]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testSpokenNamesReadThePrintedLabelUnlessTheTableNamesIt]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testSpokenNamesReadThePrintedLabelUnlessTheTableNamesIt]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheGoalLineNamesKeysOnlyOnceAKeyboardOrControllerIsInUse]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheGoalLineNamesKeysOnlyOnceAKeyboardOrControllerIsInUse]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheHudTemplatesItsLegendsAndNamesNoKeys]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheHudTemplatesItsLegendsAndNamesNoKeys]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheLabelerGivesTheFixtureLabels]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheLabelerGivesTheFixtureLabels]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheLayoutIsReadOnlyByTheKeyLabelProvider]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheLayoutIsReadOnlyByTheKeyLabelProvider]' passed (0.172 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheMoveLegendIsTranslatedWholeThenFilled]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheMoveLegendIsTranslatedWholeThenFilled]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheMoveLegendNamesTheLiveKeysAndButtons]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheMoveLegendNamesTheLiveKeysAndButtons]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testThePadCaseOfTheV2TableReadsAYXAndRB]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testThePadCaseOfTheV2TableReadsAYXAndRB]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheTutorialDrawsTheLiveKeycaps]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheTutorialDrawsTheLiveKeycaps]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheTutorialKeycapsComeFromTheLiveTable]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheTutorialKeycapsComeFromTheLiveTable]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheZipPromptNamesTheLiveFlossSlot]' started.
Test Case '-[MouthLifeCoreTests.StageLegendTests testTheZipPromptNamesTheLiveFlossSlot]' passed (0.000 seconds).
Test Suite 'StageLegendTests' passed at 2026-12-28 13:27:07.251.
	 Executed 13 tests, with 0 failures (0 unexpected) in 0.196 (0.197) seconds
Test Suite 'StageLookTests' started at 2026-12-28 13:27:07.251.
Test Case '-[MouthLifeCoreTests.StageLookTests testAccrasFoldsAreAsShallowAsTheWebs]' started.
Test Case '-[MouthLifeCoreTests.StageLookTests testAccrasFoldsAreAsShallowAsTheWebs]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.StageLookTests testNoToothOfTheArchIsSunkInItsGumToAHalfMoon]' started.
Test Case '-[MouthLifeCoreTests.StageLookTests testNoToothOfTheArchIsSunkInItsGumToAHalfMoon]' passed (0.060 seconds).
Test Case '-[MouthLifeCoreTests.StageLookTests testTheClearedStreetWearsTheWebsPolish]' started.
Test Case '-[MouthLifeCoreTests.StageLookTests testTheClearedStreetWearsTheWebsPolish]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.StageLookTests testTheDyeMarksOnlyTheCollarACrownWears]' started.
Test Case '-[MouthLifeCoreTests.StageLookTests testTheDyeMarksOnlyTheCollarACrownWears]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StageLookTests testTheGroundUnderARowOfTeethIsGum]' started.
Test Case '-[MouthLifeCoreTests.StageLookTests testTheGroundUnderARowOfTeethIsGum]' passed (0.035 seconds).
Test Suite 'StageLookTests' passed at 2026-12-28 13:27:07.356.
	 Executed 5 tests, with 0 failures (0 unexpected) in 0.105 (0.105) seconds
Test Suite 'StagePadTests' started at 2026-12-28 13:27:07.356.
Test Case '-[MouthLifeCoreTests.StagePadTests testAStickHeldAtBaselineAlsoKeepsThePadUnarmed]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testAStickHeldAtBaselineAlsoKeepsThePadUnarmed]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testBaselineAndHeldControlsRequireAnObservedRelease]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testBaselineAndHeldControlsRequireAnObservedRelease]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testFastTapSurvivesUntilTheStepAndAliasesNeedBothReleased]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testFastTapSurvivesUntilTheStepAndAliasesNeedBothReleased]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testFlossAimIsLatchedOnTheFirstPendingEdge]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testFlossAimIsLatchedOnTheFirstPendingEdge]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testFreshMenuTakesPrecedenceOverGameplayInTheSameUpdate]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testFreshMenuTakesPrecedenceOverGameplayInTheSameUpdate]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testMenuHeldAtBaselineRequiresAllControlsToReturnToNeutral]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testMenuHeldAtBaselineRequiresAllControlsToReturnToNeutral]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testNewElementsAreReadAndTheLegacyTableIgnoresThem]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testNewElementsAreReadAndTheLegacyTableIgnoresThem]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testSimulationMergePreservesKeyboardAndPointerOwnership]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testSimulationMergePreservesKeyboardAndPointerOwnership]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testStickDeadzoneYAxisAndDpadOverride]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testStickDeadzoneYAxisAndDpadOverride]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StagePadTests testTriggerUsesExplicitHysteresisAndCombinesWithA]' started.
Test Case '-[MouthLifeCoreTests.StagePadTests testTriggerUsesExplicitHysteresisAndCombinesWithA]' passed (0.000 seconds).
Test Suite 'StagePadTests' passed at 2026-12-28 13:27:07.358.
	 Executed 10 tests, with 0 failures (0 unexpected) in 0.002 (0.002) seconds
Test Suite 'StageSkyTests' started at 2026-12-28 13:27:07.358.
Test Case '-[MouthLifeCoreTests.StageSkyTests testAnUntouchedDistrictIsDimmerAndASealedOneShowsThePictureAsPainted]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testAnUntouchedDistrictIsDimmerAndASealedOneShowsThePictureAsPainted]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageSkyTests testEveryCityHasThePaintedStripOfTheWebEdition]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testEveryCityHasThePaintedStripOfTheWebEdition]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.StageSkyTests testOnlyStationAuroraGivesUpItsFlatEarthAndStars]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testOnlyStationAuroraGivesUpItsFlatEarthAndStars]' passed (0.008 seconds).
Test Case '-[MouthLifeCoreTests.StageSkyTests testOnlyTheThreeJourneySkiesKeepACompactStripBehindDrawnBuildings]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testOnlyTheThreeJourneySkiesKeepACompactStripBehindDrawnBuildings]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageSkyTests testTheFarRowsHazeIsTheWebs]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testTheFarRowsHazeIsTheWebs]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StageSkyTests testThePaintedSkyStandsInForTheDrawnBandsSunAndWaterOnly]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testThePaintedSkyStandsInForTheDrawnBandsSunAndWaterOnly]' passed (0.007 seconds).
Test Case '-[MouthLifeCoreTests.StageSkyTests testTheScoreScreensHazeStartsPastTheMiddleOfTheBoard]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testTheScoreScreensHazeStartsPastTheMiddleOfTheBoard]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageSkyTests testTheTownsOfADistrictComeOnInFourStepsAndFullyOnceItIsSealed]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testTheTownsOfADistrictComeOnInFourStepsAndFullyOnceItIsSealed]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StageSkyTests testTorontosIslandComesDownToThePaintedWater]' started.
Test Case '-[MouthLifeCoreTests.StageSkyTests testTorontosIslandComesDownToThePaintedWater]' passed (0.005 seconds).
Test Suite 'StageSkyTests' passed at 2026-12-28 13:27:07.385.
	 Executed 9 tests, with 0 failures (0 unexpected) in 0.026 (0.026) seconds
Test Suite 'StardustSimTests' started at 2026-12-28 13:27:07.385.
Test Case '-[MouthLifeCoreTests.StardustSimTests testBonusSignsShareOnlyTheLedge]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testBonusSignsShareOnlyTheLedge]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testCueCrossingsTheClockAndTheTierRuleMatchTheWeb]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testCueCrossingsTheClockAndTheTierRuleMatchTheWeb]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testEveryForceAndFrameMatchesTheWeb]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testEveryForceAndFrameMatchesTheWeb]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testReduceMotionHoldsStillAndTheKillSwitchLatchesAsOnTheWeb]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testReduceMotionHoldsStillAndTheKillSwitchLatchesAsOnTheWeb]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testSeedsAndLayoutsMatchTheWeb]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testSeedsAndLayoutsMatchTheWeb]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheMetalKernelStepsAsTheCPUReferenceDoes]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheMetalKernelStepsAsTheCPUReferenceDoes]' passed (0.266 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheRestingPoseAndTheReferenceStepsMatchTheWeb]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheRestingPoseAndTheReferenceStepsMatchTheWeb]' passed (0.262 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheShapeTableIsTheWebs]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheShapeTableIsTheWebs]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheToothKeepsEveryMoteOutAfterEveryStepAndTheShapesForm]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheToothKeepsEveryMoteOutAfterEveryStepAndTheShapesForm]' passed (0.111 seconds).
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheTouchRuleMatchesTheWeb]' started.
Test Case '-[MouthLifeCoreTests.StardustSimTests testTheTouchRuleMatchesTheWeb]' passed (0.000 seconds).
Test Suite 'StardustSimTests' passed at 2026-12-28 13:27:08.027.
	 Executed 10 tests, with 0 failures (0 unexpected) in 0.642 (0.643) seconds
Test Suite 'StoreUpdateTests' started at 2026-12-28 13:27:08.027.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testAFailedLookupKeepsTheLastAnswerAndStillCountsAsTheDaysCheck]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testAFailedLookupKeepsTheLastAnswerAndStillCountsAsTheDaysCheck]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testANewerVersionShowsUntilItIsWavedAway]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testANewerVersionShowsUntilItIsWavedAway]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testANewVersionWaitsThreeDaysSoTheMacBuildIsLiveToo]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testANewVersionWaitsThreeDaysSoTheMacBuildIsLiveToo]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testIsNewerComparesNumberByNumber]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testIsNewerComparesNumberByNumber]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testParseLookupIgnoresAnythingElse]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testParseLookupIgnoresAnythingElse]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testParseLookupReadsTheListing]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testParseLookupReadsTheListing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testTheCheckRunsAtMostOnceADay]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testTheCheckRunsAtMostOnceADay]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testTheLiveListingMatchingThisBuildShowsNoNote]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testTheLiveListingMatchingThisBuildShowsNoNote]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testVersionPartsAcceptsOneToFourWholeNumbers]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testVersionPartsAcceptsOneToFourWholeNumbers]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testWhatIsKeptStaysOnThisDevice]' started.
Test Case '-[MouthLifeCoreTests.StoreUpdateTests testWhatIsKeptStaysOnThisDevice]' passed (0.000 seconds).
Test Suite 'StoreUpdateTests' passed at 2026-12-28 13:27:08.029.
	 Executed 10 tests, with 0 failures (0 unexpected) in 0.002 (0.002) seconds
Test Suite 'SwapSticksTests' started at 2026-12-28 13:27:08.029.
Test Case '-[MouthLifeCoreTests.SwapSticksTests testArmingChecksEachStickAgainstItsJob]' started.
Test Case '-[MouthLifeCoreTests.SwapSticksTests testArmingChecksEachStickAgainstItsJob]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SwapSticksTests testTheFixedStickRowsReadTheStickTheGuideGivesThem]' started.
Test Case '-[MouthLifeCoreTests.SwapSticksTests testTheFixedStickRowsReadTheStickTheGuideGivesThem]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SwapSticksTests testTheOptionIsStoredAndOffered]' started.
Test Case '-[MouthLifeCoreTests.SwapSticksTests testTheOptionIsStoredAndOffered]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SwapSticksTests testTheSamplerMovesWithTheRightStickWhenSwapped]' started.
Test Case '-[MouthLifeCoreTests.SwapSticksTests testTheSamplerMovesWithTheRightStickWhenSwapped]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.SwapSticksTests testTheStageRouteAndTheScreenReadTheOption]' started.
Test Case '-[MouthLifeCoreTests.SwapSticksTests testTheStageRouteAndTheScreenReadTheOption]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.SwapSticksTests testWhichStickMovesAndWhichAims]' started.
Test Case '-[MouthLifeCoreTests.SwapSticksTests testWhichStickMovesAndWhichAims]' passed (0.000 seconds).
Test Suite 'SwapSticksTests' passed at 2026-12-28 13:27:08.032.
	 Executed 6 tests, with 0 failures (0 unexpected) in 0.002 (0.003) seconds
Test Suite 'ToothArchLayoutTests' started at 2026-12-28 13:27:08.032.
Test Case '-[MouthLifeCoreTests.ToothArchLayoutTests testEveryToothStandsOnceInOrder]' started.
Test Case '-[MouthLifeCoreTests.ToothArchLayoutTests testEveryToothStandsOnceInOrder]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.ToothArchLayoutTests testNoTwoCrownsOverlapAndEveryToothStaysOnTheChart]' started.
Test Case '-[MouthLifeCoreTests.ToothArchLayoutTests testNoTwoCrownsOverlapAndEveryToothStaysOnTheChart]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.ToothArchLayoutTests testTheArchesMirrorEachOther]' started.
Test Case '-[MouthLifeCoreTests.ToothArchLayoutTests testTheArchesMirrorEachOther]' passed (0.000 seconds).
Test Suite 'ToothArchLayoutTests' passed at 2026-12-28 13:27:08.034.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.001 (0.002) seconds
Test Suite 'TutorialEditionTests' started at 2026-12-28 13:27:08.034.
Test Case '-[MouthLifeCoreTests.TutorialEditionTests testAnEarlierEditionIsOfferedAgain]' started.
Test Case '-[MouthLifeCoreTests.TutorialEditionTests testAnEarlierEditionIsOfferedAgain]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.TutorialEditionTests testTheCurrentEditionCountsAsUsual]' started.
Test Case '-[MouthLifeCoreTests.TutorialEditionTests testTheCurrentEditionCountsAsUsual]' passed (0.000 seconds).
Test Suite 'TutorialEditionTests' passed at 2026-12-28 13:27:08.034.
	 Executed 2 tests, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'WatchFixtureTests' started at 2026-12-28 13:27:08.034.
Test Case '-[MouthLifeCoreTests.WatchFixtureTests testEveryWearWordExistsInEveryLanguage]' started.
Test Case '-[MouthLifeCoreTests.WatchFixtureTests testEveryWearWordExistsInEveryLanguage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchFixtureTests testTheFixtureCoversThePlannedCases]' started.
Test Case '-[MouthLifeCoreTests.WatchFixtureTests testTheFixtureCoversThePlannedCases]' passed (0.025 seconds).
Test Case '-[MouthLifeCoreTests.WatchFixtureTests testTheFixtureFileIsCurrent]' started.
Test Case '-[MouthLifeCoreTests.WatchFixtureTests testTheFixtureFileIsCurrent]' passed (0.034 seconds).
Test Case '-[MouthLifeCoreTests.WatchFixtureTests testTheSystemDefaultPairsSayWhatSwiftPicks]' started.
Test Case '-[MouthLifeCoreTests.WatchFixtureTests testTheSystemDefaultPairsSayWhatSwiftPicks]' passed (0.000 seconds).
Test Suite 'WatchFixtureTests' passed at 2026-12-28 13:27:08.093.
	 Executed 4 tests, with 0 failures (0 unexpected) in 0.059 (0.059) seconds
Test Suite 'WatchReceiptStoreTests' started at 2026-12-28 13:27:08.093.
Test Case '-[MouthLifeCoreTests.WatchReceiptStoreTests testDamagedCopiesRespectEraseCutoffWithoutBlockingNewDeliveries]' started.
Test Case '-[MouthLifeCoreTests.WatchReceiptStoreTests testDamagedCopiesRespectEraseCutoffWithoutBlockingNewDeliveries]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchReceiptStoreTests testLostLedgerAndFiftyNewerPaymentsCannotChangeTheOriginalAnswer]' started.
Test Case '-[MouthLifeCoreTests.WatchReceiptStoreTests testLostLedgerAndFiftyNewerPaymentsCannotChangeTheOriginalAnswer]' passed (0.016 seconds).
Test Case '-[MouthLifeCoreTests.WatchReceiptStoreTests testMalformedPrimaryRecoversLegacyAnswerAndRepairsBothCopies]' started.
Test Case '-[MouthLifeCoreTests.WatchReceiptStoreTests testMalformedPrimaryRecoversLegacyAnswerAndRepairsBothCopies]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.WatchReceiptStoreTests testRelaunchAtEveryPersistenceBoundaryPaysAndAcknowledgesOnce]' started.
Test Case '-[MouthLifeCoreTests.WatchReceiptStoreTests testRelaunchAtEveryPersistenceBoundaryPaysAndAcknowledgesOnce]' passed (0.001 seconds).
Test Suite 'WatchReceiptStoreTests' passed at 2026-12-28 13:27:08.114.
	 Executed 4 tests, with 0 failures (0 unexpected) in 0.021 (0.021) seconds
Test Suite 'WatchRitualTests' started at 2026-12-28 13:27:08.114.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testABrushEndedFromAPauseEndedAtThePause]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testABrushEndedFromAPauseEndedAtThePause]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAFullRitualTapsAtEveryChangeAndEndsWithAFullBrush]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAFullRitualTapsAtEveryChangeAndEndsWithAFullBrush]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testALateTickPlaysOneCueNotABacklog]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testALateTickPlaysOneCueNotABacklog]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAStageEndedFromAPauseEndedAtThePause]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAStageEndedFromAPauseEndedAtThePause]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAStartCardLeftTooLongFinishesTheBrush]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAStartCardLeftTooLongFinishesTheBrush]' passed (0.011 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAStartCardSurvivesACheckpoint]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAStartCardSurvivesACheckpoint]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAStartCardWaitsForItsTap]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAStartCardWaitsForItsTap]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAWatchBrushIsFullFromTheSameGraceAsThePhone]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testAWatchBrushIsFullFromTheSameGraceAsThePhone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testDoneOrSkipWhilePausedLandsOnTheNextStartCard]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testDoneOrSkipWhilePausedLandsOnTheNextStartCard]' passed (0.007 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testEndKeepsNothingInTheFirstTwentySecondsOfBrushing]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testEndKeepsNothingInTheFirstTwentySecondsOfBrushing]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testEveryWatchWordExistsInEveryLanguage]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testEveryWatchWordExistsInEveryLanguage]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testFlossCanBeStartedEarlyWhileBrushing]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testFlossCanBeStartedEarlyWhileBrushing]' passed (0.006 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testFlossWaitsForTheWholeBrush]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testFlossWaitsForTheWholeBrush]' passed (0.039 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testPauseStopsTheClockAndBadTicksAreIgnored]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testPauseStopsTheClockAndBadTicksAreIgnored]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testRecordsSurviveTheTripAsADictionary]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testRecordsSurviveTheTripAsADictionary]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testRinseRunsOnlyWhenTheGrownUpTurnedItOn]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testRinseRunsOnlyWhenTheGrownUpTurnedItOn]' passed (0.004 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testSettingsRevisionKeepsRisingWhenTheClockGoesBack]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testSettingsRevisionKeepsRisingWhenTheClockGoesBack]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testSkipAndEndRecordWhatWasLeftOut]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testSkipAndEndRecordWhatWasLeftOut]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testTheBigCountdownShowsOnlyWhenTheWristTapsIt]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testTheBigCountdownShowsOnlyWhenTheWristTapsIt]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testTheFaceCanLookAheadForTheDimmedScreen]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testTheFaceCanLookAheadForTheDimmedScreen]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testThePhonePaysEachWatchBrushOnceWithTheSameFairRules]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testThePhonePaysEachWatchBrushOnceWithTheSameFairRules]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testThePhoneReservesBeforePayingAndKeepsToItsOwnRinseSetting]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testThePhoneReservesBeforePayingAndKeepsToItsOwnRinseSetting]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testThePhonesVoiceSwitchReachesTheWatch]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testThePhonesVoiceSwitchReachesTheWatch]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchRitualTests testTheRecordKnowsWhenTheBrushingItselfEnded]' started.
Test Case '-[MouthLifeCoreTests.WatchRitualTests testTheRecordKnowsWhenTheBrushingItselfEnded]' passed (0.004 seconds).
Test Suite 'WatchRitualTests' passed at 2026-12-28 13:27:08.223.
	 Executed 24 tests, with 0 failures (0 unexpected) in 0.108 (0.109) seconds
Test Suite 'WatchSessionTests' started at 2026-12-28 13:27:08.223.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testABrushCutShortDuringFlossIsSentWhenItIsTooOldToResume]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testABrushCutShortDuringFlossIsSentWhenItIsTooOldToResume]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testABrushPausedInMemoryForHalfAnHourIsSentDatedAtThePause]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testABrushPausedInMemoryForHalfAnHourIsSentDatedAtThePause]' passed (0.005 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testACheckpointResumesPausedAtTheTimeItWasSavedWithinThirtyMinutes]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testACheckpointResumesPausedAtTheTimeItWasSavedWithinThirtyMinutes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testALongGapCountsAtMostTwoAndAHalfSeconds]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testALongGapCountsAtMostTwoAndAHalfSeconds]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAnAckForTheShownBrushIsShown]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAnAckForTheShownBrushIsShown]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAPauseShorterThanHalfAnHourStillResumes]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAPauseShorterThanHalfAnHourStillResumes]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAPauseTapAsTheRitualEndsRunsNothing]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAPauseTapAsTheRitualEndsRunsNothing]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAQuadrantTickTapsAndSaysItsNumber]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAQuadrantTickTapsAndSaysItsNumber]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAStageEndingDisarmsAControlArmedForIt]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAStageEndingDisarmsAControlArmedForIt]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAStaleStartCardOnLoadIsFinishedAndQueued]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testAStaleStartCardOnLoadIsFinishedAndQueued]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testBrushingPausedOvernightIsDropped]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testBrushingPausedOvernightIsDropped]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testCloseGoesBackToReadyAndTheRuntimeEndingPausesAndKeeps]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testCloseGoesBackToReadyAndTheRuntimeEndingPausesAndKeeps]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testDoneEarnsTheBonusAndSkipDoesNot]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testDoneEarnsTheBonusAndSkipDoesNot]' passed (0.002 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testEarlyFlossUnderTwentySecondsStartsFlossAtOnce]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testEarlyFlossUnderTwentySecondsStartsFlossAtOnce]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testEndAfterTwentySecondsKeepsAGoodTryForThePhone]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testEndAfterTwentySecondsKeepsAGoodTryForThePhone]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testEndUnderTwentySecondsDropsTheBrush]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testEndUnderTwentySecondsDropsTheBrush]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testEveryCueHasItsWristTap]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testEveryCueHasItsWristTap]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testGoingAwayWithoutTheRuntimePausesOnlyARunningBrush]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testGoingAwayWithoutTheRuntimePausesOnlyARunningBrush]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testNextSkipAndEndNeedASecondTapAndTheArmTimesOut]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testNextSkipAndEndNeedASecondTapAndTheArmTimesOut]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testOlderSettingsAreIgnored]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testOlderSettingsAreIgnored]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testPauseLetsTheRuntimeGoAndSavesACheckpoint]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testPauseLetsTheRuntimeGoAndSavesACheckpoint]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testResumeExpiryKeepsCompletedStagesAtTheCheckpointOrEarlierPause]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testResumeExpiryKeepsCompletedStagesAtTheCheckpointOrEarlierPause]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testResumeRechecksTheSavedDeadlineAfterLoadingJustInTime]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testResumeRechecksTheSavedDeadlineAfterLoadingJustInTime]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testStaleWaitExpiresOnOpenControlsAndKeepsSettingsWorking]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testStaleWaitExpiresOnOpenControlsAndKeepsSettingsWorking]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testStaleWaitExpiresOnSecondSkipTapAndClearsArmedAndControls]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testStaleWaitExpiresOnSecondSkipTapAndClearsArmedAndControls]' passed (0.001 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testStartBeginsABrushWithATapTheWordAndTheClock]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testStartBeginsABrushWithATapTheWordAndTheClock]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testTheOutboxKeepsTheNewestFiftyAMonthAtMostWithoutDuplicates]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testTheOutboxKeepsTheNewestFiftyAMonthAtMostWithoutDuplicates]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSessionTests testThePhonesVoiceSwitchSilencesTheWordsNotTheTaps]' started.
Test Case '-[MouthLifeCoreTests.WatchSessionTests testThePhonesVoiceSwitchSilencesTheWordsNotTheTaps]' passed (0.000 seconds).
Test Suite 'WatchSessionTests' passed at 2026-12-28 13:27:08.242.
	 Executed 28 tests, with 0 failures (0 unexpected) in 0.018 (0.019) seconds
Test Suite 'WatchSongGateTests' started at 2026-12-28 13:27:08.242.
Test Case '-[MouthLifeCoreTests.WatchSongGateTests testAFailedTryWaitsFiveSecondsAndKeepsBeingRetried]' started.
Test Case '-[MouthLifeCoreTests.WatchSongGateTests testAFailedTryWaitsFiveSecondsAndKeepsBeingRetried]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSongGateTests testANewInterruptionBlocksAgainAndItsEndClearsTheWait]' started.
Test Case '-[MouthLifeCoreTests.WatchSongGateTests testANewInterruptionBlocksAgainAndItsEndClearsTheWait]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WatchSongGateTests testAPressTriesAgainWhenTheSystemNeverSaidTheInterruptionEnded]' started.
Test Case '-[MouthLifeCoreTests.WatchSongGateTests testAPressTriesAgainWhenTheSystemNeverSaidTheInterruptionEnded]' passed (0.000 seconds).
Test Suite 'WatchSongGateTests' passed at 2026-12-28 13:27:08.242.
	 Executed 3 tests, with 0 failures (0 unexpected) in 0.000 (0.000) seconds
Test Suite 'WidgetSnapshotTests' started at 2026-12-28 13:27:08.242.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testABrushJustPastMidnightLeavesTheDaysBrushesAskedFor]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testABrushJustPastMidnightLeavesTheDaysBrushesAskedFor]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testAnEarlyMorningBrushIsTodaysEvenBeforeFive]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testAnEarlyMorningBrushIsTodaysEvenBeforeFive]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testAnEarlyMorningTimeThatHasPassedMakesTheBrushDue]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testAnEarlyMorningTimeThatHasPassedMakesTheBrushDue]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testFileRoundTripAndVersionGuard]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testFileRoundTripAndVersionGuard]' passed (0.003 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testFourStatesAndTheGoodTryRule]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testFourStatesAndTheGoodTryRule]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testNextBrushFollowsTheReminderRuleAndNeverLooksLate]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testNextBrushFollowsTheReminderRuleAndNeverLooksLate]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testSnapshotKeepsTwoWeeksOfNonEmptyDaysAndTheLanguage]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testSnapshotKeepsTwoWeeksOfNonEmptyDaysAndTheLanguage]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTheHappyToothAndADueBrushNeverMeet]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTheHappyToothAndADueBrushNeverMeet]' passed (0.015 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTheToothDoesNotSmileForANightBrushWhoseFlossRanPastFive]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTheToothDoesNotSmileForANightBrushWhoseFlossRanPastFive]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTimelineIsNowThenMidnightsAndBrushTimes]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTimelineIsNowThenMidnightsAndBrushTimes]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTodayRollsOverAtMidnightWithoutTheApp]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTodayRollsOverAtMidnightWithoutTheApp]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTodayStatusIsDueNextOrAllDoneNeverLate]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testTodayStatusIsDueNextOrAllDoneNeverLate]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testToothMoodFollowsTheDayFromFiveToFive]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testToothMoodFollowsTheDayFromFiveToFive]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testWeekIsSevenDaysOldestFirstTodayLast]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testWeekIsSevenDaysOldestFirstTodayLast]' passed (0.000 seconds).
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testWordsExistInEveryLanguageAndNeverScold]' started.
Test Case '-[MouthLifeCoreTests.WidgetSnapshotTests testWordsExistInEveryLanguageAndNeverScold]' passed (0.004 seconds).
Test Suite 'WidgetSnapshotTests' passed at 2026-12-28 13:27:08.267.
	 Executed 15 tests, with 0 failures (0 unexpected) in 0.024 (0.025) seconds
Test Suite 'MouthLifeCoreTests.xctest' passed at 2026-12-28 13:27:08.267.
	 Executed 946 tests, with 0 failures (0 unexpected) in 213.087 (213.134) seconds
Test Suite 'All tests' passed at 2026-12-28 13:27:08.267.
	 Executed 946 tests, with 0 failures (0 unexpected) in 213.087 (213.135) seconds
A14-modes swift autoRepeatFire world_1: steps 8407 (hold 7224), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 21 times
A14-modes swift autoRepeatFire world_2: steps 7937 (hold 7359), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 19 times
A14-modes swift autoRepeatFire world_3: steps 7301 (hold 7195), care warnings 5 (hold 4), care bonus 125 (hold 150), Surge fired 20 times
A14-modes swift autoRepeatFire world_4: steps 7525 (hold 7112), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 20 times
A14-modes swift autoRepeatFire world_5: steps 7989 (hold 7732), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 20 times
A14-modes swift autoRepeatFire pulp_rescue: steps 4363 (hold 4077), care warnings 5 (hold 6), care bonus 125 (hold 100), Surge fired 9 times
A14-auto swift world_1: steps 7746 (hold 7224), care warnings 0 (hold 0), care bonus 250 (hold 250), gum irritation 0.0 (hold 0.0)
A14-auto swift world_2: steps 8469 (hold 7359), care warnings 0 (hold 0), care bonus 250 (hold 250), gum irritation 0.0 (hold 0.0)
A14-auto swift world_3: steps 8487 (hold 7195), care warnings 5 (hold 4), care bonus 125 (hold 150), gum irritation 0.0 (hold 0.0)
A14-auto swift world_4: steps 8780 (hold 7112), care warnings 0 (hold 0), care bonus 250 (hold 250), gum irritation 0.0 (hold 0.0)
A14-auto swift world_5: steps 9147 (hold 7732), care warnings 0 (hold 0), care bonus 250 (hold 250), gum irritation 0.0 (hold 0.0)
A14-auto swift pulp_rescue: steps 4435 (hold 4077), care warnings 6 (hold 6), care bonus 100 (hold 100), gum irritation 0.0 (hold 0.0)
A14-modes swift toggle world_1: steps 7172 (hold 7224), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 21 times
A14-modes swift toggle world_2: steps 8377 (hold 7359), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 21 times
A14-modes swift toggle world_3: steps 7422 (hold 7195), care warnings 4 (hold 4), care bonus 150 (hold 150), Surge fired 19 times
A14-modes swift toggle world_4: steps 7324 (hold 7112), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 19 times
A14-modes swift toggle world_5: steps 7769 (hold 7732), care warnings 0 (hold 0), care bonus 250 (hold 250), Surge fired 20 times
A14-modes swift toggle pulp_rescue: steps 4077 (hold 4077), care warnings 6 (hold 6), care bonus 100 (hold 100), Surge fired 10 times
A8 seal reachability swift world_1: steps 1790, Surge fired 5 times
A8 seal reachability swift world_2: steps 2351, Surge fired 6 times
A8 seal reachability swift world_3: steps 2047, Surge fired 6 times
A8 seal reachability swift world_4: steps 4143, Surge fired 6 times
A8 seal reachability swift world_5: steps 4794, Surge fired 8 times
◇ Test run started.
↳ Testing Library Version: 2503
↳ Target Platform: arm64e-apple-macos14.0
✔ Test run with 0 tests in 0 suites passed after 0.001 seconds.
◇ Test run started.
↳ Testing Library Version: 2503
↳ Target Platform: arm64e-apple-macos14.0
✔ Test run with 0 tests in 0 suites passed after 0.001 seconds.
◇ Test run started.
↳ Testing Library Version: 2503
↳ Target Platform: arm64e-apple-macos14.0
✔ Test run with 0 tests in 0 suites passed after 0.001 seconds.
```

</details>

### `npx vite-node scripts/stage-map.ts --print world_6`

```text

world_6  Geyser Reef  (64 x 32)  start 32,23.5 facing -1.57 rad
   0         1         2         3         4         5         6   
 0 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 1 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 2 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 3 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 4 ~~~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~~~~~~~~~~
 5 ~~~.................###..................###.................~~~
 6 ~~~.................###..................###.................~~~
 7 ~~~.................===..................===.................~~~
 8 ~~~.................===...b...........b..===....x.........b..~~~
 9 ~~~...h.............===.........h........===.................~~~
10 ~~~..........h.....2===2................4===4........h.......~~~
11 ~~~.................===..................===.................~~~
12 ~~~.................===..................===.................~~~
13 ~~~.................###..................###.................~~~
14 ~~~.................###..................###.................~~~
15 ~~~........############..o..########..o..############........~~~
16 ~~~....o...############.....########.....############....o...~~~
17 ~~~.................###..................###.................~~~
18 ~~~.................###..................###.................~~~
19 ~~~.................===.........x........===.................~~~
20 ~~~.................===..................===.................~~~
21 ~~~.................===..................===.................~~~
22 ~~~........h.......1===1..h...........h.3===3......h.........~~~
23 ~~~...b.............===.........S........===..............h..~~~
24 ~~~.............x...===..................===.................~~~
25 ~~~.................###..................###.................~~~
26 ~~~.................###..................###.................~~~
27 ~~~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~~~~~~~~~~
28 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
29 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
30 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
31 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
zones: 2.5-21.3 | 21.3-42.7 | 42.7-61.5   helpers per zone: 3/3/3
walking regions holding helpers or sugar: 3
everything can be reached (walk + floss)
```

### `npx vite-node scripts/stage-map.ts --print world_8`

```text

world_8  Prism Vault  (64 x 32)  start 10,25.18 facing -1.57 rad
   0         1         2         3         4         5         6   
 0 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 1 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 2 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 3 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 4 ~~~~~~~~~~~~~~~~~~##~~~~~~~~~~~~~~~~~~~~~~~~##~~~~~~~~~~~~~~~~~~
 5 ~~~...............##........................##...............~~~
 6 ~~~...............##........................##...............~~~
 7 ~~~...............==...o....................##...............~~~
 8 ~~~...h....x......==..............x.....h...##...h...........~~~
 9 ~~~...............==........................##...............~~~
10 ~~~..............1==1.......h...............##...............~~~
11 ~~~...............==........................##...............~~~
12 ~~~...............==.............b..........##...............~~~
13 ~~~...........h...##........................##........h......~~~
14 ~~~...............##..................2.....##...............~~~
15 ~~~...............#################======#####...............~~~
16 ~~~...............#################======#####...............~~~
17 ~~~...............##..................2.....##...............~~~
18 ~~~...............##........................##....o.......x..~~~
19 ~~~...............##....o...................==...............~~~
20 ~~~.......h.......##........................==...............~~~
21 ~~~...............##........................==...............~~~
22 ~~~...............##..........h............3==3......b.......~~~
23 ~~~............o..##........................==...........h...~~~
24 ~~~...b...........##...h............x...b...==...............~~~
25 ~~~.......S.......##........................##...............~~~
26 ~~~...............##........................##...............~~~
27 ~~~~~~~~~~~~~~~~~~##~~~~~~~~~~~~~~~~~~~~~~~~##~~~~~~~~~~~~~~~~~~
28 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
29 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
30 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
31 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
zones: 2.5-19 | 19-45 | 45-61.5   helpers per zone: 3/4/3
walking regions holding helpers or sugar: 4
everything can be reached (walk + floss)
```

### `npx vite-node scripts/stage-map.ts --print world_7`

```text

world_7  Lantern Canals  (64 x 32)  start 9,7.4 facing 1.57 rad
   0         1         2         3         4         5         6   
 0 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 1 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 2 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 3 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 4 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 5 ~~~..............|............................|..............~~~
 6 ~~~..............|............................|..............~~~
 7 ~~~......S.....h.|..............x.............o.......h...b..~~~
 8 ~~~..............|.b...h......................|..............~~~
 9 ~~~..............|.....................4......|..............~~~
10 ~~~.......1......|..............####======####################~~
11 ~~#####======#######################======####################~~
12 ~~#####======####################......4......|..............~~~
13 ~~~.......1......|.............##.............|..............~~~
14 ~~~..............|.............##.............|..............~~~
15 ~~~..............|.............##...o......h..|..x........h..~~~
16 ~~~...h........x.|...h.....o...##.............|..............~~~
17 ~~~..............|.............##.............|..............~~~
18 ~~~..............|.............##.............|.......3......~~~
19 ~~~..............|.......2.....####################======#####~~
20 ~~####################======#######################======#####~~
21 ~~####################======####..............|.......3......~~~
22 ~~~..............|.......2....................|..............~~~
23 ~~~..............|...........................b|..............~~~
24 ~~~..b....h......|o.............h.......x.....|..h...........~~~
25 ~~~..............|............................|..............~~~
26 ~~~..............|............................|..............~~~
27 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
28 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
29 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
30 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
31 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
zones: 2.5-17.5 | 17.5-46.5 | 46.5-61.5   helpers per zone: 3/4/3
walking regions holding helpers or sugar: 4
everything can be reached (walk + floss)
```

### `npm test --prefix windows`

<details>
<summary>tip28-windows.log</summary>

```text

> mouthlife-windows-qa@0.1.3 test
> node --test assets.verify.cjs build.verify.cjs main.verify.cjs msix/identity.verify.cjs msix/stage.verify.cjs msix/package-check.verify.cjs

✔ only local files are served and typical media requests support byte ranges (26.818ms)
Removed Electron leftovers: resources/default_app.asar, version
ELECTRON_BUILDER_NSIS_DIR=/tmp/mouthlife-nsis-cache-WtL91k/nsis@1.2.1/nsis-bundle-3.12-abcde/windows for this build, so electron-builder runs /tmp/mouthlife-nsis-cache-WtL91k/nsis@1.2.1/nsis-bundle-3.12-abcde/windows/Bin/makensis.exe
ELECTRON_BUILDER_NSIS_DIR=/tmp/mouthlife-nsis-cache-WtL91k/nsis@1.2.1/nsis-bundle-3.12-abcde/windows for this build, so electron-builder runs /tmp/mouthlife-nsis-cache-WtL91k/nsis@1.2.1/nsis-bundle-3.12-abcde/windows/Bin/makensis.exe
✔ the NSIS build removes Electron's default app and version file before the installer is made (6.848958ms)
✔ the NSIS build stops if the unpacked app still has Electron or installer leftovers (2.888417ms)
✔ the NSIS build loads and names its commit from a git archive without Git (90.644708ms)
✔ the NSIS build names the checkout commit when Git is available (53.363041ms)
✔ every package the Windows scripts require is pinned in package.json and the lockfile (1.552042ms)
✔ the NSIS QA installer keeps its product name and version (0.375375ms)
✔ layout.cjs exports its helpers before it runs, so build.cjs gets them when layout.cjs loads it (63.09925ms)
✔ on Windows the NSIS build finds the toolset electron-builder downloaded and its makensis.exe (2.342792ms)
✔ the NSIS build leaves ELECTRON_BUILDER_NSIS_DIR alone off Windows or when it is already set (1.426667ms)
✔ the NSIS build stops with a clear message when the toolset has no makensis.exe (3.23875ms)
✔ the NSIS build sets ELECTRON_BUILDER_NSIS_DIR only while electron-builder runs (1.490291ms)
✔ electron-builder 26.18 resolves the NSIS toolset through makensis.cmd from its own app-builder-lib (174.901708ms)
✔ electron-builder's own Windows lookup gives build.cjs the toolset folder with Bin\makensis.exe (369.56675ms)
✔ the game may copy, go full screen and keep the screen on, and nothing else (20.112041ms)
✔ Ctrl + / Ctrl - / Ctrl 0 zoom the page without a menu bar, within limits (1.042875ms)
✔ only the game page itself may load again (1.144083ms)
✔ a renderer crash retries once and gives a native error if the renderer exits again (1.071958ms)
✔ a repeated initial load failure shows the native error without a retry loop (0.662167ms)
✔ verified MSIX uses its LocalState profile and suggests an external Downloads directory (1.373417ms)
✔ MSIX uses the ordinary picker if Downloads is invalid or within the package family (7.676ms)
✔ NSIS retains its profile and its Downloads override (0.907042ms)
✔ evidence failure does not affect startup, request replies, or Save As (1.603416ms)
✔ an identity mismatch or unavailable assets still prevents startup (0.916917ms)
✔ scratch and Store package families keep saves in LocalState and backups outside package data (5.299958ms)
✔ the NSIS QA build and a scratch package never ask about Store updates (3.117958ms)
✔ a Store package asks the website once a day and names a newer version as Settings does (2.994ms)
✔ the Store check reaches the one website address in its own session, and the game still cannot (1.101167ms)
✔ any failure is silent, keeps the last answer and still waits a day (8.748167ms)
✔ the host answers only a GET at its Store address; other ~ paths are not files (0.945417ms)
✔ the Store page opens only from the Store package, and only through the authored list (1.969125ms)
✔ the Store page in outbound.json is the Store profile's product (0.881709ms)
✔ publisher ID and package family name follow the Windows algorithm (1.134125ms)
✔ every computed family satisfies the identity pattern main.cjs enforces (2.186209ms)
✔ the checked-in scratch profile is complete and records its own family (0.130125ms)
✔ the Store profile refuses placeholders and a family that differs from Partner Center (0.910125ms)
✔ identity values are validated before any manifest is rendered (1.476375ms)
✔ the template renders well-formed XML with every placeholder filled (1.615583ms)
✔ template placeholders and rendered values are strict (0.462ms)
✔ the scratch and Store profiles never collide (0.4435ms)
✔ the XML checker rejects malformed documents (0.153542ms)
✔ the unpacked MSIX matches the verified layout and the staged inputs file by file (191.340916ms)
✔ a package that differs from the layout or the staged identity is refused (200.601458ms)
✔ scratch staging collects every package input with a content hash manifest (230.145708ms)
✔ only a web build run by staging inherits the checkout revision (565.951375ms)
✔ staging is reproducible and replaces stale output (430.976875ms)
✔ tiles have the required MSIX sizes and come from the shipped icon (111.010333ms)
✔ tiles stay under the certification kit image limit and decode to the resampled pixels (412.851958ms)
✔ the tile deflate round-trips through zlib, including long runs and empty input (3.83375ms)
✔ secret-looking files stop staging (664.8485ms)
✔ the Store profile cannot stage with placeholders and stages once filled (275.273458ms)
✔ a test web build is never staged for the Store (129.054291ms)
✔ the Store package is staged only from committed source (866.260958ms)
✔ staging refuses unsafe output directories (2.614458ms)
✔ staging leaves an unrecognized nonempty output directory intact (56.987791ms)
✔ the assembled Windows layout is checked against the staged inputs (139.391375ms)
✔ tracked Windows packaging files hold no signing material and ignore it locally (41.318084ms)
✔ a source archive without Git lists the same packaging files and names its commit (39.580875ms)
✔ the web build and staging read the archive revision that git archive writes (59.078542ms)
✔ Electron files that electron-builder keeps for a custom archive are removed from the layout (1.149584ms)
✔ the Windows-side script builds, packs and certifies without secrets on the command line (0.202125ms)
✔ the Windows-side script runs in Windows PowerShell 5.1 and writes JSON without a BOM (0.303042ms)
ℹ tests 62
ℹ suites 0
ℹ pass 62
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4135.081542
```

</details>
