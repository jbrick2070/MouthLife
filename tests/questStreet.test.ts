import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
import { loadPlaqueFilm, PLAQUE_FILM, plaqueFilmTexture, plaqueFilmUniforms } from '../src/quest/stage/plaqueFilm';
import { MOUND_CAP, PlaqueMounds } from '../src/quest/stage/mounds';
import { applyStreetPatch, ENAMEL_STREET_PATCHES, occurrences, patchShaderSource, QUEST_DENSE_PLAQUE, QUEST_POOL, QUEST_SEAL_GOLD, QUEST_STREET_NEAR_M, setStreetGive, setStreetLamp, setStreetLookForTest, setStreetScale } from '../src/quest/stage/streetShader';
import { NOISE_CELLS, noiseCell, streetNoiseUniforms } from '../src/quest/stage/streetNoise';
import { applyTuneSearch, TUNING } from '../src/quest/tuning';
import { runGlslColour } from './support/glslChannel';

// Quest slice Q3b: the street detail patch (src/quest/stage/streetShader.ts). The anchor guard: every
// anchor is in the shared enamel shader exactly once (on each material's own expanded source, the
// mounted enamel and a factory upper jaw), and the patched source differs from the original only at the
// anchors. A shared shader edit that drops or duplicates an anchor fails here, not silently in the cab.

/** Removes the patch's insertions again: what is left must be the original source. */
function unpatch(patched: string): string {
  let out = patched;
  for (const p of ENAMEL_STREET_PATCHES) out = out.replace(`${p.before ?? ''}${p.anchor}${p.after ?? ''}`, () => p.anchor);
  return out;
}

