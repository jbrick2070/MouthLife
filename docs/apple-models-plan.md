# MouthLife on Apple: the new 3D models and textures in the flat game

> **Built since this plan:** the Apple app now bundles models (`native-apple/MouthLifeApp/AppleModels/`), and work is on `master`, not an `apple-models` branch.

Plan written 2026-12-17 and agreed the same day with agy (Gemini 4 Neon, read-only review of this file
against the code). It covers the native Apple app (`native-apple/`: iPhone, iPad, Mac). The watch and the
widgets keep their flat drawings. Work happens on the `apple-models` branch.

## 1. Where things stand

- The Apple app draws everything in code. Its city skyline is a flat colour drawing on a leaning
  plane (`CitySkylineBuilder.swift`), the endings push that drawing out into a relief
  (`CityFinaleScene.swift`), and teeth, germs, crystals and HYDRA-1 come from
  `ProceduralMeshBuilder.swift`. The app bundles no model or texture files.
- The VR edition already ships finished files made from the Meshy models:

  | Files | What | Size |
  |---|---|---|
  | `src/quest/assets/ride/<city>.mlk` + `.webp` | Each city's landmarks, trees, boats and tooth characters, a near and a far copy of each, one 2048 x 2048 picture per city | 14 MB |
  | `src/quest/assets/props/*.mlp` (+ `.webp`) | Street props: lamp, gate, vending machine, canoe, riverboat, water tower, satellite, sugar cubes, wrapped sweet | 3.2 MB |
  | `src/quest/assets/mouth/teeth.mlk` | Four tooth crowns and a gum ridge, painted by the enamel shader | 0.1 MB |
  | `src/quest/assets/street/plaque_film.webp` | Plaque relief (Tatami) | 17 KB |

- Every model is sized to fit a box one unit across, stands on y = 0 and is centred on x and z.
- Triangles per city file, near and far copies together: Accra 38k, Tokyo 60k, Toronto 58k,
  New Orleans 56k, Orbit Aurora 34k, grand ending 75k. A far copy is 200 to 1,900 triangles
  (Tokyo Tower's is 5,553).
- Each city picture's alpha is the window light, stored as one half plus half the glow: a wall is 128,
  a window is above it. The colours must never be multiplied by that alpha.
- The app's five host cities match the VR files. Toronto hosts two stages: `world_1` (64 wide) and
  Pulp Rescue (32 wide).

## 2. The approach

**Read the VR's own files in Swift. Do not convert to USDZ.**

- The `.mlk` and `.mlp` formats are small and documented in `scripts/quest/convertProps.mjs` and
  `convertRide.mjs`. A Swift decoder turns them straight into `SCNGeometry`.
- One copy of every file serves VR, Apple and later the web game. Xcode points at the folders under
  `src/quest/assets/` by folder reference, the way it already does for `src/assets/guide`.
- USDZ would add a second pipeline and a second copy of the files, and its loaders multiply colours by
  alpha, which would wreck the window light.

**How a city is drawn**

- Models stand upright behind the play field, seated on the gum's slope, far copies only.
- The flat drawing's sky, sun, water and far-off shapes stay, moved back behind the models. Only the
  drawn buildings that a model replaces are left out. The drawing files and their checksums do not change.
- The picture is bound as its own shader texture, never as the material's diffuse (SceneKit would treat
  its alpha as see-through). One material per district, all sharing the city's picture.
- Lighting is worked out in the shader, as in the VR's `rideShaders.ts`: sky and key light, a glossy
  highlight, a coloured edge, and windows that shine in lamplight or, for signs, in their own colour.
- Windows follow the existing light dials: each district's material gets its four step levels, and each
  window picks a step from where it stands. The city still wakes up as the player cleans.
- Buildings that do not move are merged into one mesh per district. Moving ones (streetcar, sailboat)
  keep their own node and use the drawing's own motion maths.

**The flat drawing stays** as the fallback on the low quality tier, and for the watch and widgets.

## 3. Rules for every sprint

1. Work on the `apple-models` branch in its own worktree. agy is coding VR in the main folder and must
   not have its files touched.
2. Only `native-apple/`, `docs/`, and new files under `src/quest/assets/` or `assets-src/`. No edits to
   `src/quest/*.ts`, `scripts/quest/`, `src/config/skylines/`, or any generated Swift file.
3. The app stays 100% native. No web view, no bridge.
4. Left and right never flip in the brushing mirror.
5. Under Reduce Motion every model that moves is at rest.
6. Nothing is loaded, decoded or allocated on the render thread; shaders are warmed before they show.
7. Show timing, the finale checksums and the Starlight Sparkle do not change.
8. Test switches exist in test builds only.
9. Every sprint ends with: `swift test`, both Release builds from `CLAUDE.md`, before and after
   screenshots in `docs/models-captures/`, and a frame-time reading from `FrameMeter`.
10. One simulator at a time, shut down afterwards.
11. All ages wording. Five-pointed stars only.

## 4. Sprints

### S1. Toronto, the first city (the owner judges the look here)

- `ModelFile.swift` and `ModelPicture.swift` in `MouthLifeCore`: decode MLP1 and MLK1, and the picture
  with its colours untouched. Tests read every shipped file and check the hashes in `docs/vr-assets.md`.
- `CitySkylineModels.swift` in `MouthLifeCore`: where each Toronto model stands, its size and turn, and
  which drawn pieces it replaces. Tests: every model exists, nothing reaches the play field, all three
  districts have windows to light, Pulp Rescue stays centred.
- `CityModelLibrary.swift` in the app: one city's models and picture at a time, the picture as a
  mipmapped sRGB texture, the shader, and the per-district merge.
- `CitySkylineBuilder.swift` builds the model skyline when the files and the quality tier allow.
- The five cities' files from `src/quest/assets/ride` in the app target only. Since 2026-12-25 its "City models" build
  phase (`native-apple/Scripts/city_kits.py`) puts them in: the VR edition's own files in that folder, and the middle
  copies inside the kits, stay out of the app.
- Test-build switches: `--skyline=flat|models` and `--city-lights=0...1` for clean screenshots.
- Done when: tests and both Release builds pass; matched flat and model screenshots of `world_1`
  (`--camera-at=x,z` holds the camera on one spot), plus Pulp Rescue; inside the budgets in section 6.

**Built 2026-12-17** (branch `apple-models`). Screenshots in `docs/models-captures/`, iPad Pro 13-inch
portrait, top quality tier (full copies), models upright, windows fully lit unless named `dark`:
`s1-ipad-<spot>-flat.jpg` against `s1-ipad-<spot>-models.jpg` for west, cityhall, cntower and east,
plus `cntower-dark` and `pulp-rescue`. `s4-ipad-toronto-ending-before.jpg` is the ending as it is now.

Still open in S1: landscape and iPhone framing; Pulp Rescue's tops sit under the HUD bar; frame time
not measured on a device; the first Toronto visit decodes the picture and builds its shader while the
stage loads (not yet warmed in advance); the city's picture (about 22 MB of graphics memory) is kept
after leaving the stage until another city loads.

**The owner looks at the screenshots and says go or change.** Nothing below starts before that.

### S2. The other four cities' skylines

