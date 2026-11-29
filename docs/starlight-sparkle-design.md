# Starlight Sparkle: design (Codex, 28 November)

The owner replaced the Golden Molar with a white, shining prize tooth (pieces: Clean, Polished, Pristine). It was first named "the Pristine Molar" here; the owner then named it just **Starlight Sparkle** ("don't add molar"), so read Part B's prize rows as replaced by that name (the piece rows stand); see `docs/beta-feedback-sprint-plan.md`, Sprint 10. This is the design second opinion the build follows, with one later change: after seeing it on the iPhone the owner asked for the Pristine halo to become a swarm of stardust swimming around the tooth (plan, Sprint 10, item 5), so the halo spec below was replaced by that. Line numbers are as of commit `31d8e85`.

## Part A — The look

Use warm, softly shaded enamel for **Clean**, a brighter surface with a tighter highlight for **Polished**, and brilliant white with a cool halo for **Pristine**. A completed piece always has a solid fill. Empty slots keep their dark recess and dashed outline. The grade mapping stays the same: completed cities below A earn Clean, A and S earn Polished, and `FLUORAPATITE_GOLD` earns Pristine. The fifth-city ending and the all-top-grade wink keep their existing conditions and timing.

### Where the gold is now

| Surface | Native / web source | What is gold now | Proposed replacement |
|---|---|---|---|
| Shared finish palette and grade mapping | `CityFinale.swift:700–718` / `cityFinale.ts:637–650` | Gold is `#FEF3C7 → #D97706`, silver is `#F8FAFC → #94A3B8`, pearl is `#FFF7ED → #D6D3D1`. | Use the finish palette below in both twins. Keep empty `#1E293B → #0F172A`. Derive the finish from the existing saved grade, with no new save field. |
| City prize, flying pieces, and seated cusps in 3D | `CityFinaleScene.swift:1116–1145, 1204–1225, 1767–1805` / `FinaleStage3D.ts:1182–1210, 1597–1613, 2115–2160, 2540–2571` | The top prize is gold metal `#F3C04F`. The other coins also use a metallic shader. Every socket has a gold-metal bezel, even when empty. | Use the three enamel materials below on the existing stamped pieces. Keep each city’s sign as recessed relief with `#526578` in the grooves. Use a matte `#8197A5` lip around the `#0F172A` recess. When a piece seats, show its enamel edge and soften the seam. |
| Prize glow and reveal rays | `CityFinaleScene.swift:1150–1175, 2019–2024` / `FinaleStage3D.ts:1477–1498, 2413` | Yellow halo on the top-grade prize and gold rays on the reveal. | Use each finish’s light color for the glow, at peak opacities `.20`, `.35`, and `.55`. Set reveal rays to `#EEF7FF` and cap opacity at `.30`. Use the static Pristine halo for the top piece and keep the existing Reduce Motion fade. |
| Flat prize, crown, and cusp drawing | `CityFinaleView.swift:800–879, 1269` / `CityFinaleOverlay.ts:737–852, 1111–1132` | The fallback uses a gold crown outline, gold top-piece rim and glow, and gold from `finishColors`. | Use a `#8197A5` crown edge on dark scenes and the shared finish gradients for the pieces. Use the same glow colors and opacities as the 3D prize. Give Pristine a thin `#FFFFFF` inner edge and a static `#C9EEFF` outer halo. |
| Molar crown and roots at assembly | `CityFinaleScene.swift:1180–1202, 1767–1783, 2065–2093` / `FinaleStage3D.ts:1502–1586, 2115–2128, 2492–2528`. Flat twins at `CityFinaleView.swift:1302–1322` / `CityFinaleOverlay.ts:1573–1595`. | All-gold changes the whole snapped tooth to metallic `#E8B23E` in 3D and the gold gradient in 2D. Ordinary 3D uses warm porcelain `#C9C0B0`. The flat assembly also casts a gold glow around the body and every incoming piece. | Use Clean enamel for the main body during assembly and for a mixed-finish completed tooth. Use Pristine enamel for crown and roots after an all-Pristine snap. Keep each cusp’s own finish. On the flat path, use `#C9EEFF` at `.25` for the Pristine body halo and the individual finish glow for each incoming piece. |
| Snap sheen, light sweep, and flash | `CityFinaleScene.swift:695–743, 2065–2083` and `CityFinaleView.swift:1352` / `FinaleStage3D.ts:1519–1581, 2495–2513` and `CityFinaleOverlay.ts:1689–1697` | Warm internal glow, a copper-gold Fresnel rim, and a warm-white screen flash. | Use `#F3FAFF` for the diagonal sweep and `#DCEFFF` for the Pristine rim, with peak linear emission contributions of `.12` and `.06` respectively. Tint the existing brief flash `#F6FAFF`. Under Reduce Motion, fade in the finish and halo at snap with the existing beat. |
| Crystal mountain and earned route | `CityFinaleScene.swift:746–812, 1299–1385, 1824, 2347–2371` / `FinaleStage3D.ts:950–986, 1656–1734, 1768, 2180, 2236–2245` | The mountain warms to gold at the top. Earned ledges are gold metal with amber emission. The lit route, moving crest, summit sprite and touchdown sparkles are yellow or gold. | Retain the deep teal base. Replace summit crystal tint with `#B9DAEA` and peak emission tint with `#DCEFFF`. Earned ledges use `#DCEFF7`, roughness `.40`, metalness `0`, emission `#9DDBF4 × .14`. Lit links use `#A7D8EC` with a `#F3FAFF` crest. Summit and touchdown glows use `#C9EEFF`. Keep the dim ledges and fill boundary so route progress stays readable. |
| Flat climb and climb label | `CityFinaleView.swift:1002–1086` / `CityFinaleOverlay.ts:1366–1438`, `main.css:3332–3339` | Gold line and dots show earned progress, a gold glow marks the summit, and the climb label is gold. | Use `#A7D8EC` for earned links, `#DCEFF7` for earned dots, and `#C9EEFF` for the summit glow. Keep the muted unearned markers. Set climb text to `#F2FAFF` on the existing dark backing. |
| Wormhole teeth and final destination | `CityFinaleScene.swift:850–852, 1229–1278`, `CityFinaleView.swift:670–777` / `FinaleStage3D.ts:1125–1127, 1615–1644, 2314–2335`, `CityFinaleOverlay.ts:1184–1240, 1265–1322` | Every third tunnel tooth is gold metal. The final destination has yellow tint `#FDE047` and gold light. The flat portal rims are gold and pearl. | Use Polished enamel for the repeating accent teeth and Clean enamel for the rest. Keep the repeated pattern and city tints, including Accra’s destination accent. Use `#C9EEFF` for the final tunnel tint and outer glow, `#FFFFFF` for its center, and `#FFFFFF → #A7D8EC → #EAF7FF` for the flat portal rims. The pattern flags live at `Finale3D.swift:103–155` / `finale3d.ts:143–202`. |
| Ending backdrop, orbit signs and fireworks | `CityFinaleScene.swift:525–620, 671–683, 2127`, `CityFinaleView.swift:1330–1338`, `CityFinale.swift:1167` / `FinaleStage3D.ts:950–954, 995–1118, 2574–2617`, `CityFinaleOverlay.ts:1600–1619`, `cityFinale.ts:1221–1232` | Copper-to-gold Mandelbulb and rays behind the finished tooth, amber depth tint on the shared fractal-sign shader, gold backing glows on flat orbit signs, and yellow/gold in the shared ending fireworks. | Give the backdrop a `#526C91 → #B5D8E8 → #F2FAFF` ramp and `#DCEFFF` rays. Use `#C9EEFF` for the flat orbit glows and add an ending-only `#DCEFFF` glint to the 3D signs, preserving their city colors. In the shared ending bursts, replace `#FDE047` with `#EAF7FF`, `#FEF3C7` with `#DCEFFF`, and `#F59E0B`/`#FBBF24` with `#A7D8EC`. Keep orange, pink, green and purple as independent firework colors. |
| Wink, rain, and hug | `CityFinaleScene.swift:2463–2488`, `CityFinaleView.swift:1340–1345, 1364–1405` / `FinaleStage3D.ts:2618–2626`, `CityFinaleOverlay.ts:1632–1643, 1708–1768` | The all-gold surprise showers yellow streaks. The hug has gold arms, peach mittens, and a yellow accent among the hearts. | Use `#EAF7FF` streaks with a few `#C9EEFF` highlights. Shade the arms with the body’s Pristine or Clean gradient. Keep peach mittens and pink cheeks, and change the yellow heart accent to `#C9EEFF`. Preserve the wink threshold and suppress falling streaks under Reduce Motion. |
| Finale title, counter, finish badges, and ending messages | `CityFinaleView.swift:383–394, 447–455, 518–529` / `CityFinaleOverlay.ts:317–321, 415–439`, `main.css:3204–3234, 3287–3296` | Gold title and count, gold top-piece pill, gold surprise and hint. The top-piece label also gets a star. | Title `#F6FAFF`, count and hint `#DCEBF4`, surprise `#F6FAFF`. Use the finish gradients and `#17263A` ink on earned pills. Give Pristine a `#456581` keyline and a pale outer halo. Use the exact piece labels in Part B, with the halo providing the top-tier marker. The hint can still ask for gold because it refers to the grade. |
| Main-menu badge and completion chrome | `CityFinaleView.swift:1456–1495`, `CompanionHubView.swift:669–688` / `CityFinaleOverlay.ts:1926–1951`, `CompanionHubOverlay.ts:600–618`, `main.css:3312–3324`, `tutorial.css:570–584` | The icon’s crown has a gold outline in every state. A completed chip gets gold count/border on native and web, and the narrow web button has a gold border before completion too. | Keep the navy icon well `#0F172A` and use a `#8197A5` crown edge. Use solid finish fills on earned cusps and a fine `#C9EEFF` ring inside the icon for Pristine cusps. On dark backgrounds use `#DCEFF7` for the complete border and count, and `#8197A5` for the incomplete phone border. On light backgrounds use `#456581` for the outer keyline and `#17263A` for the count. Keep the existing icon bounds and touch targets. |
| Happy widget molar | `WidgetViews.swift:151–203` | Happy uses `WidgetLook.gold` for the tooth and sparkles, with a translucent brown edge. Tinted mode uses an outline and a higher-opacity fill for happy. | Full color uses `#FFFFFF → #DCEAF1`, a solid `#456581` tooth outline, and a static `#C9EEFF` rim. On a light surface, give the sparkles a `#456581` edge too. In accented mode keep the silhouette, face, and higher-opacity happy fill so the mood survives system recoloring. The small brush-count teeth and gold status accents still communicate widget progress. |
| Skyline source and city scenery | `citySkylineGeometry.ts:35`, `CityFinaleView.swift:938–983` / `CityFinaleOverlay.ts:919–987` | The skyline geometry reference is a comment about the emblem stamped on a piece. The city host cameos have their own gold trim. | Rename the documentation reference. Keep the city artwork, host jewelry and cameo trim as city decoration. The grade and zone-seal gold remain the medal and seal colors. |

