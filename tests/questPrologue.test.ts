import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { COSMIC_BEATS } from '../src/ui/CosmicIntroOverlay';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import {
  PROLOGUE_SAMPLES,
  PrologueCrystalGrab,
  nextBeat,
  prologueBeats,
  samplePositions,
} from '../src/quest/places/prologueModel';
import { PrologueWorld } from '../src/quest/places/PrologueWorld';
import { startOverrideFromSearch } from '../src/quest/places/startPlace';
import { TUNING } from '../src/quest/tuning';

function makeStubCanvas() {
  const ctx = {
    clearRect: () => undefined,
    fillRect: () => undefined,
    strokeRect: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arcTo: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    fillText: () => undefined,
    measureText: (s: string) => ({ width: s.length * 14 }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
  };
  return { width: 896, height: 548, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

describe('H3: prologueModel pure helpers', () => {
  it('swaps the shared final beat sink line and fails loudly if the marker changes', () => {
    const beats = prologueBeats();
    expect(beats.length).toBe(4);
    expect(beats[0].title).toBe(COSMIC_BEATS[0].title);
    expect(beats[3].body).toContain('Then take the same care at the sink.');
    expect(beats[3].body).not.toContain('Then time your real 2-minute brush');
  });

  it('spaces 5 Mohs samples in hardness order with enamel third and clamps beat navigation', () => {
    expect(PROLOGUE_SAMPLES.map((s) => s.shortName)).toEqual(['Gold', 'Iron', 'Enamel', 'Quartz', 'Diamond']);
    expect(PROLOGUE_SAMPLES[2].isEnamel).toBe(true);
    const pts = samplePositions(5, 0.5);
    expect(pts[0].x).toBeCloseTo(-0.25, 6);
    expect(pts[2].x).toBeCloseTo(0, 6);
    expect(pts[4].x).toBeCloseTo(0.25, 6);
    expect(nextBeat(0, -1, 4)).toBe(0);
    expect(nextBeat(1, 1, 4)).toBe(2);
    expect(nextBeat(3, 1, 4)).toBe(3);
    expect(startOverrideFromSearch('?start=home')).toBe('home');
    expect(startOverrideFromSearch('?start=city')).toBe('city');
    expect(startOverrideFromSearch('?start=prologue')).toBeNull();
  });

  it('grabs, turns, and passes the enamel crystal cleanly between hands', () => {
    const g = new PrologueCrystalGrab();
    g.reset();
    const cry = { x: 0, y: 1.4, z: -0.55 };
    // Held on entry must not grab until released.
    expect(g.step(cry, { pos: cry, held: true }, null, 0.08)).toBeNull();
    // Release, then grab with right hand.
    expect(g.step(cry, { pos: cry, held: false }, { pos: cry, held: false }, 0.08)).toBeNull();
    expect(g.step(cry, null, { pos: cry, held: true }, 0.08)).toBe('right');
    // Pass to left hand when left squeezes within grab radius.
    expect(g.step(cry, { pos: cry, held: true }, { pos: cry, held: true }, 0.08)).toBe('left');
    // Release left while right stays held drops cleanly.
    expect(g.step(cry, { pos: cry, held: false }, { pos: { x: 1, y: 1, z: 1 }, held: true }, 0.08)).toBeNull();
  });
});

describe('H3: PrologueWorld lifecycle, release guard, and Reduce Motion', () => {
  it('completes 10 begin/exit cycles with zero CabPaint leaks and ignores held buttons on entry', () => {
    const origDoc = (globalThis as unknown as { document?: unknown }).document;
    const origWin = (globalThis as unknown as { window?: unknown }).window;
    const origFetch = globalThis.fetch;
    (globalThis as unknown as { document: unknown }).document = { createElement: makeStubCanvas };
    (globalThis as unknown as { window: unknown }).window = { innerWidth: 1280, innerHeight: 720 };
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch;

    try {
      const paint = new CabPaint();
      const baseMade = (paint as unknown as { made: unknown[] }).made.length;
      const place = new PlaceSession({
        gameplayScene: new THREE.Scene(),
        rig: new THREE.Group(),
        room: new THREE.Group(),
        cabFrame: new THREE.Group(),
        comfortOverlay: new THREE.Mesh(),
        xrCamera: new THREE.PerspectiveCamera(),
      });
      let completed = 0;
      const pw = new PrologueWorld({
        place,
        paint,
        getReach: () => 'normal',
        isReducedMotion: () => true,
        isPassthrough: () => false,
        onComplete: () => {
          completed++;
        },
        pulseUiTap: () => undefined,
      });

      for (let i = 0; i < 10; i++) {
        expect(pw.begin()).toBe(true);
        expect(place.holder).toBe('prologue');
        expect(pw.beatIndex).toBe(0);
        pw.exit();
        expect(place.holder).toBeNull();
      }
      expect((paint as unknown as { made: unknown[] }).made.length).toBe(baseMade);

      // Held buttons on entry must not advance or skip; crystal holds still under Reduce Motion.
      expect(pw.begin()).toBe(true);
      pw.step({ dt: 0.5, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: true, confirmPressed: true, skipPressed: true, handTips: [], leftHand: null, rightHand: null });
      const c0 = pw.crystalWorldCentre();
      expect(pw.beatIndex).toBe(0);
      expect(completed).toBe(0);
      pw.step({ dt: 0.5, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: false, confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null });
      const c1 = pw.crystalWorldCentre();
      expect(c1?.y).toBeCloseTo(c0?.y ?? 0, 5);
      // Release then Skip completes cleanly.
      pw.step({ dt: 0.016, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: false, confirmPressed: false, skipPressed: true, handTips: [], leftHand: null, rightHand: null });
      expect(completed).toBe(1);
      expect(TUNING.prologueGrabRadiusM.value).toBeCloseTo(0.08, 6);
      pw.exit();
      paint.dispose();
    } finally {
      (globalThis as unknown as { document?: unknown }).document = origDoc;
      (globalThis as unknown as { window?: unknown }).window = origWin;
      globalThis.fetch = origFetch;
    }
  });
});