New Orleans, Tokyo, Accra, Orbit Aurora, each with the same recipe and the same screenshots.

### S3. Street props and objects on the stage

- The drawing's prop anchors get real props: lamp, district gate, and each city's own piece.
- Sugar cubes and wrapped sweets stand in for the sugar the germs feed on.
- Hit areas, walls and scoring do not move: props are decoration only.

**S2 and S3 built 2026-12-18** (branch `apple-models`), with the review's follow-ups:

- Accra and Orbit Aurora (`CitySkylineModels+Accra.swift`, `+OrbitAurora.swift`): Accra's palms
  (swaying), canoe (bobbing), lighthouse, mausoleum, Black Star Gate, miswak tree, red rocks and lodge;
  the flag, mountains, cog railway and balloon stay drawn. Aurora's station wings, modules, cupola,
  astronaut (on its tether's sway) and Skylab hang over the Earth (`SkylineModelPlan.floats`); the
  drawn Earth behind them is still the flat drawing.
- New Orleans and Tokyo (`+NewOrleans.swift`, `+Tokyo.swift`): shotgun houses, oaks, townhouses,
  cathedral, Superdome, riverboat and bridge; Tokyo's neon buildings, bullet train, pagoda, cherry
  trees, Tokyo Tower, the acid clock, the Board of Trade and the Wrigley tower. Sizes sit below the
  drawn ones because the HUD bar leaves only about 3 units of sky in iPad portrait. The riverboat's
  light copy in the kit is broken, so it always uses its full copy (`fullCopyOnly`). Still looks off:
  Tokyo's acid clock is a small tower whose hands do not turn, kept flat pieces (Chicago's stone block,
  the music studio) dwarf the models beside them, the trumpet no longer glows, and landscape, iPhone
  and frame time are not checked.
  Pictures: `docs/models-captures/s2-ipad-<city>-<spot>-flat.jpg` against `-models.jpg`.
- Street props (`CityStreetProps`, `StreetPropModels.swift`): the VR kerb lamps at the drawing's eight
  prop anchors, bulbs lighting step by step with their district; on the top tier each city's own
  piece stands at one depth on each side (20,000 triangles each, so not on the medium tier). Off on
  the low tier. The district gates and sugar cubes were left out: a gate would stand in the play
  field's view, and the sugar the germs feed on is already the Meshy crystal (S2's sprites).
