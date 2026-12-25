import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
import { createSlimeDomes, FLOOR_UNDER_DOME, showSlimeDomes, SLIME_DOME } from '../src/engine/render/slimeDomes';
import { orbitalBiofilmDomeCartridge as aurora } from '../src/worlds/orbitalBiofilmDomeCartridge';

describe("Station Aurora's slime domes on the flat stage", () => {
  const enamel = new EnamelBiophysicsMaterial().material.uniforms;
  const domes = createSlimeDomes(aurora, enamel)!;

  it('stands a half sphere over every armoured dome, its rim on the tooth', () => {
    const pos = domes.geometry.getAttribute('position');
    const local = domes.geometry.getAttribute('aLocal');
    const own = domes.geometry.getAttribute('aDome');
    const seen = new Set<string>();
    for (let i = 0; i < pos.count; i++) {
      const [cx, cz, radius] = [own.getX(i), own.getY(i), own.getZ(i)];
      seen.add(`${cx},${cz},${radius.toFixed(1)}`);
      expect(Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz)).toBeLessThanOrEqual(radius + 1e-3);
      if (local.getY(i) < 1e-6) {
        expect(pos.getY(i)).toBeCloseTo(sampleTerrainHeight(aurora, pos.getX(i), pos.getZ(i)) - SLIME_DOME.sink, 4);
      }
      if (local.getY(i) > 1 - 1e-6) {
        expect(pos.getY(i)).toBeCloseTo(sampleTerrainHeight(aurora, cx, cz) - SLIME_DOME.sink + radius * SLIME_DOME.height, 4);
      }
    }
    expect([...seen].sort()).toEqual(aurora.epsDomes!.map((d) => `${d.cx},${d.cz},${d.radius.toFixed(1)}`).sort());
  });

  it('is one see-through layer that opens with the game’s own armour grid', () => {
    expect(domes.material.side).toBe(THREE.FrontSide);
    expect(domes.material.transparent).toBe(true);
    expect(domes.material.depthWrite).toBe(false);
    // The same uniform objects, so a new grid or a cracked cell reaches the shell.
    expect(domes.material.uniforms.uSurfaceTex).toBe(enamel.uSurfaceTex);
    expect(domes.material.uniforms.uMotionTime).toBe(enamel.uMotionTime);
    // A cell with its armour gone is a hole: the grid's own armour channel decides.
    expect(domes.material.fragmentShader).toMatch(/float armour = texture2D\(uSurfaceTex, .*\)\.b;\n\s*if \(armour < 0\.5\) discard;/);
  });

  it('gives way to the floor pattern on the low level, and calms that pattern when it stands', () => {
    showSlimeDomes(domes, enamel, 'low');
    expect([domes.visible, enamel.uEpsFloor.value]).toEqual([false, 1]);
    showSlimeDomes(domes, enamel, 'medium');
    expect([domes.visible, enamel.uEpsFloor.value]).toEqual([true, FLOOR_UNDER_DOME]);
    showSlimeDomes(null, enamel, 'ultra');
    expect(enamel.uEpsFloor.value).toBe(1);
  });

  it('draws none in a city without domes', () => {
    expect(createSlimeDomes({ ...aurora, epsDomes: undefined }, enamel)).toBeNull();
  });
});
