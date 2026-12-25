import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cardMatrix, GAUGE_CARD, GOAL_CARD } from '../src/quest/cockpit/cabParts';
import { FrameTimerStrip } from '../src/quest/frameTimer';
import { CaptionStrip } from '../src/quest/panel/captions';
import { DashPanel, placeFacingEye } from '../src/quest/panel/DashPanel';
import { OverlayCard } from '../src/quest/panel/OverlayCard';
import { TUNING } from '../src/quest/tuning';

// Every card in the cab hangs square to the eye. A card below the eye used to lean the wrong way (its top
// toward the pilot, its face to the floor), so it was seen as a trapezoid with its text pressed flat.

const deg = THREE.MathUtils.radToDeg;

/** How far a card's face is turned away from the eye (degrees), and how far it is rolled about the sight line. */
function offEye(matrix: THREE.Matrix4): { face: number; roll: number; up: number } {
  const at = new THREE.Vector3().setFromMatrixPosition(matrix);
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(matrix);
  const right = new THREE.Vector3(1, 0, 0).transformDirection(matrix);
  const up = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
  return { face: deg(normal.angleTo(at.clone().negate())), roll: Math.abs(deg(Math.asin(right.y))), up: up.y };
}

function expectFacing(matrix: THREE.Matrix4, what: string): void {
  const { face, roll, up } = offEye(matrix);
  expect(face, `${what}: its face is turned off the sight line`).toBeLessThan(1);
  // Its lines of text run level and the right way up.
  expect(roll, `${what}: its text runs downhill`).toBeLessThan(0.01);
  expect(up, `${what}: upside down`).toBeGreaterThan(0);
}

const matrixOf = (o: THREE.Object3D): THREE.Matrix4 => {
  o.updateMatrix();
  return o.matrix;
};

describe('a card in the cab faces the eye', () => {
  beforeAll(() => {
    const g = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (s: string) => ({ width: s.length * 20 }) : () => undefined), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => g }) });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('wherever it is put: to every side, above, level with and below the eye', () => {
    for (const azimuth of [-150, -60, -31.5, 0, 10, 31.5, 90, 175]) {
      for (const below of [-50, -12, 0, 5, 9, 20, 29, 45, 70]) {
        const card = new THREE.Object3D();
        placeFacingEye(card, 0.8, azimuth, below);
        expectFacing(matrixOf(card), `${azimuth} degrees across, ${below} down`);
        // And it is where it was asked to be.
        const { x, y, z } = card.position;
        expect(card.position.length()).toBeCloseTo(0.8, 6);
        expect(deg(Math.asin(-y / 0.8))).toBeCloseTo(below, 6);
        expect(deg(Math.atan2(x, -z))).toBeCloseTo(azimuth, 6);
      }
    }
  });

  it('the goal card and the gauges, and the frames round them', () => {
    const dash = new DashPanel(1);
    expectFacing(matrixOf(dash.panel), 'the goal card');
    expectFacing(matrixOf(dash.gauges), 'the gauges');
    expectFacing(cardMatrix(GOAL_CARD), 'the goal card\'s frame');
    expectFacing(cardMatrix(GAUGE_CARD), 'the gauges\' frame');
    // A frame is made for the card in it.
    expect(new THREE.Vector3().setFromMatrixPosition(cardMatrix(GOAL_CARD)).distanceTo(dash.panel.position)).toBeLessThan(1e-9);
    expect(new THREE.Vector3().setFromMatrixPosition(cardMatrix(GAUGE_CARD)).distanceTo(dash.gauges.position)).toBeLessThan(1e-9);
    dash.dispose();
  });

  it('menus, far and near to the hand, and captions at any height they can be set to', () => {
    const cab = new THREE.Group();
    const menu = new OverlayCard();
    for (const reach of [false, true]) {
      for (const pref of ['normal', 'near'] as const) {
        menu.attachToCab(cab, reach, pref);
        expectFacing(matrixOf(menu.mesh), `a menu (${pref}${reach ? ', in reach' : ''})`);
      }
    }
    const caption = new CaptionStrip(1);
    const was = TUNING.captionBelowDeg.value;
    try {
      for (const below of [...TUNING.captionBelowDeg.range, TUNING.captionBelowDeg.default]) {
        TUNING.captionBelowDeg.value = below;
        caption.attachToCab(cab);
        expectFacing(matrixOf(caption.mesh), `a caption ${below} degrees down`);
      }
    } finally {
      TUNING.captionBelowDeg.value = was;
    }
    caption.dispose();
  });

  it('the frame timer', () => {
    expectFacing(matrixOf(new FrameTimerStrip(1).mesh), 'the frame timer');
  });
});
