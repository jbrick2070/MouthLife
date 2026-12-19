# MouthLife on the web, Android and Windows: the Apple app's new 3D models

Status: started 2026-12-18. Owner, 2026-12-18, asked whether to put out an in-between Android version first: "asap dont
waste time on an inferior version". So the first public Android release waits for the models. The Apple side is
`docs/apple-models-plan.md`.

## 1. What the web game lacks today

| In the Apple app | In the web game (also Android and Windows) |
|---|---|
| Meshy HYDRA-1, rolling germ, sugar crystal, colony flower | Shapes drawn in code (`EntityBatchRenderer.ts`) |
| 3D skylines for all five cities | The flat city drawing (`CitySkylineBackdrop.ts`) |
| 3D street props down both sides of a stage | None |
| Endings with the models standing along the relief | The relief alone (`FinaleStage3D.ts`) |
| Endings that fill a tall screen: larger bursts, emblem shells, one big sign, the drift, the ring, the landmarks | Not there |

Already the same in both: the stage camera, 1x/2x zoom, the pearl finish, the seal that flares, the gummier gum.

## 2. The approach

- **Use the files that exist.** The skylines and props come from the VR edition's `ride/` and `props/`, copied unchanged to `src/assets/models/cities/` and `props/` (`tests/questIsolation.test.ts` keeps the web game out of `src/quest/`), through literal
  `?url` imports, as the VR edition loads them. The four sprites are usdz files today; each is exported once, from the
  mesh the app ships, to the same `.mlp` format with UVs plus a colour and a normal picture (WebP) under
  `src/assets/models/`. The baked normal picture carries HYDRA-1's panel lines, so it is kept.
- **The flat game keeps its own decoder and shader** in `src/engine/render/models/`, copied from the VR edition's
  three.js code (`propAssets.ts`, `rideKit.ts`, `rideShaders.ts`). It does not import `src/quest/` code, so a VR change
  can never break the flat game. A test decodes every shipped `.mlk` and `.mlp`, so a converter change fails loudly.
- **Placements are checked twins** of the Swift plans in MouthLifeCore: a test compares the numbers.
- **`vite.config.ts` and `public/sw.js` should not need a change.** A `?url` import lands in `assets/`, which the service
  worker already keeps on first use. Confirm it offline in W1.
- **Loading.** Fetch a city's files when its stage is chosen, decode away from a running frame, warm the shaders
  before they show. If a file fails or is late, the drawing stays: nobody ever waits on a model.
- **Quality levels, as on Apple.** Low keeps today's drawing and shapes. Medium and ultra get the sprites and the
  skyline's far copies; only ultra's endings use the full copies. `qualityGovernor.ts` still decides.

## 3. Sprints

| | What | Done when |
|---|---|---|
| W1 | HYDRA-1, germ, sugar crystal, colony flower, in Toronto first | Side by side with the Apple app the look matches; the Pixel 8a holds the frame rate it has without the models; works offline |
| W2 | The five skylines, waking up by district as today | Same as W1 in every city, upright and sideways |
| W3 | Street props, riding over the bumps as in the app | No prop hides a germ or a sugar crystal |
| W4 | Endings: the models along the relief, then the tall-screen work | The pinned show times and checksums do not change; Reduce Motion is at rest |
| W5 | Full check, then one release for Android and Windows | All tests, the Android guards, a Pixel pass, a Windows pass |

**Where it stands (2026-12-18):** W1 to W4 are built. Measured on the Pixel 8a (top quality, 120 Hz) with the old and
new builds in turn, two runs each from the same warmth (battery 34 to 35 °C), in frames a second:

| | Toronto | New Orleans | Tokyo | Accra | Aurora | Tokyo's ending | Accra's ending |
|---|---|---|---|---|---|---|---|
| Without the models | 118 | 118 | 117 | 119 | 113 | 99 | 84 |
| With the models | 117 | 107 | 96 | 100 | 93 | 94 | 75 |

So W1's bar (the same frame rate) is met on a cool phone, apart from Aurora (97), but not on a warm one. The models add
about 1.2 ms a frame; the tooth and gum surface, the same in both builds, is the big cost, and the two together just miss
the 8.3 ms of a 120 Hz frame. The pause as an ending starts varies more from run to run than between the two builds, so
the models are not its cause.

Also in: the stage camera shows less gum at the near edge (owner: "too much"), in both editions, and the plaque no
longer breaks into squares on phones.

**Windows (2026-12-18).** The Windows app's own file server and rules were run with the test build in the Electron
version it ships (45.6.1), on the Mac in a hidden window: all five stages and the endings of Tokyo, Accra and Aurora. That
found a fault no browser shows: the street lamps' bulbs are 2 KB, so the build put them into the code as a data:
address, the app's rules refused it, and all the street props were dropped. Every model now stays a file of its own
(`?url&no-inline`, with a test). The Store package stages cleanly (`stage.cjs --profile store --version 1.0.6.0`: 113
files, 65.7 MB).

Later that evening both steps left were done, on the two Windows PCs:

