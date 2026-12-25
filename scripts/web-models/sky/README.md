# The stage skies

One strip a city, `src/assets/models/sky/<hostId>.webp` (2048x512), painted by code: clouds marched through and
lit, no generated or photographed picture. The looks are the VR edition's skies without their crystal range (Tokyo's strip looks
east, so Mount Fuji is left to the drawing);
`aurora_strip.glsl` is Station Aurora's (Milky Way and northern lights, no Earth). The Apple app uses
byte-identical copies.

For each, with `<look>` the file here and `<host>` the city (`aurora_strip` is `orbit_aurora`):

```
PLAYWRIGHT_DIR=<a folder with playwright> node scripts/web-models/sky/bake.mjs <look> big.png 4096 1
ffmpeg -i big.png -vf scale=2048:512:flags=area strip.png
cwebp -q 86 -m 6 -sharp_yuv strip.png -o src/assets/models/sky/<host>.webp
```

Run one bake at a time. If the graphics card gives up (the script stops), run it again.
