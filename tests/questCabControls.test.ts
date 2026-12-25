import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CabShell } from '../src/quest/cockpit/CabShell';
import { CabControls, CONTROLS, controlPieces, leverAngle, stickTilt } from '../src/quest/cockpit/cabControls';
import { QuestInput, XR_BUTTON, type InputSample, type PadLike } from '../src/quest/input/QuestInput';

// Graphics sprint G1.5: the drive stick and the scrub lever mirror the inputs (the stick the left
// thumbstick, the lever the scrub action, eased over about 80 ms, back to rest when let go), with static
// gloves, well out to the sides of the bristles and the cards.

const deg = THREE.MathUtils.radToDeg;

describe('the controls\' mapping (G1.5)', () => {
  it('the stick stands upright at rest and tips 18° at full travel, ahead when pushed forward', () => {
    expect(stickTilt(0, 0, { rx: 0, rz: 0 })).toEqual({ rx: 0, rz: -0 });
    const fwd = stickTilt(0, -1, { rx: 0, rz: 0 });
    expect(deg(fwd.rx)).toBeCloseTo(-18, 9);
    // Tipped ahead: the knob (up the stick) moves toward −z.
    expect(new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(fwd.rx, 0, fwd.rz)).z).toBeLessThan(0);
    const right = stickTilt(1, 0, { rx: 0, rz: 0 });
    expect(new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(right.rx, 0, right.rz)).x).toBeGreaterThan(0);
    expect(deg(stickTilt(5, -5, { rx: 0, rz: 0 }).rx)).toBeCloseTo(-18, 9);
  });

  it('the lever leans ahead at rest and comes back toward the seat at its stop', () => {
    expect(deg(leverAngle(0))).toBeCloseTo(CONTROLS.leverRestDeg, 9);
    expect(deg(leverAngle(1))).toBeCloseTo(CONTROLS.leverPulledDeg, 9);
    expect(deg(leverAngle(2))).toBeCloseTo(CONTROLS.leverPulledDeg, 9);
    expect(new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(leverAngle(1), 0, 0)).z).toBeGreaterThan(0);
  });

  it('follows the inputs within about 80 ms, and returns to rest when scrub is let go', () => {
    const c = new CabControls(new THREE.MeshBasicMaterial());
    const step = (ms: number, stick: { x: number; y: number }, scrub: boolean) => {
      for (let t = 0; t < ms; t += 1000 / 72) c.update(1 / 72, stick, scrub);
    };
    step(85, { x: 0, y: -1 }, true);
    let s = c.state();
    expect(s.stickDeg.x).toBeLessThan(-0.94 * 18);
    expect(s.lever.level).toBeGreaterThan(0.94);
    expect(s.lever.deg).toBeGreaterThan(CONTROLS.leverPulledDeg - 0.06 * (CONTROLS.leverPulledDeg - CONTROLS.leverRestDeg));
    // Eased, not snapped: one frame in, part of the way.
    const d = new CabControls(new THREE.MeshBasicMaterial());
    d.update(1 / 72, { x: 1, y: 0 }, true);
    expect(d.state().lever.level).toBeGreaterThan(0.2);
    expect(d.state().lever.level).toBeLessThan(0.8);
    // Let go (or the controller lost: the input then reads no scrub and a resting stick).
    step(120, { x: 0, y: 0 }, false);
    s = c.state();
    expect(Math.abs(s.stickDeg.x)).toBeLessThan(0.5);
    expect(s.lever.level).toBeLessThan(0.01);
    c.dispose();
    d.dispose();
  });
});