- **The .msix** builds from a `git archive` copy with `build-msix.ps1 -IdentityProfile store -Version 1.0.6.0`: the package
  check matched 181 layout files and 108 staged inputs. It is unsigned and not uploaded; before an upload, build it
  again from the commit that goes out.
- **Real Windows** (RTX 4060 laptop, Direct3D 11, the app's own file server and rules in Electron 45.6.1, a window off
  screen): all five stages and the endings of Tokyo, Accra and Aurora, nothing refused, no warnings. The ship and the
  city stand 1 to 2 s into the first stage. Not checked: the installed package itself, with a person at the screen.

That PC has nobody signed in at its screen, so Windows often resets the graphics as the game starts, which showed a fault
no phone had: while the graphics are going, the browser first says that a shader failed and only then that the graphics
are lost. The game took that at its word, with the card "This device's graphics can't run MouthLife", or without its 3D
ship. A shader that fails without an error text is now believed half a second later, and only if the graphics are still
there (`LOSS_NOTICE_MS`). Eight starts out of eight then went well, four of them with that very fault.

**Android 1.2.0 (version code 14, from `ff90449`)** was signed by the owner and sent to Google for production review on
2026-12-18: full rollout, 177 countries and "Rest of World". It goes public by itself once approved.

**After 1.2.0, for the next update:** the endings' freezes. three.js read both shaders' error texts for every program on
its first use; for a program from the browser's cache that made the phone compile them again, 20 to 60 ms each, in mid
show. Those texts are now only read when a program fails, and the show's programs are asked for in one batch, both solid
and see-through, for the glow and for the screen. On the Pixel 8a (38 °C), longest stall once the show runs, and the
wait before it:

| | First ending after an install | Second ending of a session |
|---|---|---|
| 1.2.0 | 786 ms, after 5.4 s | 427 ms, after 2.0 s |
| Now | 100 ms, after 6.7 s | 84 ms, after 0.9 s |

That first wait, once per install, has got about a second longer, so every ending now opens on a title card: the
city's name on the night sky (the grand ending: "Starlight Sparkle"), there in a quarter of a second, with the show
fading in over it. Before, the last picture of the game stood still for as long as the set-up took.

**Also for the next update: cooler, smoother stages.** Measured properly on the Pixel 8a (top quality, full clock, every
frame forced to finish), a frame took the GPU 9.5 to 10.7 ms: 5.4 to 6.1 ms for the tooth and gum surface, 1.2 to
1.7 ms for the sun shadows, about 1.7 ms for the ship, germs and crystals, and at most 0.5 ms for the city models.

- The stage now draws its surface with a text of its own, made from the shared shader (`stageSurface.ts`): settings that
  never change on a stage are built in, empty lists are skipped, and only the soft shadows on screen are sent (two to
  eight of 16). That saves 1.9 and 0.8 ms. Compared pixel by pixel with the old one in five cities, three quality levels
  and two zooms, the picture is the same: at most three colour values in a whole picture differ visibly. The shared
  shader, which VR patches by its exact text, is untouched. If a line the new text needs is ever missing, the stage falls
  back to the shared shader, and a test fails.
- In play the frame rate is the same on a cool phone, but the GPU runs at 698 instead of about 800 MHz for it. On a hot
  phone (38 to 39 °C) the gain was 1 to 6 frames a second, within what one run can tell.
- Colony gems, springs and pickups cast a muddy sun shadow they were told not to: they were on the shadow's list from
  the warm-up, before they were told. Fixed, with a test. The soft patch under them stays.
- The script needs 2.6 instead of 2.8 ms a frame: no shader look-ups for unlike things sharing a depth material, and
  each world's landmark colours are worked out once instead of every frame.

**Also for the next update: opening, home and city endings (owner, 2026-12-18).** The owner asked for the opening and home
pictures in the middle of the free space, and for the city endings to give the buildings "their hero moment" with large
fireworks, on every platform. Web, Android, Windows and the Apple apps share the numbers.