- The city picture (about 22 MB of graphics memory) is now freed on leaving the stage screens.
- HYDRA-1 stays the 16,000-triangle model on the low tier too: it is the one ship on screen, in one
  draw (frame time on a low-tier phone not measured yet; S7's heat run checks it). The skyline
  models, sprites and props are what the low tier drops.
- Captions and mono sound: nothing to add outside VR. The flat game speaks only stage words and
  quadrant numbers that the brushing screen already shows, and mono is the system's own setting on
  iPhone, iPad and Mac (the VR edition needs its own because the headset has none).
- Shared with the VR plan, kept apart on purpose: the Apple germ is its own Meshy model (VR G4 makes
  the headset's), and the seal and enamel follow the owner's solid ruling here, whatever VR G2 and G5 do.

### S4. City endings, then the grand ending

- Toronto's ending first: the show plays over its real landmarks in place of the pushed-out drawing,
  with everything built before the show clock starts. Fireworks, coin, molar and stardust are unchanged.

**Built 2026-12-18, Toronto's ending** (branch `worktree-agent-a1efea49344664afa`, from `apple-models`).
Pictures: `docs/models-captures/s4-ipad-toronto-ending-<wave|show|prize>-before.jpg` against `-after.jpg`
(iPad Pro 13-inch simulator, portrait, Debug; the 5 s, 11 s and 19.5 s marks of the show).

- The ending stands the same 18 models as the stage (`CitySkylineModels.toronto`, kit `toronto`) along
  the relief's curve (`CitySkylineModels.finaleStand`, `FinaleCityModels.swift`). Each foot is on the
  waterline, the back at the relief line, the front a little further out the further forward the stage
  plan has it, and it faces along the arc (plan turn plus the arc's angle at its x). The CN Tower and
  the white bank tower stand at 1.3 and 1.2 times their stage size (the drawn CN Tower is 7.4 tall);
  there is no HUD bar in the ending. The drawing's replaced pieces (`isReplaced`) are left out; the sky
  strips, sun, water, lights, the lighthouse and every other drawn piece stay.
- Built in `FinaleScene3D.relief(_:)`, inside the detached task that runs before the show clock starts;
  the models come from `CitySkylineBuilder.models(forHost:tier:ending:)`, and the new materials and
  geometries are in the `prepare` list. Standing models are one merged mesh (one draw) and one for the
  reflection; the streetcar and the sailboat each have their own node on the drawing's motion groups.
  The grand ending's credits keep the flat reliefs; a city's show right before it has the models.
- The look: the stage's own wall and window shader (`CityModelLibrary.lookSample` and friends), now fed
  the show's light: the wave of light, its flash as it passes, the firework wash, the dimming from 14 s,
  and the stage-focus haze. Windows come on up to half a second after the wave reaches them. The
  reflection is the same models in light copies, double-sided, rippled by the water's own fragment
  shader.
- Tiers: the top tier stands the full copies until 14.5 s (13.5 s under Reduce Motion, where the camera
  cuts), then hands over to the light copies, built in advance and hidden to begin with; the medium tier
  uses light copies throughout; the low tier keeps the old flat relief (so does `--skyline=flat`). The
  stadium keeps its full copy after the handover (`finaleKeepsFullCopy`): its light copy goes lumpy once
  it is large on screen. The reflection goes off at 26 s and the models at 27 s (26 s under Reduce
  Motion), when the camera has lifted off the mountain towards the portal and only slivers of the city
  are left at the lower corners (`FinaleCityModels.Showing`). Streetcar and sailboat keep their full
  copies throughout, and a model flagged `fullCopyOnly` never uses its light copy, reflection included.
- Triangles (Toronto): standing 57,847 full or 14,414 light, reflection 14,414, movers included. SceneKit's
  statistics on an iPad, whole screen, Debug build: with the models the ending peaks at 115,000 while the
  full copies stand (the old flat ending: 48,000), 63,000 just after the handover and 105,000 at 26 s
  (old: 76,000 there); budget 120,000. Medium tier: about 56,000 at
  11 s against 32,000 flat. Without the handover and the switch-offs it peaked at 143,000. The portal
  dive itself (28 s) draws 140,000 in the old ending and the new one alike, with no models in it: that
  overshoot is not this sprint's.
- Test-build switches: `--finale-hold=<seconds>` holds the finale still at that moment of its timeline;
  `--finale-stats` shows SceneKit's frame statistics over it. Core tests:
  `CitySkylineModelsFinaleTests` (feet on the water, behind the props and the stage, facing, size, budget).
- Still looks off, or not checked: landscape, iPhone, a real device's frame time (the simulator ran at
  60 fps) and any budget figure outside iPad portrait (the full-copy peak has only 5,000 triangles of
  headroom); the other light copies (the glass towers) look cracked where they get large; the drawn "far-off towers" the plan keeps are flat navy
  rectangles between the models; the flat roadside lamps and maples still stand in front of the models
  in the close sweep (2.5 to 7 s) and look cartoon-like beside them; the City Hall's plaza slab reads as
  a white platform on the water; the grand ending and the Toronto part of `.cityThenEnding` are still the drawing (the other four cities: see the next block).
- Then the mountain climb: a landmark on each city's ledge, citizens, the tooth boat and balloons from `grand.mlk`.

**Built 2026-12-18, the other four cities' endings** (branch `worktree-agent-a3bac42c51d635ef2`, from
`apple-models`). Pictures: `docs/models-captures/s4-ipad-<new-orleans|tokyo|accra|aurora>-ending-<wave|show|prize>-before.jpg`
against `-after.jpg` (iPad Pro 13-inch simulator, portrait, Debug, the 5 s, 11 s and 19.5 s marks of the show;
`before` is `--skyline=flat`, `after` the models). The same mechanism as Toronto's: `finaleHosts` is now all five
cities, each ending stands that city's stage plan along the relief (`FinaleCityModels`), built before the show
clock starts, with the same shader, tiers, handover (14.5 s), reflection off at 26 s (New Orleans and Tokyo: at the 14 s burst) and models off at 27 s. The
grand ending and the credits that follow a city's show (`.ending`, `.cityThenEnding`) are still the drawn reliefs,
for all five cities: the credits reuse the cached relief, whose replaced drawing pieces would be missing once the
models go off at 27 s, so switching them on is not free. (Since the evening of 2026-12-18 the city's own part of
`.cityThenEnding` stands its models too: it has a relief of its own, and the credits keep the drawn one.)

- **What the shared code learned** (`CitySkylineModels`, all pinned in `CitySkylineModelsFinaleTests`):
  - A front limit: a model's front never comes past the roadside props (3.4 out from the relief line, outside the
    middle 18 units) or the show's stage plane (6.0 in the middle). A broad footprint is pulled back to it and may
    stand with its middle up to 0.2 of its half footprint behind the line (the Superdome: only its front half is
    seen). Toronto's stands are unchanged (`testTorontoStandsAsItDid`): the limit never bites there.
  - Grounding: each copy is lowered by its own lowest point, so a light copy that stops short of its foot (the
    bridge's piers, 0.185 of its size) still touches the water, in the reflection and on the medium tier.
  - `finaleModelScale` grew for the landmarks the HUD bar had kept down on the stage (the ending has no bar and its
    camera stands back): the cathedral 1.7, Tokyo Tower 1.8, the clock building 1.35, the Board of Trade 1.5, the
    Wrigley tower 1.6, the pagoda 1.2, the silver Shibuya block 1.3, Jamestown lighthouse 1.35, Black Star Gate 1.4,
    the mausoleum 1.15. Each stays inside its replaced drawing's height (+0.5) and the front limit.
  - `finaleLightFromStart`: models that stand their light copy from the first moment, on every tier, because the
    full copies put Tokyo and New Orleans over budget while HYDRA-1 (16,000 triangles) is on screen: the oaks, the
    cherry trees, the bullet train, Tokyo Tower and the two Chicago towers. Their light copies were captured beside
    the full ones and read well; the neon blocks, the pagoda, the clock tower, the townhouses and the Superdome
    keep the full copy (their light copies are cracked shards or a crumpled sheet). `finaleFullCopyOnly` (empty)
    is the hook for a model whose light copy changes its shape; the riverboat is `fullCopyOnly` in the plan and
    keeps its full copy on every tier, reflection included.
  - Test switch `--finale-copies=light` stands the light copies on any tier, to see the medium tier's ending.
- **New Orleans**: the three shotgun houses, live oaks, the townhouses, the cathedral (now a real landmark over the
  French Quarter), Superdome behind the townhouses, the neon trumpet, the riverboat (full copy) and the bridge. The
  drawn streetcar, music notes, the cathedral's two arcaded halls and the lamps stay drawn.
- **Tokyo**: the neon street, bullet train, cherry trees, pagoda, Shibuya's neon and silver block, Tokyo Tower, the
  acid clock building and its neighbours, the Board of Trade and the Wrigley tower. The music studio's meter board,
  the Skytree, Mount Fuji, the stone block and the Palmolive Building stay drawn.
- **Accra**: palms (swaying), the canoe (rocking), Jamestown lighthouse, the mausoleum, Black Star Gate, the miswak
  tree, the red rocks and the lodge, on the drawing's own motion groups. The flag, mountains, cog railway, pines and
  balloon stay drawn.
- **Orbit Aurora** floats (`floats`), so it has its own rule: no waterline and no reflection (the water is
  hidden for the meteor show, and no reflection mesh is built), and each model hangs at a height on the drawing
  itself (`finaleY`), taken from the drawn piece it replaces: wings from 2.1 up, the modules on the hull's line,
  the cupola under it, the astronaut near the airlock and Skylab over the limb. The wings are modelled lying flat
  for the stage's steep camera, which the ending's level camera sees edge-on as slivers; they are stood on their
  edge facing the viewer (`finaleStandsUp`: a quarter turn forward, lifted by half their depth, turned along the
  relief afterwards: `CityModelLibrary.transform(outerTurnDeg:)`) at 0.8 of their stage size, as the drawn panels
  were. The astronaut rides the drawing's sway group.
- **Triangles** (SceneKit's statistics on an iPad, whole screen, Debug build, simulator, read off the screenshot's
  statistics strip; holds at 1, 3, 5, 7, 9, 11, 13.5, 14, 14.5, 15, 15.5, 16, 16.5, 17, 20, 23, 26 s, then 27.5 and
  28.5; budget 120,000). Peak for the moments that matter, flat ending against the models:

  | City | Flat: 1 s / burst (15 s) / 23 s | Models: 1 to 7 s (HYDRA-1, full copies, reflection) | 9 to 13.5 s | Burst, 15 to 16.5 s | 23 s | 26 s |
  |---|---|---|---|---|---|---|
  | Toronto (as before) | 47,900 / 36,100 / 83,200 | 115,000 | 100,000 | 63,000 | 111,000 | 99,000 |
  | New Orleans | 43,600 / 149,000 / 78,400 | 113,000 | 100,000 to 102,000 | 164,000 | 114,000 | 94,000 |
  | Tokyo | 46,800 / 129,000 / 80,800 | 108,000 | 92,000 | 143,000 | 115,000 | 97,000 |
  | Accra | 51,700 / not taken / 89,200 | 82,000 | 70,000 | 85,000 | 98,000 | 99,000 |
  | Orbit Aurora | 40,200 / not taken / 75,300 | 65,000 | 49,000 | 58,000 | 83,000 | 83,000 |

  Before the light-from-start list New Orleans measured 119,000 and Tokyo 121,000 in the first seconds.
  **Two moments are over 120,000, and both are over it already in the flat ending**: the emblem burst, and the portal
  dive. At 14 to 16.5 s the emblem shatters into shards that alone are 80,000 to 100,000 triangles in New Orleans
  (the fleur-de-lis) and Tokyo (the clock), so the flat ending peaks at 149,000 and 129,000 there; Toronto's,
  Accra's and Aurora's emblems are small. The models add their light copies (21,000 New Orleans, 20,000 Tokyo, less
  what their drawn pieces took out) to that. The first measurement was 185,000 and 163,000; both cities' models now
  drop their reflection at the burst (`SkylineModelPlan.finaleReflectionEndsAtBurst`; the water under the city is
  dark and hazed by then, the 19.5 s pictures are unchanged to the eye), which gives 164,000 and 143,000: Tokyo is
  under the portal dive's 145,000, New Orleans is 15,000 over its own flat burst and 19,000 over the dive, for
  about a second and a half. What is left is the light copies (the riverboat's full copy is 5,000 of New Orleans'
  21,000; its light copy is broken). Cutting New Orleans further means thinning the emblem's shards (a change to the
  show, pinned by the finale tests) or hiding models for those 1.5 s: left for the owner. The portal dive (27.5 s)
  is 145,000 in New Orleans and Tokyo, flat or with models, the same figure (the models are off by then): not
  this sprint's. Models and reflection together (full copies while they stand, then light): Toronto 72,300 / about
  30,000, New Orleans 75,800 / 42,300 (21,100 after the burst), Tokyo 67,100 / 39,700 (19,800), Accra 34,500 / 15,300,
  Aurora 26,000 / 5,300 (no reflection). The tests pin each city's share. Every other held moment is under 120,000
  (the highest are the 23 s frames, 111,000 to 115,000, where the light copies and their reflection stand under
  the mountain climb). Reduce Motion hands over to the light copies at 13.5 s (before the burst), so its burst moment
  costs the same as the normal ending's; not measured on a device. The medium tier stands light copies throughout
  (the same 21,000 plus the same reflection until the burst), not measured.
