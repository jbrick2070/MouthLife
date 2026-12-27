import { describe, expect, it } from 'vitest';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { ReefSpray } from '../src/engine/render/ReefSpray';
import { NO_SUN_SHADOW } from '../src/engine/render/SunShadowPass';
import { geyserReefCartridge as reef } from '../src/worlds/geyserReefCartridge';

describe('Geyser Reef spray', () => {
  it('anchors the five fountains on their slopes and keeps the centers open for the helpers', () => {
    const spray = new ReefSpray(reef);
    const { geometry } = spray;
    expect(geometry.index!.count / 3).toBeLessThanOrEqual(1200);
    expect(spray.material.depthWrite).toBe(false);
    expect(spray.userData[NO_SUN_SHADOW]).toBe(true);
    const { position, aLanding, aDrop, aDistrict } = geometry.attributes;
    const seen = new Map<string, Set<string>>();
    for (let i = 0; i < position.count; i++) {
      const di = aDistrict.getX(i);
      const x = position.getX(i), z = position.getZ(i);
      const pool = reef.erosionZones!.find(p => Math.hypot(x - p.cx, z - p.cz) < p.radius)!;
      const { cx, cz, radius } = pool;
      const key = di + '/' + pool.id;
      let arms = seen.get(key);
      if (!arms) seen.set(key, arms = new Set());
      arms.add(x + '/' + z);
      for (const attribute of [position, aLanding]) {
        const px = attribute.getX(i), pz = attribute.getZ(i);
        const r = Math.hypot(px - cx, pz - cz);
        expect(r > 1.4 && r < radius).toBe(true);
        expect(attribute.getY(i)).toBeCloseTo(sampleTerrainHeight(reef, px, pz) + 0.04, 4);
      }
      const delay = aDrop.getX(i), life = aDrop.getY(i), jet = aDrop.getZ(i) < 0;
      expect(delay + life + (jet ? 0.56 : 0)).toBeLessThan(1.6);
    }
    expect([...seen.keys()].sort()).toEqual([
      '0/geyser_nw', '0/geyser_sw', '1/geyser_centre', '2/geyser_ne', '2/geyser_se',
    ]);
    for (const arms of seen.values()) expect(arms.size).toBe(5);
    spray.dispose();
  });

  it('switches off sealed groups, holds the reduced-motion pose, and skips the idle draw', () => {
    const spray = new ReefSpray(reef);
    const { uAge, uStrength } = spray.material.uniforms;
    const sealed = [false, false, false];
    spray.update(-1, sealed, false);
    expect(spray.visible).toBe(false);
    spray.update(0.4, sealed, false);
    expect(spray.visible).toBe(true);
    expect(uAge.value.toArray()).toEqual([0.4, 0.4, 0.4]);
    sealed[0] = true;
    spray.update(0.5, sealed, false);
    expect(uAge.value.toArray()).toEqual([0, 0.5, 0.5]);
    spray.update(0.1, sealed, true);
    const pose = uAge.value.toArray(), faint = uStrength.value;
    spray.update(1.1, sealed, true);
    expect(uAge.value.toArray()).toEqual(pose);
    expect(uStrength.value).toBeGreaterThan(faint);
    spray.update(1.6, sealed, true);
    expect(spray.visible).toBe(false);
    spray.update(0.4, [true, true, true], false);
    expect(spray.visible).toBe(false);
    spray.dispose();
  });
});
