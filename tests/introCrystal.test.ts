import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ATOM_RADIUS, CRYSTAL_HEIGHT, IntroCrystal, RING_RADII } from '../src/engine/render/models/introCrystal';
import { OrbitalEarthBackdrop } from '../src/engine/render/OrbitalEarthBackdrop';
import { SceneManager } from '../src/engine/render/SceneManager';
import { arrivalCameraInBand, fovDeg } from '../src/engine/render/brushCamera';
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

  it('stays between the bar and a tall story card, and is as big as ever where there is room', () => {
    const earth = new OrbitalEarthBackdrop();
    const { group } = earth.introCrystal;
    for (const aspect of [0.46, 0.75, 900 / 530, 1.78]) {
      const camera = new THREE.PerspectiveCamera(fovDeg(aspect), aspect, 0.1, 500);
      for (const beat of [0, 2]) {
        earth.setCosmicIntroState(true, beat);
        for (const band of [0.25, 0.3, 0.34, 0.45, 0.6, 1]) {
          const { pos, look } = arrivalCameraInBand(beat, 0, aspect < 1, band, camera.fov, aspect);
          camera.position.set(pos.x, pos.y, pos.z);
          camera.lookAt(look.x, look.y, look.z);
          earth.fitIntro(camera, band);
          const viewHeight = 2 * camera.position.distanceTo(new THREE.Vector3(look.x, look.y, look.z)) * Math.tan((camera.fov * Math.PI) / 360);
          const share = (CRYSTAL_HEIGHT * group.scale.y) / viewHeight;
          const what = `aspect ${aspect}, beat ${beat}, band ${band}`;
          expect(share, what).toBeLessThanOrEqual(0.9 * band + 1e-6);
          // The width decides on a narrow phone (the test above); a band with room for it changes nothing.
          expect(share, what).toBeCloseTo(Math.min(0.9 * band, CRYSTAL_HEIGHT * IntroCrystal.fitScale(1, aspect)), 5);
        }
      }
    }
  });

  it('is given the space there really is, less than the camera backs off for under a long card in large print', () => {
    const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
    const parts: Record<string, unknown> = { '.hub-top-bar': rect(70, 10, 830, 78), '.cosmic-card': rect(130, 176, 770, 518) };
    vi.stubGlobal('document', { querySelector: (names: string) => {
      const found = Object.keys(parts).find((name) => names.includes(name));
      return found ? { getBoundingClientRect: () => parts[found] } : null;
    } });
    const scene = { hubInsetTimer: 0, currentMode: 'COSMIC_INTRO', canvas: { getBoundingClientRect: () => rect(0, 0, 900, 530) } } as unknown as { hubBandFrac: number; hubFreeFrac: number };
    (SceneManager.prototype as unknown as { measureHubBand(dt: number): void }).measureHubBand.call(scene, 1);
    vi.unstubAllGlobals();
    expect(scene.hubBandFrac).toBe(0.25);
    expect(scene.hubFreeFrac).toBeCloseTo((176 - 78) / 530, 6);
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
