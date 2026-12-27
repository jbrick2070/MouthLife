# Graphics refresh, 2026-12-21

What changed in the web game (also Android and Windows) and in the iPhone, iPad and Mac app, and where it lives.

| What | Web | Apple |
|---|---|---|
| Sculpted teeth on Home and in 2-Min Brush, with softer light | `models/mouthTeeth.ts`, `mouth` in `EnamelBiophysicsMaterial.ts` | `ToothModels.swift`, `ToothModelLibrary.swift`, `mouth` in `EnamelShaders.swift` |
| Rows of teeth for the stage walls, and an arch round the board | `stageCrownPlaces` | `ToothModels.stagePlaces` |
| Folded plaque | `stageSurface.ts` (`LOOK_EDITS`, `loadStageFilm`) | `stageFilm` in `EnamelShaders.swift` |
| Cleared enamel's polish | `uStagePolish` in `stageSurface.ts` | `stagePolish` in `EnamelShaders.swift`; there the crowns keep their own sheen |
| A far row of the city's own buildings, in haze | `DISTANT_ROW` in `cityStage.ts` | `CityDistantRow.swift` |
| 3D cities in the grand ending's credits | `FinaleStage3D.prepareCredits` | `FinaleScene3D.prepareCredits` |
| Sculpted toothbrush and floss pick | already there | `PacerToolModels.swift` |
| Aurora without a break | was right | `finaleSkyHash` rounds its cell first |
| Full buildings on the medium tier | already there | `CitySkylineBuilder.build(fine:)`, `FinaleCityModels.usesFullCopies` |
| The real world map on the globe, cities in their true places | `uMap` in `OrbitalEarthBackdrop.ts` | `earthMap` in `EnamelShaders.swift`, `ToothModelLibrary.earthMap` |
| One icon set | `scripts/icons/buildIconFont.mjs` writes `mouthlife-icons.ttf` | uses the system's symbols |
| Drawn tooth chart and upgrade pictures | `src/ui/drawnArt.ts` | `Assets.xcassets/DrawnArt`, `ToothArchLayout.swift` (from build 25) |
| Home's globe in the middle of its free sky, clear of an open panel | `measureHubBand` in `SceneManager.ts` (no panel lift) | `homeEarthFit` in `BrushCamera.swift` (from build 25) |
| Round stars | `OrbitalEarthBackdrop.ts` | already round |

## HYDRA-II on Low

The browser, Android and Windows draw the compact hull in Geyser Reef, Prism Vault and Baltimore.
It comes from the [painted Meshy model](licenses/apple-models.md) in `AppleModels/hydra1.usdz`.
The native Apple game and higher flat graphics settings already use the 16,000-triangle hull.
Quest uses its own cockpit, brush and exterior. Keep the flat model files out of the headset bundle.

To rebuild just the compact hull, run this from the project root with Blender and `cwebp` installed.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P scripts/web-models/exportSprites.py -- --compact-hydra
```

The export fits 4,800 triangles to the original dimensions and writes `hydra1_light.mlp`,
`hydra1_light.webp` and `hydra1_light_normal.webp` under `src/assets/models/`. Both maps are 768 × 768.
The wings, earned colors and exhaust stay separate. A victory flight takes the warmed hull once at
startup. If the hull is unavailable, it keeps the fallback for the whole flight.

## Files

- `teeth/<name>.mlp`, and `<name>_stage.mlp` (light copies for the stages), come from the VR edition's Meshy originals
  (`docs/vr-assets.md`, `tooth_*`) through `scripts/web-models/exportTeeth.py`.
- `stage/plaque_film.webp` is data, not colour: red and green are the tilt, blue is the height. Load it without sRGB.
- `stage/enamel_polish.webp` is data too: red and green a slight tilt, blue a tone from ivory to pearl.
  `node scripts/web-models/bakeEnamel.mjs` writes it, and the same bytes for the Apple app (needs cwebp).
- `earth_map.webp` is data, not colour: red is the coast, green ice, blue dry land. `node scripts/web-models/buildEarthMap.mjs`
  writes it, and the same bytes for the Apple app, from Natural Earth's 1:110m land
  (`scripts/web-models/data/ne_110m_land.shp`, version 4.1.0, public domain, naturalearthdata.com). Ice and deserts are
  soft patches set by hand in that script. It draws no borders and no lakes.
- The icon font is built from shapes in the script; run `node scripts/icons/buildIconFont.mjs` after a change and copy
  the printed `unicode-range` into `src/styles/main.css`. A test compares the two.
- The Apple app's chart and upgrade pictures are written from `src/ui/drawnArt.ts`: after a change there run
  `npx vite-node scripts/apple-models/drawnArt.ts --write`. A test compares them.
- A missing file never breaks a screen: the built-up teeth, plain plaque, old brush, painted continents or drawn city shows instead.

## Rules kept

- Every tooth fills the exact place of the crown it stands in for, so taps, brushing and collisions are unchanged.
- The arch round the board is only for show: its shader flag (-2) keeps plaque off it and nothing can reach it.
- Credits cities swap only while the screen is dark between two cities. A late one keeps its drawing.

## Test start options (Apple, test builds)

`--smooth=<0-1>` sets how smooth Home's teeth look; `--clean=<share>` opens a stage partly brushed.
