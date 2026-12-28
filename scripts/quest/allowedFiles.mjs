// Everything a Quest build (dist-quest/ or dist-quest-test/) may hold. Shared by
// scripts/quest/smoke.mjs and tests/questIsolation.test.ts so the two lists cannot drift apart.

export const ALLOWED_QUEST_FILES = [
  /^index\.html$/,
  // Its own offline worker (src/quest/offlineWorker.js), never the web game's public/sw.js.
  /^sw\.js$/,
  /^quest-icon\.svg$/,
  /^quest-icon-(192|512)\.png$/,
  /^quest\.webmanifest$/,
  /^assets\/(quest|main|three)-[A-Za-z0-9_-]{8}\.js$/,
  // The language packs the goal line's translator loads on demand (src/i18n/uiTranslator.ts LOADERS)
  // and the VR-only packs (src/quest/i18n/vrText.ts VR_LOADERS):
  // exactly the web edition's nine non-English languages, nothing else.
  /^assets\/(de|es|fr|ja|ko|pt|zh|zh-HK|zh-Hant)-[A-Za-z0-9_-]{8}\.js$/,
  /^assets\/vr-(de|es|fr|ja|ko|pt|zh|zh-HK|zh-Hant)-[A-Za-z0-9_-]{8}\.js$/,
  // G4.1: Quest uses synth music only; bundled recordings never enter dist-quest/ or dist-quest-test/.
  // G3.2: the street props' compact files (scripts/quest/convertProps.mjs; src/quest/stage/propAssets.ts).
  // The bulb's is small enough for Vite to inline into the script, so it may not appear on its own.
  /^assets\/(kerb_lamp|kerb_lamp_bulb|district_gate|sugar_cubes|wrapped_sweet|toronto_watertower|tokyo_vending|neworleans_riverboat|accra_canoe|aurora_satellite)-[A-Za-z0-9_-]{8}\.mlp$/,
  // The textured props' pictures (propAssets.ts PROP_TEXTURE_URLS).
  /^assets\/(district_gate|toronto_watertower|tokyo_vending|neworleans_riverboat|accra_canoe|aurora_satellite)-[A-Za-z0-9_-]{8}\.webp$/,
  // The plaque's close-up relief (src/quest/stage/plaqueFilm.ts) and Tatami cab paint micro-relief (src/quest/cockpit/cabRelief.ts).
  /^assets\/(plaque_film|cab_relief|surge_strip|spark_shapes|enamel_polish)-[A-Za-z0-9_-]{8}\.webp$/,
  // The painted skies' cube faces (src/quest/stage/paintedSky.ts).
  /^assets\/(px|nx|py|ny|pz|nz)-[A-Za-z0-9_-]{8}\.webp$/,
  // The playable mouth's 3D teeth and gums (src/quest/stage/mouthModels.ts).
  /^assets\/teeth-[A-Za-z0-9_-]{8}\.mlk$/,
  // The ending ride's city models and their pictures (src/quest/finale/rideKit.ts).
  /^assets\/(toronto|new_orleans|tokyo|accra|orbit_aurora|geyser_reef|prism_vault|lantern_canals|grand)-[A-Za-z0-9_-]{8}\.(mlk|webp)$/,
  // The city each flight arrives at (scripts/quest/paintArrivals.mjs).
  /^assets\/arrival_(new_orleans|tokyo|accra|orbit_aurora)-[A-Za-z0-9_-]{8}\.webp$/,
  // The faces of its crystal mountain (scripts/quest/paintCrystals.mjs).
  /^assets\/crystal_faces-[A-Za-z0-9_-]{8}\.webp$/,
  // The moulded cockpit and its picture (scripts/quest/cab/cab_body.py; src/quest/cockpit/cabBodyModel.ts).
  /^assets\/vr_cab_body-[A-Za-z0-9_-]{8}\.(mlp|webp)$/,
  // The cities' hosts on the thank-you badge (scripts/quest/packHosts.mjs).
  /^assets\/host_portraits-[A-Za-z0-9_-]{8}\.webp$/,
  // D4+ / G4 VR-exclusive Meshy 3D models and baked textures (src/quest/assets/vr/; docs/vr-patches/NOTE-models.md).
  /^assets\/(vr_cab_glove|vr_cab_stick|vr_cab_lever|vr_cab_boom|vr_cab_brush_head|vr_germ|vr_germ_light|vr_sugar_light|vr_colony_light|vr_spring|vr_spring_water|vr_home_earth|vr_home_earth_mask|vr_home_bench|vr_home_deck|vr_home_lamp|vr_home_plant|vr_home_station|vr_home_rescue|vr_home_tooth|vr_sample_gold|vr_sample_iron|vr_sample_quartz|vr_trophy_shelf)(_normal)?-[A-Za-z0-9_-]{8}\.(mlp|webp)$/,
];

/** Files whose bytes are text worth scanning for banned names (never the audio). */
export const TEXT_FILE = /\.(js|html|css|json|svg|webmanifest)$/i;
