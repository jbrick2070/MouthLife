# MouthLife VR: every 3D model and picture, where it came from and its licence

One list for the whole VR edition (`src/quest/`). The street props' longer history is in
[`licenses/quest-props.md`](licenses/quest-props.md).

**In short:** everything here is original to MouthLife. Nothing needs attribution, nothing is limited to
some countries, and nothing calls a paid service while the game runs: the paid tools were used once, on
the owner's own account, to make the files. The app works offline with no account and no key.

| What | Made with | Licence and terms |
|---|---|---|
| The ending flights' buildings, boats, trees, signs and teeth (`ride/`), the playable mouth's teeth and gum ridge (`mouth/`), and VR-exclusive cockpit/world models (`vr/`) | A written prompt, a concept picture (Gemini image generation through the Antigravity CLI), then Meshy image to 3D (`meshy-7.5`, texture `meshy-7`, 2k) and Blender 5.2 | Meshy Terms of Use, **Pro plan: the customer owns the output**, commercial use worldwide, no attribution |
| The toothbrush head at the end of the cab's boom (`vr/vr_cab_brush_head`) | Modelled and painted by this repository's own Blender script, `scripts/quest/makeBrushHead.py`, after a generated reference picture (Gemini image generation through the Antigravity CLI). Meshy was tried first and its edges came out soft: nothing of that try is shipped | The repository's own licence |
| Street props (`props/`) | See [`licenses/quest-props.md`](licenses/quest-props.md) | Meshy Pro as above; TRELLIS.2 (MIT) with DINOv3 for two sweets |
| The plaque's close-up relief (`street/plaque_film.webp`) and cab paint micro-relief (`street/cab_relief.webp`) | Generated reference pictures (Gemini image generation through the Antigravity CLI), then Comfy Tatami on the owner's own PC, which made tilt and height pictures; packed into one | Comfy Tatami and the Qwen-Image-Edit-2509 model it builds on: Apache 2.0, commercial use, no limit by country. Only the pictures ship, no model |
| Cleared enamel's polish on the flat stage (`stage/enamel_polish.webp`, the Apple app's twin in `AppleModels/stage/`) | Numbers worked out by `scripts/web-models/bakeEnamel.mjs`; no picture, model or other source behind it | The project's own |
| The painted skies round Home, the opening story and the eight cities (`sky/`) | This repository's own code: `scripts/quest/sky/`, drawn once and saved as pictures | The repository's own licence |
| The Surge wave's water and foam (`street/surge_strip.webp`) | Painted by this repository's own code (`scripts/quest/paintEffects.mjs surge`), the same picture every time | The repository's own licence |
| What sparks look like in the cab: foam, bubble, jelly, water, star, flake, soft dot, crystal and sugar (`street/spark_shapes.webp`) | Painted by the same script (`paintEffects.mjs sparks`) | The repository's own licence |
| The city each flight arrives at (`ride/arrival_<city>.webp`) | This repository's own code: `scripts/quest/paintArrivals.mjs` photographs the models of `ride/` above, set up like a postcard | As the models: Meshy Terms of Use, Pro plan, the customer owns the output |
| The faces of the flights' crystal mountain (`ride/crystal_faces.webp`) | One generated picture (Codex's image tool, 2026-12-25: "four flat polished faces of a big natural crystal, softly lit from inside, inner veins, neutral grey-blue"), kept as `assets-src/vr/ride/crystal_faces.webp`; `scripts/quest/paintCrystals.mjs` gives it its light, its cut edges and its size | OpenAI Terms of Use: the user owns the output, commercial use, no attribution |
| The moulded cockpit: dash, sills and nose (`vr/vr_cab_body`) | This repository's own code: `scripts/quest/cab/cab_body.py`, shapes and picture made from numbers, the shade baked once in Blender 5.3 | The repository's own licence |
| The five cities' hosts on the thank-you badge (`ride/host_portraits.webp`) | Two generated sheets (Codex's image tool, 2026-12-25: six people and their waving arms, painted like a family film), kept in `assets-src/vr/hosts/`; the people, their skin and their colours are the game's own (`src/config/hostsAndHistory.ts`), and the first sheet, which had made the darker skins too light, was corrected to them. `scripts/quest/packHosts.mjs` packs them | OpenAI Terms of Use, as above |
| Crystals' shapes, water, the plain sky, fireworks, lanterns, quays, the cockpit, gums, streets | Drawn by this repository's own code | The repository's own licence |