- **Still looks off, or not checked**: landscape and iPhone framing, a real device's frame time (the simulator ran at
  60 fps), Reduce Motion in these four cities (by construction no worse than the normal ending), the medium tier (only `--finale-copies=light` was looked at). After the
  handover the light copies of Tokyo's neon blocks and clock tower, New Orleans' townhouses and bridge look cracked
  where they get large (the same trade as Toronto's glass towers; keeping them full would add 14,000 to 20,000 and
  put the 23 s moment over budget). The flat pieces kept in the drawing still dwarf some models (Tokyo's music studio
  meter board, which Tokyo Tower rises through). New Orleans: the neon trumpet no longer glows, the steam over the
  riverboat is gone with its drawn group, the drawn streetcar is a flat box beside the oak. Aurora: the cupola
  hangs alone west of the first module (the stage's own layout), the truss that tied the station together is
  not drawn any more, and the astronaut stands against the Earth's face as the drawn one did. Accra's roadside
  palms and Tokyo's torii are still the flat props in front of the models. Tokyo's clock hands do not turn.

### S5. Home

Each city on the globe gets a small landmark as its marker. Far copies only.

**Left out for now (2026-12-18):** a marker is about a unit across on a globe that fills a third of the
screen, so a landmark would read as a speck, and each landmark's picture lives in its city's 1 MB kit
plus a 22 MB texture: loading four of them for the Home screen risks a hitch there. If it is done later,
use the five street-prop landmarks (`props/*.mlp`, already in the app) instead of the ride kits.

### S6. Teeth and brushing (only if clearly better)

- The brushing arch uses the tooth crown models and the gum ridge, painted by the app's own enamel
  shader. Crown frames, zones, coaching highlights and mirror alignment keep their current numbers.
- Ships only if side by side screenshots beat the code-drawn crowns.

**Tried 2026-12-18 (branch `apple-models`), not shipped: the VR crowns are not clearly better.** The four
crowns of `mouth/teeth.mlk` (near copies) stood in for the arch's 14 crowns, in both jaws, under a
test-only switch, and were captured against the code-drawn crowns on the same held frame (iPad Pro
13-inch portrait, Debug build, a test switch that sets the brush clock and holds it, so the HUD shows its
paused state). Pictures: `docs/models-captures/s6-ipad-brush-<spot>-before.jpg` (code-drawn, as shipped)
against `-after.jpg` (model crowns) for `front` (5 s, top right, outside), `molars` (15 s, top right,
chewing) and `lower-left` (75 s, bottom left, chewing), plus `molars-closeup` cut from the 15 s frame.

- **What matched:** every crown frame, zone, quadrant number, coaching highlight and the left/right
  mirror (screen-left is still Q2/Q3), because each model was only scaled to fill its crown's existing
  frame and given the per-vertex data the enamel shader reads, so the same shader painted it with the
  same cyan-pearl look, highlight and rim. Nothing was misaligned with the zones.
- **Where the models look better:** the incisors, a little. Flatter incisal edges with faint
  mamelon ridges read more like real front teeth than the code-drawn pebbles (best at `lower-left`).
- **Where they look worse:** the molars and premolars. Their cusps are soft, uneven lumps next to the
  code-drawn crowns' crisp cusps and cruciform grooves (`molars-closeup`); the canine's tip is blunter;
  crowns come out slightly lopsided and some tilt, and neighbours overlap at the contacts, which shows as
  seams through the see-through enamel.
- **Why:** the kit's crowns were cut for the headset, 460 to 650 triangles each (200 to 290 for the far
  copies). The code-drawn crowns spend 1,040 to 1,176 each (about 15,600 a jaw against 8,000 for the
  models). At iPad close-up size the models' low density shows as lumps, not as extra detail.
- **The gum ridge was not tried on the arch.** The kit's ridge is a straight run of five equal sockets.
  The arch has 14 crowns on an ellipse whose widths run from 6.6 to 10.2 mm, so even 14 equal sockets
  (a 7.97 mm pitch) would land up to 2.8 mm from a crown's middle (42% of a canine's width), and the code
  gum already puts a papilla at every contact. Fitting the ridge would need a per-crown warp that turns it
  into the code collar again. The code-drawn gum stays.
- **Verdict: keep the code-drawn crowns and gum.** No app code ships for S6; the low tier and every other
  tier draw exactly what they drew. Not checked: landscape, iPhone, the Home mouth, the dirty and pearl
  enamel states (only the default brush smoothness was captured), and frame time.