### Material spec

The hex pairs are **sRGB highlight / shadow** for the flat gradient. The 3D base is a separate sRGB input. Use broad lighting and keep the cusp grooves visible through the highlight. A little warmth on Clean’s shaded side and restrained clearcoat give the tooth depth. Keep the two roots in the same finish, with shading from their shape.

| Finish | Light / dark · 3D base | SceneKit `.physicallyBased` | Three.js `MeshPhysicalMaterial` |
|---|---|---|---|
| **Clean** | `#DFDBD1 / #AEA79A` · `#D5CFC1` | `roughness .56`, `metalness 0`, `clearCoat .10`, `clearCoatRoughness .42`, black emission. | `roughness .56`, `metalness 0`, `clearcoat .10`, `clearcoatRoughness .42`, `emissiveIntensity 0`. |
| **Polished** | `#F2F5F3 / #BFCED6` · `#E8EEEB` | `roughness .43`, `metalness 0`, `clearCoat .19`, `clearCoatRoughness .33`, black emission. | `roughness .43`, `metalness 0`, `clearcoat .19`, `clearcoatRoughness .33`, `emissiveIntensity 0`. |
| **Pristine** | `#FFFFFF / #DCEAF1` · `#F7FAFC` | `roughness .36`, `metalness 0`, `clearCoat .25`, `clearCoatRoughness .28`, black base emission with edge-only `#DCEFFF × .06` in the surface modifier. | `roughness .36`, `metalness 0`, `clearcoat .25`, `clearcoatRoughness .28`, `emissiveIntensity 0` with the same edge contribution in the shader. |