describe('enamel street patch: anchor guard', () => {
  const enamel = new EnamelBiophysicsMaterial();
  const materials: Array<[string, THREE.ShaderMaterial]> = [
    ['the mounted enamel material', enamel.material],
    ['a factory upper-jaw material', enamel.createUpperJawMaterial()],
  ];

  for (const [label, material] of materials) {
    describe(label, () => {
      it('has every anchor exactly once in its own fragment shader', () => {
        for (const p of ENAMEL_STREET_PATCHES) expect(occurrences(material.fragmentShader, p.anchor), p.name).toBe(1);
      });

      it('patches to a source that differs from the original only at the anchors', () => {
        const original = material.fragmentShader;
        const patched = patchShaderSource(original);
        expect(patched).not.toBe(original);
        expect(unpatch(patched)).toBe(original);
        // Every insertion is there, once, next to its anchor.
        for (const p of ENAMEL_STREET_PATCHES) expect(occurrences(patched, `${p.before ?? ''}${p.anchor}${p.after ?? ''}`), p.name).toBe(1);
      });
    });
  }

  it('fails, naming the patch, when an anchor is missing or appears twice', () => {
    const src = enamel.material.fragmentShader;
    const first = ENAMEL_STREET_PATCHES.find((p) => p.name === 'ragged edge')!;
    expect(() => patchShaderSource(src.replace(first.anchor, ''))).toThrow(/ragged edge.*0 times/);
    expect(() => patchShaderSource(`${src}\n${first.anchor}`)).toThrow(/ragged edge.*2 times/);
  });

  it('patches a mounted material in place, keeping its shared uniform objects, and adds its own two', () => {
    const e = new EnamelBiophysicsMaterial();
    const m = e.material;
    const before = { ...m.uniforms };
    const original = m.fragmentShader;
    const u = applyStreetPatch(m);
    expect(unpatch(m.fragmentShader)).toBe(original);
    for (const [k, v] of Object.entries(before)) expect(m.uniforms[k], k).toBe(v);
    expect(m.uniforms.uQuestStreet).toBe(u.uQuestStreet);
    expect(m.uniforms.uQuestNear).toBe(u.uQuestNear);
    expect(u.uQuestStreet.value).toBe(1);
    // Every uniform the patch reads is declared once in the patched source.
    expect(occurrences(m.fragmentShader, 'uniform float uQuestStreet;')).toBe(1);
    expect(occurrences(m.fragmentShader, 'uniform vec2 uQuestNear;')).toBe(1);
    setStreetScale(u, 0.8);
    expect(u.uQuestNear.value.x).toBeCloseTo(QUEST_STREET_NEAR_M.full / 0.8);
    expect(u.uQuestNear.value.y).toBeCloseTo(QUEST_STREET_NEAR_M.none / 0.8);
  });

  it('gates all of it: nothing runs past the near distance, at uDetail 0 or with the patch off', () => {
    const patched = patchShaderSource(enamel.material.fragmentShader);
    expect(patched).toContain('if (uQuestStreet > 0.5 && uDetail > 0 && uGlobalSmoothnessOverride < 0.0)');
    // Every Quest block after the gate is behind qsNear > 0.0 (except G3.1's light pool, pool ambient,
    // and the cab seal celebration which gates directly on uQuestStreet > 0.5 && uGlobalSmoothnessOverride < 0.0).
    const blocks = ENAMEL_STREET_PATCHES.filter((p) => !['declarations', 'noise picture', 'ragged edge'].includes(p.name))
      .filter((p) => p.name !== 'light pool' && p.name !== 'pool ambient' && !p.name.startsWith('cab seal') && !p.name.endsWith('cue under the mirror'))
      .map((p) => `${p.before ?? ''}${p.after ?? ''}`);
    for (const b of blocks) expect(b).toMatch(/if \(qs(Near|Ground) > 0\.0\)/);
    // The two cue notes change no colour: the mirror alone reads them, and only on the pearl street.
    for (const p of ENAMEL_STREET_PATCHES.filter((q) => q.name.endsWith('cue under the mirror'))) expect(`${p.before ?? ''}${p.after}`.trim()).toMatch(/^qsCue = [^;]+;$/);
    const sealPatch = ENAMEL_STREET_PATCHES.find((p) => p.name === 'cab seal celebration')!;
    expect(sealPatch.after).toContain('if (uQuestStreet > 0.5 && uGlobalSmoothnessOverride < 0.0)');
    const pool = ENAMEL_STREET_PATCHES.find((p) => p.name === 'light pool')!;
    expect(pool.after).toContain('if (uQuestStreet > 0.5 && uDetail > 0 && uGlobalSmoothnessOverride < 0.0 && uQuestLook.x > 0.1)');
    expect(pool.before!.replace(/\/\/.*$/gm, '').trim()).toBe('vec3 qsUnlit = baseColor;');
    expect(pool.after).toContain('qsPoolOn = uQuestLook.x > 0.5 ? 1.0 : 0.0;');
    // The pool's ambient is on the finished colour, only where the pool's gate set qsPoolOn.
    const ambient = ENAMEL_STREET_PATCHES.find((p) => p.name === 'pool ambient')!;
    expect(ambient.anchor).toBe('gl_FragColor = vec4(filmTone(baseColor), 1.0);');
    expect(ambient.before!.replace(/\/\/.*$/gm, '').trim()).toMatch(/^if \(qsPoolOn > 0\.5\) baseColor \*= vec3\([^)]*\);\s*if \(qsPearl > 0\.0\) \{[^{}]*\}$/);
    // The pearl street (its light, its mirror) is the cab's alone: qsPearl stays 0 at the table, in the museum look, at uDetail 0 and on the crowns.
    expect(ENAMEL_STREET_PATCHES.find((p) => p.name === 'grain')!.before).toMatch(
      /float qsPearl = 0\.0;\s*if \(!QS_MUSEUM && uQuestStreet > 0\.5 && uDetail > 0 && uGlobalSmoothnessOverride < 0\.0 && uQuestLook\.x > 0\.1 && vVertColor\.g >= -2\.5\) \{\s*(?:\/\/.*\s*)?qsPearl = clamp\(\(1\.0 - plaqueMask\) \* 1\.0526 - 0\.0526, 0\.0, 1\.0\);/,
    );
    expect(ENAMEL_STREET_PATCHES.find((p) => p.name === 'grain')!.before).toContain('float qsPoolOn = 0.0;');
    // The pool's spec kick and the dense plaque are behind qsPoolV (0 off the pool) and qsGround.
    expect(ENAMEL_STREET_PATCHES.find((p) => p.name === 'film and enamel specular')!.after).toContain('if (qsPoolV > 0.0) spec +=');
    expect(ENAMEL_STREET_PATCHES.find((p) => p.name === 'grain')!.before).toMatch(/if \(qsGround > 0\.0\) \{[\s\S]*if \(uQuestLook\.z > 0\.5\)/);
    // Portable GLSL ES §8.2: no pow() on signed offsets, and the twin-lobe exponentials stay restricted to their near-field coverage.
    expect(pool.after).not.toContain('pow(');
    expect(pool.after).toContain('qa > -1.40 && qa < 9.00');
  });

  it('the noise picture holds the shared shader\'s own noise: the same cells, one whole repeat', () => {
    // The picture is worked out in noiseCell; a change to the shared hash must be made there too.
    expect(enamel.material.fragmentShader).toContain(`float hash21(vec2 p) {
    p *= vec2(34.0, 21.0);
    p = (p - 100.0 * floor((p + 0.5) * 0.01)) * 0.01;
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }`);
    const t = streetNoiseUniforms.uQuestCells.value as THREE.DataTexture;
    expect([t.image.width, t.image.height]).toEqual([NOISE_CELLS.x, NOISE_CELLS.y]);
    expect([t.wrapS, t.wrapT, t.minFilter, t.magFilter]).toEqual([THREE.RepeatWrapping, THREE.RepeatWrapping, THREE.LinearFilter, THREE.LinearFilter]);
    const data = t.image.data as Uint16Array;
    const wrap = (v: number, n: number) => ((v % n) + n) % n;
    const cell = (x: number, y: number) => THREE.DataUtils.fromHalfFloat(data[wrap(y, NOISE_CELLS.y) * NOISE_CELLS.x + wrap(x, NOISE_CELLS.x)]);
    const seen: number[] = [];
    for (const [x, y] of [[0, 0], [7, 3], [49, 99], [50, 100], [131, 407], [-1, -1], [-73, 12], [1000, -2501]]) {
      expect(cell(x, y), `${x}, ${y}`).toBeCloseTo(noiseCell(x, y), 3);
      expect(noiseCell(x + NOISE_CELLS.x, y), `${x}, ${y}: one repeat along x`).toBeCloseTo(noiseCell(x, y), 6);
      expect(noiseCell(x, y + NOISE_CELLS.y), `${x}, ${y}: one repeat along y`).toBeCloseTo(noiseCell(x, y), 6);
      seen.push(noiseCell(x, y));
    }
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.4);
    // Every noise the street reads comes from it: the name is taken over once the shared function has ended.
    const patched = patchShaderSource(enamel.material.fragmentShader);
    const over = patched.indexOf('#define valueNoise qsNoise');
    expect(over).toBeGreaterThan(patched.indexOf('float valueNoise(vec2 p) {'));
    expect(patched.slice(0, over)).not.toMatch(/=[^;\n]*valueNoise\(/);
    expect(patched.indexOf('void main() {')).toBeGreaterThan(over);

    // What the shader reads, run from its own text and blended as a graphics chip does, is the shared function's value.
    const patch = ENAMEL_STREET_PATCHES.find((p) => p.name === 'noise picture')!;
    const body = /float qsNoise\(vec2 p\) \{([\s\S]*?)\n  \}/.exec(patch.after!)![1];
    const at = [0, 1].map((channel) => {
      const js = body
        .replace(/vec2\(([^(),]+),([^(),]+)\)/g, (_m, ...parts: string[]) => parts[channel])
        .replace(/vec2 (\w+) = /g, 'let $1 = ')
        .replace(/textureLod\(uQuestCells, (.+), 0\.0\)\.r/, '$1');
      return new Function('p', 'floor', 'fract', js) as (p: number, floor: (v: number) => number, fract: (v: number) => number) => number;
    });
    const fract = (v: number) => v - Math.floor(v);
    const mix = (a: number, b: number, k: number) => a + (b - a) * k;
    const blend = (x: number, y: number, kx: number, ky: number, of: (x: number, y: number) => number) =>
      mix(mix(of(x, y), of(x + 1, y), kx), mix(of(x, y + 1), of(x + 1, y + 1), kx), ky);
    const smooth = (v: number) => v * v * (3 - 2 * v);
    for (const [x, y] of [[0.2, 0.7], [3.5, 9.25], [49.6, 99.4], [-0.3, -12.8], [271.9, 1003.1], [18.02, 44.98]]) {
      const tx = at[0](x, Math.floor, fract) * NOISE_CELLS.x - 0.5;
      const ty = at[1](y, Math.floor, fract) * NOISE_CELLS.y - 0.5;
      const read = blend(Math.floor(tx), Math.floor(ty), fract(tx), fract(ty), cell);
      const shared = blend(Math.floor(x), Math.floor(y), smooth(fract(x)), smooth(fract(y)), noiseCell);
      expect(read, `${x}, ${y}`).toBeCloseTo(shared, 2);
    }
  });

  it('dense plaque pays nothing for the pearl it hides, and a cleaned tooth has all of it', () => {
    const line = /qsPearl = clamp\([^;]+;/.exec(ENAMEL_STREET_PATCHES.find((p) => p.name === 'grain')!.before!)![0];
    const pearl = (mask: number) => runGlslColour(line, 'qsPearl', [9, 9, 9], { plaqueMask: mask })[0];
    expect(pearl(0.98)).toBe(0);
    expect(pearl(0.955)).toBe(0);
    expect(pearl(0.68)).toBeGreaterThan(0.25);
    expect(pearl(0)).toBeCloseTo(1, 3);
    // No step where it starts: the light that replaces the enamel fades in with it.
    expect(ENAMEL_STREET_PATCHES.find((p) => p.name === 'grain')!.before).toContain('min(1.0, qsPearl * 20.0));');
  });

  it('the seal turns the crowns gold for its wave (still gold under Reduce Motion), then gives them their porcelain back; the street keeps its gold line', () => {
    const seal = ENAMEL_STREET_PATCHES.find((p) => p.name === 'cab seal celebration')!;
    const porcelain = [0.84, 0.83, 0.8];
    // The seal's whole block as the street draws it: from the shared shader's gold to the end of the cab's own part.
    const patched = patchShaderSource(enamel.material.fragmentShader);
    const from = patched.indexOf('vec3 qsPlain = baseColor;');
    const block = patched.slice(from, patched.indexOf(seal.after!, from) + seal.after!.length);
    const after = (age: number, crown: boolean, sd = 0, reduced = false) =>
      runGlslColour(block, 'baseColor', porcelain, {
        uQuestGive_z: reduced ? 0 : 1,
        age,
        sd,
        qsCue: 0,
        qsCrown: crown,
        bevel: 1 - Math.max(0, Math.min(1, (Math.abs(sd) - 0.18) / 0.46)),
        core: Math.abs(sd) < 0.3 ? 1 - Math.abs(sd) / 0.3 : 0,
        goldGlint: 0.95,
        uStageLook: 0,
        uQuestStreet: 1,
        uGlobalSmoothnessOverride: -1,
        bx_x: 0,
        bx_z: 30,
        q_x: 12,
        N_y: 0.2,
        vWorldPos_y: 1,
      });
    const gold = (c: number[]) => c[0] - c[2];
    for (const sd of [0, 0.5, 1]) {
      expect(gold(after(1, true, sd))).toBeGreaterThan(gold(porcelain) + 0.1);
      // Under Reduce Motion the seal starts here, its wave over: gold at once, as strong as anyone's.
      if (sd < 1) expect(gold(after(QUEST_SEAL_GOLD.whole, true, sd))).toBeGreaterThan(gold(porcelain) + 0.1);
      // Over by the fourth second.
      for (const age of [4, 30, 99]) after(age, true, sd).forEach((v, i) => expect(v).toBeCloseTo(porcelain[i], 6));
    }
    expect(gold(after(3, true))).toBeLessThan(gold(after(2, true)));
    expect(gold(after(30, false))).toBeGreaterThan(0.5);
    // Off the line the street is not washed yellow either.
    expect(gold(after(30, false, 1))).toBeLessThan(0.05);
    // Far inside the district, where only the travelling wave reaches a crown: still gold under Reduce Motion.
    const far = -6;
    expect(gold(after(QUEST_SEAL_GOLD.whole, true, far, true))).toBeGreaterThan(gold(porcelain) + 0.3);
    expect(gold(after(3, true, far, true))).toBeLessThan(gold(after(QUEST_SEAL_GOLD.whole, true, far, true)));
    for (const age of [4, 30]) after(age, true, far, true).forEach((v, i) => expect(v).toBeCloseTo(porcelain[i], 6));
    // With motion, and on the street either way, nothing is different.
    expect(gold(after(QUEST_SEAL_GOLD.whole, true, far))).toBeLessThan(gold(porcelain) + 0.05);
    expect(after(QUEST_SEAL_GOLD.whole, false, far, true)).toEqual(after(QUEST_SEAL_GOLD.whole, false, far));
  });

  it('no crown, near or far, reads the seal, the acid or the armour of the street: a sweet sip never paints the near ones alone', () => {
    const { after } = ENAMEL_STREET_PATCHES.find((p) => p.name === 'ragged edge')!;
    expect(after).toContain('if (qsNear > 0.0 && !qsCrown) surf.gba = texture2D(uSurfaceTex, qsTrueUv).gba;');
    // The crown's own block leaves them empty, and nothing after it reads them again without asking.
    expect(after).toMatch(/if \(qsCrown\) \{[\s\S]*surf = vec4\([^;]*, 0\.0, 0\.0, 0\.0\);/);
    expect(after!.match(/surf\.gba = /g)).toHaveLength(1);
  });

  it('the sky mirror leaves the cues alone: acid, the gum band, a zone\'s gold line and the Surge\'s foam', () => {
    const patched = patchShaderSource(enamel.material.fragmentShader);
    const cut = (from: string, to: string) => {
      const a = patched.indexOf(from);
      const b = patched.indexOf(to, a);
      expect(a, from).toBeGreaterThan(-1);
      expect(b, to).toBeGreaterThan(a);
      return patched.slice(a, b + to.length);
    };
    const mirror = cut('float qmShare = ', ';');
    /** How much of the street the mirror covers seen flat, after the shader's own lines for a cue. */
    const share = (glsl: string, vars: Record<string, number | boolean>) =>
      runGlslColour(`${glsl}\n${mirror}`, 'qsCue', [0, 0, 0], { qmGraze: 0.7, qsPearl: 1, ...vars, qmShareOut: 0 })[0];
    const covers = (cue: number) => runGlslColour(mirror.replace('float qmShare = ', 'out = '), 'out', [0, 0, 0], { qmGraze: 0.7, qsPearl: 1, qsCue: cue })[0];
    expect(covers(0)).toBeGreaterThan(0.5);
    expect(covers(1)).toBe(0);

    const acid = cut('float acidCore = ', ';') + cut('float acidRim = ', ';') + cut('qsCue = max(acidCore, acidRim)', ';');
    expect(covers(share(acid, { unsealedAcid: 0.7 }))).toBeLessThan(0.02);
    expect(covers(share(acid, { unsealedAcid: 0.3 }))).toBe(covers(0));
    const gum = cut('float sulcusBand = ', ';') + cut('qsCue = sulcusBand', ';');
    expect(covers(share(gum, { bVal: 0.16 }))).toBeLessThan(0.02);
    expect(covers(share(gum, { bVal: 0.02 }))).toBe(covers(0));
    const seal = cut('qsCue = max(qsCue, max(core', ';');
    expect(covers(share(seal, { core: 1, bevel: 1 }))).toBe(0);
    expect(covers(share(seal, { core: 0, bevel: 0 }))).toBe(covers(0));
    const surge = cut('float qsFoam = ', ';') + cut('qsCue = max(qsCue, qsFoam)', ';');
    expect(covers(share(surge, { qsLace: 0.5, qsWave: 1 }))).toBe(0);
    expect(covers(share(surge, { qsLace: 0.7, qsWave: 1 }))).toBe(covers(0));
    // Off every cue it is 0, and it is there before the first of them.
    expect(patched.indexOf('float qsCue = 0.0;')).toBeLessThan(patched.indexOf('qsCue = sulcusBand;'));
  });

  it('a scrubbed patch has no pale line drawn round it in the cab; a crown and the table are left alone', () => {
    const film = ENAMEL_STREET_PATCHES.find((p) => p.name === 'film and enamel specular')!.after!;
    const takesAway = /if \(!QS_MUSEUM && !qsCrown[^{]*\{[^}]*qsLine[^}]*\}/.exec(film)?.[0] ?? '';
    const shared = /float contourEdge = [^;]*;\s*baseColor \+= [^;]*;/.exec(enamel.material.fragmentShader)![0];
    const film0 = [0.4, 0.42, 0.2];
    const line = (vars: Record<string, number | boolean>, rawPlaque = 0.11) =>
      runGlslColour(`${takesAway}\n${shared}`, 'baseColor', film0, { rawPlaque, QS_MUSEUM: false, qsCrown: false, uQuestStreet: 1, uQuestLook_x: 1, ...vars }).map((v, i) => v - film0[i]);
    const [, table] = line({ uQuestStreet: 0 });
    expect(table).toBeGreaterThan(0.35);
    for (const v of line({})) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(table * 0.25);
    }
    expect(line({ qsCrown: true })[1]).toBeCloseTo(table, 6);
    // Away from the edge nothing changes: clean enamel and full plaque keep their colours.
    for (const rawPlaque of [0, 0.05, 0.2, 0.9]) for (const v of line({}, rawPlaque)) expect(v).toBeCloseTo(0, 6);
  });

  it('G3.1: the pool follows the seat and heading given, and test looks set only their switches', () => {
    const e = new EnamelBiophysicsMaterial();
    const u = applyStreetPatch(e.material);
    setStreetLamp(u, { x: 3, z: 4, heading: Math.PI / 2 });
    expect(u.uQuestLamp.value.x).toBe(3);
    expect(u.uQuestLamp.value.y).toBe(4);
    expect(u.uQuestLamp.value.z).toBeCloseTo(0, 9);
    expect(u.uQuestLamp.value.w).toBeCloseTo(1, 9);
    expect([u.uQuestLook.value.x, u.uQuestLook.value.y, u.uQuestLook.value.z]).toEqual([1, 1, 1]);
    setStreetLookForTest(u, 'ambient', false);
    expect([u.uQuestLook.value.x, u.uQuestLook.value.y, u.uQuestLook.value.z]).toEqual([1, 0, 0]);
    setStreetLookForTest(u, 'g2', true);
    expect([u.uQuestLook.value.x, u.uQuestLook.value.y, u.uQuestLook.value.z]).toEqual([0, 0, 1]);
    setStreetLookForTest(u, 'control', true);
    expect([u.uQuestLook.value.x, u.uQuestLook.value.y, u.uQuestLook.value.z]).toEqual([0.25, 0, 1]);
    setStreetLookForTest(u, 'pool', true);
    expect([u.uQuestLook.value.x, u.uQuestLook.value.y, u.uQuestLook.value.z]).toEqual([1, 1, 1]);
    setStreetScale(u, 0.5);
    expect(u.uQuestLook.value.w).toBe(0.5);
    // The ambient change is about 10% dimmer by luminance, and cooler (blue kept most).
    const [r, g, b] = QUEST_POOL.ambient;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    expect(lum).toBeGreaterThan(0.87);
    expect(lum).toBeLessThan(0.93);
    expect(b).toBeGreaterThan(r);
    expect(QUEST_DENSE_PLAQUE.least).toBeGreaterThanOrEqual(0.12);
    expect(QUEST_DENSE_PLAQUE.most).toBeLessThanOrEqual(0.18);
  });

  it('warps only the plaque read, by at most half a cell, and reads the seal and armour unwarped', () => {
    const ragged = ENAMEL_STREET_PATCHES.find((p) => p.name === 'ragged edge')!;
    const decl = ENAMEL_STREET_PATCHES.find((p) => p.name === 'declarations')!.after!;
    const max = Number(/#define QS_WARP_MAX ([\d.]+)/.exec(decl)![1]);
    expect(max).toBeLessThanOrEqual(0.125);
    expect(ragged.before).toContain('if (qWarpLen > QS_WARP_MAX) qWarp *= QS_WARP_MAX / qWarpLen;');
    expect(ragged.after).toContain('surf.gba = texture2D(uSurfaceTex, qsTrueUv).gba;');
    // The unwarped uv is kept before the warp touches it.
    expect(ragged.before!.indexOf('vec2 qsTrueUv = uv;')).toBeLessThan(ragged.before!.indexOf('uv = clamp('));
  });
});

describe('plaque film: one shared picture for the close-up plaque', () => {
  it('is off until its picture loads, then on for every material, patched before or after', async () => {
    const before = applyStreetPatch(new EnamelBiophysicsMaterial().material);
    expect(before.uQuestFilmLook.value.x).toBe(0);
    expect(before.uQuestFilm.value).toBeNull();
    let asked = 0;
    const bitmap = { width: 512, height: 512, close: () => undefined } as unknown as ImageBitmap;
    const fetcher = async () => { asked++; return new ArrayBuffer(4); };
    await Promise.all([loadPlaqueFilm(fetcher, async () => bitmap), loadPlaqueFilm(fetcher, async () => bitmap)]);
    expect(asked).toBe(1);
    expect(before.uQuestFilmLook.value.x).toBe(PLAQUE_FILM.strength);
    expect(plaqueFilmTexture()!.image).toBe(bitmap);
    const after = applyStreetPatch(new EnamelBiophysicsMaterial().material);
    expect(after.uQuestFilm).toBe(plaqueFilmUniforms.uQuestFilm);
    expect(after.uQuestFilmLook).toBe(before.uQuestFilmLook);
    // Data that repeats: never read as colour, never flipped.
    expect(plaqueFilmTexture()!.colorSpace).toBe(THREE.NoColorSpace);
    expect(plaqueFilmTexture()!.wrapS).toBe(THREE.RepeatWrapping);
    expect(plaqueFilmTexture()!.flipY).toBe(false);
  });

  it('reads the picture once a pixel, only on near plaque outside the museum look, with explicit gradients', () => {
    const patched = patchShaderSource(new EnamelBiophysicsMaterial().material.fragmentShader);
    expect(occurrences(patched, 'textureGrad(uQuestFilm')).toBe(1);
    expect(patched).toMatch(/float qfOn = qsGround \* plaqueMask \* uQuestFilmLook\.x;\s*if \(!QS_MUSEUM && qfOn > 0\.01\) \{\s*vec3 qf3 = textureGrad/);
  });

  it('a failed load is reported and leaves plaque as it was', async () => {
    vi.resetModules();
    // As in a browser, which has a decoder to wait for (Node has none, and so nothing to wait for).
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('not used')));
    const fresh = await import('../src/quest/stage/plaqueFilm');
    expect(fresh.plaqueFilmSettled()).toBe(false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await fresh.loadPlaqueFilm(() => Promise.reject(new Error('offline')), async () => ({}) as ImageBitmap);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(fresh.plaqueFilmSettled()).toBe(true);
    expect(fresh.plaqueFilmTexture()).toBeNull();
    expect(fresh.plaqueFilmUniforms.uQuestFilmLook.value.x).toBe(0);
    warn.mockRestore();
    vi.unstubAllGlobals();
  });
});

describe('G2: plaque give (thin, crack, lift, wet) and mound pool', () => {
  it('keeps the exact 12 patch entries and exactly one uQuestFilm read, wires uQuestGive and honours Reduce Motion', () => {
    expect(ENAMEL_STREET_PATCHES).toHaveLength(12);
    const e = new EnamelBiophysicsMaterial();
    const u = applyStreetPatch(e.material);
    expect(occurrences(e.material.fragmentShader, 'textureGrad(uQuestFilm')).toBe(1);
    expect(occurrences(e.material.fragmentShader, 'uniform vec4 uQuestGive;')).toBe(1);
    expect(occurrences(e.material.fragmentShader, 'uniform vec4 uQuestGiveTune;')).toBe(1);
    expect(e.material.fragmentShader).toContain('float qLift =');
    expect(e.material.fragmentShader).toContain('float qCrackBand =');
    expect(e.material.fragmentShader).toContain('if (!QS_MUSEUM && uQuestGive.x > 0.001 && plaqueMask > 0.001)');
    expect(e.material.fragmentShader).toContain('float qThin =');
    expect(e.material.fragmentShader).toContain('float qsWet = 0.0;');
    setStreetGive(u, 0.8, false);
    expect(u.uQuestGive.value.x).toBeCloseTo(0.8, 6);
    expect(u.uQuestGive.value.z).toBe(1);
    expect(u.uQuestGive.value.w).toBeCloseTo(TUNING.giveWetSec.value, 6);
    setStreetGive(u, 0.8, true);
    expect(u.uQuestGive.value.z).toBe(0);
  });

  it('reaches all 5 give values and all 4 cab relief values through ?tune=', () => {
    const saved = {
      giveThin: TUNING.giveThin.value,
      giveCrackLo: TUNING.giveCrackLo.value,
      giveCrackHi: TUNING.giveCrackHi.value,
      giveLiftM: TUNING.giveLiftM.value,
      giveWetSec: TUNING.giveWetSec.value,
      cabReliefTileM: TUNING.cabReliefTileM.value,
      cabReliefGloss: TUNING.cabReliefGloss.value,
      cabReliefSatin: TUNING.cabReliefSatin.value,
      cabReliefRubber: TUNING.cabReliefRubber.value,
    };
    try {
      const err = applyTuneSearch('?tune=giveThin:0.5,giveCrackLo:0.2,giveCrackHi:0.65,giveLiftM:1.8,giveWetSec:1.4,cabReliefTileM:0.2,cabReliefGloss:0.4,cabReliefSatin:0.55,cabReliefRubber:0.7');
      expect(err).toBeNull();
      expect(TUNING.giveThin.value).toBeCloseTo(0.5);
      expect(TUNING.giveCrackLo.value).toBeCloseTo(0.2);
      expect(TUNING.giveCrackHi.value).toBeCloseTo(0.65);
      expect(TUNING.giveLiftM.value).toBeCloseTo(1.8);
      expect(TUNING.giveWetSec.value).toBeCloseTo(1.4);
      expect(TUNING.cabReliefTileM.value).toBeCloseTo(0.2);
      expect(TUNING.cabReliefGloss.value).toBeCloseTo(0.4);
      expect(TUNING.cabReliefSatin.value).toBeCloseTo(0.55);
      expect(TUNING.cabReliefRubber.value).toBeCloseTo(0.7);
    } finally {
      for (const [k, v] of Object.entries(saved)) TUNING[k as keyof typeof saved].value = v;
    }
  });

  it('keeps PlaqueMounds capped at MOUND_CAP and shrinks mounds near the seat during a bite', () => {
    const W = 256;
    const H = 128;
    const density = new Float32Array(W * H).fill(0.95);
    const rgbaBuffer = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) rgbaBuffer[i * 4 + 3] = 255;
    const grid = { gridW: W, gridH: H, density, rgbaBuffer };
    const mounds = new PlaqueMounds();
    const terrainY = () => 0;

    mounds.update({ grid, eye: { x: 32, z: 16 }, metresPerUnit: 1, terrainY, inCab: true, bite: 0, seat: { x: 32, z: 16 } });
    expect(mounds.mesh.count).toBeLessThanOrEqual(MOUND_CAP);
    expect(mounds.maxCount).toBeLessThanOrEqual(MOUND_CAP);
    expect(mounds.mesh.count).toBeGreaterThan(0);

    const mRest = new THREE.Matrix4();
    const mBite = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const sRest = new THREE.Vector3();
    const sBite = new THREE.Vector3();
    // Pick a visible mound ~2.5 m from the eye (outside MOUND_NEAR_FADE_M.hidden) and put the seat right on it.
    const list = mounds.drawn;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < list.length; i++) {
      const dm = Math.hypot(list[i].x - 32, list[i].z - 16);
      const diff = Math.abs(dm - 2.5);
      if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
    }
    const target = list[bestIdx];
    mounds.update({ grid, eye: { x: 32, z: 16 }, metresPerUnit: 1, terrainY, inCab: true, bite: 0, seat: { x: target.x, z: target.z } });
    mounds.mesh.getMatrixAt(bestIdx, mRest);
    mRest.decompose(pos, quat, sRest);
    expect(sRest.y).toBeGreaterThan(0);

    mounds.update({ grid, eye: { x: 32, z: 16 }, metresPerUnit: 1, terrainY, inCab: true, bite: 1, seat: { x: target.x, z: target.z } });
    mounds.mesh.getMatrixAt(bestIdx, mBite);
    mBite.decompose(pos, quat, sBite);
    expect(sBite.y).toBeLessThan(sRest.y);
    expect(mounds.mesh.count).toBeLessThanOrEqual(MOUND_CAP);
    mounds.dispose();
  });
});