- **If the owner wants model teeth here:** re-render the four crowns in Meshy as anatomical single teeth at
  about 3,000 to 4,000 triangles (quoted to the owner first: about 30 credits each, so about 120), keep
  the code gum, and capture again. What the trial learned, so it is not rediscovered:
  - The kit's models face the tongue side (the VR board sees their fronts). On this arch (+z is the cheek
    side, toward the camera) they need a half turn about the vertical: negate x and z, which keeps winding.
  - Fit each model's bounding box to the crown frame (`halfWidth`, `halfHeight`, `halfDepth` times two),
    centred on the node, with the normals divided by the scale. The upper jaw is the same mesh with y
    negated and its winding reversed, as the code-drawn upper crowns do.
  - Rebuild the enamel shader's per-vertex data `(ao, (quadrant + 0.5) / 4, heightFraction, (crown + 1) * 0.05)`:
    height fraction `(h - 0.18) / 0.80` with `h` from foot 0 to tip 1, cervical and contact darkening as in
    `sculptCrownGeometry`, and a cavity estimate (vertex against its neighbours' mean) for the fissures.
  - Swap `node.geometry` on `crown_<i>` and `upper_crown_<i>` from the quality setter, which runs on a
    change of screen before the brush clock starts, and keep the code geometry for the low tier.

### S7. Finish and release

- Heat and battery run: 20 minutes of play on a phone, with the quality tiers stepping down cleanly.
- Accessibility pass: Reduce Motion, contrast of HUD text over the new backdrop, VoiceOver unchanged.
- New App Store screenshots and preview video for iPhone, iPad and Mac.
- One release: 1.2.0, with `docs/vr-assets.md` extended to cover the Apple app.

## 5. New models and textures

Starts after the owner approves Toronto, so no credit is spent before the look is proven.

**Meshy** (image to 3D, about 30 credits a model; same recipe as the VR batch):

| Group | Models | Count |
|---|---|---|
| Teeth | Upper lateral incisor, lower incisor, upper molar, lower molar | 4 |
| Germs | Three or four friendly germ characters, shared with VR task G4 | 4 |
| Tools | Toothbrush, floss pick, rinse cup, toothpaste tube | 4 |
| HYDRA-1 | A body for the probe, without its moving parts | 1 |
| Sweets | Lollipop, doughnut, fizzy drink can with no brand, jelly sweet | 4 |
| Places | A lighthouse for Toronto's islands, and a second landmark for any stage that looks thin | up to 4 |

About 21 models, about 630 credits. The exact list and total go to the owner before any credit is spent.

**Tatami on the 5080** (local, free): tilt and height pictures for enamel fine detail, gum stipple, the
soft bed under the teeth, germ skin and sugar frosting. The plaque relief already exists and is reused.

Each model is cut in Blender to its triangle count, converted with the existing scripts, and listed in
`docs/vr-assets.md` with its prompt, task and hash.

**The mouth and other objects may be made again** (owner, 2026-12-17): the teeth and gums, and any other
model a sprint needs, can be re-rendered in Meshy if the current ones do not look good enough in the
flat game. Two conditions: the result must look
striking in 3D, and every re-rendered model is shown before and after, side by side in the real view,
before it replaces anything. A model that does not clearly win is not used.

### Built 2026-12-17, after S1

- **HYDRA-1:** a new Meshy model, `AppleModels/hydra1.usdz`: floss pick and purple rinse tank, 16,000 triangles with colour and normal maps (2048) baked from Meshy's raw model, glossy paint with a cyan rim. Paint job 46 of 50 tried (owner's pick): navy top, teal body, azure side flash, orange pinstripe. The soft ground shadow shows on the stage only. Three Meshy runs (v1 to v3) cost 90 credits, the most that was approved. Licence and originals: `docs/licenses/apple-models.md`. Old ship for comparison: `--hydra=old`.
- **Gum behind the teeth:** made from each city's own gum colour, coral by the teeth deepening to berry at the back, with blotches and a wet sheen, kept clear of the far haze. Old look: `--gum=old`.
- **Cleared enamel:** solid pearl white instead of icy see-through glass. Old look: `--enamel=old`.
- **Gold seal:** sweeps and flares four times (about 5 s), then holds. Reduce Motion skips the flashing. Test: `--sealed=<district>`.
- **Camera:** the stage camera is 40° down and 40% nearer than the first camera (owner's pick), upright and sideways. Test switches `--camera-pitch=<deg>` and `--camera-zoom=<factor>` adjust it from there. Sideways it stops 9 from the sides (13 north, 9 south) and looks 3 ahead, so the whole skyline clears the top bar and no dark world edge shows. Checked on iPad upright, iPad sideways (`s7-ipad-sideways-after.jpg`), iPhone (`s7-iphone-stage.jpg`) and a real iPhone 16 Pro.
- **Zoom button:** a 🔍 1×/2× button beside pause on the city stage; 2× brings the camera twice as near. It eases between the two (straight jump with Reduce Motion) and is remembered between launches. 3× was tried and was too close (owner).
- **Stage sprites:** three Meshy models, 90 credits (owner approved): the germ is a wheel with a face that rolls as far as it travels, face toward the camera, instead of a hopping bead chain; the sugar crystal is a lilac cluster inside the same orbit ring; a restored colony is a mint and pearl crystal flower under the colony core. The low quality tier keeps the built-up shapes; with Reduce Motion the germ moves without spinning; the germ's file loads when the stage mounts, not mid-play. Old shapes: `--sprites=old`. Test switch `--colonies=restored` shows every colony restored. Captures: `docs/models-captures/s7-*`.

## 6. Budgets (targets, confirmed or changed by S1's measurements)

| Thing | Target |
|---|---|
| Frame rate | 120 Hz on ProMotion devices, 60 Hz elsewhere, no drop from today |
| Skyline behind the play field | Medium and top tier: full copies, under 70,000 triangles (Toronto: about 58,000), and the far row under 30,000 more, in one more draw. Light copies (`fine: false`) stay under 25,000. Changed 2026-12-21, see `docs/graphics-refresh.md` |
| A city ending | Under 120,000 triangles |
| Pictures in memory | One city picture at a time (about 22 MB with mipmaps); ASTC if memory needs it |
| Download size | About 14 MB added for the city files, 3 MB more with the props |

## 7. Decisions for the owner

1. **The look of Toronto** (end of S1): go, or change.
2. **The web game** (which is also Android and Windows). Recommended: Apple first, then the same files
   in the web game as its own later release.
3. **Teeth in the brushing view (S6).** Recommended: last, and only if clearly better. Tried 2026-12-18 with the VR crowns: not clearly better, not shipped (see S6).
4. **The new batch.** About 630 Meshy credits; confirm the list first.
5. **One release or two.** Recommended: one, 1.2.0.

## 8. What agy's review changed

- Skyline before endings: the stage is where the look is judged, and the ending scene is the riskier code.
- No separate model gallery: the models are checked in the real stage with the real camera.
- Static buildings merged per district to stay inside the draw-call budget.
- The Meshy batch waits for the owner's go on Toronto.
- Facts corrected: the alpha is one half plus half the glow, Pulp Rescue also uses Toronto, the Toronto
  file has no lighthouse and no sky, the asset list has no hashes for the props, the files are 17 MB.

Still open between us, to be settled by screenshots: agy wants the models fully upright; a slight lean
toward the camera may read better from the steep stage camera. Both will be captured.

## 9. Left out, and why

- **The watch and widgets**: too small for models to read; they keep the drawings.
- **Replacing the Starlight Sparkle**: its look was settled on 28 November.
- **Changing stage layouts, scoring or show timing**: this is a graphics pass only.
- **USDZ or RealityKit**: see section 2.

## 10. QA pass 2026-12-18

What had not been looked at before this pass: Reduce Motion, landscape, the iPhone, and the medium tier (everything
earlier was an iPad Pro 13-inch, portrait, ultra). Checked on simulators, Debug builds, muted, one simulator at a time:
iPad Pro 13-inch (M5), portrait and landscape; iPhone 17 Pro, portrait and landscape; iOS 27.2.

**How it was run** (all test-only, behind `AppDiagnostics.isTestBuild`: active in Debug and TestFlight builds only, like the other switches):

- `--quality=low|medium|ultra` forces the quality tier (read inside `automaticQualityTier()`, because the launch
  tier is chosen before the other launch switches are applied). Note the GPU stardust tier ignores it and stays
  ultra on a cool simulator.
- `--orientation=landscape|landscape-left|portrait` turns the interface 0.7 s after launch. An iPad in windowed mode
  refuses programmatic rotation, so the QA build was given `UIRequiresFullScreen` after the build (PlistBuddy on the
  built `.app/Info.plist`, then an ad-hoc `codesign --force --sign -`). The repository's `Info.plist` is not changed.
  An iPad keeps the rotation across launches; an iPhone does not, so the switch goes on every launch there.
- Stage shots: `--mode=arcade --world=world_N --camera-at=x,13 --city-lights=1` (z 13 shows the most skyline),
  `--skyline=flat` for the comparison, `mouthlife.stageZoom` 2 for the tightest zoom. Endings:
  `--finale=<0..4> --finale-hold=<s> --finale-stats --finishes=polished x5`, the triangle count read off the statistics
  strip by Vision OCR (the leading glyph is misread, so "499.7K" is 99.7K).

**Passed**

- **Reduce Motion, endings, both iPad orientations and iPhone** (`qa-ipad-portrait-reduce-motion-endings`,
  `qa-iphone-portrait-reduce-motion-endings`, `qa-iphone-landscape-reduce-motion-showend-framing`,
  `qa-ipad-landscape-reduce-motion-movers-at-rest`): the wide camera is still from 0 to 13.5 s, the cut to the second
  shot is at 13.5 s with the handover to the light copies on the same frame, the burst shot at 16.5 s, and the models
  and reflection are off with the cut to the portal at 26 s. Stills of Toronto and Accra at 7 s and 13.4 s
  show the palms, canoe, lamps and the other movers in the same places. Triangles, iPad landscape (K; 7 to 13.4 s /
  13.6 s / 16 s / 23 s / 26.1 s): Toronto 99.7 / 62.2 / 67.1 / 112 / 72.6, New Orleans 97 / 42.2 / 164 / 93 / 72.6,
  Tokyo 92.2 / 44.8 / 145 / 95.1 / 72.6, Accra 66.7 / 49.9 / 89.9 / 98.7 / 72.6, Orbit Aurora 48.9 / 31.4 / 61 / 82.6 /
  72.6. The portrait iPad and both iPhone orientations read within a few thousand of these for Toronto, New Orleans, Tokyo
  and Aurora; Accra reads lower in portrait (see below). Nothing is worse
  than the normal ending; the only readings over 120,000 are the 16 s burst of New Orleans and Tokyo, the same
  figures as the normal ending's (section 4, S4).
- **Reduce Motion, stages**: two shots 6 s apart of every city's skyline are identical in the skyline's rows (the
  only differences are the toast text and a walking germ); with motion on they differ. No model, prop or sprite
  shader reads `scn_frame.time`.
- **Normal endings, iPad landscape and iPhone portrait and landscape** (`qa-ipad-landscape-endings`,
  `qa-iphone-portrait-endings`, `qa-iphone-landscape-endings`): the triangle counts match section 4's table (iPad
  landscape holds at 1 / 5 / 11 / 15.5 / 23 / 26 s: Toronto 116 / 113 / 99.7 / 66.7 / 114 / 98.9, New Orleans 113 / 113 /
  103 / 164 / 93 / 94, Tokyo 108 / 108 / 92 / 143 / 95 / 97, Accra 83 / 74 / 72 / 93 / 105 / 101, Aurora 65 / 65 / 49 /
  59 / 83 / 83). Accra is the one city that differs with the orientation: in landscape it reads 7 to 15 thousand above portrait at
  15.5 s and 23 s (iPad landscape 93 and 105, iPhone landscape 98 and 107, against 85 and 98 on the iPad in portrait and
  83 and 95 on the iPhone), and about 15 per cent above it under Reduce Motion at 13.6 s (50 and 51 against 45 and 43); all
  under 120,000.