**Halo.** Use one cached soft annulus texture, `#C9EEFF` with a transparent center and falloff. Fit the annulus to about 1.12× the projected crown width at peak opacity `.28`. In SceneKit, reuse a billboard plane with a `.constant` material and `.add` blending. In Three.js, reuse a `Sprite` with `AdditiveBlending` and `depthWrite: false`. Draw behind the tooth with depth reads enabled. Reuse pooled instances for visible Pristine pieces and one for the assembled Pristine body. Allocate the texture, material, geometry and scratch values at setup, then update only visibility, pose and opacity. Reduce Motion gets a fixed-size, fixed-position halo with an opacity fade. In the flat drawing paths, use the same annulus at the projected position. In tiny badges and on light widget surfaces, use the drawn ring and solid keyline instead of relying on additive light. [SceneKit material properties](https://developer.apple.com/documentation/scenekit/scnmaterial) · [SceneKit blending](https://developer.apple.com/documentation/scenekit/scnmaterial/blendmode) · [Three.js physical material](https://archive.threejs.org/docs/api/en/materials/MeshPhysicalMaterial.html)

**Contrast check.** The checked-in Home chip is dark in both editions (`DesignSystem.swift:6`, `main.css:342–352`), and the full-color widget uses a purple-to-deep gradient (`WidgetViews.swift:11–21`). White against the widget’s purple endpoint is **10.61:1**. Against a representative dark `#17263A` backing, the proposed shadow colors are **6.40:1 Clean**, **9.47:1 Polished**, and **12.43:1 Pristine**. The empty fill is **1.04:1** there, so its dashed outline carries the slot shape. On a representative light `#F4F7FA` surface, white is only **1.08:1**, while the solid `#456581` outline is **5.69:1**. Use that outline wherever the badge or widget can sit on a light surface. These are calculated sRGB swatch ratios. Rendered contrast after tone mapping, the badge at its actual size, WidgetKit’s accented and clear modes, and the added halo’s frame cost are **unverified**.

## Part B — The words

Each table pairs the new string with the existing key it replaces. Current values were checked in `src/i18n/locales/{es,fr,de,ja,ko,pt,zh}.json`. Proposed translations follow the checked-in locale style. Native-speaker review and on-screen fit are **unverified**.

### `The Pristine Molar` replaces `The Golden Molar`

| Locale | Current | Proposed | How “pristine” reads |
|---|---|---|---|
| `es` | El Molar de Oro | El Molar Impecable | *Impecable* means spotless and well cared for in this brushing context. |
| `fr` | La Molaire d'or | La Molaire Impeccable | *Impeccable* suggests a tooth kept perfectly clean. |
| `de` | Der Goldene Backenzahn | Der blitzsaubere Backenzahn | *Blitzsauber* is a familiar way to say sparkling clean. |
| `ja` | ゴールドおく歯 | ぴかぴかおく歯 | *ぴかぴか* is the bright, clean shine children hear about after brushing. |
| `ko` | 황금 어금니 | 반짝반짝 깨끗한 어금니 | *반짝반짝 깨끗한* explicitly says sparkling clean. |
| `pt` | O Molar de Ouro | O Molar Impecável | *Impecável* conveys spotless care in the context of cleaning. |
| `zh` | 黄金磨牙 | 洁净闪亮的磨牙 | *洁净闪亮* pairs cleanliness with the shine of a well-cared-for tooth. |

### `Pristine Molar: {0} of 5` replaces `Golden Molar: {0} of 5`

| Locale | Current | Proposed |
|---|---|---|
| `es` | Molar de Oro: {0} de 5 | Molar Impecable: {0} de 5 |
| `fr` | Molaire d'or : {0} sur 5 | Molaire Impeccable : {0} sur 5 |
| `de` | Goldener Backenzahn: {0} von 5 | Blitzsauberer Backenzahn: {0} von 5 |
| `ja` | ゴールドおく歯：{0}/5 | ぴかぴかおく歯：{0}/5 |
| `ko` | 황금 어금니: {0}/5 | 반짝반짝 깨끗한 어금니: {0}/5 |
| `pt` | Molar de Ouro: {0} de 5 | Molar Impecável: {0} de 5 |
| `zh` | 黄金磨牙：{0}/5 | 洁净闪亮的磨牙：{0}/5 |

### `Clean every city to finish the Pristine Molar.` replaces `Clean every city to finish the Golden Molar.`

| Locale | Current | Proposed |
|---|---|---|
| `es` | Limpia todas las ciudades para completar el Molar de Oro. | Limpia todas las ciudades para completar el Molar Impecable. |
| `fr` | Nettoie toutes les villes pour terminer la Molaire d'or. | Nettoie toutes les villes pour terminer la Molaire Impeccable. |
| `de` | Mach jede Stadt sauber, um den Goldenen Backenzahn fertigzustellen. | Mach jede Stadt sauber, um den blitzsauberen Backenzahn fertigzustellen. |
| `ja` | すべての町をきれいにして、ゴールドおく歯をかんせいさせよう。 | すべての町をきれいにして、ぴかぴかおく歯をかんせいさせよう。 |
| `ko` | 모든 도시를 깨끗하게 만들어 황금 어금니를 완성해요. | 모든 도시를 깨끗하게 만들어 반짝반짝 깨끗한 어금니를 완성해요. |
| `pt` | Limpe todas as cidades para completar o Molar de Ouro. | Limpe todas as cidades para completar o Molar Impecável. |
| `zh` | 把每座城市都清洁干净，完成黄金磨牙。 | 把每座城市都清洁干净，完成洁净闪亮的磨牙。 |

### `Clean piece` replaces `Pearl piece`

| Locale | Current | Proposed |
|---|---|---|
| `es` | Pieza de perla | Pieza limpia |
| `fr` | Pièce en nacre | Pièce propre |
| `de` | Perlmuttstück | Sauberes Stück |
| `ja` | パールのかけら | きれいなかけら |
| `ko` | 진주 조각 | 깨끗한 조각 |
| `pt` | Peça de pérola | Peça limpa |
| `zh` | 珍珠色碎片 | 干净的碎片 |

### `Polished piece` replaces `Silver piece`

| Locale | Current | Proposed | Dental-polishing wording |
|---|---|---|---|
| `es` | Pieza de plata | Pieza pulida | *Pulida* comes from *pulido dental*. |
| `fr` | Pièce en argent | Pièce polie | *Polie* comes from *polissage des dents*. |
| `de` | Silberstück | Poliertes Stück | *Poliert* is the verb used for polishing teeth during a cleaning. |
| `ja` | シルバーのかけら | つるつるにみがいたかけら | *つるつるにみがいた* describes the smooth result in kana. The clinical term is *歯面研磨*. |
| `ko` | 실버 조각 | 매끈하게 닦은 조각 | *매끈하게 닦은* describes polishing to a smooth finish in everyday words. The clinical term is *치면 연마*. |
| `pt` | Peça de prata | Peça polida | *Polida* comes from *polimento dental*. |
| `zh` | 银色碎片 | 抛光的碎片 | *抛光* is the polishing step after cleaning and describes the treatment directly. |

### `Pristine piece` replaces `Gold piece`

| Locale | Current | Proposed |
|---|---|---|
| `es` | Pieza de oro | Pieza impecable |
| `fr` | Pièce en or | Pièce impeccable |
| `de` | Goldstück | Blitzsauberes Stück |
| `ja` | ゴールドのかけら | ぴかぴかのかけら |
| `ko` | 골드 조각 | 반짝반짝 깨끗한 조각 |
| `pt` | Peça de ouro | Peça impecável |
| `zh` | 金色碎片 | 洁净闪亮的碎片 |