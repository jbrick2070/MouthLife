import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ATOM_RADIUS, CRYSTAL_HEIGHT, IntroCrystal, RING_RADII } from '../src/engine/render/models/introCrystal';
import { ENAMEL_ATOMS } from '../src/engine/render/models/enamelCrystal';

/** How far each atom stands from the crystal's middle. */
function atomDistances(crystal: IntroCrystal, element?: string): number[] {
  const m = new THREE.Matrix4();
  return ENAMEL_ATOMS.flatMap((atom, i) => {
    if (element && atom.element !== element) return [];
    crystal.atoms.getMatrixAt(i, m);
    return [new THREE.Vector3().setFromMatrixPosition(m).length()];
  });
}

describe("the opening's crystal", () => {
  it('takes 28 to 34 % of the height, and no atom is cut on an upright phone or a wide screen', () => {
    for (const aspect of [0.462, 0.75, 1.78]) {
      const viewHeight = 13;
      const k = IntroCrystal.fitScale(viewHeight, aspect);
      expect((CRYSTAL_HEIGHT * k) / viewHeight).toBeGreaterThanOrEqual(0.28);
      expect((CRYSTAL_HEIGHT * k) / viewHeight).toBeLessThanOrEqual(0.34);
      expect((RING_RADII[2] + ATOM_RADIUS) * k).toBeLessThan((viewHeight * aspect) / 2);
    }
  });

  it('places every atom on its ring at once under Reduce Motion, and holds it', () => {
    const crystal = new IntroCrystal();
    crystal.update(0.016, 5, true);
    const first = atomDistances(crystal);
    for (const d of first) {
      expect(d).toBeGreaterThan(2);
      expect(d).toBeLessThanOrEqual(RING_RADII[2] + 0.01);
    }
    crystal.update(0.016, 50, true);
    expect(atomDistances(crystal)).toEqual(first);
  });

  it('locks the fluoride onto the crystal in its part, and puts the atoms away for the line-up', () => {
    const crystal = new IntroCrystal();
    crystal.setBeat(2);
    crystal.update(0.016, 0, true);
    for (const d of atomDistances(crystal, 'fluoride')) expect(d).toBeLessThan(2);
    for (const d of atomDistances(crystal, 'calcium')) expect(d).toBeGreaterThan(2);
    crystal.setBeat(1);
    expect(crystal.atoms.visible).toBe(false);
  });
});
