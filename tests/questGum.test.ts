import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createGingivaMaterial } from '../src/engine/render/CartridgeMeshBuilder';
import { applyGumPatch, GINGIVA_GUM_PATCHES, patchGumSource, QUEST_GUM_M, setGumScale } from '../src/quest/stage/gumShader';
import { occurrences } from '../src/quest/stage/streetShader';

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