describe('the controls\' meshes (G1.5 + D4)', () => {
  it('four meshes (stick, lever, and two separate hidden-by-default gloves) on one plain rubber paint, the boots in the merged shell', () => {
    const shell = new CabShell();
    const c = shell.controls;
    expect(c.group.parent).toBe(shell.group);
    expect(c.group.children).toEqual([c.stick, c.lever, c.gloveDrive, c.gloveTool]);
    expect(c.gloveDrive.name).toBe('cab-glove-drive');
    expect(c.gloveTool.name).toBe('cab-glove-tool');
    expect(c.gloveDrive.visible).toBe(false);
    expect(c.gloveTool.visible).toBe(false);
    // One plain rubber paint between them; the body's own has the livery on it. (Compared as a yes or no:
    // on a failure vitest would print both materials, pictures and all.)
    const rubber = c.stick.material as THREE.MeshMatcapMaterial;
    expect([rubber.type, rubber.vertexColors, rubber.map, shell.paint.owns(rubber)]).toEqual(['MeshMatcapMaterial', true, null, true]);
    expect(rubber.matcap === shell.paint.matcaps.rubber).toBe(true);
    for (const m of [c.stick, c.lever, c.gloveDrive, c.gloveTool]) {
      expect(m.material === rubber).toBe(true);
      expect(m.renderOrder).toBe(-10);
      expect(m.frustumCulled).toBe(false);
      expect(m.geometry.getAttribute('color')).toBeTruthy();
      expect(m.geometry.index!.count / 3).toBeLessThan(1200);
    }
    const names = new Set(shell.body.ranges.rubber.names);
    expect(names.has('cab-stick-boot') && names.has('cab-lever-boot')).toBe(true);
    shell.dispose();
  });

  it('stand well out to the sides from the seat at every tilt (more than 36° off the nose, past the gauges card)', () => {
    const c = new CabControls(new THREE.MeshBasicMaterial());
    const p = new THREE.Vector3();
    for (const [x, y, scrub] of [[0, 0, false], [1, 1, true], [-1, -1, true], [1, -1, false], [-1, 1, true]] as const) {
      for (let k = 0; k < 30; k++) c.update(1 / 72, { x, y }, scrub);
      c.group.updateMatrixWorld(true);
      for (const m of [c.stick, c.lever]) {
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          expect(Math.abs(deg(Math.atan2(p.x, -p.z)))).toBeGreaterThan(36);
        }
      }
    }
    for (const piece of controlPieces().rubber) {
      const pos = piece.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) expect(Math.abs(deg(Math.atan2(pos.getX(i), -pos.getZ(i))))).toBeGreaterThan(36);
    }
    c.dispose();
  });

  it('disposes its four geometries once and leaves the shared paint to its owner', () => {
    const mat = new THREE.MeshBasicMaterial();
    const c = new CabControls(mat);
    const counts = new Map<object, number>();
    for (const r of [c.stick.geometry, c.lever.geometry, c.gloveDrive.geometry, c.gloveTool.geometry, mat] as THREE.EventDispatcher<{ dispose: object }>[]) {
      counts.set(r, 0);
      r.addEventListener('dispose', () => counts.set(r, counts.get(r)! + 1));
    }
    c.dispose();
    c.dispose();
    expect([...counts.values()]).toEqual([1, 1, 1, 1, 0]);
  });
});

describe('what the controls read (G1.5)', () => {
  const pad = (axes: number[], down: number[] = []): PadLike => ({ axes, buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) });
  const sample = (over: Partial<InputSample>): InputSample => ({ left: pad([0, 0, 0, 0]), right: pad([0, 0, 0, 0]), keys: null, head: { x: 0, y: 1, z: 0 }, boardCentre: { x: 0, y: 0, z: 0 }, aim: null, ...over });

  it('the stick as read this frame, and scrub let go when the right controller is lost', () => {
    const input = new QuestInput();
    input.setView('cab');
    input.sampleFrame(sample({ left: pad([0, 0, 0, -1]), right: pad([0, 0, 0, 0], [XR_BUTTON.trigger]) }));
    expect(input.stickHeld.y).toBeCloseTo(-1, 6);
    expect(input.scrubHeld).toBe(true);
    input.sampleFrame(sample({ left: null, right: null }));
    expect(input.stickHeld).toEqual({ x: 0, y: 0 });
    expect(input.scrubHeld).toBe(false);
  });

  it('a pause lets go of the stick and scrub, so the stick and lever go back to rest while paused', () => {
    const input = new QuestInput();
    input.setView('cab');
    const held = sample({ left: pad([0, 0, 0, -1]), right: pad([0, 0, 0, 0], [XR_BUTTON.trigger]) });
    input.sampleFrame(held);
    const c = new CabControls(new THREE.MeshBasicMaterial(), -10);
    for (let i = 0; i < 20; i++) c.update(1 / 60, input.stickHeld, input.scrubHeld);
    expect(c.state().lever.level).toBeGreaterThan(0.99);
    expect(c.state().stickDeg.x).toBeLessThan(-17);
    input.pause();
    // While paused nothing is read (the controls still held), and what the frame passes on is at rest.
    for (let i = 0; i < 20; i++) {
      input.sampleFrame(held);
      c.update(1 / 60, input.stickHeld, input.scrubHeld);
    }
    expect(input.stickHeld).toEqual({ x: 0, y: 0 });
    expect(input.scrubHeld).toBe(false);
    expect(c.state().lever.level).toBeLessThan(0.01);
    expect(Math.abs(c.state().stickDeg.x)).toBeLessThan(0.2);
    c.dispose();
  });
});
