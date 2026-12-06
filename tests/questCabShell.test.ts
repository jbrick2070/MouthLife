import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CabShell, PORTHOLE, portholeOffAxisDeg, RETICLE, reticleMarkerRadius } from '../src/quest/cockpit/CabShell';

// Quest slice Q3a (docs/quest-cockpit.md §1, §3): the cab's one head-locked comfort overlay, and the
// floss reticle's marker (a fixed angular size from the seat) and its Porthole rule (hidden when the
// destination is outside the window, so it never draws on the pod's wall).

const deg = THREE.MathUtils.degToRad;
/** A cab-local point `d` metres out, `offDeg` from the Porthole's axis (15° down), turned toward +x. */
function offAxis(d: number, offDeg: number): THREE.Vector3 {
  const axis = new THREE.Vector3(0, -Math.sin(deg(PORTHOLE.tiltDeg)), -Math.cos(deg(PORTHOLE.tiltDeg)));
  const side = new THREE.Vector3(1, 0, 0);
  return axis.multiplyScalar(Math.cos(deg(offDeg))).add(side.multiplyScalar(Math.sin(deg(offDeg)))).multiplyScalar(d);
}

describe('the reticle marker', () => {
  it('is 2° in radius from the eye at any distance, and never under its smallest size', () => {
    for (const d of [5, 8, 20]) expect(Math.atan(reticleMarkerRadius(d) / d)).toBeCloseTo(deg(RETICLE.markerDeg), 9);
    expect(reticleMarkerRadius(1)).toBe(RETICLE.minRadius);
  });

  it('measures the angle off the Porthole\'s axis', () => {
    expect(portholeOffAxisDeg(offAxis(3, 0))).toBeCloseTo(0, 9);
    expect(portholeOffAxisDeg(offAxis(3, 22.5))).toBeCloseTo(22.5, 9);
    expect(portholeOffAxisDeg({ x: 0, y: 0, z: 1 })).toBeCloseTo(180 - PORTHOLE.tiltDeg, 9);
  });

  it('in the Porthole, shows a destination inside the window and hides one outside it', () => {
    const shell = new CabShell();
    shell.setGlass('porthole');
    const eye = new THREE.Vector3(0, 0, 0);
    // The ground point at the window's centre, 6 m out: the marker above it is still inside.
    const inside = offAxis(6, 0);
    expect(shell.showReticle(inside, eye)).toBe(true);
    expect(shell.reticle.visible).toBe(true);
    expect(shell.reticleState.drawn).toBe(true);
    expect(shell.reticleState.porthole!).toBeLessThanOrEqual(PORTHOLE.apertureDeg / 2);
    // 30° off the axis: outside the 22.5° half-aperture, so nothing is drawn (it would be on the wall).
    const outside = offAxis(6, 30);
    expect(shell.showReticle(outside, eye)).toBe(false);
    expect(shell.reticle.visible).toBe(false);
    expect(shell.reticleState.drawn).toBe(false);
    expect(shell.reticleState.porthole!).toBeGreaterThan(PORTHOLE.apertureDeg / 2);
    // The rim counts the marker's own size: a ground point just inside the edge still hides.
    expect(shell.showReticle(offAxis(6, 21), eye)).toBe(false);
    // Under the open canopy the same destination shows.
    shell.setGlass('canopy');
    expect(shell.showReticle(outside, eye)).toBe(true);
    expect(shell.reticleState.porthole).toBeNull();
    // The marker sits above the ground point, faces the eye and keeps its 2° size.
    const m = new THREE.Vector3(shell.reticleState.marker.x, shell.reticleState.marker.y, shell.reticleState.marker.z);
    expect(m.y).toBeGreaterThan(outside.y);
    expect(shell.reticleState.radius / m.distanceTo(eye)).toBeGreaterThan(Math.tan(deg(RETICLE.markerDeg)) * 0.95);
    shell.dispose();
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
    // Nothing named cab-floor in the shell (it sat on the enamel and poked through on slopes).
    const names: string[] = [];
    shell.group.traverse((x) => names.push(x.name));
    expect(names).not.toContain('cab-floor');
    shell.dispose();
  });
});