- **Stages** (`qa-ipad-landscape-stages`, `qa-ipad-portrait-spawn-pulp-rescue`, `qa-iphone-portrait-stages`,
  `qa-iphone-landscape-stages`, spawn and Pulp Rescue sheets, the iPhone at zoom 2): no model or prop covers the
  play field or the ship at the spawn, the ship stands clear of the joystick and the SCAN, 0% and FLOSS buttons
  at every spawn in all four device and orientation pairs, the iPhone's landscape sides show the gum rim and nothing
  beyond it, and at zoom 2 on the iPhone (the tightest case) the ship is centred and clear. The models' sizes and
  places match the flat drawings they replace (`qa-ipad-landscape-stage-flat-vs-models`,
  `qa-iphone-portrait-stage-flat-vs-models`, `qa-iphone-landscape-stage-flat-vs-models`).
- **Medium tier** (iPad landscape and portrait stages and endings, iPhone landscape spot checks): triangles
  (iPad landscape, holds at 1 / 5 / 11 / 15.5 / 23 s, K): Toronto 72 / 71 / 56 / 61 / 108, New Orleans 80 / 79 / 70 /
  164 / 93, Tokyo 81 / 81 / 65 / 143 / 95, Accra 64 / 60 / 54 / 90 / 102, Aurora 44 / 44 / 28 / 56 / 80. The burst moment
  is the same as the ultra tier's (the emblem's shards dominate). The medium stage stands far copies and lamps only. The ending's light copies were already lowered to touch the
  water by their own lowest point (`finaleStand(lowestShare:)`), so the stage's floating bridge has no counterpart there.
  The low tier draws no models (iPhone landscape: New Orleans 43.6K and 33.9K at 5 s and 11 s).

**Fixed** (both tested; every pinned figure is unchanged: show timing, finale checksums, the Starlight Sparkle, the
camera constants, the per-city triangle shares)

1. **Reduce Motion, New Orleans and Tokyo: the models' reflection popped out at 14.0 s**, half a second after the
   camera cut and the handover at 13.5 s, on a camera that does not move (triangles 63,400 to 42,200 and 64,600 to
   44,800 between 13.6 s and 14.1 s). `reflectionGoneTime` ignored Reduce Motion. The timing now lives in the Core
   package (`CitySkylineModels.finaleHandoverTime`, `finaleReflectionGoneTime`, `finaleGoneTime`, each taking
   `reducedMotion`): under Reduce Motion the at-burst reflection goes with the handover at `showEnd`, so nothing changes
   on a frame where the camera stays. After the fix the counts at 13.6 s and 14.1 s are identical
   (`qa-ipad-landscape-reduce-motion-reflection-pop-before-after`). Tests: `testReduceMotionChangesTheModelsOnlyWhenTheCameraCuts`
   (every Reduce Motion change time is a `Finale3D.stillShots` cut and the camera differs either side) and
   `testTheNormalShowsModelTimesAreUnchanged`.
2. **Medium tier: light copies that stop short of their foot hung in the air on the stage.** New Orleans' bridge hung
   about 1.07 units above the shore (its light copy's lowest point is 0.185 of its size above the full copy's foot);
   Accra's miswak tree about 0.07 of its size, the other light copies under 0.035. The stage now lowers a light
   copy by its own lowest point (`CitySkylineModels.stageGroundingDrop(lowestShare:size:)`, never raising one); the
   ultra tier, which stands full copies, is untouched, and the ending (which stands copies on its own relief) is
   not changed. Test: `testALightCopyThatStopsShortOfItsFootIsLoweredToTouchIt`
   (`qa-ipad-portrait-medium-new-orleans-bridge-before-after`).