- **Hero shot** (`src/config/finaleFraming.ts`): until the sign at 14 s the camera flies close along the lit skyline on
  every screen shape, with the fireworks large in the sky behind it; the sign and the coin are larger too. The show is
  still 30 s: its songs are. The shared camera path (`finaleCamera3D`, also VR's) is not touched.
- **What the camera now comes close to**: a real curved Earth under Station Aurora (`finaleEarth.ts`; an invented coast, by
  Gemini through agy), 3D maples and palms along the waterfront, a round sun that brightens softly, hot-air balloons with
  gores, ropes and a basket (`finaleBalloon.ts`), and no more bare slabs behind Toronto.
- **Accra's mountains** are 3D too (`finaleRange.ts`): Pikes Peak between two lower peaks, with snow, forest, pines, the cog
  railway and the summit house.
- **The drifting leaves, beads, petals and kente** were far darker than on an iPhone: a browser mixes half-seen pictures in
  screen colours, the Apple app in light. They now match, and a piece fades before it reaches the lens.
- **Measured** on the Pixel 8a at top quality, from 8 to 20 s: 111 to 118 frames a second in Toronto, 108 to 118 in Accra,
  119 at the station. The pause as an ending starts (0.7 to 1.2 s) is as long as before. From 20 s to the end Accra runs at
  98 to 112 on a phone at 32 °C, with or without the mountains and balloons (the two builds in turn: 108 and 109 over the
  whole show); at 33 °C the phone slows down and the same build drops to 86.
- The trees are full models on the top tier only (34,000 triangles in Toronto, 30,000 in Accra, with their reflection);
  below it they are the light copies (15,000), as in the Apple app.
- Still flat drawings: some low houses in New Orleans and some office blocks in Tokyo.

**Also for the next update: what the code review found (2026-12-18).** Six faults, all fixed, with tests
(`tests/reviewFixes.test.ts`):

- The light of every third firework, the ones that bloom into the city's emblem, fell beside the shell. Drawing and light
  now take the shell's place from one function (`heroBurstX`), in the Apple app too.
- The last city a player cleans is followed by the grand ending in the same show, and kept its flat drawing. It now
  stands its models like the others, in the Apple app too; the ending's credits still show the drawings, from a relief
  of their own.
- A ship or germ file that failed to download is asked for again at the next stage, not only after a reload.
- A stage that opened on the low level now loads its ending's pictures when the quality rises.
- If the phone takes the graphics away while models are being made ready, that starts again once they are back (before,
  it never finished).
- Getting an ending ready draws only the models, the ship and the drift. Any other shader that cannot run is again
  reported for what it is, and the 2D show takes over.

### The flight that opens each ending (owner 2026-12-18)

The owner: the victory scenes should "start with a real close-up of the cities", the camera "snaking through them, zig-zag",
"like a bird", "somewhat of a 360 for each building, maybe 270", up and down too, on all platforms.

- **The flight** (`src/config/finaleTour.ts`): 12.5 seconds before the show's own clock the camera starts round the first
  of four landmarks, goes 250 degrees round each, every one the other way round, climbing past the roofs and diving to the
  water, and then hands over to the skyline pass. The show's times do not move, so the VR edition is untouched.
- **Its city** (`finaleTourCities.ts`): the landmarks and 18 to 33 more models round about, placed by
  `scripts/finale-tour-place.ts` clear of the camera on every screen shape. It stands in front of the skyline and is gone
  once the camera has passed it. 60,000 to 111,000 triangles, and 13,000 to 26,000 more in the water.
- **Sound**: a soft chord and a run of bells for each landmark; the city's song starts at the show's own time 0. Skip
  appears 1.5 seconds in.
- **Reduce Motion**: two still views of each landmark, with cuts. **Low quality**, or models that did not arrive: no flight,
  the show starts at 0 as before.
- **Measured** on the Pixel 8a at top quality: 118 to 119 frames a second through the flight in four cities, 107 in Toronto,
  and 117 to 119 in the skyline pass. The pause of 0.7 to 1.2 seconds while the stage is built, before the show begins, is
  the same as without the flight (1.6 in Toronto, the first one of a fresh start).
- **The Apple app** has the same: `FinaleTour.swift`, and `FinaleTourCities.swift` written by `scripts/finale-tour-native.ts`.
  Tests compare the numbers and 40 moments of the flight.
- **The standard** for every scene's subject and where it sits: `docs/scene-standard.md`.

### The opening on tall and wide screens (owner 2026-12-18)

The cosmic opening's subject sits in the middle of the free space above the card and fills it, on any screen shape
(`arrivalCameraInBand` in `brushCamera.ts` and `BrushCamera.swift`). The Apple app had it too high on an iPad.

**The flight on real Windows (2026-12-18, late).** All five endings in the Windows app's own shell on the RTX 4060 laptop:
nothing refused, and the flight and the skyline in their right colours at 60 frames a second. A window without a screen
cannot give a true frame rate: a blank page in it has the same pauses as the show. Still to do with a person at the
screen: the frame rate, and the installed package.

A first run, in a hidden window at one frame a second, showed black buildings in three cities. A city's picture goes to
the GPU in bands, a few after each frame, and was marked as having nothing to read until the last one. The ending has a
renderer of its own: started in that moment, it took the picture as empty and kept it. The mark now stands only for the
one call that makes the room (`pictureSteps`, with a test). At normal speed the bands are through before the ending first
looks, so no player is likely to have seen it. The fix is in Android version code 15.

## 4. Limits

- The Android bundle is 48 MB now. The ride pictures and kits are 14 MB, the props 3.2 MB and the sprites about 10 MB
  as usdz (less as WebP). Target: under 75 MB.
- Frame rate is measured on the real Pixel 8a, against the build without the models on the same phone, not on an emulator.
- Left and right never flip in the brushing mirror. Five-pointed stars only. All-ages wording.

## 5. Before it starts

- The VR run is still editing `src/quest/` on its own branch. Reading its asset files is safe; moving them is not.
- VR's `webParity` check compares the flat game with a saved baseline. Each of these sprints changes the flat game, so
  that baseline has to move with every merge.
- Settled by the owner: one release at the end, with everything in it. Its version name is chosen then (`versionCode` 14).
