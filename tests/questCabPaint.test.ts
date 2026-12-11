import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CabPaint, flatMatcapPixels, MATCAP_ANCHOR, MATCAP_PX, matcapPixels, paintTint, PAINT_TINT_MIX, type MatcapKind } from '../src/quest/cockpit/cabMaterials';

// G1.2 (src/quest/cockpit/cabMaterials.ts): the cab's matcap paint. Three matcaps painted in code, a
// highlight added over the part's colour, a shared 15% tint toward the city's key colour, one owner.

const at = (px: Uint8Array, x: number, y: number, c: number) => px[(Math.round(y * (MATCAP_PX - 1)) * MATCAP_PX + Math.round(x * (MATCAP_PX - 1))) * 4 + c];
const lum = (px: Uint8Array, x: number, y: number) => at(px, x, y, 0) + at(px, x, y, 1) + at(px, x, y, 2);

describe('the matcaps', () => {
  const kinds: MatcapKind[] = ['gloss', 'satin', 'rubber'];

  it('are not one flat colour: lit from above, a warm rim below, the centre unlike the edge', () => {
    for (const k of kinds) {
      const px = matcapPixels(k);
      expect(px.length).toBe(MATCAP_PX * MATCAP_PX * 4);
      // Top (y near 1) brighter than the shadowed bottom, the centre unlike the edge.
      expect(lum(px, 0.4, 0.9)).toBeGreaterThan(lum(px, 0.5, 0.12) + 20);
      // The side the light comes from (upper left) against the far side.
      expect(lum(px, 0.15, 0.6)).toBeGreaterThan(lum(px, 0.98, 0.5) + 30);
      // The rim at the bottom edge is warm on the paint and the metal: more red than blue.
      if (k !== 'rubber') expect(at(px, 0.5, 0.02, 0)).toBeGreaterThan(at(px, 0.5, 0.02, 2) + 5);
    }
  });

  it('carry a highlight in alpha: tight and bright on the gloss, broad on satin, faint on rubber', () => {
    const peak = (k: MatcapKind) => {
      const px = matcapPixels(k);
      let m = 0;
      let count = 0;
      for (let i = 3; i < px.length; i += 4) {
        m = Math.max(m, px[i]);
        if (px[i] > 40) count++;
      }
      return { m, count };
    };
    const g = peak('gloss');
    const s = peak('satin');
    const r = peak('rubber');
    expect(g.m).toBeGreaterThan(180);
    expect(s.count).toBeGreaterThan(g.count);
    expect(r.m).toBeLessThan(60);
  });

  it('the flat calibration matcap is one grey with no highlight', () => {
    const px = flatMatcapPixels();
    expect(new Set(Array.from(px.filter((_v, i) => i % 4 !== 3))).size).toBe(1);
    expect(Math.max(...Array.from(px.filter((_v, i) => i % 4 === 3)))).toBe(0);
  });
});

describe('the paint', () => {
  it('patches the r174 matcap shader at its anchor: the tint mix and the added highlight', () => {
    expect(THREE.ShaderLib.matcap.fragmentShader).toContain(MATCAP_ANCHOR);
    const paint = new CabPaint();
    const m = paint.material('gloss', 0x1e40af);
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, fragmentShader: THREE.ShaderLib.matcap.fragmentShader, vertexShader: THREE.ShaderLib.matcap.vertexShader };
    m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
    expect(shader.fragmentShader).not.toContain(MATCAP_ANCHOR);
    expect(shader.fragmentShader).toContain('uniform vec3 uQuestTint;');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb * questMatcap + vec3( matcapColor.a )');
    expect(shader.uniforms.uQuestTint).toBe(paint.tint);
    expect(shader.uniforms.uQuestTintMix.value).toBe(PAINT_TINT_MIX);
    expect(m.customProgramCacheKey()).toBe('quest-cab-paint-1');
    expect(m.color.getHex()).toBe(0x1e40af);
    expect(m.matcap).toBe(paint.matcaps.gloss);
    paint.dispose();
  });

  it('tints toward the city key colour at full value, white for black', () => {
    const c = paintTint(0x0f3b52);
    expect(Math.max(c.r, c.g, c.b)).toBeCloseTo(1, 6);
    expect(c.b).toBeGreaterThan(c.r);
    expect(paintTint(0x000000).getHex()).toBe(0xffffff);
    const paint = new CabPaint();
    const before = paint.tint.value;
    paint.setCity(0x4b1d4f);
    expect(paint.tint.value).toBe(before);
    expect(Math.max(paint.tint.value.r, paint.tint.value.g, paint.tint.value.b)).toBeCloseTo(1, 6);
    paint.dispose();
  });

  it('owns its matcaps and materials, and disposes each exactly once', () => {
    const paint = new CabPaint();
    const mats = [paint.material('gloss', 0xffffff, { vertexColors: true }), paint.material('satin', 0x67e8f9), paint.material('rubber', 0x334155)];
    const counts = new Map<object, number>();
    for (const r of [...mats, ...Object.values(paint.matcaps)]) r.addEventListener('dispose', () => counts.set(r, (counts.get(r) ?? 0) + 1));
    paint.dispose();
    paint.dispose();
    expect(counts.size).toBe(6);
    for (const n of counts.values()) expect(n).toBe(1);
    expect(mats[0].vertexColors).toBe(true);
  });
});
