import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
import { applyStreetPatch, ENAMEL_STREET_PATCHES, occurrences, patchShaderSource, QUEST_STREET_NEAR_M, setStreetScale } from '../src/quest/stage/streetShader';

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
    const first = ENAMEL_STREET_PATCHES[1];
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
    // Every Quest block after the gate is behind qsNear > 0.0.
    const blocks = ENAMEL_STREET_PATCHES.slice(2).map((p) => `${p.before ?? ''}${p.after ?? ''}`);
    for (const b of blocks) expect(b).toMatch(/if \(qs(Near|Ground) > 0\.0\)/);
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