**Open findings** (art or camera decisions, or beyond a small fix; not changed)

- **Medium tier: several light copies are broken where they get large.** New Orleans: the cathedral is lumpy, the
  townhouses (`no_townhouse`, `no_townhouse_teal`) are crumpled and dark, the bridge's light copy is crumpled even
  now it touches the ground; Tokyo: the silver neon blocks (`tk_neon_*`) are cracked shards; Orbit Aurora: the
  modules' windows read as arrows and the wings are brownish; Accra: the gate is slightly lumpy; Toronto's glass
  towers (known). Fixes are a better light copy, or `fullCopyOnly` for these, which moves the pinned per-city
  triangle shares (the bridge alone is 5,000 against 1,650). Captures: `qa-ipad-landscape-medium-vs-ultra-ending-5s`,
  `qa-ipad-landscape-medium-stages`, `qa-ipad-portrait-medium-stages`, `qa-iphone-landscape-medium-low-stages`,
  `qa-iphone-landscape-medium-low-endings`.
- **Landscape stage: tall pieces are cut by the top edge and the HUD bar** (Toronto's CN Tower and glass towers,
  Tokyo Tower, Accra's flag and mountains, the station tops), and on the iPhone in landscape the whole skyline is a thin
  strip under the HUD. The flat drawings are cut in exactly the same places (`qa-ipad-landscape-stage-flat-vs-models`,
  `qa-iphone-landscape-stage-flat-vs-models`), so this is the owner-chosen landscape stage camera, not the models.
- **Endings in landscape and Reduce Motion's wide still shot make the city small**; on the iPhone in landscape (aspect
  about 2.2) the city from 13.5 s on sits in the bottom tenth of the picture with its feet and reflection under the
  bottom edge (`qa-iphone-landscape-reduce-motion-showend-framing`, `qa-iphone-landscape-endings`). The camera keys are
  inside the `Finale3D` checksum, so this was not touched. A landscape key set, or a wider framing for aspects over 2,
  is the owner's call.
- **A hard step across the aurora's ribbons** (a slightly tilted horizontal edge in the upper middle of the picture),
  in every city's ending on every device at 11 s and 15.5 s. It is in the earlier flat-ending captures too
  (`s4-ipad-toronto-ending-show-before`), so the models did not cause it. It is in the sky shader
  (`FinaleShaders.sky`); the azimuth wrap behind the camera was tried as the cause (blending the noise across it)
  and did not remove it, so that change was dropped. Not found.
- The two 164,000 and 143,000 bursts of New Orleans and Tokyo stay as written in S4; the portal dive's 145,000 too.

**Not checked**: a real device's frame time (simulators ran at 60 fps, which says nothing about the A- and M-class GPUs),
iPad windowed and Stage Manager sizes (the QA build ran full screen), an iPhone SE-sized or small-screen layout, the
medium tier on an iPhone in portrait and on the Mac, the Mac build running (only built), VoiceOver and Dynamic Type
on the new stage, and the low tier beyond a stage and an ending spot check.

## 11. iPhone 16 Pro frame times 2026-12-18

Measured on the owner's iPhone 16 Pro over the cable. The build was Release, signed for development, with the test
flag on, launched with `--frame-log` so every 10 s frame window and every late ending frame (with its show time)
goes to the console (`xcrun devicectl device process launch --console ... --frame-log`).

- **Stages:** 120 fps steady after the first window in all five cities, with models, flat and all-old alike. The one
  140-175 ms hitch in the first 10 s is there in every version (not new).
- **Endings (60 fps target):** a 150-170 ms pause at show time 1.2 s and 3-6 frames at 33 ms around 30.1-30.4 s,
  in the flat ending too (not new). The first run after an install also stalls more while the shader cache fills.
- **Found and fixed:** with Toronto's models, about 12 frames in a row ran at 33 ms at show time 22.25-22.6 s, and
  the stardust kill switch tripped ("2% late frames") at 28.3 s in every run (Accra too). The cause was the ice
  mountain fading in (22.0-22.5 s): see-through, it blended every hidden column face inside it. With the models the
  frame was just over budget, flat just under. The mountain's material now draws one layer
  (`transparencyMode = .singleLayer`): in 3 runs, 1 late frame at 22 s and no trip; then all five endings (7 runs)
  with no late frame at 22 s and no trip. The fade looks the same.
- `--frame-log` also prints `UPDATE` when the frame update takes over 6 ms (never seen: the update is not the cost) and
  `LATCH` with the show time when the stardust closes.

**Not measured:** a medium-tier phone, an iPad, the Mac, a 20-minute heat run.

## 12. Endings fill the frame (owner yes 2026-12-18, from Fable's review)

The owner: the victory screen "should be full frame", "still too much blank space at the top", "the mountain
still has a lot of space", "the bottom looks a little bland under the mountain", and it must have "that Toronto
feel, not just some weird blocks". Fable (Fable 5.2) reviewed the endings on an iPhone 17 Pro simulator and
proposed the changes; the owner said "yes do all of that". None of them changes a number the web edition shares
(`Finale3D.checksum`, the camera keys, the timeline): the Apple-only pieces live in
`Sources/MouthLifeCore/Config/FinaleFraming.swift` and `MouthLifeApp/Render/FinaleDrift.swift`.

- **Framing** (`FinaleFraming.city`): upright, the climb is 1.12x tighter (1.25x cut the lowest ledges' medals at the
  sides, 2026-12-18) and lifted so the summit sits about a quarter of the way down; the ring of teeth 1.45x (upright), 1.7x (phone sideways), 1.45x (other sideways). A phone
  held sideways lifts the emblem and prize by a tenth of the screen. Eases over 0.8 s; cuts under Reduce Motion.
  The 3D lens and the 2D sparks take the same framing.
- **Fireworks upright**: twice the size, drawn in towards the middle and 11 units higher. Every third shell blooms
  into the city's emblem (sparks fly to points along its outline, hold, twinkle, droop, fade; fades in fully
  formed under Reduce Motion). Over New Orleans, Tokyo and Accra one emblem burst goes off behind the summit as
  the probe lands (24 s), left out under Reduce Motion (its still climb shot has no sky over the summit).
- **The sign** at 14-16 s: the city's emblem alone, 1.8x upright with a soft glow behind it, folding into the
  coin as before (the shared fractal of copies read as a blocky column). The prize coin is 1.6x upright.
- **Aurora** only over Toronto and Orbit Aurora, brighter, and rising again behind the summit for the climb.
- **Climb**: ledges and coins 1.5x upright; a faint coin on each ledge still to earn.
- **Drift** (`FinaleDrift`, not on the low tier): the city's own things falling through its sky from 2.5 s
  (Toronto maple leaves, New Orleans beads and doubloons, Tokyo cherry blossom, Accra kente), down the sides and
  behind the mountain during the climb, gone before the ring; about 20 settled on the water at the mountain's foot
  in a band of low mist with the mountain's teal light on the water. Orbit Aurora has no drift; its mist is blue.
  SceneKit particles; under Reduce Motion the same number lie still (one mesh), shown and hidden at the show's cuts.
  The art (`MouthLifeApp/AppleModels/drift/<city>.png`, a 4 x 2 atlas of 256-px cells each, 2.7 MB in all) was
  generated with Gemini through agy (gemini-4-neon-high), keyed to straight alpha with the colour bled into the
  clear pixels, and checked by eye: no text, logos or four-point sparkles. Tokyo's loose petals are drawn at 62% of
  the blossoms' size.