The owner cleared paid 3D services and generated pictures for shipped art on 2026-12-11, this batch
(up to all the credits on the account) on 2026-12-17, and VR-exclusive Meshy 7.5 models (`src/quest/assets/vr/`,
per `docs/vr-patches/NOTE-models.md`) on 2026-12-18. Meshy's terms also say: do not post these models to
its community pages (that makes them CC0), and anything left on its servers is deleted after three days,
so the raw originals are archived offline (on iDream `C:\tmp\mouthlife-3d\`) and the finished files are kept here.

## From source to shipped file

1. `assets-src/vr/models/<name>.glb`: the finished model (glTF 2.0, a JPEG picture inside), cut to its triangle count.
2. `scripts/quest/ride_atlas.py` packs a city's models into one picture and makes each a light far copy.
   Tokyo's pagoda then gets its ringed finial from `scripts/quest/pagoda_top.py` (2026-12-25: only the pagoda's
   copies in `tokyo.mlk` changed, with `--only tk_pagoda`; the source model still has the generated spire).
   The picture's alpha is the window light. On 2026-12-25 the New Orleans houses got limits of their own there; the shipped
   `new_orleans.webp` and `grand.webp` were given the same new alpha, their colours unchanged to the byte.
   The flat game's copies (`src/assets/models/cities`) have both repairs; `tests/cityKitCopies.test.ts` compares the two.
3. `scripts/quest/convertRide.mjs` writes `<city>.mlk` (positions, normals, UVs, triangles) and `<city>.webp`.
   The playable mouth's teeth carry no picture: the game's own enamel shader paints them.
   `scripts/quest/mouth_shapes.py` cuts them and their gum from the untouched originals (Blender 5.3): close and
   far copies with the originals' own smooth normals and a baked shade, in `assets-src/vr/mouth/`, which
   `node scripts/quest/convertRide.mjs assets-src/vr/mouth teeth src/quest/assets/mouth` packs.
4. At its end it calls `scripts/quest/rideFar.mjs`, which gives every light copy (`<name>_far`) light directions read from
   the full model, and thins a second one for the middle distance (`<name>_mid_far`) for the models that need it. The
   tooth's is its crown alone, for the flights' portal, where a gum hides the roots. The script can also be run alone on
   the shipped kits (2026-12-25: that is how today's six were made).
5. Last, `scripts/quest/paintTooth.mjs` paints that crown: a molar's grooves and the soft shade beside its neighbours and
   at the gum, in the lower half of the alpha of all six pictures, which the windows do not use. Run it again after a
   city's picture was made anew.
6. Toronto's City Hall came from its model with blank walls and ragged window strips, so
   `scripts/quest/paint_city_hall.py` paints its panels and windows into `toronto.webp` (2026-12-25), here and in the
   flat game's copy (`src/assets/models/cities`). Run it on both again after the city's picture is made anew.
7. Some landmarks came in one pale or flat colour, which shows where the endings fly close by. `scripts/quest/paint_landmarks.py`
   (needs Blender) paints them in the same pictures, here and in the flat game's copies (2026-12-29): Toronto's stadium and
   CN Tower, New Orleans' trumpet and Superdome, Accra's memorial and Tokyo's round tower. Run it for a city again after its
   picture is made anew; Tokyo's keeps part of the old paint, so only on a picture it has not painted yet.

## Shipped files

| File | Bytes | SHA-256 |
|---|---|---|
| `mouth/teeth.mlk` | 122,896 | `f13525bdad0ea091b96278ec6e7626aca55646ba796044a9ec4e78c9b96289ea` |
| `ride/geyser_reef.mlk` | 1,118,956 | `95fc786a6948cfd582c4406461e75720baf47cde710fd56041ba2b3597a18d46` |
| `ride/geyser_reef.webp` | 932,296 | `1df933fbfef2edb562723e2b48523737ab1a203c0f85e067c6e97eaf1d59285d` |
| `ride/prism_vault.mlk` | 896,064 | `cf3131c851cc74a786b9f72bced2c00c44283932fc2c4b339927052fb94a6ee7` |
| `ride/prism_vault.webp` | 1,163,814 | `e7271b8edf484e06dce9c1d003922106af71724a264eb7e5edb7281fa3ede958` |
| `ride/lantern_canals.mlk` | 1,118,664 | `302936c74108e79966e39123eaced8be79c309faa6cc14b6384e4978fcde6002` |
| `ride/lantern_canals.webp` | 1,328,494 | `2d5ae847f68b87113e3b4912c514b91d0034850f50a0b519c43a9fa96fd54bc6` |
| `ride/accra.mlk` | 1,479,612 | `dd4501ed893bfd5f56c2ac79c4e6e130a4ea0686c32f5533b1f85ce95e3e30db` |
| `ride/accra.webp` | 714,910 | `130cd63cd4410516b170b1365deba71003ba0faa8762c5b1d45b197c56f47982` |
| `ride/arrival_accra.webp` | 102,992 | `a83e120f2f3a4dcb6fab9db504dbd7d850c6f3f27bd018caf6e1c2b606e499e7` |
| `ride/arrival_new_orleans.webp` | 108,960 | `dcb85068f545f40624bf0d0acf244aa71bcd53beae97040374cc6653cd7bf4e7` |
| `ride/arrival_orbit_aurora.webp` | 133,784 | `f9a9d6c9b1d4575e9c7f650b0576357a0c49254f7806724bf1a47eb65d5e45b1` |
| `ride/arrival_tokyo.webp` | 133,812 | `5204aa4a037fd1427f48a2358f4454f3510f7f1e8584124f1fda99c01880b2dd` |
| `ride/crystal_faces.webp` | 27,332 | `3e120f8322377e4f18bc83951eb2d61de52b171f37805a8cf9669b8bdf455f77` |
| `ride/grand.mlk` | 2,612,200 | `83dca13f114f7cc822207fa412db83a6a0690971e29827b87adc031ecfa200e5` |
| `ride/grand.webp` | 966,404 | `6f85e4f5b187e9aa4c0c31877782d4f4fea4f7dc9cfc199c1042b7635a9e0e16` |
| `ride/host_portraits.webp` | 94,010 | `9e12f5127be06024d832f7f4448edb7446c260afcd1f1a42003fcb67bc64a4e9` |
| `ride/new_orleans.mlk` | 2,241,912 | `df370e1183b2f9779bc0d7141fff638b23c3146676ec47f1e48cd95b661d406c` |
| `ride/new_orleans.webp` | 780,970 | `6693fe2b2d04619b1211ab4bb69c83db2ea61a0bcc31187967d816d37bd986d5` |
| `ride/orbit_aurora.mlk` | 1,187,984 | `d25c55ee8f71b45e25aa7011ea843db33e2bf7fc5fd21daf23584d78d17c27c8` |
| `ride/orbit_aurora.webp` | 497,854 | `c47f6b33aa7dfab3f83ed1d8dad5c75d63a40ec4fc0d739b72607ceca86ad2c1` |
| `ride/tokyo.mlk` | 2,244,584 | `4c2755d395e61d926297f86d8e5b485db83544582897ec3efe32e47db65ea5ea` |
| `ride/tokyo.webp` | 1,164,682 | `4af29801c62aea43a267876b24ab9a679911a1be6dbad6f2d3a2a3dc039762e1` |
| `ride/toronto.mlk` | 2,230,072 | `a1c987d33accfeea8a93e3cdd00b6ec300432692332d70a48da117aefd44f8d8` |
| `ride/toronto.webp` | 1,145,834 | `00a18237f7253232969cc55e256e5de38b979bb566f093781d807b1b83cb859a` |
| `street/cab_relief.webp` | 36,950 | `a66455718b1454b69cec1291e2efd13b5434a064a94689d08c04cfbbcf340b8e` |
| `street/plaque_film.webp` | 16,996 | `fe37490c8aea2ba80ac2ce2fb5cc288ee4f76ee7e24e8cd1f942c596d2bc4f8a` |
| `street/spark_shapes.webp` | 38,294 | `fdc170c989f815f3e0a0fb6974de5f55b5d67c163702a09ad86b2399e80818ae` |
| `street/surge_strip.webp` | 83,522 | `82ce48f3fd983e0dfe474e106ccdcdd907102dd10721c9433522e250e3574e53` |
| `vr/vr_cab_body.mlp` | 72,616 | `7d488bb7be8038c9334488030fa64570681e56580555e819b7a944e12a2b97e3` |
| `vr/vr_cab_body.webp` | 77,156 | `49d8697620a9d1d8b61ed8fd18597dcd02bf5f3156a7435aa8b3ebd79190f54b` |
| `vr/vr_cab_boom.mlp` | 43,458 | `0f3d1673b31f9ad1b0df62ce88b3d3404f64a02ce56c667ff631080a3a21a9e6` |
| `vr/vr_cab_boom.webp` | 125,162 | `2a927b53ee23a07c3560be4bc4b302cf332e80fe3ff3c75a2edcf26ae4a1d6c8` |
| `vr/vr_cab_brush_head.mlp` | 47,994 | `d4fc0cd637692c7014df7787151632b6e3b73df6ea37b6b4a65f9be30c75751e` |
| `vr/vr_cab_brush_head.webp` | 8,264 | `f14c2c47f6f8ed8fa80ff097448d393377c570354b6a53e08b1d0c5ee2c740eb` |
| `vr/vr_cab_glove.mlp` | 41,564 | `bff70eebb0b404eff5f9e3c9ea9d2e056fbd7aca5ad5bef6a810940bc5c51986` |
| `vr/vr_cab_glove.webp` | 128,974 | `3da3aa8f24250805200f2556caa7e55572183960e6e2f99c0f5df9c9cabe1ded` |
| `vr/vr_cab_lever.mlp` | 25,624 | `9cf95fc2cd2559703fa6f8d3a990212343c8be842442c7021e0495d4e5858a6e` |
| `vr/vr_cab_lever.webp` | 43,918 | `144471190dcef00124a322fd8b9677e9924cbbb8aae80a64cb0556181a577f7b` |
| `vr/vr_cab_stick.mlp` | 22,572 | `892271f46892ba00642721516812175b06df5e995da22dbee3c6e50dece0e54b` |
| `vr/vr_cab_stick.webp` | 26,570 | `ad1040282a2dea7a149f45ec7a952c6c352d7e955735be025b89bf2f3c6d2dc4` |
| `public-quest/quest-icon-192.png` | 27,746 | `6068bec2703ea54b81a216ea67e841977363bff8b5f8ae35d0d92f1a9aea0667` (Generated in C5 `f136c5a0` for MouthLife VR PWA manifest; owned by MouthLife / project) |
| `public-quest/quest-icon-512.png` | 138,497 | `86684b2259412ce5cb0dfd582e299be128bfd60f447647cd20735b518b22bfcc` (Generated in C5 `f136c5a0` for MouthLife VR PWA manifest; owned by MouthLife / project) |

Its sources are in `assets-src/vr/street/`: `plaque_reference.jpg` and `plaque_film.png` (plaque relief), plus `cab_reference.jpg` and `cab_relief.png` (cab paint micro-relief, v4: 512 by 512, seams red 1.02 / green 1.01 / height 1.09, tilt 0.005, half-shift correlation all under 0.21). To pack again:
`cwebp -q 92 -sharp_yuv assets-src/vr/street/plaque_film.png -o src/quest/assets/street/plaque_film.webp`
and `cwebp -q 92 -sharp_yuv assets-src/vr/street/cab_relief.png -o src/quest/assets/street/cab_relief.webp`.
The pictures of the Surge and the sparks have no source files: `scripts/quest/paintEffects.mjs` paints them, and its first lines say how to pack them again.
`enamel_relief` and `gum_relief` were omitted after two retries failed Tatami seam checks (`> 1.5`); clean enamel and gum walls keep their existing shading.

### Painted skies (`src/quest/assets/sky/`, 2026-12-25)

Six pictures a sky, the faces of a cube (1024 by 1024, WebP quality 90), shown by `src/quest/stage/paintedSky.ts`. To draw one again:
`PLAYWRIGHT_DIR=<folder with playwright> node scripts/quest/sky/bakeSky.mjs <look>`. Bytes and SHA-256 are of the six files joined in the order px, nx, py, ny, pz, nz.

| Sky | What it shows | Bytes | SHA-256 |
|---|---|---|---|
| `sky/home/` | Home: the curved Earth, city lights, dawn, aurora and Milky Way | 166,202 | `210fb4f4781b20c9da92cab5649b796c21a0b209df23fa75b5e53c33c0099db7` |
| `sky/prologue/` | The opening story: a dying star in its nebula | 270,794 | `db0a283be685b3f8b66c5181af14e1661a6490d2e6213d2d778640e92cd940e1` |
| `sky/toronto/` | Toronto: aurora over a blue evening | 123,268 | `9d90fa890cdd7953bec526bd3e8298fb4af6adc84383d8e20fe4bbffda5e5f76` |
| `sky/new_orleans/` | New Orleans | 114,738 | `6fda15b58807419a39cae2410ed86c5fb16724f77e049fa4a61f694505d833b9` |
| `sky/tokyo/` | Tokyo, Mount Fuji in the west-south-west | 131,340 | `de3d16791864f56e2d6e6b4c8e1ea87f5978073dcbae148a4247c99d749747f3` |
| `sky/accra/` | Accra | 114,318 | `82b48c20fb1d11ec8def4a57a6f62c6605847f0fbaa5294ac8db571eac795a17` |
| `sky/orbit_aurora/` | Station Aurora: Earth below, stars above | 252,076 | `d046a30da716e9ddef3682b379cf3b299ccdd987d2ea2ea0a4a3b4f4b0434c6e` |
| `sky/geyser_reef/` | Geyser Reef under a turquoise aurora with curling coral and mint rings | 128,630 | `27e6a18245bf85afc42149c689613f861b1f20a6234c34b46f523aec907b18fd` |
| `sky/prism_vault/` | Prism Vault beneath cyan and violet nebulae with nested diamond facets | 369,030 | `72fdfe63fa60afaffcfb32959a8a8fb51fff06948254617865f98055c151306c` |
| `sky/lantern_canals/` | Baltimore’s Lantern Canals under rose clouds and branching lantern chains | 131,734 | `828576370dd11f307a8f13d09a52b179c814a5f79d3ede53416d2cda72e05bb5` |

The three bonus skies share their procedural shading with the flat stages in `scripts/web-models/sky/`.
After a bake, run `node scripts/quest/sky/measureSky.mjs` to refresh `CITY_SKY_LIGHT` in `src/quest/stage/skyLook.ts`.

## Source models

All 30 credits each, on the owner's Meshy Pro account, 2026-12-17. The prompt is the subject line; every
picture also carried the same style line (glossy toy-like stylised 3D, white background, chunky parts, no
text, letters, logos or brands, for all ages, five-pointed stars only).

| Model | Meshy task | Prompt | Source SHA-256 |
|---|---|---|---|
| `ac_balloon` | `01a28365-2ffe-7678-a485-3d17de5398f9` | a hot air balloon with broad cyan, yellow and pink stripes and a small wicker basket joined by chunky supports | `7ac432ccc7a2a47ee311bda51adc3744285c938fab729e328d56f6a1d3835c2d` |
| `ac_gate` | `01a28364-ddbc-7506-aa75-639573b91b68` | a monumental cream stone arch like the Black Star Gate in Accra with one very large open archway and plain white background clearly visible through it, a golden trim line, and one solid five-pointed golden star on top | `186c13d991c722af356203422304d9cc46e481e87d8f45277d64f3fa3d20bff2` |
| `ac_lighthouse` | `01a28364-e979-74a2-8d52-1b71880efbcc` | a chunky red and white striped lighthouse with a glowing yellow lantern room, balcony and red cone roof | `0aee1fcdc11c40901714f736720c361fd2793fdc8598c1809c20da2d670251ba` |
| `ac_lodge` | `01a28365-245f-74a5-adc0-7396af8d60a3` | a wooden Colorado mountain lodge with a broad dark gabled roof, log walls, a stone chimney and warm yellow windows on every side | `24fccd189514412ff1c419d28e733010673b4c20cf62d8c363416a14ed42a491` |
| `ac_memorial` | `01a28364-f55b-71a0-8a40-5f037c33c0c2` | a cream marble memorial like the Kwame Nkrumah Mausoleum, sweeping curved slabs that lean inward like an upturned sword hilt with open sides, on a round base | `69a660eebc9775eb43e0d62a08d25dc78e7c971c4629bc894bb9fd73d302d382` |
| `ac_miswak` | `01a28365-0dbc-71f0-b0f2-8bfdb8527ce4` | a round leafy green savanna tree with a thick branching trunk and small round yellow fruits | `b287faa640b67f485c8f922dfeb2abfbadf5ffb6549ee979d54de66abe27a109` |
| `ac_palm` | `01a28365-00dc-7529-a199-f965e90aade2` | a coconut palm tree with a gently curved thick trunk and big chunky green fronds | `52f840aac6b6ad198b3b0f37f7a6d305690e818e5f68399164358f825b50f387` |
| `ac_red_rocks` | `01a28365-1874-7262-a1b7-963f5ea94488` | a group of three tall pointed red sandstone rock slabs like the Garden of the Gods in Colorado | `0f32e1e41565f3c21d516531e785c5fc343a3361c0616e6e9a9cc524c4c9bba3` |
| `au_astronaut` | `01a28365-6ac9-70e6-bf5f-8a006a4cde4c` | a cute round astronaut in a chunky white space suit with a shiny golden visor, waving, full body | `003c547c93476b6ee4de7714bd0683b74f54b6dccabc17c2903d306d187b156d` |
| `au_cupola` | `01a28365-5358-738c-a9c3-d0db4705584b` | a space station cupola, a faceted dome of seven thick windows glowing pale cyan on a short white collar | `500d89474a5e188b84126150de059c745cf77c89313fea9aa7a4ca69b18171c8` |
| `au_module` | `01a28365-3bad-7315-8298-799dd6d2b61c` | a white cylindrical space station module with rounded ends, chunky panel lines, glowing yellow round windows and a grey docking ring at each end | `1a8b42b51003d82f390fe393f5d20a70432978b2556ac0367a1407711e474667` |
| `au_skylab` | `01a28365-5fac-72bd-8915-a375173b5c1e` | a golden and white space station with a wide cylinder body, four chunky blue solar vanes in an X on top and one golden side panel | `2ed2cdea8fc7792e3134e909bb9ebdd26fad90d540f3f2035009d52caf246414` |
| `au_wing` | `01a28365-4784-75fa-806e-d5b3775f1138` | one space station solar wing, two thick amber-orange solar panels with a fine grid either side of a chunky white beam | `eb6f0c98a4263be78d2dc32b2cad0c3d357b568a58f491793c32ab31431d2894` |
| `bank_tower` | `01a2835a-81cd-72d6-aded-66e432838e6e` | a tall square white bank skyscraper with a neat grid of bright blue windows on every side, a stepped white roof box and two chunky antennas, one red | `63774882816697cb837336884134afa32173c8f017397bdb65ca92e205428724` |
| `blossom` | `01a2836a-c11c-778b-9aea-14debea4df2f` | one thick glossy pink cherry blossom flower with five rounded petals like a toy badge, chunky and puffy with a golden middle, standing upright facing the viewer | `a4f311f9c83d104d5c8c4a29fbaa2c68e3d947c1e0befc6948fbb9ef1ced3db3` |
| `brick_tower` | `01a2835a-8da3-7448-9628-a59c86e316d0` | a tall square orange brick tower with warm yellow windows on every side, a sloped copper-orange roof and a big rounded glass arch entrance | `5bdebf98c15d047712dd031fab2682e398dd7a0f87dcd15c4531134a7fb8ef64` |
| `ch_clock` | `01a28364-d251-7408-9dca-4afa5e2dcfae` | a white terracotta Chicago tower with a round clock near the top on each side, a pointed white roof and a spire | `a50710d8d9acf460e8f44d639aa2373c1b58104c70d87110777fc71cbff6b232` |
| `ch_deco` | `01a28364-c641-76d1-89fc-a76fc0ae7bbe` | a tall grey stone art-deco Chicago skyscraper with stepped setbacks, warm yellow windows on every side and a green pyramid roof with a golden ball | `2c74328bcf807d3dc3fbf24c507585bb26fb2d9c27713b1e25830762c18ce825` |
| `city_hall` | `01a2835a-6a84-7796-8ab3-1938ef492c72` | a pair of curved white office towers facing each other like Toronto City Hall, one taller than the other, with a low white saucer-shaped council chamber between them on one shared thin base; a wide empty gap between the two towers with plain white background clearly visible through it above the saucer; rows of pale cyan windows | `26a8667b063165042e0d15f42545e612304479ad006ef5990e0fd46ec8c66305` |
| `cn_tower` | `01a2835a-5ed8-73e3-8b9f-8fb2b3b731a3` | a tall slender concrete communications tower like Toronto's CN Tower, three flared legs at the base, a round observation pod high up with a glowing yellow window band and a blue stripe, a small upper pod, a chunky white antenna with a round red light on top; the whole tower from foot to tip in frame | `03499d8dfa8763973c126c91d17793a46c895887e882d32ebfcd41d0d693c2f8` |
| `glass_tower` | `01a2835a-9994-73b3-8fc2-f67048132ad6` | a mid-height teal glass office tower with thick pale diagonal cross bracing on every side and cyan windows | `073259025ae5b272886c81ee7ddd64f9ac10837305f0c2d28115aa02773cf615` |
| `gold_star` | `01a28369-bf39-703e-b0dc-138b78870ebd` | one thick glossy golden five-pointed star like a toy badge, chunky and puffy with rounded points, exactly five points, standing upright facing the viewer | `74e6107178829dc88a7d70c4c11e608db6358236e9de27c60d8390b35e0ebb84` |
| `gum_ridge` | `01a28369-908f-7174-88d6-15465f93d974` | a straight section of healthy coral pink gum ridge like a soft glossy hill, smooth wet-looking surface with a fine stippled texture and five shallow scalloped oval sockets in a row along the top where teeth would sit, no teeth | `a090518921d635fb47b050525e0259be0eb3002f164123f9f3e7a3ce6e2e54d2` |
| `maple_leaf` | `01a28369-b768-7776-bc69-09ddf8538126` | one thick glossy red maple leaf shape like a toy badge, chunky and puffy with rounded edges, standing upright facing the viewer | `a2a49ca4a8ab69c822ca46b78cc79b8f77c1a64499d617485bfc8b50f83d8eb6` |
| `maple_tree` | `01a2835a-bcd2-744a-840a-28d7af3794a7` | one round maple tree with bright red and orange leaf clumps shaped like smooth puffy balls and a short thick brown trunk | `f991bd8c2d33de97df0c4b88cae8a12b574c47d24ade34d18bfbea827ec573fc` |
| `no_bridge` | `01a28364-5c51-75a6-8824-02a7241019d5` | a steel cantilever river bridge section with two tall chunky stone piers and thick grey trusses; a very large empty opening between the piers under the deck with plain white background clearly visible through it | `d2dd8ea64424d1b85ebe54b42c85b715029167becff878330fddb502dbc34096` |
| `no_cathedral` | `01a28364-15e1-73bc-962d-d52f1d568d7a` | a white cathedral like St. Louis Cathedral in New Orleans, three towers with tall dark slate spires, the middle one tallest, round clock, arched doors, warm yellow windows | `4a2c1819c8daa72004b0719fc7adec1683f9b2b7839d04db60fb408ac97c4239` |
| `no_oak` | `01a28364-505f-7506-a578-005b3addef1f` | a wide live oak tree with a thick twisting trunk and big rounded puffy green leaf clumps | `bda35d382fceba6d12a2f5a081c920c72096972f0a063d95a81cfeb9cf94563f` |
| `no_shotgun` | `01a28364-38e1-7613-8128-d442f4871944` | a narrow golden yellow New Orleans shotgun house with a purple gabled roof, a small front porch, steps and warm yellow windows | `70ece3b6db2c21222282091ca10f4d20a4d5129cc96af5dd78c5dea405dbd9f2` |
| `no_superdome` | `01a28364-44ef-7026-8c97-8a0427ae464a` | a huge round stadium with a smooth low golden-bronze dome and curved bronze walls | `7d731a92402c3eda5c44a5119222af4e12c1823a72d2c636c5beee837bb97a79` |
| `no_townhouse` | `01a28364-213e-755d-aaee-ff3da5339b6b` | a purple French Quarter townhouse with a wide wrap-around iron balcony gallery on the second floor, chunky railings, hanging baskets, tall warm yellow windows on every side | `2d3b74a74e3c14da6645c4429e295ee09f8d8a3be6c51d9c7e972e73e6740e6d` |
| `no_townhouse_teal` | `01a28364-2d11-7011-9b96-d863c93bcb94` | a three-storey teal French Quarter corner building with two levels of chunky iron balconies, green shutters and warm yellow windows on every side | `d820a661c81c0a63d022f8b9ab9ea8333526a6a8f6e2d0c99b07a1f679064cef` |
| `no_trumpet` | `01a28364-6853-7515-9502-bed3798e4807` | one big shiny golden trumpet with three chunky valves, lying level, side view | `1bb671082253dedf9fe031802d9768b4a90d2ea8f24d0d65b6808e71832c3f48` |
| `row_house` | `01a2835a-a4fe-763c-86fc-399872fd3d43` | a cosy two-storey blue Toronto house with a steep navy gabled roof, a small porch, a chimney and warm yellow windows on every side | `1ff1c3f4ea0b9aced8a07ba960d4eeae2162f0d32a1ad29bfc65273d788d8915` |
| `sailboat` | `01a2835b-5db9-7237-944f-9d2d6264c7df` | a small white sailboat with two thick full sails and a chunky mast | `288cae3e4e9f05e100fd2d624473adf71c4c83153212577c52efe8f79fce23b0` |
| `stadium` | `01a2835a-7600-721e-8eec-cd64c38c51f1` | a big round sports stadium with a smooth white ribbed dome roof, a grey drum wall and a glowing yellow window band all the way round | `61ce09b43a1c24676c162cc4e2765740b490a208ba2448f152d5e72c201e8646` |
| `streetcar` | `01a2835a-b0c6-75b7-9796-3902f9be3ca5` | a red and white Toronto streetcar tram with warm yellow windows, rounded corners, a dark skirt and a short chunky roof pole | `ac58dc06437a53c8af32ba0ccdb24d1554ceaa6270c1346213399d36368df9bf` |
| `tk_bullet` | `01a28364-ba40-7233-acf0-3e6b92a2e44c` | one white bullet train nose car with a long smooth pointed nose, a blue stripe and cyan windows | `c7e9c5e058da108a02d80797a13cad8d939882d9eaf0155bad87ac2c3f8fcb62` |
| `tk_cherry` | `01a28364-ae86-764d-9990-81ede739c2c2` | a round cherry blossom tree with puffy pink blossom clumps and a short thick brown trunk | `689c072b090f6491fa728b2a0afc7df937ba1bae23d96e5011898b1375118ff4` |
| `tk_clock` | `01a28364-a313-759a-8523-52b25bfca9e6` | a purple clock tower building with one giant round dial on the front split into a cyan arc and a red arc, two chunky hands and four simple marks, indigo roof | `e3963230f5556b409924cce168684bc5d953fdd9e6ef4cf0689b74eac64c2110` |
| `tk_neon_a` | `01a28364-8b31-7137-bbfc-0d0323ff97d3` | a tall narrow Tokyo city building with big blank glowing neon panels in pink, cyan and yellow on every side | `54e7ff6111cf229ca386d1f84f7f8c59d1e2372c106ac6ff8d27293d2d9a5691` |
| `tk_neon_b` | `01a28364-9764-7165-a6fc-53e0ca1bca05` | a round-cornered cylindrical white Shibuya building with blank glowing pink and yellow screens and blue windows | `149990e8c890112e38477d6b533fe7d9d78d978c3c17558a004b5350878c5477` |
| `tk_pagoda` | `01a28364-7f6f-726e-8ecf-c4ecdb3f0b33` | a five-storey red Japanese pagoda with dark curved roofs and a golden spire | `4bd01e1887cc1578ada71be139f96a648f65af4a0b4d18a7380ebbf6896846e2` |
| `tk_tower` | `01a28364-7402-730b-b699-6a70396c4382` | a tall orange and white lattice steel tower like Tokyo Tower with four wide-spread legs and a big open arch at the base with plain white background clearly visible through it, two observation decks with glowing windows, chunky beams | `b8c06c54c648f648e866854aec9c42dcb2bded65a2a0ff1ba4203c6f65e89e28` |
| `tooth_boat` | `01a28369-de93-71ef-92e1-72723c1f8702` | a cute little parade boat shaped like a toothbrush, thick blue handle as the hull, chunky white and mint bristles at the front, a small golden lantern at the back | `09446d004222a8454e65bb1bd71e4adde907cbeef99948e3c21295ed21fce5ae` |
| `tooth_canine` | `01a28369-9fc5-7500-a0a7-77d62c8c8a36` | one human canine tooth crown, smooth pearly white enamel with one rounded point, standing upright with the point up, cut off flat at the bottom | `415ae9fe78a048b2d9b433ca5fefc54b280f57bebfe8480048eaa2544748c816` |
| `tooth_citizen` | `01a28369-c709-77dc-83ca-45d5f0faae3b` | a cute friendly smiling tooth character, round pearly white molar body with two short stubby legs, two chunky arms raised high cheering, big happy eyes and an open smile | `b4acfccbf43d83652e8d8c91292da664c20619448a2f7853ef19e4a6e2748c4d` |
| `tooth_hero` | `01a2836a-b992-732e-8876-03e4d5a9e888` | one whole giant molar tooth standing upright, smooth pearly white enamel crown with four soft rounded cusps and two thick rounded roots below, very glossy with a faint pearl rainbow sheen, no face | `9053546434b252d7064b6bf2703f969ea72738e3db75b3a54edc739762b38b3a` |
| `tooth_incisor` | `01a28369-97f1-73a6-aad4-da7aa8b459f2` | one human upper front incisor tooth crown, smooth pearly white enamel with soft rounded edges, a faint translucent biting edge and gentle vertical ridges, standing upright with the biting edge up, cut off flat at the bottom | `4e4353e2f74123e0b73e22dc8386af988704e3ee95430091b1abe673a535307d` |
| `tooth_molar` | `01a28369-aff6-73d1-a35f-91875c6b443c` | one human molar tooth crown, smooth pearly white enamel with four rounded cusps and softly carved grooves on top, standing upright with the chewing side up, cut off flat at the bottom | `64514c79e90ca5d8b8171df8124dbafff6a4d4e14d0d5474959776fbfb689cc1` |
| `tooth_premolar` | `01a2836a-e046-7277-b8fc-c1210927335a` | one human premolar tooth crown, smooth pearly white enamel with two rounded cusps and a soft groove between them on top, standing upright with the chewing side up, cut off flat at the bottom | `c140f0db3454a2030a5df3797fc4463ea43b9711a1eeec25ef0be2cdf552befa` |

### The moulded cockpit (`vr/vr_cab_body`, 2026-12-25, this repository's own script)

No outside service and nothing downloaded. To make it again (about 20 seconds on the processor):

```bash
blender -b --factory-startup -P scripts/quest/cab/cab_body.py -- <out dir> [--preview]
cwebp -q 90 <out dir>/vr_cab_body.png -o src/quest/assets/vr/vr_cab_body.webp
cp <out dir>/vr_cab_body.mlp src/quest/assets/vr/
```

3,776 triangles with colours in the vertices, and one 1024 picture that only darkens them (seams, ribs, vents,
screws, the ship's name, baked shade). It is built to the numbers in `src/quest/cockpit/cabParts.ts`; if those
change, change them in the script too. `--preview` also draws the cockpit from the seat.

### Bonus city models (December 27, 2026)

Geyser Reef, Prism Vault and Baltimore each use four original models. The owner approved 360 credits for twelve single attempts. Each successful Meshy 7.5 text-to-3D task cost 30 credits. Standard geometry, 45,000 triangles requested, Meshy 7 textures at 4K with PBR. The original GLBs, previews and task manifest are archived on the development Mac under `Documents/MouthLife v3 Alpha/City models/Meshy originals`. The college is a fictional harbor landmark, not a reconstruction of a particular building.

The finished files in `assets-src/vr/models` use the original UVs and base color, simplified in Blender to the counts below. Their feet sit at zero and the longest side measures one unit. For each of `geyser_reef`, `prism_vault` and `lantern_canals`, use an empty work directory for the atlas. The picture has three 1,024-pixel tiles and four 512-pixel tiles. The fourth new model shares that last quadrant with the cheering tooth, portal crown and gold star.

```sh
blender --background --factory-startup --disable-autoexec --python scripts/quest/ride_atlas.py -- --src "$PWD/assets-src/vr/models" --out "$work" --city "$city"
node scripts/quest/convertRide.mjs "$work" "$city" src/quest/assets/ride
node scripts/quest/paintTooth.mjs "$city"
```

After all three are packed, run `native-apple/Scripts/city_kits.py` with the ride directory and an empty staging directory. Copy the three new pairs from staging into `src/assets/models/cities`. The Xcode build does the same conversion for the app. Quest keeps an additional middle distance mesh.

Each prompt ends with the same direction.

> Premium stylized 3D adventure game miniature. Clean readable silhouette, detailed painted surfaces, tactile rounded edges, rich saturated colors, restrained highlights and softly shaded recesses. One isolated complete object, no scenery, no pedestal, no text, no logos.

| Model | Task | Triangles | Prompt before shared direction | Original GLB SHA-256 | Finished GLB SHA-256 |
| --- | --- | ---: | --- | --- | --- |
| `gr_crown` | `01a2ba6f-36b7-70f0-8ae8-048a764e8bda` | 6,200 | The landmark of an underwater city. An elegant tall marine science tower like an inverted sea urchin jaw called Aristotle's lantern. Exactly five massive curved ivory enamel blades rise around one tall glowing turquoise central pearl-shaped lighthouse lens. Carved terraced sea-green stone core with cheerful recessed round amber windows, two thick copper balcony rings, sturdy basalt foot. Crown rises dramatically above it. Strong flared five-point silhouette. Assembled architecture, no creature, no floating parts. | `afe39f953d35993e5ba769d29f9b857307ad90d2bf6b420091fc378abf1fa51d` | `d2849fc0fa824065c1f0c6bbf562171cfd8ade09e68fe234c3402be188b745d8` |
| `gr_vents` | `01a2ba71-26bc-7778-9271-01237c8ae8d5` | 3,500 | A single cluster of three chunky deep-sea hydrothermal chimneys of graduated heights growing together from a single basalt rock. Longest tube curves inward. Thick flared coral-orange rims with irregular oval mouths, deep teal cavities, fluted blue-black walls ribbed with warm terracotta and golden mineral deposits. Three cushion corals attached at the foot. Asymmetric triangular silhouette. Solid mineral fantasy sculpture, no water jet, no steam, no bubbles. | `b82539ccbc2b11082a5637384ca1100e527fb25cd1f374398de3bd7495e69861` | `e7d9340bb2af61e939401e65166c3386c635f0d3decedc0c038e760c000681e8` |
| `gr_lodge` | `01a2ba71-26b6-772b-9417-054abc6b76bc` | 5,300 | Sea turtle inspired little coral reef lodge, a charming wide two-storey oceanographic home built around a peach conch snail shell. One very large spiral shell roof curls over a teal ceramic ribbed facade. A bank of glowing oval golden portholes, thick round bronze rims, orange arched front door, thick stilt feet. Readable chunky shapes, no surrounding reef or pier. Home for a fantastical underwater village, shell roof visible from all angles. | `2cf5d347d7f7163f5fbcf264d3f9c82a18452ce3a6aa56eb9b3a35745c72d10c` | `58a6cfe9707e387eb765caee0680ed474532bb135a0e7ebebe92a42dc612b93e` |
| `gr_skiff` | `01a2ba71-26af-7159-bf79-ffc5600eb452` | 3,900 | One compact fantasy ocean skiff with a scallop shell canopy. Strong long horizontal silhouette, left-facing prow. A single carved turquoise wooden hull with ivory scalloped rib trim and a copper keel, spiral orange bow, cockpit with broad blue windscreen. An upright pale coral fluted fan shell sail fixed into the aft deck. A tiny cylindrical amber lamp on the stern. Empty vessel, sealed hull, no wake, no sea, no stand, no rope, no crew. | `75b048196e54e05e612bfdc4a1cb8ecb3c77700ddae3ef58a0799479f53979fd` | `d2a255cde0ccbcfe58f0b3677e5e9b136be4ab97c5d3b437bc6315a6c29affbd` |
| `pv_gate` | `01a2ba72-6624-7242-91d9-ec177e241cf2` | 5,900 | An ornate monumental free-standing gateway for a floating enamel archive. A single tall open diamond portal with a large clear walk-through opening. Nested chunky beveled faceted rings of violet, periwinkle, bright cyan and milky ivory ceramic form a rotated square standing on two stout splayed brass feet. A small gold keystone at apex and a matching rose quartz accent on each shoulder. Very clear empty centre all the way through. Solid opaque polished surfaces, no force field, no stairs. | `913cb94b1edffb02534482ef7d34e724acb474fdd7e7e53c1f7716bd5ae87c35` | `7242282bb8f5bb5aae30313cca3155b7ba3f2d2023671792adbb4df9f7e2f785` |
| `pv_lens` | `01a2ba72-a9bc-76ba-9f44-424f6cd289ff` | 5,100 | A whimsical compact orbital observatory. A single tilted geometric half dome of tessellated violet and cobalt panels, topped by a prominent short wide telescope tube tilted upwards, luminous pale cyan circular lens, concentric chunky golden rings. Short faceted pale lavender drum below the dome with three dark recessed horizontal window slits and ivory ribbing. A floating science station with finished underside. Geometric, crafted, graceful. No ground, no satellite wings, no antenna. | `6210a757666c8d60d6fe70681cb9fa9be494e4c4507af2389621611cb5b3acc4` | `71a2b081922d55a9546677fcf9fecfeebc74fe7ad56e5f1c7dfe814df8d8db1e` |
| `pv_spire` | `01a2ba72-c031-7262-b637-92d2e1bcefbb` | 3,600 | One elegant tall slender faceted crystal spire built from twisting interlocking bundles of hexagonal enamel rods. Four shorter opaque indigo and ice-blue columns lean against a central elongated lavender hexagonal crystal with a sharp asymmetric diamond-shaped tip. Three curved champagne gold clamps binding the bundle, ivory ribbed ceramic core, tiny cyan lit insets. Smoothly finished octagonal base with dark violet foot. Distinct rising corkscrew silhouette, no ground, no surrounding stones. | `aa2919edf8910fa9de62ce5caab151d2fa78ee870723d459a293ae7efcf1bee7` | `d74a53c4957f3f4603c1c9ba0dc6c62e50714af36a39cfa98840afcc4a699244` |
| `pv_ferry` | `01a2ba73-bdc7-7723-a924-589905901073` | 4,100 | Beautiful small futuristic prism ferry, a single streamlined flying vessel with a broad manta ray silhouette. Lavender enamel diamond fuselage with a black violet wraparound faceted cockpit, large swept cyan fins folded into triangular prism shapes, gold trim, two chunky round pink thruster ports aft. Sleek angular origami contours with softened bevels. Visible cockpit, cohesive layers, finished underside. No individual pilot, no glow trails, no landing gear, no plinth. | `8c49806e412feaad738005f0157f9e9670b07721c55be0faed1e7ef2fd184815` | `38929d365f2a5870b3c3a168859a59c1cddb02a7821778e2f249f705dca5711b` |
| `lc_college` | `01a2ba73-fdab-7423-b07e-7733bf363642` | 6,800 | An imagined nineteenth-century Baltimore brick dental college on the Chesapeake waterfront. One symmetrical freestanding red-brick Georgian school with three stories and five window bays. Prominent central cream stone pediment with a simple raised white molar relief above the front door, four chunky pale portico columns, warm recessed amber sash windows, blue-black pitched slate roof and a small copper-green cupola. One short front stair. Elegant educational building, no lettering, no grounds, no fence. | `3a76add8147fe1d9a0d51d94fd3d9e2fdc7ffffbbb621eb6571e04ad63a78567` | `31eb28fc32c76cba760d8a35c85907b2ea6bc56cac9ffb1adfedf53a11835c2f` |
| `lc_row` | `01a2ba74-2ded-7313-847c-64cc92665f48` | 4,800 | A freestanding connected pair of charming narrow Baltimore rowhouses with a strong stepped roofline. Tall two-storey red brick and deep plum facades with green patinated metal cornices, large recessed golden sash windows, navy and coral doors with fanlights and two bright white marble stoops. Small brick chimneys. Strong horizontal cornice relief and playful irregular heights. Solid backs and sides. No shops, no signs, no ground plane, no people, no landscaping. | `24b2f93830cd6a9c6d4bea8e403b13a5f3c5408d4e7cdb2f50502ef2225f396f` | `186fa33dadf9c1659cf8ad3dc2794fa344844991133ff59f8833311a3171631f` |
| `lc_bridge` | `01a2ba74-d7ef-7696-ade7-8323a4bf6c9f` | 5,900 | A freestanding low arched Baltimore canal bridge spanning left to right. One large wide CLEAR OPEN semicircular arch through the center. A chunky red brick span with pale limestone capstones and voussoirs, two sturdy stone abutments, curved dark teal parapets, four stout square brass lanterns with amber glass mounted directly above the four end posts. Broad graceful silhouette, width three times overall height. Open underneath with no floor between the abutments. No canal, road extensions, terrain or water. | `e7056e2098f201167454dd28a56d71d303692df089157905272f734691a3ffed` | `7ab699b49d17988b16fe78b87861ecd6406d4d5aba913bbfcfddbb002bfa6b15` |
| `lc_skipjack` | `01a2ba75-973c-72ce-80eb-a3a50eeb8de5` | 4,600 | One complete Chesapeake Bay skipjack oyster sailboat, side profile. Shallow long white wooden hull with oxblood red bottom, navy blue rub rail, pointed bowsprit, low stern deckhouse, one tall aft-raked dark wooden mast. Two broad triangular wind-filled cream canvas sails fastened to the mast, a smaller ochre jib at the pointed bow, one broad ivory mainsail aft with a long boom. Small coral pennant. Strong simple silhouette, thick sturdy spars, no thin rigging, no water, no base, no crew. | `c1c651b5f84524cc2e81d0b0d4e2ceea1702387133f3b75270f409d7b13b146e` | `2325b039a0a40d2e7e59a0c74b589b13b3c54da704707fdfbac81c40668845f3` |

### VR-exclusive models (`src/quest/assets/vr/`, 2026-12-18–2026-12-19, Meshy 7.5 Pro, 30 credits each)

Raw Meshy originals are archived on iDream (`C:\tmp\mouthlife-3d\meshy-raw-2026-12-18\` and `meshy-raw-2026-12-19\`, SHA-256 verified before local deletion, per `docs/vr-patches/NOTE-models.md`). Shipped `.mlp` + `.webp` files are decimated and baked in Blender via `finish_prop.py` and packed with `scripts/quest/convertProps.mjs`.

| Model | Meshy task | Prompt | Raw GLB SHA-256 |
|---|---|---|---|
| `vr_cab_boom` | `01a28f44-c5ea-713e-af74-c849bc704dc9` | a chunky glossy spacecraft sonic toothbrush arm boom for a tooth-cleaning submarine (navy and teal nose housing with bright cyan glowing collar ring, articulated metallic neck, sculpted pearl-white brush head tip, coral accent trim) | `8c0b197039af159edf05946809805b78262e82a0ecdbdc0f0d7905b2bd2a52bf` |
| `vr_cab_glove` | `01a28bd0-cc5e-761c-99ed-dc4850b27bba` | a chunky glossy friendly pilot glove for a tooth-cleaning submarine (left hand, relaxed ready grip pose, turquoise teal cuff, bright cyan and pearly white articulated shell, coral accent trim) | `032e7ea72f884e346a3098f77023db57c383e8ec82a87af9c34607a3638952fa` |
| `vr_cab_lever` | `01a28bd0-cc4c-7487-817c-22860eef4faf` | a chunky glossy spacecraft scrub throttle T-bar lever on a round cyan collar and teal stalk, smooth pearly white ergonomic handle with subtle grip ridges and coral accent end-caps | `f57bc32b96a824cfe9cd2423cbc51861be41be36a57c41457e28867f4c2863d1` |
| `vr_cab_stick` | `01a28bd0-cc46-7268-8917-6cf0968497c0` | a chunky glossy spacecraft control joystick with dark slate fluted stalk, bright cyan ring collar, smooth pearly white ergonomic dome grip knob with teal trim band | `822ac149bf783b1a046d9e34327e4659f934590800fb496984a5cafc45f1bd03` |

`vr_cab_brush_head` (2026-12-25, 3,087 triangles, one 512 picture) has no Meshy source. `blender --background --factory-startup --disable-autoexec --python scripts/quest/makeBrushHead.py -- --out <dir>` writes the same model and picture every time; `convert()` of `scripts/quest/convertProps.mjs` makes its `.mlp` and `cwebp -q 88 -m 6` its `.webp`.

### G4 entity models (`src/quest/assets/vr/`, 2026-12-17 Meshy 7.5 Pro, carried over per `NOTE-models.md` §1 & §3)

Originals are archived on iDream (`C:\tmp\mouthlife-3d\meshy-raw-2026-12-17\{germ,sugar,colony}\`, 30 credits each = 90 total). `vr_germ` (4,000 tris, 1024 maps) is copied from `src/assets/models/germ.*`; the three light copies (512 colour + tangent-space normal maps) are decimated and baked in Blender via `scripts/quest/bakeNormals.py` and packed with `scripts/quest/convertProps.mjs`.

| File | Meshy task | Tris | Bytes | SHA-256 |
|---|---|---|---|---|
| `vr_germ.mlp` | `01a28794-ef25-7589-b214-0bcd50cec502` | 4,000 | 117,984 | `d731f607a54e950c1541aa136a60eef06e4a53eba8187f9c24b70b606a54af13` |
| `vr_germ.webp` | `01a28794-ef25-7589-b214-0bcd50cec502` | — | 180,404 | `3c86a89499bab6a5359bae2e76d2a29030896c55a7a6353a3ecccdc768f97909` |
| `vr_germ_normal.webp` | `01a28794-ef25-7589-b214-0bcd50cec502` | — | 216,618 | `eeeb114208c0a97a49ff27ae23e3807d1dbe58f9f4fbec1b3c1579e51e091983` |
| `vr_germ_light.mlp` | `01a28794-ef25-7589-b214-0bcd50cec502` | 900 | 25,960 | `71403cf28be0d2e44660dd1d1cc1994ba9e94b0159c9bf82b7845247012cec48` |
| `vr_germ_light.webp` | `01a28794-ef25-7589-b214-0bcd50cec502` | — | 60,314 | `369c4418724f6913bc8851fc0b2b31ac0cf85dd0459faff1ea489d52bea7c34e` |
| `vr_germ_light_normal.webp` | `01a28794-ef25-7589-b214-0bcd50cec502` | — | 63,734 | `1d0852395fae37def00e20427d8687e3cfb7ad37552a023c52b2ad7c6cf4caca` |
| `vr_sugar_light.mlp` | `01a28794-ef2a-7590-9950-596e6883dd05` | 600 | 14,400 | `71f8bb8d7da8cf3092f777237987234b60820bd533976e98b8b519b0bccf3ba6` |
| `vr_sugar_light.webp` | `01a28794-ef2a-7590-9950-596e6883dd05` | — | 64,830 | `5d255e1f0f549335ad19b72f927d1a8ee686158aa434422b6fdbb48d8bf6132f` |
| `vr_sugar_light_normal.webp` | `01a28794-ef2a-7590-9950-596e6883dd05` | — | 36,570 | `1797299e6a65b57324f21755df1d376d67f0ed4deccc344fca23cae19c1a74b9` |
| `vr_colony_light.mlp` | `01a28794-ef29-7244-b619-77f553c87179` | 500 | 13,080 | `8eeacce996cbc276de6b7a0132368dd1abb11e661a02f57f1dda353f572fc00b` |
| `vr_colony_light.webp` | `01a28794-ef29-7244-b619-77f553c87179` | — | 27,978 | `36cabc6c39ad25ee984aa53ad6a7ab565bcb85e360348cee9e78f3a043771b0e` |
| `vr_colony_light_normal.webp` | `01a28794-ef29-7244-b619-77f553c87179` | — | 32,522 | `817cf1e5ea3e64a0efcf8c86c74be7b81019b4a302d5eb7b2edb2473adf6267b` |

### H2 Home in orbit room props (`src/quest/assets/vr/`, 2026-12-19 Meshy 7.5 Pro, 30 credits each)

Originals are archived on iDream (`C:\tmp\mouthlife-3d\meshy-raw-2026-12-19-v7\vr_home_*\`). Decimated and baked (1024 colour) locally in Blender 5.3 via `finish_prop.py` and packed with `scripts/quest/convertProps.mjs` (`{ texture: true }`) + `cwebp -q 86`. Combined budget leaves room for I1's `vr_trophy_shelf` under 30,000 tris total.

| File | Meshy task | Target Tris | Bytes | SHA-256 |
|---|---|---|---|---|
| `vr_home_bench.mlp` | `01a290bf-f2e0-7049-a625-a17619a0bcd9` | 4,000 | 89,968 | `6ed3384aaa1e0374cb8deb31212f3238fab780604cbce21e3101a71ed17c92d2` |
| `vr_home_bench.webp` | `01a290bf-f2e0-7049-a625-a17619a0bcd9` | — | 90,480 | `25b01128a8f1611a2b087a4ded7af217557429f41c728321f2de8119b6b18d01` |
| `vr_home_lamp.mlp` | `01a290c0-85f9-73b0-887d-e3e90bcc029c` | 3,500 | 70,168 | `cd73c901056e971e881550316abcc64338fd3bbe67d2ecc9bb5901bf6cb524f8` |
| `vr_home_lamp.webp` | `01a290c0-85f9-73b0-887d-e3e90bcc029c` | — | 76,246 | `99c4d65e9659a8d71e2b8806c632ab0580655c9d2baaa44495b73aeabe60b129` |
| `vr_home_plant.mlp` | `01a290c1-2e06-759c-a57d-afae47cf330f` | 4,500 | 143,266 | `72e0d4ac93066b26a6cb1e29a0928dfc2db545ab3809dde3abc82b3b8c6c082b` |
| `vr_home_plant.webp` | `01a290c1-2e06-759c-a57d-afae47cf330f` | — | 158,666 | `4002c628e69f4fe90d7f0238e5ce456744ae90dac7a384e89b8f0a92f9e66914` |
| `vr_sample_gold.mlp` | `01a290c2-5454-757a-9b4e-327f3b2547c5` | 3,000 | 68,784 | `b07cae80bef56d8e10a002b44e2dee15d1d914c2a60ce2be75f1dd625848a6f0` |
| `vr_sample_gold.webp` | `01a290c2-5454-757a-9b4e-327f3b2547c5` | — | 42,280 | `23a0e38b66d2c636a48f558bfe7cef8dd3b268e74d232f5a438c03cd927b7871` |
| `vr_sample_iron.mlp` | `01a290c3-0c7b-7010-9626-a24b72225a4e` | 3,000 | 77,376 | `98925d2697250d78031be7dace991199d2f2e293f5f8231da61e4c5b9d829dc0` |
| `vr_sample_iron.webp` | `01a290c3-0c7b-7010-9626-a24b72225a4e` | — | 49,920 | `ad88c10e722a71dc2504a39d00f0604446a8f765c8d0d1a1b3304f115b502c1a` |
| `vr_sample_quartz.mlp` | `01a290c3-ed2f-73ac-b9bd-fa50c8e2ddf5` | 3,000 | 66,528 | `d4b437341090fb948793e94a65ab6a93741b5adb13b8dfb023b457fe2de4db10` |
| `vr_sample_quartz.webp` | `01a290c3-ed2f-73ac-b9bd-fa50c8e2ddf5` | — | 38,102 | `01bb899c60ed3bf5821e60ff87af623a7ab6ad5ae634f84487f08f439bd8ed1a` |
| `vr_trophy_shelf.mlp` | `01a290c4-ed0a-7483-9ef1-3c5ff02aaa07` | 12,000 | 239,008 | `906cb0d54cc021e772f0cf9d9b80b372ca4fa2bd7fac012f85597033651fce7f` |
| `vr_trophy_shelf.webp` | `01a290c4-ed0a-7483-9ef1-3c5ff02aaa07` | — | 109,592 | `b15ce177bb05eec392bde67938b60f393c3f165340ebf47a4a96719897c10349` |

### Home's round deck (`src/quest/assets/vr/`, 2026-12-25)

Made in this repo, no outside model: the shapes are code (`src/quest/places/homeDeck.ts`), and `scripts/quest/bakeHomeDeck.mjs` paints the plates and bakes the light and the furniture's soft shadows in Blender. Bake again after moving furniture.

| File | Pixels | Bytes | SHA-256 |
|---|---|---|---|
| `vr_home_deck.webp` | 1024 x 1024 | 62,362 | `a10b73bb47e86299e405a1c0005bc627c400b91a82ef9e39528398f04e78a255` |

### Home's globe maps (`src/quest/assets/vr/`, 2026-12-25)

Drawn by `scripts/quest/bakeHomeEarth.mjs` from this repo's coast map (`src/assets/models/earth_map.webp`), no outside picture.

| File | Pixels | Bytes | SHA-256 |
|---|---|---|---|
| `vr_home_earth.webp` | 2048 x 1024 | 256,256 | `7e841c2555344589f02ca6f91773270c42fe6a8db2cbdee48bb6ad015b3522d4` |
| `vr_home_earth_mask.webp` | 1024 x 512 | 125,104 | `44f25c2ab0782f2c3877bfaeac74e9b144eea47bbfadfa60ee2dce1216a0ed21` |

### Home's prize tooth (`src/quest/assets/vr/`, 2026-12-25)

A lower first molar as a dentist knows it, with five cusps, one for each city: three rounded ones on the cheek's side, the last of them small and at the back, two taller pointed ones on the tongue's side, grooves in a Y between them, and two roots that part under the neck and lean back. It replaced `tooth_hero` here, which has four cusps and stays in the ending flights.

Generated with Meshy 7.5 (several pictures to 3D, 30 credits) from one sheet of four views, cheek, tongue, front and top, that Codex's image tool painted over a grey guide shape made here from numbers. A first try from a single picture (task `01a2ae6f-0884-7449-be70-66cbb3b40ffd`, 30 credits) came out flat and is not used. `scripts/quest/prize_tooth.py` (Blender) widens the raw model (raw GLB SHA-256 `c7f5e121242119274da9a545927d1055258cce83a3e13b825971925762fd80d4`; kept with the Mac's Meshy work files, not yet archived on iDream) from cheek to tongue, sets the fifth cusp on the cheek's side, rounds out the grooves and cuts it down with its own smooth normals to `assets-src/vr/models/tooth_prize.glb` (SHA-256 `e47f0d6fc2821f34d7cb0ab0e7eff1f41a382ce5465957c6bd3cca22b715c6b3`), which carries no picture. `scripts/quest/packHomeTooth.mjs` works out colour and soft shade per vertex and packs it.

| File | Meshy task | Tris | Bytes | SHA-256 |
|---|---|---|---|---|
| `vr_home_tooth.mlp` | `01a2ae74-c6fb-7670-b0dc-65d58f45c865` | 2,500 | 30,072 | `0949fbbb00a6b8747d8357749edd2a71c10c915d3cc487dbfe0491c77389952d` |

### Home's markers (`src/quest/assets/vr/`, 2026-12-23)

Both stand on y = 0, face +Z and are about 1 unit across (`homeMarkers.ts` centres and sizes them). The station is cut down in Blender from this repo's `assets-src/vr/models/au_skylab.glb`; the rescue molar in its life ring was generated with Meshy 7.5 from a Codex-generated reference picture (30 credits).

| File | Meshy task | Tris | Bytes | SHA-256 |
|---|---|---|---|---|
| `vr_home_station.mlp` | `01a28365-5fac-72bd-8915-a375173b5c1e` | 2,500 | 73,912 | `00e5e089a959fa2055bdfd9164c1dbdfaa8c9833bbc780c05af892d9ad493883` |
| `vr_home_station.webp` | `01a28365-5fac-72bd-8915-a375173b5c1e` | — | 96,228 | `3bc69f7e6eec5051d3299a8f03273a361fc701eb6d2ddc2392a36d6c1d24e258` |
| `vr_home_rescue.mlp` | `01a2a6dc-a238-7037-bdbe-9da34617d0a7` | 3,000 | 78,960 | `75cebc721dea4e551851bcdd4f68c47b6adb3577249fd9841f1259f02547a8b0` |
| `vr_home_rescue.webp` | `01a2a6dc-a238-7037-bdbe-9da34617d0a7` | — | 68,746 | `1da56670cd5899cbf15ea63120d6da2ea2ebcae6bb01ce39add04e5e8c030917` |

### The saliva springs (`src/quest/assets/vr/`, 2026-12-25)

Generated with Meshy 7.5 from a Codex-generated reference picture (30 credits). `scripts/quest/monuments.py` (Blender) cuts the raw model (raw GLB SHA-256 `942f252ee356449edd2451c154f2f975cc94dd7c09505a972d5d2c42eff5670e`; kept with the Mac's Meshy work files, not yet archived on iDream) down, adds the water and bakes both onto one colour and one normal picture; `scripts/quest/convertProps.mjs` (`{ texture: true }`) packs them, the pictures with `cwebp -q 88 -m 6 -sharp_yuv`. Drawn by `springLook.ts`: outer radius 0.98, rim 0.35 over the street; the water's own zero is its level.

| File | Meshy task | Tris | Bytes | SHA-256 |
|---|---|---|---|---|
| `vr_spring.mlp` | `01a2ac8d-c393-72a1-afa5-eee24b02d165` | 1,060 | 26,280 | `ac1a19ee972b770cb8a7e9ac17884d59a08c170e1905dd0663c20753058631d1` |
| `vr_spring_water.mlp` | built in `monuments.py` | 468 | 10,216 | `e326c31bbd9284f0bd092a1936a85e0a6f0678c89b774ab6a519477779d6f09d` |
| `vr_spring.webp` | `01a2ac8d-c393-72a1-afa5-eee24b02d165` | — | 61,380 | `bf0b59cc00ab0bad7bfe05126df42afcd84d48998ca31bf8db7f93cac20a0690` |
| `vr_spring_normal.webp` | `01a2ac8d-c393-72a1-afa5-eee24b02d165` | — | 38,436 | `61f2f606ee0ab01cc2accf5893da4745703ee8358b3551c24213ecc4b62a1c31` |

The flights also reuse five landmarks from the street props (`toronto_watertower`, `neworleans_riverboat`,
`tokyo_vending`, `accra_canoe`, `aurora_satellite`); their record is in `licenses/quest-props.md`.

### The district gate (`src/quest/assets/props/`, 2026-12-25)

Generated with Meshy 7.5 from a Codex-generated reference picture (30 credits). It replaces the first gate (its record: `licenses/quest-props.md`). `scripts/quest/monuments.py` (Blender, `gate`) measures the raw model's outlines (raw GLB SHA-256 `f10c2e55b9114ad28e51b9782316d05897ec31f5133803caf8cbf1da289ad146`; kept with the Mac's Meshy work files, not yet archived on iDream), builds a clean shell along them with the old gate's footprint, adds the star's socket and the ribbon and bakes the raw relief onto one colour picture. The source marks the ribbon with red vertex colours; `scripts/quest/convertProps.mjs --only district_gate` turns them into the mask that takes the teal and packs both files. Drawn in the street props' batch; its picture (`gateLook.ts`) is shared by every city.

| File | Meshy task | Tris | Bytes | SHA-256 |
|---|---|---|---|---|
| `district_gate.mlp` | `01a2ac8d-c39b-760d-a8d7-83c76cd5fd1d` | 2,280 | 42,102 | `ddf0e9e0f6ca5b004ae537d08298c0eda3a1bc6951422b1042fce6433f9a2c19` |
| `district_gate.webp` | `01a2ac8d-c39b-760d-a8d7-83c76cd5fd1d` | — | 97,044 | `5007bc25353499e5b1de6899ac788f51fd9edf23e8b80e15da325ee4289e6121` |

### Step 8 2D Web True-Up (`src/assets/models/props/`, flat web only — NOT in `allowedFiles.mjs`)

Originals are archived on iDream (`C:\tmp\mouthlife-3d\meshy-raw-2026-12-19-v7\{toothbrush,floss_pick}\`). Decimated, aligned to `PacerPropRig.ts`'s exact axes, and baked (1024 colour, 512 tangent-space normal) locally in Blender 5.3, packed with `scripts/quest/convertProps.mjs` (`{ texture: true, cap: 5000 }`) + `cwebp`. Combined size: **594.4 KB** (`<= 1.5 MB` cap). Enamel & gum relief tiles were **omitted** per owner rule #4 after two retries in G2 (`enamel_relief` v6 seams `2.93/1.08/7.25 > 1.5`; `gum_relief` v6 seams `0.97/1.55/4.51 > 1.5`).

| File | Meshy task | Tris | Bytes | SHA-256 |
|---|---|---|---|---|
| `toothbrush.mlp` | `01a290c5-7616-757d-9b8a-37387e6c1c84` | 4,500 | 95,320 | `85841f0652ddb9387d83ec2fcd7e70ef314165065e16c0417abb3261effc68d0` |
| `toothbrush.webp` | `01a290c5-7616-757d-9b8a-37387e6c1c84` | — | 221,650 | `47d60a062851f94274aaddfb5ab292b1fef2044efff4eeb24fd0055cf6a0c7b4` |
| `toothbrush_normal.webp` | `01a290c5-7616-757d-9b8a-37387e6c1c84` | — | 77,336 | `4936a69316138b43206d155d886ab1ed97e78441f4521bf453a2696d0028eea1` |
| `floss_pick.mlp` | `01a290c6-8137-7246-9658-6b624e475b9e` | 4,200 | 86,336 | `5568901afda3fbddf5831ed306a68d303c96169ea787092ff43216f7a8809b73` |
| `floss_pick.webp` | `01a290c6-8137-7246-9658-6b624e475b9e` | — | 102,070 | `7264565e08531d97d3187ada938f67e5af77f59fabfe96bb301074c4ec087070` |
| `floss_pick_normal.webp` | `01a290c6-8137-7246-9658-6b624e475b9e` | — | 25,948 | `75a274bca8c0e300b41b4a6a25bf1799ef504a559fab540e705d34f04e199bde` |

### The flat game's painted globe (`src/assets/models/home_earth*.webp`, flat web only, NOT in `allowedFiles.mjs`)

Copies of the newer Home globe maps baked from the project's own coast map (no paid generation): `home_earth.webp` (2048x1024 colour, 261,286 bytes) and `home_earth_mask.webp` (red clouds, green town lights, blue land; resized to 1024x512 with `cwebp -q 86 -sharp_yuv`, 134,768 bytes).

### The flat game's opening (`src/assets/models/`, flat web only, NOT in `allowedFiles.mjs`)

`sample_{gold,iron,quartz}.{mlp,webp}` are byte copies of `vr_sample_*` above (the web page may not import VR files). `dying_star.webp` (512x512, 28 KB) is cut from the prologue's own painted sky (`vr_sky_prologue.webp`, crop 640x640 at 704,0, soft round alpha edge; code-painted, no paid generation).
