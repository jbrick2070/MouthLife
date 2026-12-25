import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { COSMIC_BEATS } from '../src/ui/CosmicIntroOverlay';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import {
  ENAMEL_ATOMS,
  buildEnamelCrystal,
  buildEnamelRodGeometry,
  orbitPoint,
} from '../src/quest/places/enamelCrystal';
import { buildCutDiamondGeometry } from '../src/quest/places/cutDiamond';
import { GEM_MATCAP_PX, GEM_SPEC, GEM_VEIL_PX, gemMatcap, gemMatcapPixels, gemVeilPixels, gemVeils } from '../src/quest/places/gemPaint';
import { WHITE_MAP } from '../src/quest/stage/streetProps';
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
    arc: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    createRadialGradient: () => ({ addColorStop: () => undefined }),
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

/** Whether atom `i` of an unturned crystal is on its ring: the ring's distance from the middle, in the ring's plane. */
function offRing(i: number, at: THREE.Vector3): number {
  const ring = ENAMEL_ATOMS[i].ring;
  const a = orbitPoint(ring, 0, new THREE.Vector3());
  const radius = a.length();
  const normal = a.cross(orbitPoint(ring, Math.PI / 2, new THREE.Vector3())).normalize();
  return Math.max(Math.abs(at.length() - radius), Math.abs(at.dot(normal)));
}