- **The ring** (26-29.5 s, not under Reduce Motion): 16 of the city's pieces spiral in from the screen's edges and
  away down the tunnel; from 27 s ten of the next city's (the window's) come out from the window's rim towards the camera (the window is
  drawn over the 3D scene, so a piece inside it would be hidden). Each
  faces the camera and fades as the camera comes near, so none fills the screen in the dive.
- **Landmarks at the foot** (22-26.4 s, not on the low tier, not in orbit): the city's two tallest models
  again as light copies, 3.2 units tall, either side of the mountain's foot in the mist. They fade in where
  they stand with the mountain and out with the mist (`FinaleDrift.baseAlpha`; cuts under Reduce Motion).
  They fill a tall screen's empty foreground: on a phone upright in front of the foot towards the middle, on
  an iPad upright further out; a wide screen, where the city's own skyline already lines the foot, leaves
  them out (`FinaleFraming.tallness`).
- **Measured** on the owner's iPhone 16 Pro (Release, test flag, `--frame-log`), all five endings: 60 fps in every
  10 s window, no stardust cut-off, no frame update over 6 ms. Late frames only at 1.2 s and 30.1-30.3 s, as before.

## 13. HYDRA-1's camera and paint (owner yes 2026-12-18, from Fable's review)

- **Camera** (`BrushCamera.stageCamera`, web twin `stageCamera` in `brushCamera.ts`): upright 35° down and
  11.2 from the look point (was 40° and 14.0); sideways 28° and 11.75 (was 35° and 14.7). The ship is a
  quarter bigger and shows more of its side; a full row of the city's street shows above the tooth, and
  sideways under the top bar (Tokyo's was hidden behind it). The follow margins shrank with the distance
  (×0.8), so every edge frames as before; at the south limit the ship sits higher on screen than it did.
- **Zoom**: the button still reads 1× and 2× and keeps players' saved choice; 2× now comes 1.6 times as near
  (`stageZoomNearness`), which keeps 2×'s old distance and margins (seen from 35° now, not 40°), since 1×
  itself came nearer.
- **Paint**: the orange waist stripe about twice as wide, and a centre stripe from it over the nose and tail,
  so the orange shows when the ship faces north or south (`scripts/apple-models/hydra-stripe`, only the
  colour map changes). The purple rinse tank glows a little of its own colour. On Orbit Aurora only, the rim
  light is warm amber-white instead of cyan (cyan on its mint floor blended in) and the ground shadow is a
  little darker (`HydraModel.setStageLook`); each dressed ship has its own materials, so the ending's ship
  keeps the cool rim.
- Not changed, as Fable advised: the fixed south-facing view, the 1×/2× button and its Reduce Motion cut,
  paint 46's navy, teal and cyan, the plaque and gum colours, the skies.
- **Measured** on the owner's iPhone 16 Pro with the ring and landmarks in: all five endings 60 fps after
  their first window, which keeps the opening hitch it had before (16 late, longest 150-250 ms at 1.2 s);
  Toronto's and Aurora's stages 120 fps after the first window, the scene's own update 4.8 ms at most,
  heat nominal throughout.
- Left for the owner: the hint pills ("Auto-scrub on", "Helper Germs 0/10") still stack over the middle of
  the skyline for their first seconds.

## 14. The city endings' hero shot (owner 2026-12-18)

The owner: early in the victory scene "the city buildings should be bigger, give them their hero moment", with "a full view
of the buildings, the fireworks" and the other graphics "big and improved", on all platforms. The web edition has the same.

- **Camera** (`FinaleFraming.heroKeys`, until 14 s): close along the lit skyline on every screen shape, then over to the
  sign. Never faster than the shared path's own fastest moment. Reduce Motion has held shots that change at cuts.
- **Fireworks** large in the sky behind the buildings (`FinaleFraming.heroSkyAt`); the sign 1.8 and the coin 1.6 times
  as large on every shape.
- **Earth** under Station Aurora (`FinaleEarth.swift`, `AppleModels/earth.jpg`), **trees** along Toronto's and Accra's
  waterfront (`FinaleRoadside`), a round **sun** (`FinaleSun`), **hot-air balloons** (`FinaleBalloonShape`); Toronto's far-off
  slabs, the station's bent aurora lines and Accra's flat balloon are left out of the ending.
- **Accra's mountains** are 3D (`FinaleRange`): Pikes Peak between two lower peaks, with snow, forest, pines, the cog railway
  and the summit house, in place of the drawn ones.
- **Triangles** (whole screen, owner's iPhone 16 Pro, top tier, before the mountains' 1,900, at 3 / 11 / 15.5 / 23 s): Toronto 144,000 / 126,000 /
  69,000 / 121,000, Accra 97,000 / 77,000 / 49,000 / 101,000. Toronto's first seconds are over the 120,000 budget because of
  the 15 full trees (27,000); kept, since New Orleans' burst already is 164,000 and nothing ran late.
- **Frame times** (same phone, `--frame-log`, whole endings of Toronto, Accra and Station Aurora): 60 fps, late frames only as the show starts and at the hand-back at 30.2 s, as before. The first Toronto
  run after the install had one more, 133 ms at 22.2 s; the second did not.
- **Not measured**: a medium-tier phone, an iPad, the Mac.

## 15. The flight that opens each ending, and the opening on an iPad (owner 2026-12-18)

The same as the web edition's, described in `docs/web-models-plan.md` ("The flight that opens each ending"); the rules for
every scene's subject are in `docs/scene-standard.md`.

- `FinaleTour.swift` (the flight) and `FinaleTourCities.swift` (written by `scripts/finale-tour-native.ts`, never by hand).
  `FinaleCityModels.buildTour` stands its city; `FinaleScene3D.flyTour` and `leadWithShip` move the camera and the ship.
- `FinaleShowTime.lead`: the show begins that long before its time 0, where the song starts.
- `--finale-hold=` takes times below 0, for pictures of the flight.
- The cosmic opening measures the space its bar and card leave free (`cosmicFreeArea`) and centres its subject there,
  filling it. On an iPad it stood too high before.
- On a phone held sideways the story card now stands beside the scene, as in the browser. Under it, it hid the hardness
  line-up. Long words scroll in it, and its buttons stay.
- The ship's soft glow is a fifth as bright while the camera flies close behind it, here and on the web.
- **Measured** on the owner's iPhone 16 Pro (`--frame-log`, whole endings of all five cities): 60 fps with nothing late after
  the first moments, heat nominal; a few 33 ms frames only at the hand-back after 30 s, as before. Looked at on an iPad Pro
  13-inch simulator, upright and sideways. **Not measured**: a real iPad, a medium-tier phone, the Mac.
