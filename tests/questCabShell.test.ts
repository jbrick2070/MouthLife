import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CabShell, RETICLE, reticleMarkerRadius } from '../src/quest/cockpit/CabShell';

// Quest slice Q3a (docs/quest-cockpit.md §1, §3): the cab's one head-locked comfort overlay, and the
// floss reticle's marker (a fixed angular size from the seat).

const deg = THREE.MathUtils.degToRad;

describe('the reticle marker', () => {
  it('is 2° in radius from the eye at any distance, and never under its smallest size', () => {
    for (const d of [5, 8, 20]) expect(Math.atan(reticleMarkerRadius(d) / d)).toBeCloseTo(deg(RETICLE.markerDeg), 9);
    expect(reticleMarkerRadius(1)).toBe(RETICLE.minRadius);
  });
});

describe('the comfort overlay', () => {
  it('is one quad drawn in clip space (head-locked for whichever camera draws it), on top, never culled', () => {
    const shell = new CabShell();
    const o = shell.overlay;
    const mat = o.material as THREE.ShaderMaterial;
    expect(mat.vertexShader).toContain('gl_Position = vec4(position.xy, 0.0, 1.0)');
    expect(mat.vertexShader).toContain('inverse(projectionMatrix)');
    expect([mat.depthTest, mat.depthWrite, o.frustumCulled, o.renderOrder]).toEqual([false, false, false, 1000]);
    expect(o.visible).toBe(false);
    shell.setOverlay(0.6, 0);
    expect(o.visible).toBe(true);
    shell.setOverlay(0, 0);
    expect(o.visible).toBe(false);
    shell.setOverlay(0, 0.5);
    expect(o.visible).toBe(true);
    // The Porthole has no vignette (its window is the comfort); the fade still covers it.
    shell.setGlass('porthole');
    shell.setOverlay(0.8, 0);
    expect(o.visible).toBe(false);
    shell.dispose();
  });
});
