# G2 fix round 2 (small)

The re-review verdict was APPROVE WITH FIXES. The full re-review is at
`…/scratchpad/vr-r3/g2-rereview-sonnet.md`; read it. Work on `quest` from 739d94a. Wait until my QA on
739d94a has finished; I'll tell you. Same rules, exit gates and commit style as `g2-fix-brief.md`.
Small commits.

## Must fix

1. **`smoothstep` with edge0 > edge1** at `src/quest/stage/skyGlow.ts:56`. GLSL leaves this undefined,
   and a Quest driver may mishandle it.
   - Replace it with `1.0 - smoothstep(uEnds.y - uFeather, uEnds.y, vX)`.
   - Sweep every Quest shader for the same pattern: grep all `smoothstep(` calls in `src/quest/`
     and check edge0 < edge1 in each. Fix any others the same way.
   - Add a vitest that scans the Quest shader sources for `smoothstep` calls whose first two
     arguments are literal numbers with edge0 ≥ edge1. Where it can't decide statically, list the
     call.
   - The pictures must be unchanged: run the trough gate and the glow-edge gate, and diff the
     before and after pictures.

## Should fix (adopted)

1. **Beacon core gate isolation** (`scripts/quest/smoke.mjs` about lines 5407–5417).
   - Also read the core pixel in the beacons-hidden picture (`hotCore(noBeacons, d)`, already shot
     at about line 5402).
   - Require the lit pixel to pass (≥ 240, 200, 180) and the hidden pixel to fall short.
2. **District glow fill.** The fill ledger total rose to 38.85% (up) and 50.78% (north), mostly the
   additive glow.
   - Trim the glow geometry where colour × dial is effectively black (for example the dark top
     rows), without changing the pictures beyond 1–2 levels. Show this with the trough gate, the
     glow-edge gate and a picture diff.
   - Add a fill ceiling to the `--only fill` job for the glow at the two ledger views, set from the
     trimmed measurement with about 15% headroom. Report the before and after fill.
3. **Nits (do them):**
   - skyGlow bakes `l.mesh.matrix` only. Bake the full world matrix
     (`updateMatrixWorld` then `matrixWorld`), or assert that `cabSkyline.group` has an identity
     transform, so a future transform can't break it silently.
   - The trough gate's log prints the first depth-0 column as "worst". Print the actual maximum
     depth and its column, per level.

## Exit

- The same gates:
  - tsc clean; npm test passing;
  - web build with unchanged names apart from the stamped index;
  - both quest builds with 0 warnings and no test-only names;
  - smoke dist-test, dev and dist, 3 consecutive passes each, run sequentially;
  - parity, 3 consecutive passes.
- Report each item with numbers, and update `S/g2/fill.log` and `S/g2/budget.log`.
- Clean up dist folders, temp files and big logs. Leave no servers or browsers running.
