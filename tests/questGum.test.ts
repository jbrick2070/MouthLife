import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createGingivaMaterial } from '../src/engine/render/CartridgeMeshBuilder';
import { applyGumPatch, GINGIVA_GUM_PATCHES, patchGumSource, QUEST_GUM_M, QUEST_GUM_ROOT_APART, setGumScale } from '../src/quest/stage/gumShader';
import { occurrences } from '../src/quest/stage/streetShader';
import { runGlslColour } from './support/glslChannel';

// Quest graphics sprint G2.4: the gum walls patch (src/quest/stage/gumShader.ts). The anchor guard: every
// anchor is in the shared gingiva shader exactly once, and the patched source differs from the original
// only at the anchors. A shared shader edit that drops or duplicates an anchor fails here, not silently
// in the cab. The far-field skip and the table's exact path are checked on the source's structure.

/** Removes the patch's insertions again: what is left must be the original source. */
function unpatch(patched: string): string {
  let out = patched;
  for (const p of GINGIVA_GUM_PATCHES) out = out.replace(`${p.before ?? ''}${p.anchor}${p.after ?? ''}`, () => p.anchor);
  return out;
}

/** The text between two markers of a source (exclusive). */
function between(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  expect(a, from).toBeGreaterThanOrEqual(0);
  expect(b, to).toBeGreaterThan(a);
  return src.slice(a + from.length, b);
}

describe('gum walls patch: anchor guard', () => {
  const material = createGingivaMaterial(0xe66c7e);
  const original = material.fragmentShader;

  it('has every anchor exactly once in the shared gingiva shader', () => {
    for (const p of GINGIVA_GUM_PATCHES) expect(occurrences(original, p.anchor), p.name).toBe(1);
  });

  it('patches to a source that differs from the original only at the anchors', () => {
    const patched = patchGumSource(original);
    expect(patched).not.toBe(original);
    expect(unpatch(patched)).toBe(original);
    for (const p of GINGIVA_GUM_PATCHES) expect(occurrences(patched, `${p.before ?? ''}${p.anchor}${p.after ?? ''}`), p.name).toBe(1);
    // Braces still balance (the far-field branch opens at one anchor and closes at the next).
    expect(occurrences(patched, '{')).toBe(occurrences(patched, '}'));
  });

  it('fails, naming the patch, when an anchor is missing or appears twice', () => {
    const fade = GINGIVA_GUM_PATCHES.find((p) => p.name === 'stipple fade')!;
    expect(() => patchGumSource(original.replace(fade.anchor, ''))).toThrow(/stipple fade.*0 times/);
    expect(() => patchGumSource(`${original}\n${fade.anchor}`)).toThrow(/stipple fade.*2 times/);
  });

  it('patches a mounted material in place, keeping its shared uniform objects, and adds its own two, off', () => {
    const m = createGingivaMaterial(0xe66c7e);
    const before = { ...m.uniforms };
    const src = m.fragmentShader;
    const u = applyGumPatch(m);
    expect(unpatch(m.fragmentShader)).toBe(src);
    for (const [k, v] of Object.entries(before)) expect(m.uniforms[k], k).toBe(v);
    expect(m.uniforms.uQuestGum).toBe(u.uQuestGum);
    expect(m.uniforms.uQuestGumNear).toBe(u.uQuestGumNear);
    expect(u.uQuestGum.value).toBe(0);
    expect(occurrences(m.fragmentShader, 'uniform float uQuestGum;')).toBe(1);
    expect(occurrences(m.fragmentShader, 'uniform vec4 uQuestGumNear;')).toBe(1);
    setGumScale(u, 0.5);
    expect(u.uQuestGumNear.value.toArray()).toEqual([QUEST_GUM_M.foldFull / 0.5, QUEST_GUM_M.fold / 0.5, QUEST_GUM_M.fade / 0.5, QUEST_GUM_M.none / 0.5]);
    expect(m).toBeInstanceOf(THREE.ShaderMaterial);
  });

  it('runs the stipple noise and the glint only inside the branch the far field skips', () => {
    const patched = patchGumSource(original);
    const stipple = between(patched, 'if (!qgSkip) {', 'qgS1 = s1;');
    for (const line of ['float s1 = gnoise(sp);', 'float s2 = uDetail > 0 ? gnoise(sp * 2.3 + 7.1) : 0.5;', 'float s3 = uDetail > 1 ? gnoise(sp + 3.3) : s1;']) expect(stipple).toContain(line);
    const glint = between(patched, 'float qgGlint = 0.0;', 'qgGlint = glint;');
    expect(glint).toContain('if (!qgSkip) {');
    expect(glint).toContain('pow(max(dot(N, H), 0.0), 140.0)');
    // The skip is the fade at zero, and the fade is 1 (the shared look) unless the cab turns the patch on.
    expect(patched).toContain('float qgFade = 1.0;\n    if (uQuestGum > 0.5) qgFade = 1.0 - smoothstep(uQuestGumNear.z, uQuestGumNear.w, qgDist);');
    expect(patched).toContain('bool qgSkip = qgFade <= 0.0;');
  });

  it('keeps the shared values exactly while the fade is 1 (the table), and flattens toward the mean past it', () => {
    const patched = patchGumSource(original);
    for (const s of ['s1', 's2', 's3']) {
      const q = `qgS${s[1]}`;
      expect(patched).toContain(`float ${s} = qgFade < 1.0 ? mix(0.5, ${q}, qgFade) : ${q};`);
    }
    expect(patched).toContain('float glint = qgFade < 1.0 ? qgGlint * qgFade : qgGlint;');
    // The folds and the sheen are behind their own amount, which is 0 unless the patch is on.
    expect(patched).toContain('if (uQuestGum > 0.5 && uDetail > 0) qgFoldAmt = 1.0 - smoothstep(uQuestGumNear.x, uQuestGumNear.y, qgDist);');
    for (const p of GINGIVA_GUM_PATCHES.filter((x) => x.name.startsWith('folds in the colour') || x.name === 'wet sheen')) expect(p.after).toMatch(/if \(qgFoldAmt > 0\.0\)/);
  });

  it('fades the far field between 6 and 14 m and folds within 6 m', () => {
    expect(QUEST_GUM_M.fade).toBe(6);
    expect(QUEST_GUM_M.none).toBe(14);
    expect(QUEST_GUM_M.fold).toBeLessThanOrEqual(QUEST_GUM_M.fade);
    expect(QUEST_GUM_M.foldFull).toBeLessThan(QUEST_GUM_M.fold);
  });
});

