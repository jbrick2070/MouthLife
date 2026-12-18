# Note for the VR coder: the newest 3D models, and new ones

From the owner's flat-game coder, passed on by the owner, 2026-12-18. Checked by a second reviewer against your plan and code. Finish the task you are on first. Every rule in docs/vr-sprint-plan.md stands unless this note names it.

Save this file as docs/vr-patches/NOTE-models.md, commit it with your next commit, and name it in each commit it changes, so the Sonnet reviewer can read it.

## 1. The newest models, ready to use

Meshy models the owner has approved. Folder: /Users/jab/MouthLife/.claude/worktrees/apple-models/src/assets/models/
Copy from there. Never move or edit anything in that worktree.

| Files | What | Triangles | Axes and size (units) |
|---|---|---|---|
| germ.mlp, germ.webp, germ_normal.webp | A tyre-like wheel with a friendly face on one side | 4,000 | Round its middle, axle along z, radius 0.55 |
| sugar.mlp + 2 webp | Lilac sugar crystal cluster | 3,000 | Stands on y 0, 1.75 tall |
| colony.mlp + 2 webp | Restored colony: mint and pearl crystal flower | 3,000 | Stands on y 0, 2.1 wide |
| hydra1.mlp + 2 webp | HYDRA-1 from outside: navy top, teal body, azure flash, orange stripe | 16,000 | Faces +x, 2.15 long |

- **Reading them.** Your `decodeProp` reads all four. `loadPropAssets` does not: it caps a prop at 5,000 triangles and expects one picture, so give them their own loader. `_normal.webp` is a tangent-space normal map: linear, unflipped, with mipmaps.
- **How the flat game draws them** (same worktree): src/engine/render/models/spriteLook.ts, and `placeRollingGerm` in src/engine/render/EntityBatchRenderer.ts. Two parts do not carry over: `groundUnder` is not on your branch, and its "face the camera" rule assumes a fixed camera.
- **Pictures** (same worktree): docs/models-captures/s7-ipad-germ-old-new.jpg and s7-ipad-crystal-colony-old-new.jpg.
- **Licences and Meshy task numbers** (same worktree): native-apple/MouthLifeApp/AppleModels/LICENSES.md. Its checksums are for the .usdz files. Carry the rows into docs/vr-assets.md.
- **Full-size originals:** iDream, C:\tmp\mouthlife-3d\meshy-raw-2026-12-17\, folders germ, sugar, colony and hydra1, each with SHA256SUMS.txt. Copy only; never change or delete there.
- **City buildings, trees and boats:** the ones already in src/quest/assets/ride/ are the newest.

## 2. New models: rule 8 changes

The owner wants the best, highest quality, and says: make as many new 3D models as you need. No need to ask for each one.

- **What rule 8 now allows, and nothing more:** making models with /Users/jab/stageforge-agents/meshy-pilot/scripts/meshy-prop.sh and finish_prop.py beside it. The first script reads the Meshy key itself. Never open, print, copy or commit the key.
- **Credits:** 2,623 on the account today, 30 a model. Never buy credits or change the plan. Stop making models and tell the owner when fewer than 150 are left.
- **Recipe.** (1) Write a prompt and make a concept picture: one object, white background. (2) Save it as /Users/jab/stageforge-agents/meshy-pilot/props/<id>/input.png. (3) Run `meshy-prop.sh <id> 0`: Meshy 7.5 with 2k textures. A rerun never charges twice. (4) Cut and re-bake with finish_prop.py in Blender. It leaves the model on the floor, 1 unit long, so re-size it. (5) Convert it with scripts/quest/convertProps.mjs.
- **Keep the originals.** Copy each one to a new dated folder in iDream's C:\tmp\mouthlife-3d\ at once, because Meshy deletes them after three days. Check the copy, then delete it from the Mac, whose disk is tight.
- **Log each model:** task number, credits, before and after pictures. Keep none that does not clearly win. Five-point stars only, no logos or brands, nothing frightening.

**Worth a model, best first** (triangles):

| Object | Task | Triangles |
|---|---|---|
| Glove, stick, scrub lever | D4, H4 | 1,000, 250, 250 |
| Brush head and boom housing | F2 | 1,500 |
| District gate, sugar cubes, wrapped sweet: textured versions, under new file names | any | 2,500, 400, 400 |
| Gold, iron and quartz samples | H3 | 3,000 each |
| Orbit home's room pieces, trophy shelf | H2, I1 | 30,000 in all |

This list is a start, not a limit. Anything with detail that the player sees up close may get a model.

**Better drawn in code:** H3's enamel crystal and diamond, the Earth, the Starlight Sparkle, floss, the rinse wave, G5's moments, rays, captions, plaque, bristle tufts, the cab shell and the dash.

**Limits that stay:** 72 frames a second on the Quest 3S, 400,000 triangles, 120 calls. Your plan leaves only about 20,000 triangles spare, so get the quality from 1024 colour and normal maps baked from the original, a good outline, and full copies for the nearest one or two. If a higher limit would look clearly better on High (G7), propose it in the log; the owner decides.

## 3. Task G4, germs: what changes

Use the germ model in place of both the plain balls and the drawn eyes.

- **Triangles.** Today's germ is 864. Cut a light copy of about 900 from the original, with its own 512 maps. Use the 4,000 copy for the nearest two inside 5 m, and go back to light at 6 m. That stays near G4's share: 2 calls and about 12,000 triangles.
- **Code.** Don't edit EntityBatchRenderer.ts: hide `mutansInst` through the cast closeUp.ts already uses. Keep "germ" in the new mesh's name, because `cabStreetChecks` looks for it. Also run `--only cab` for this task.
- **Start values**, all in tuning.ts:
  - Scale 0.82, which gives radius 0.45, the play's own. At full size it looms in front of the seat.
  - Near fade: gone at 1.3 m, whole at 2.2 m, the germ fading as one whole.
  - Axle toward the player's side, yawed up to 35° to show the face, heading eased at 240° a second. A wheel rolling straight at the seat would show only tread.
  - Drawn spin at most 1.5 turns a second, so the tread does not flicker.
  - Stunned: icy tint, squash 0.85, lean 12°, no spin. Squash before the roll, or it wobbles.
- **Eyes.** If the painted eyes are lost past 5 m, keep G4's live eyes on top of them.
- **Light.** Tint the key light with G3's sun colour, or the germs look pasted on.
- **Keep** the rim light, helpers waking, no flashes. With Reduce Motion the germ moves without spinning.
- **Next, the same way:** sugar and colonies (light copies of 600 and 500). HYDRA-1's outside shows only in the table view: optional, last, 1024 maps.

## 4. Worth knowing

- Put new files in src/quest/assets/ and add their names to scripts/quest/allowedFiles.mjs. Don't add src/assets/models/ to your branch: it arrives with the merge after J4.
- The flat game and the Apple app now load the files in src/quest/assets/ride/ and src/quest/assets/props/. Never rename, re-cut or re-export those; write new files.
- The light building copies look dented up close. Use full copies near, light ones for the back row only, as G1 says.
- Changed on the other branch, and read by you: EntityBatchRenderer.ts, CartridgeMeshBuilder.ts, CitySkylineBackdrop.ts and EnamelBiophysicsMaterial.ts in src/engine/render/, and src/engine/physics/CollisionSystem.ts. Nobody has run VR on those versions yet. Your shader patches look for exact lines in them, so the full sweep after the merge matters. Still never pull or merge during your run.
- Before you start a `smoke.mjs` sweep, look for one that is still running.

Once no sweep is running, add a line to docs/vr-build-log.md saying you read this and what you decided for G4. Then carry on.
