# HYDRA-1's orange stripe (2026-12-18)

Repaints the stripe on `native-apple/MouthLifeApp/AppleModels/hydra1.usdz` after Fable's look at the
stage camera: the waist stripe about twice as wide (z 0.284 to 0.326, grown mostly upward so the teal
under it stays), and a centre stripe from it over the nose and tail, under the dome and tank. Only the
colour map changes; the mesh, its UVs and the normal map are kept byte for byte.

Run from a scratch folder, with Blender 5.3 (`B=/Applications/Blender.app/Contents/MacOS/Blender`):

```bash
unzip -o hydra1.usdz -d src
$B -b --factory-startup --python bakepos.py -- src/hydra1.usdc .          # pos.npy, cov.npy: each texel's 3D place
$B -b --factory-startup --python paint.py -- . src/textures/hydra1.001.png new.png
$B -b --factory-startup --python look.py -- views src/hydra1.usdc new.png  # five flat views to check it
python3 usdzpack.py hydra1.usdz hydra1.usdc=src/hydra1.usdc textures/hydra1_normal.png=src/textures/hydra1_normal.png textures/hydra1.001.png=new.png
```

`paint.py` must start from the colour map before this change (the one in commit `b2ec38d`), or the
stripe widens twice. `usdzpack.py` writes the entries stored and 64-byte aligned, as USDZ needs. Then update
the checksum in `docs/licenses/apple-models.md`.