describe('gum walls: their own shape from the cab', () => {
  const after = (name: string) => GINGIVA_GUM_PATCHES.find((p) => p.name === name)!.after!;
  const luma = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const gum = [0.6, 0.2, 0.22];
  // Everything the shape may read is given here, so a noise or a distance creeping in fails the run: the wall
  // looks the same from the far end of the street as from beside it.
  const shape = between(after('museum ceramic and plinth'), 'if (uQuestGum > 0.5 && !QG_MUSEUM) {', 'col += ');
  /** The gum's colour at a baked shade (0.96 at the crest, 0.52 at the foot), a place and a way the wall faces. */
  const wall = (shade: number, x: number, z: number, nx = 0, nz = 1) =>
    runGlslColour(shape, 'col', gum, { vColor_r: shade, vWorldPos_x: x, vWorldPos_z: z, vNormal_x: nx, vNormal_z: nz });
  const CREST = 0.96;
  const FOOT = 0.52;
  const root = 0;
  const between2 = QUEST_GUM_ROOT_APART / 2;

  it('runs from a pale lip to a deep foot that is still red, not black', () => {
    for (const x of [root, between2]) {
      const lip = wall(CREST, x, 0);
      const foot = wall(FOOT, x, 0);
      expect(luma(lip)).toBeGreaterThan(luma(gum));
      expect(luma(foot)).toBeLessThan(luma(lip) * 0.7);
      expect(luma(foot)).toBeGreaterThan(luma(lip) * 0.25);
      expect(foot[0] / foot[1]).toBeGreaterThan(lip[0] / lip[1]);
      // It only ever darkens on the way down: no bands.
      let last = Infinity;
      for (let s = CREST; s >= FOOT; s -= 0.02) {
        const v = luma(wall(s, x, 0));
        expect(v).toBeLessThanOrEqual(last + 1e-9);
        last = v;
      }
    }
  });

  it('is scalloped: the border hangs lower between two roots, one after another along the wall', () => {
    const middle = 0.76;
    expect(luma(wall(middle, between2, 0))).toBeGreaterThan(luma(wall(middle, root, 0)) * 1.15);
    expect(wall(middle, root + QUEST_GUM_ROOT_APART, 0)[1]).toBeCloseTo(wall(middle, root, 0)[1], 3);
    // A wall that runs north has its roots along z, and neither has any across its own thickness.
    expect(wall(middle, 0.4, between2, 1, 0)[1]).toBeCloseTo(wall(middle, between2, 0.4, 0, 1)[1], 6);
    expect(wall(middle, 0, 1, 0, 1)[1]).toBeCloseTo(wall(middle, 0, 1.4, 0, 1)[1], 6);
  });

  it('turns a corner without a seam', () => {
    for (let a = 0; a < 90; a++) {
      const at = (deg: number) => luma(wall(0.76, 1.3, 0.2, Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)));
      expect(Math.abs(at(a + 1) - at(a))).toBeLessThan(0.02);
    }
  });

  it('has no white glitter along the lip, in the cab only', () => {
    const wet = after('wet sheen');
    const cab = `if (uQuestGum > 0.5 && !QG_MUSEUM) {${between(wet, 'if (uQuestGum > 0.5 && !QG_MUSEUM) {', '}')}}`;
    const lines = /col \+= vec3\(0\.95, 0\.98, 1\.0\) \* meniscus[^;]*;/.exec(createGingivaMaterial(0xe66c7e).fragmentShader)![0];
    const lip = (facing: number, vars: Record<string, number | boolean> = {}) =>
      runGlslColour(`${lines}\nfloat broad = 0.2;\n${cab}`.replaceAll('max(dot(N, H), 0.0)', 'facing'), 'col', gum, { facing, meniscus: 1, uQuestGum: 1, QG_MUSEUM: false, ...vars }).map((v, i) => v - gum[i]);
    for (const facing of [0, 0.7, 0.95, 1]) {
      const shared = lip(facing, { uQuestGum: 0 });
      expect(lip(facing, { QG_MUSEUM: true })).toEqual(shared);
      lip(facing).forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(shared[i] * 0.25);
      });
    }
  });
});