describe('the enamel crystal', () => {
  const run = (c: ReturnType<typeof buildEnamelCrystal>, sec: number, reduced = false, held = false): void => {
    for (let t = 0; t < sec - 1e-9; t += 0.05) c.update(t, 0.05, reduced, held);
  };
  const ATOM_RADIUS_M = 0.0085;
  const positions = (c: ReturnType<typeof buildEnamelCrystal>): THREE.Vector3[] =>
    ENAMEL_ATOMS.map((_, i) => c.atomPosition(i, new THREE.Vector3()));

  it('seats the locked fluoride on the rods while the opening still grows them, its own size clear of their face', () => {
    /** Where the fluoride is, in metres before the crystal's own growth is applied to what the atoms' mesh takes out. */
    const seated = (size: number): THREE.Vector3[] => {
      const c = buildEnamelCrystal(new CabPaint());
      c.setOpening(1, size);
      c.setBeat(2);
      run(c, 4);
      const out = positions(c).filter((_, i) => ENAMEL_ATOMS[i].element === 'fluoride');
      c.dispose();
      return out;
    };
    const whole = seated(1);
    expect(whole.length).toBeGreaterThan(2);
    // The face grows with the rods ("on"); the atom's middle stays half its radius off it.
    const off = ATOM_RADIUS_M * 0.5;
    for (const size of [0.6, 0.8]) {
      seated(size).forEach((p, i) => {
        const gap = p.clone().addScaledVector(whole[i], -size).divideScalar(1 - size);
        expect(gap.length(), `atom ${i} at ${size}`).toBeCloseTo(off, 6);
        expect(gap.dot(whole[i].clone().setY(0)), `atom ${i} at ${size}: outward`).toBeGreaterThan(0);
      });
    }
  });

  it('builds at most 2,000 triangles of rods whose unit normals lean from their own facet by less than 36 degrees, all outward', () => {
    const { geometry, ranges } = buildEnamelRodGeometry();
    const p = geometry.getAttribute('position');
    const n = geometry.getAttribute('normal');
    expect(geometry.getIndex()).toBeNull();
    expect(p.count / 3).toBeLessThanOrEqual(2000);
    expect(ranges.length).toBe(7);
    expect(ranges.reduce((sum, r) => sum + r.count, 0)).toBe(p.count);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (const r of ranges) {
      for (let v = r.start; v < r.start + r.count; v += 3) {
        a.fromBufferAttribute(p, v);
        b.fromBufferAttribute(p, v + 1);
        c.fromBufferAttribute(p, v + 2);
        const wound = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        expect(a.clone().add(b).add(c).divideScalar(3).sub(r.centre).dot(wound)).toBeGreaterThan(0);
        for (let k = 0; k < 3; k++) {
          normal.fromBufferAttribute(n, v + k);
          expect(normal.length()).toBeCloseTo(1, 5);
          expect(wound.dot(normal)).toBeGreaterThan(Math.cos((36 * Math.PI) / 180));
        }
      }
    }
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.max.y - box.min.y).toBeGreaterThan(0.19);
    expect(box.max.y - box.min.y).toBeLessThan(0.215);
    geometry.dispose();
  });

  it('cuts each rod closed, with no gap where the shards of two faces meet', () => {
    const { geometry, ranges } = buildEnamelRodGeometry();
    const p = geometry.getAttribute('position');
    const key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((c) => Math.round(c * 1e6)).join(',');
    for (const r of ranges) {
      const edges = new Map<string, number>();
      for (let v = r.start; v < r.start + r.count; v += 3) {
        for (let k = 0; k < 3; k++) {
          const edge = [key(v + k), key(v + ((k + 1) % 3))].sort().join('|');
          edges.set(edge, (edges.get(edge) ?? 0) + 1);
        }
      }
      expect([...edges.values()].every((c) => c === 2)).toBe(true);
    }
    geometry.dispose();
  });

  it('paints a sapphire: blue inside, a thin bright rim, warm toward the star, and nothing that can turn it white', () => {
    const px = gemMatcapPixels();
    const at = (x: number, y: number) => {
      const i = Math.round(((x + 1) / 2) * GEM_MATCAP_PX - 0.5);
      const j = Math.round(((y + 1) / 2) * GEM_MATCAP_PX - 0.5);
      const k = (j * GEM_MATCAP_PX + i) * 4;
      return { r: px[k], g: px[k + 1], b: px[k + 2] };
    };
    const lum = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    for (const [x, y] of [[0, 0], [0.2, 0.3], [-0.3, -0.2], [0, -0.6]]) {
      const c = at(x, y);
      expect(c.b).toBeGreaterThan(c.r * 2);
      expect(c.b).toBeGreaterThan(c.g);
      expect(lum(at(0, -0.97))).toBeGreaterThan(lum(c) + 40);
    }
    const star = at(0.5, 0.82);
    expect(star.r).toBeGreaterThan(star.b + 80);
    // The highlight is added over the colour, so it is what could bleach the stone.
    let spec = 0;
    for (let i = 3; i < px.length; i += 4) spec = Math.max(spec, px[i]);
    expect(spec / 255).toBeGreaterThan(0.2);
    expect(spec / 255).toBeLessThanOrEqual(GEM_SPEC + 0.005);
    expect(GEM_SPEC).toBeLessThanOrEqual(0.35);

    // Seen face on, a rod's tip is still blue at the brightest part of the story, highlight and all.
    const veils = gemVeilPixels();
    const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    let brightest = 0;
    for (let i = 0; i < veils.length; i += 4) brightest = Math.max(brightest, linear(veils[i] / 255));
    const rods = buildEnamelRodGeometry();
    rods.setTipLift(1);
    const colors = rods.geometry.getAttribute('color');
    let gain = 0;
    for (let v = 0; v < colors.count; v++) gain = Math.max(gain, colors.getX(v));
    expect(linear(at(0, 0).r / 255) * gain * brightest + GEM_SPEC).toBeLessThan(0.62);
    rods.geometry.dispose();
  });

  it('puts veils inside the stone that join up round a rod, and shows each rod another part of them', () => {
    const px = gemVeilPixels();
    const tone = (i: number, j: number) => px[(j * GEM_VEIL_PX + i) * 4 + 1];
    let seam = 0;
    let beside = 0;
    let low = 255;
    let high = 0;
    for (let j = 0; j < GEM_VEIL_PX; j++) {
      seam += Math.abs(tone(0, j) - tone(GEM_VEIL_PX - 1, j));
      beside += Math.abs(tone(101, j) - tone(100, j));
      for (let i = 0; i < GEM_VEIL_PX; i++) {
        low = Math.min(low, tone(i, j));
        high = Math.max(high, tone(i, j));
      }
    }
    expect(seam).toBeLessThan(beside * 2 + GEM_VEIL_PX);
    expect(high - low).toBeGreaterThan(80);
    const { geometry, ranges } = buildEnamelRodGeometry();
    const uv = geometry.getAttribute('uv');
    const shown = new Set(ranges.map((r) => (((uv.getX(r.start) % 1) + 1) % 1).toFixed(2)));
    expect(shown.size).toBeGreaterThan(4);
    let flat = 0;
    for (let v = 0; v < uv.count; v += 3) {
      const du = (uv.getX(v + 1) - uv.getX(v)) * (uv.getY(v + 2) - uv.getY(v)) - (uv.getX(v + 2) - uv.getX(v)) * (uv.getY(v + 1) - uv.getY(v));
      if (Math.abs(du) < 1e-7) flat++;
    }
    expect(flat / (uv.count / 3)).toBeLessThan(0.05);
    geometry.dispose();
  });

  it('cuts a closed diamond whose facets all face outward', () => {
    const g = buildCutDiamondGeometry(0.032);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const v = new THREE.Vector3();
    const centre = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const edges = new Map<string, number>();
    const key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((c) => Math.round(c * 1e6)).join(',');
    for (let i = 0; i < p.count; i += 3) {
      centre.set(0, 0, 0);
      for (let k = 0; k < 3; k++) {
        centre.add(v.fromBufferAttribute(p, i + k));
        const edge = [key(i + k), key(i + ((k + 1) % 3))].sort().join('|');
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      }
      normal.fromBufferAttribute(n, i);
      expect(normal.length()).toBeCloseTo(1, 5);
      expect(centre.dot(normal)).toBeGreaterThan(0);
    }
    expect([...edges.values()].every((c) => c === 2)).toBe(true);
    g.dispose();
  });

  it('brings 18 star atoms and 6 of fluoride from far off onto their rings in 4 s', () => {
    const paint = new CabPaint();
    const c = buildEnamelCrystal(paint);
    expect(ENAMEL_ATOMS.filter((a) => a.element !== 'fluoride').length).toBe(18);
    expect(ENAMEL_ATOMS.filter((a) => a.element === 'fluoride').length).toBe(6);
    c.setBeat(0);
    c.update(0, 0, false);
    for (const at of positions(c)) expect(at.length()).toBeGreaterThan(1.1);
    run(c, 4.05);
    positions(c).forEach((at, i) => expect(offRing(i, at)).toBeLessThan(1e-5));
    c.dispose();
    paint.dispose();
  });

  it('places each part at once under Reduce Motion, and never turns the rings', () => {
    const paint = new CabPaint();
    const c = buildEnamelCrystal(paint);
    const atoms = c.mesh.getObjectByName('quest-prologue-atoms')!;
    c.setBeat(0);
    c.update(0, 0.016, true);
    const first = positions(c);
    first.forEach((at, i) => expect(offRing(i, at)).toBeLessThan(1e-5));
    run(c, 2, true);
    positions(c).forEach((at, i) => expect(at.distanceTo(first[i])).toBeLessThan(1e-9));
    c.setBeat(1);
    c.update(0, 0, true);
    expect(atoms.visible).toBe(false);
    c.setBeat(2);
    c.update(0, 0, true);
    expect(atoms.visible).toBe(true);
    positions(c).forEach((at, i) => {
      if (ENAMEL_ATOMS[i].element === 'fluoride') expect(at.length()).toBeLessThan(0.1);
      else expect(offRing(i, at)).toBeLessThan(1e-5);
    });
    c.setBeat(3);
    c.update(0, 0, true);
    positions(c).forEach((at, i) => expect(offRing(i, at)).toBeLessThan(1e-5));
    c.dispose();
    paint.dispose();
  });

  it('locks fluoride on one at a time, eases without a jump when the part changes, and stops while held', () => {
    const paint = new CabPaint();
    const c = buildEnamelCrystal(paint);
    c.setBeat(0);
    run(c, 1.5);
    const mid = positions(c);
    c.setBeat(3);
    c.update(0, 0.016, false);
    positions(c).forEach((at, i) => expect(at.distanceTo(mid[i])).toBeLessThan(0.02));
    run(c, 1);
    const locked = () => positions(c).filter((at, i) => ENAMEL_ATOMS[i].element === 'fluoride' && at.length() < 0.1).length;
    c.setBeat(2);
    run(c, 1.6);
    expect(locked()).toBeGreaterThan(0);
    expect(locked()).toBeLessThan(6);
    run(c, 3);
    expect(locked()).toBe(6);
    c.setBeat(3);
    run(c, 1.5);
    run(c, 1, false, true);
    const still = positions(c);
    run(c, 1, false, true);
    positions(c).forEach((at, i) => expect(at.distanceTo(still[i])).toBeLessThan(1e-9));
    c.dispose();
    paint.dispose();
  });

  it('never pops the tracks when Next is pressed early, and turns its light toward the head', () => {
    const paint = new CabPaint();
    const c = buildEnamelCrystal(paint);
    const halos = c.mesh.getObjectByName('quest-prologue-halos') as THREE.Mesh;
    // The first track's first cross-section, after the atoms' own quads.
    const width = () => {
      const p = halos.geometry.getAttribute('position');
      const v = ENAMEL_ATOMS.length * 4;
      return new THREE.Vector3().fromBufferAttribute(p, v).distanceTo(new THREE.Vector3().fromBufferAttribute(p, v + 1));
    };
    c.setBeat(0);
    run(c, 1);
    const before = width();
    c.setBeat(3);
    c.update(0, 0.016, false);
    expect(Math.abs(width() - before)).toBeLessThan(0.001);
    run(c, 2);
    expect(width()).toBeGreaterThan(0.008);

    const glow = c.mesh.getObjectByName('quest-prologue-glow')!;
    c.mesh.rotation.set(0.18, 2, 0);
    const toViewer = new THREE.Vector3(0.5, 0.1, 0.3);
    c.update(0, 0, false, false, toViewer);
    c.mesh.updateMatrixWorld(true);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(glow.getWorldQuaternion(new THREE.Quaternion()));
    expect(forward.dot(toViewer.clone().normalize())).toBeGreaterThan(0.999);
    expect(glow.getWorldPosition(new THREE.Vector3()).dot(toViewer)).toBeLessThan(0);
    c.dispose();
    paint.dispose();
  });

  it('turns on from where it was after being held, without a snap', () => {
    const origDoc = (globalThis as unknown as { document?: unknown }).document;
    const origWin = (globalThis as unknown as { window?: unknown }).window;
    const origFetch = globalThis.fetch;
    (globalThis as unknown as { document: unknown }).document = { createElement: makeStubCanvas };
    (globalThis as unknown as { window: unknown }).window = { innerWidth: 1280, innerHeight: 720 };
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch;
    const paint = new CabPaint();
    try {
      const place = new PlaceSession({
        gameplayScene: new THREE.Scene(),
        rig: new THREE.Group(),
        room: new THREE.Group(),
        cabFrame: new THREE.Group(),
        comfortOverlay: new THREE.Mesh(),
        xrCamera: new THREE.PerspectiveCamera(),
      });
      const pw = new PrologueWorld({
        place,
        paint,
        getReach: () => 'normal',
        isReducedMotion: () => false,
        isPassthrough: () => false,
        onComplete: () => undefined,
        pulseUiTap: () => undefined,
      });
      expect(pw.begin()).toBe(true);
      const idle = { dt: 0.016, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: false, confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null };
      for (let f = 0; f < 30; f++) pw.step(idle);
      const mesh = pw.activeScene!.getObjectByName('quest-prologue-crystal')!;
      const hand = { pos: pw.crystalWorldCentre()!, held: true };
      for (let f = 0; f < 200; f++) pw.step({ ...idle, rightHand: hand });
      expect(pw.crystalHeldBy).toBe('right');
      const last = mesh.quaternion.clone();
      for (let f = 0; f < 60; f++) {
        pw.step({ ...idle, rightHand: { ...hand, held: false } });
        expect(mesh.quaternion.angleTo(last)).toBeLessThan(0.05);
        last.copy(mesh.quaternion);
      }

      // A hand held at any angle takes the crystal as it stands, turns it as it turns, and passes it on.
      const poseOf = (q: THREE.Quaternion, held: boolean) => ({
        pos: pw.crystalWorldCentre()!,
        held,
        axes: {
          right: new THREE.Vector3(1, 0, 0).applyQuaternion(q),
          up: new THREE.Vector3(0, 1, 0).applyQuaternion(q),
          forward: new THREE.Vector3(0, 0, -1).applyQuaternion(q),
        },
      });
      const wrist = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9, -1.2, 0.6));
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.3, 0.8, 0.5).normalize(), 0.03);
      const rings = mesh.getObjectByName('quest-prologue-halos') as THREE.Mesh;
      const ringPoint = () => new THREE.Vector3().fromBufferAttribute(rings.geometry.getAttribute('position'), ENAMEL_ATOMS.length * 4).applyQuaternion(mesh.quaternion);
      const lastRing = ringPoint();
      const small = (): void => {
        expect(mesh.quaternion.angleTo(last)).toBeLessThan(0.35);
        expect(ringPoint().distanceTo(lastRing)).toBeLessThan(0.06);
        last.copy(mesh.quaternion);
        lastRing.copy(ringPoint());
      };
      pw.step({ ...idle, rightHand: poseOf(wrist, true) });
      expect(mesh.quaternion.angleTo(last)).toBeLessThan(1e-6);
      const taken = mesh.quaternion.clone();
      for (let f = 0; f < 40; f++) {
        wrist.premultiply(turn);
        pw.step({ ...idle, rightHand: poseOf(wrist, true) });
        small();
      }
      expect(mesh.quaternion.angleTo(taken)).toBeCloseTo(1.2, 3);
      const other = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4, 2, 0.1));
      pw.step({ ...idle, rightHand: poseOf(wrist, true), leftHand: poseOf(other, true) });
      expect(pw.crystalHeldBy).toBe('left');
      expect(mesh.quaternion.angleTo(last)).toBeLessThan(1e-6);
      for (let f = 0; f < 90; f++) {
        pw.step({ ...idle, leftHand: poseOf(other, false) });
        small();
      }
      pw.exit();
    } finally {
      paint.dispose();
      (globalThis as unknown as { document?: unknown }).document = origDoc;
      (globalThis as unknown as { window?: unknown }).window = origWin;
      globalThis.fetch = origFetch;
    }
  });

  it('frees everything it made, ten times over, and leaves the shared white map and the kept gem pictures alone', () => {
    const paint = new CabPaint();
    let white = 0;
    const onWhite = () => white++;
    const kept: ReadonlySet<THREE.Texture> = new Set([WHITE_MAP, gemVeils(), gemMatcap()]);
    for (const t of kept) t.addEventListener('dispose', onWhite);
    for (let i = 0; i < 10; i++) {
      const c = buildEnamelCrystal(paint);
      const owned = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
      c.mesh.traverse((o) => {
        const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
        owned.add(m.geometry).add(m.material);
        if (m.material.map && !kept.has(m.material.map)) owned.add(m.material.map);
      });
      let freed = 0;
      for (const o of owned) (o as THREE.Material).addEventListener('dispose', () => freed++);
      expect(owned.size).toBe(10);
      c.dispose();
      expect(freed).toBe(owned.size);
    }
    expect(white).toBe(0);
    for (const t of kept) t.removeEventListener('dispose', onWhite);
    paint.dispose();
  });

  it('keeps atoms and their tracks off the story card and the crystal off the samples, at every reach', () => {
    const origDoc = (globalThis as unknown as { document?: unknown }).document;
    const origWin = (globalThis as unknown as { window?: unknown }).window;
    const origFetch = globalThis.fetch;
    (globalThis as unknown as { document: unknown }).document = { createElement: makeStubCanvas };
    (globalThis as unknown as { window: unknown }).window = { innerWidth: 1280, innerHeight: 720 };
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch;
    const paint = new CabPaint();
    try {
      for (const reach of ['near', 'normal'] as const) {
        const place = new PlaceSession({
          gameplayScene: new THREE.Scene(),
          rig: new THREE.Group(),
          room: new THREE.Group(),
          cabFrame: new THREE.Group(),
          comfortOverlay: new THREE.Mesh(),
          xrCamera: new THREE.PerspectiveCamera(),
        });
        const pw = new PrologueWorld({
          place,
          paint,
          getReach: () => reach,
          isReducedMotion: () => false,
          isPassthrough: () => false,
          onComplete: () => undefined,
          pulseUiTap: () => undefined,
        });
        expect(pw.begin()).toBe(true);
        const idle = { dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: false, confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null };
        pw.step(idle);
        const scene = pw.activeScene!;
        const card = scene.getObjectByName('quest-prologue-card')!;
        const atoms = scene.getObjectByName('quest-prologue-atoms') as THREE.Mesh;
        const halos = scene.getObjectByName('quest-prologue-halos') as THREE.Mesh;
        scene.updateMatrixWorld(true);
        const top = new THREE.Vector3(0, 0.19, 0).applyMatrix4(card.matrixWorld);
        // Seen from the head: the card's top edge as a slope from the eye.
        const edge = (top.y - 1.45) / -top.z;
        const v = new THREE.Vector3();
        let lowest = Infinity;
        const check = (mesh: THREE.Mesh, from: number): void => {
          if (!mesh.visible) return;
          const p = mesh.geometry.getAttribute('position');
          for (let i = from; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
            if (-v.z < -top.z) lowest = Math.min(lowest, (v.y - 1.45) / -v.z - edge);
          }
        };
        // A full turn of the crystal and more, the way in included.
        for (let f = 0; f < 300; f++) {
          pw.step(idle);
          scene.updateMatrixWorld(true);
          check(atoms, 0);
          check(halos, ENAMEL_ATOMS.length * 4);
        }
        expect(lowest).toBeGreaterThan(0);

        pw.step({ ...idle, confirmPressed: true });
        for (let f = 0; f < 60; f++) pw.step(idle);
        scene.updateMatrixWorld(true);
        const rods = scene.getObjectByName('quest-prologue-crystal') as THREE.Mesh;
        rods.geometry.computeBoundingBox();
        const crystal = rods.geometry.boundingBox!.clone().applyMatrix4(rods.matrixWorld);
        const enamel = new THREE.Box3().setFromObject(scene.getObjectByName('quest-prologue-sample-2')!);
        expect(crystal.min.y).toBeGreaterThan(enamel.max.y);
        pw.exit();
      }
    } finally {
      paint.dispose();
      (globalThis as unknown as { document?: unknown }).document = origDoc;
      (globalThis as unknown as { window?: unknown }).window = origWin;
      globalThis.fetch = origFetch;
    }
  });
});
