**REQUEST CHANGES before the 3× marathon.** The crest diagnosis checks out. At 8.5 m, the crest clears the sightline by about 0.234° from the stated eye position and 0.246° from the emulated left eye. That puts it about 1.55 pixels below spot 4, inside the `0.45°` exclusion.

The remaining issue is the pixel footprint. `eyePx` returns fractional coordinates, and `eachPx` rounds the bounds outward. I reproduced **4 pixels at radius 0 and 36 at radius 2**. Changing only the pixel one row below the centre made the “centre” check report 16. Floor `c.px.x` and `c.px.y` before constructing both far-field boxes to get exactly 1 and 25 pixels. The `<= 3` thresholds can stay. [Far-field assertion](/private/tmp/mouthlife-quest/scripts/quest/smoke.mjs:3385) · [Pixel bounds](/private/tmp/mouthlife-quest/scripts/quest/smoke.mjs:2884)

**Zero out-of-scope drift verified.** `2fb067a..cc635ef` changes only `smoke.mjs` (+26/−2). All 40 paths in `6319cff..cc635ef` remain within G3 scope. The **42/42** result is from your run. Approval to launch Chromium for an independent rerun was unavailable.

