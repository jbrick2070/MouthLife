// The pilot gloves' fingers (graphics pass 2): closed round a control, one finger out near a dash button, at
// rest otherwise, bent on the CPU only while the pose changes, the same on both hands and at Home.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { pinchHandPose } from '../node_modules/iwer/lib/device/configs/hand/pinch.js';
import { pointHandPose } from '../node_modules/iwer/lib/device/configs/hand/point.js';
import { relaxedHandPose } from '../node_modules/iwer/lib/device/configs/hand/relaxed.js';
import { decodeProp } from '../src/quest/stage/propAssets';
import { buildMeshyGloveGeometry, CabControls, poseGlove, type GlovePoseInput } from '../src/quest/cockpit/cabControls';
import { DASH_BUTTONS } from '../src/quest/cockpit/cabDashButtons';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { addFingers, bendFingers, GLOVE_BEND_SEC, type GlovePose } from '../src/quest/cockpit/gloveFingers';
import type { VrCabModelSet } from '../src/quest/cockpit/vrCabModels';
import { buildGhostGlove, ghostFingers } from '../src/quest/coach';
import { HAND_JOINT_NAMES, JOINT_INDEX_TIP, JOINT_MIDDLE_TIP } from '../src/quest/input/hands';
import { XR_BUTTON } from '../src/quest/input/QuestInput';
import { InputRouter } from '../src/quest/input/router';
import { createPlaceHands } from '../src/quest/places/placeHands';
import { TUNING } from '../src/quest/tuning';

const load = (name: string) => {
  const raw = readFileSync(resolve(__dirname, `../src/quest/assets/vr/${name}.mlp`));
  return decodeProp(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, name);
};
const glove = load('vr_cab_glove');
const models: VrCabModelSet = { glove, stick: load('vr_cab_stick'), lever: load('vr_cab_lever'), gloveTexture: null, stickTexture: null, leverTexture: null };

const positions = (g: THREE.BufferGeometry) => g.getAttribute('position') as THREE.BufferAttribute;
const point = (g: THREE.BufferGeometry, i: number) => new THREE.Vector3().fromBufferAttribute(positions(g), i);
/** The model's own vertex at the tip of the index finger, and of the middle one (a flat right hand's). */
const flat = (i: number) => new THREE.Vector3(glove.positions[i * 3], glove.positions[i * 3 + 1], glove.positions[i * 3 + 2]).multiplyScalar(0.155).add(new THREE.Vector3(0, -0.036, 0));
function foremost(from: number, to: number): number {
  let best = -1;
  for (let i = 0; i < glove.vertexCount; i++) {
    const p = flat(i);
    if (p.x > from && p.x < to && (best < 0 || p.z < flat(best).z)) best = i;
  }
  return best;
}
const INDEX = foremost(-0.026, -0.012);
const MIDDLE = foremost(-0.006, 0.009);

const inCab = (over: Partial<GlovePoseInput>): GlovePoseInput => ({
  visible: true, snapped: false, alpha: 1, position: { x: 0.1, y: -0.2, z: -0.2 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 }, ...over,
});

describe('the fingers', () => {
  it('curl into the palm for a grip and leave the back of the hand and the cuff where they were', () => {
    const g = buildMeshyGloveGeometry(models, -1);
    bendFingers(g, 'grip', 1);
    // Flat, the fingertips are 7 cm ahead of the palm; closed, they are back under it.
    for (const tip of [INDEX, MIDDLE]) {
      expect(flat(tip).z).toBeLessThan(-0.066);
      expect(point(g, tip).z).toBeGreaterThan(-0.03);
      expect(point(g, tip).y).toBeLessThan(0);
    }
    let still = 0;
    for (let i = 0; i < glove.vertexCount; i++) {
      const at = flat(i);
      if (at.z < 0.04 && !(at.y > 0.012 && at.z > -0.005)) continue;
      expect(point(g, i).distanceTo(at)).toBeLessThan(1e-6);
      still++;
    }
    expect(still).toBeGreaterThan(300);
    g.dispose();
  });

  it('keep the hand whole: no finger drags its neighbour\'s skin along, and only the web gives', () => {
    const g = buildMeshyGloveGeometry(models, -1);
    for (const [pose, most] of [['open', 0.003], ['grip', 0.0095], ['point', 0.0155], ['hold', 0.0065]] as const) {
      bendFingers(g, pose, 1);
      let longest = 0;
      for (let t = 0; t < glove.indices.length; t += 3) {
        for (let e = 0; e < 3; e++) {
          const a = glove.indices[t + e];
          const b = glove.indices[t + ((e + 1) % 3)];
          longest = Math.max(longest, point(g, a).distanceTo(point(g, b)) - flat(a).distanceTo(flat(b)));
        }
      }
      expect(longest, pose).toBeLessThan(most);
      const n = g.getAttribute('normal') as THREE.BufferAttribute;
      for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 4);
    }
    g.dispose();
  });

  it('bend over a few frames, then cost nothing until the pose changes', () => {
    const g = buildMeshyGloveGeometry(models, -1);
    const rest = point(g, INDEX);
    const steps: number[] = [];
    let frames = 0;
    let last = rest;
    while (bendFingers(g, 'grip', 1 / 72)) {
      const now = point(g, INDEX);
      steps.push(now.distanceTo(last));
      last = now;
      frames++;
    }
    expect(frames).toBe(Math.ceil(GLOVE_BEND_SEC * 72));
    // No jump: the fastest frame carries the fingertip well under half its way.
    expect(Math.max(...steps)).toBeLessThan(0.45 * steps.reduce((a, b) => a + b, 0));
    const version = positions(g).version;
    for (let k = 0; k < 5; k++) expect(bendFingers(g, 'grip', 1 / 72)).toBe(false);
    expect(positions(g).version).toBe(version);
    // Back where it came from, exactly: the poses do not drift.
    bendFingers(g, 'open', 1);
    expect(point(g, INDEX).distanceTo(rest)).toBeLessThan(1e-7);
    g.dispose();
  });

  it('are each other\'s mirror image on the two hands, in every pose', () => {
    const right = buildMeshyGloveGeometry(models, -1);
    const left = buildMeshyGloveGeometry(models, 1);
    for (const pose of ['open', 'grip', 'point', 'hold'] as const) {
      bendFingers(right, pose, 1);
      bendFingers(left, pose, 1);
      for (let i = 0; i < positions(right).count; i += 7) {
        const r = point(right, i);
        const l = point(left, i);
        expect(Math.hypot(r.x + l.x, r.y - l.y, r.z - l.z)).toBeLessThan(1e-7);
      }
    }
    right.dispose();
    left.dispose();
  });

  it('leave the built-in mitten alone', () => {
    const mitten = new THREE.SphereGeometry(0.03);
    expect(bendFingers(mitten, 'grip', 1)).toBe(false);
    const mesh = new THREE.Mesh(mitten);
    expect(() => poseGlove(mesh, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 }, 'grip', 1)).not.toThrow();
  });
});

describe('the gloves in the cab', () => {
  let paint: CabPaint;
  let c: CabControls;
  beforeEach(() => {
    paint = new CabPaint();
    c = new CabControls(paint.material('rubber', 0xffffff, { vertexColors: true }));
    c.attachModels(models, paint);
    return () => {
      c.dispose();
      paint.dispose();
    };
  });
  /** Which pose the drive glove (a left hand) is in: its geometry against a fresh one in that pose. */
  const poseOf = (mesh: THREE.Mesh, inner: 1 | -1): GlovePose | null => {
    for (const pose of ['open', 'grip', 'point', 'hold'] as const) {
      const g = buildMeshyGloveGeometry(models, inner);
      bendFingers(g, pose, 1);
      const same = [INDEX, MIDDLE].every((i) => point(g, i).distanceTo(point(mesh.geometry, i)) < 1e-6);
      g.dispose();
      if (same) return pose;
    }
    return null;
  };

  it.each([['right', false], ['left', true]] as const)('close round the stick and the lever, with the knob and the bar inside the hand: a %s-handed player', (_who, left) => {
    c.setHanded(left);
    c.update(1, { x: 0.6, y: -0.8 }, true);
    c.updateGloves(inCab({ snapped: true }), inCab({ snapped: true }));
    // Left-handed, the right hand drives and the left one scrubs.
    expect([poseOf(c.gloveDrive, left ? -1 : 1), poseOf(c.gloveTool, left ? 1 : -1)]).toEqual(['grip', 'grip']);
    for (const [hand, control, heart] of [[c.gloveDrive, c.stick, new THREE.Vector3(0, 0.113, -0.007)], [c.gloveTool, c.lever, new THREE.Vector3(0, 0.117, 0)]] as const) {
      control.updateMatrix();
      hand.updateMatrix();
      const inHand = heart.clone().applyMatrix4(control.matrix).applyMatrix4(hand.matrix.clone().invert());
      // Behind the curled fingers (whose fronts are at −0.044), under the knuckles, over the fingertips.
      expect(inHand.z).toBeGreaterThan(-0.036);
      expect(inHand.z).toBeLessThan(-0.018);
      expect(inHand.y).toBeGreaterThan(-0.02);
      expect(inHand.y).toBeLessThan(0.005);
      // The arm comes from the player in the middle, not from the sill beside the control.
      const arm = new THREE.Vector3(0, 0, 1).applyQuaternion(hand.quaternion).sub(new THREE.Vector3(0, 0, 1).applyQuaternion(control.quaternion));
      expect(arm.x * Math.sign(control.position.x)).toBeLessThan(-0.1);
    }
  });

  it('point near a dash button, whatever button it is, and stop once the finger is well away', () => {
    const reach = TUNING.pokeControllerTipM.value;
    for (const id of ['pause', 'dye', 'surge', 'map'] as const) {
      const b = DASH_BUTTONS[id].centre;
      const at = (gap: number) => ({ x: b.x, y: b.y, z: b.z + reach + gap });
      c.updateGloves(null, inCab({ position: at(0.11), controller: true }));
      expect(poseOf(c.gloveTool, -1), id).toBe('open');
      c.updateGloves(null, inCab({ position: at(0.07), controller: true }));
      expect(poseOf(c.gloveTool, -1), id).toBe('point');
      // Between the two distances it goes on pointing, so it cannot flutter at the edge.
      c.updateGloves(null, inCab({ position: at(0.09), controller: true }));
      expect(poseOf(c.gloveTool, -1), id).toBe('point');
      c.updateGloves(null, inCab({ position: at(0.105), controller: true }));
      expect(poseOf(c.gloveTool, -1), id).toBe('open');
    }
  });

  it('on a controller, points with the very fingertip that presses', () => {
    const b = DASH_BUTTONS.pause.centre;
    const forward = new THREE.Vector3(0.2, -0.5, -0.8).normalize();
    const press = b.clone().addScaledVector(forward, -0.01);
    const grip = press.clone().addScaledVector(forward, -TUNING.pokeControllerTipM.value);
    const pose = inCab({ position: grip, forward, up: { x: 0, y: 1, z: 0 }, controller: true });
    c.updateGloves(pose, pose);
    for (const mesh of [c.gloveDrive, c.gloveTool]) {
      mesh.updateMatrix();
      let nearest = Infinity;
      for (let i = 0; i < glove.vertexCount; i++) nearest = Math.min(nearest, point(mesh.geometry, i).applyMatrix4(mesh.matrix).distanceTo(press));
      expect(nearest).toBeLessThan(0.004);
    }
  });

  it('make a fist with the grip or trigger, also by a button; a tracked hand with its other fingers curled still points', () => {
    const b = DASH_BUTTONS.map.centre;
    const near = { x: b.x, y: b.y, z: b.z + 0.1 };
    c.updateGloves(null, inCab({ position: near, controller: true, fingers: 'grip' }));
    expect(poseOf(c.gloveTool, -1)).toBe('grip');
    c.updateGloves(null, inCab({ position: near, fingers: 'grip' }));
    expect(poseOf(c.gloveTool, -1)).toBe('point');
    c.updateGloves(null, inCab({ fingers: 'hold' }));
    expect(poseOf(c.gloveTool, -1)).toBe('hold');
  });

  it('come back from hiding with the right pose at once', () => {
    c.updateGloves(null, null, 1 / 72);
    c.updateGloves(null, inCab({ snapped: true }), 1 / 72);
    expect(poseOf(c.gloveTool, -1)).toBe('grip');
  });

  it('end in a closed ring round the cuff, wider than it and past its end', () => {
    const g = c.gloveTool.geometry;
    const ring = positions(g).count - glove.vertexCount;
    expect(ring).toBeGreaterThan(40);
    expect(g.index!.count / 3 - glove.indices.length / 3).toBeLessThanOrEqual(260);
    const box = new THREE.Box3();
    for (let i = glove.vertexCount; i < positions(g).count; i++) box.expandByPoint(point(g, i));
    const cuff = new THREE.Box3();
    for (let i = 0; i < glove.vertexCount; i++) if (flat(i).z > 0.066) cuff.expandByPoint(flat(i));
    expect(box.max.z).toBeGreaterThan(cuff.max.z + 0.002);
    expect(box.min.x).toBeLessThan(cuff.min.x);
    expect(box.max.x).toBeGreaterThan(cuff.max.x);
    expect(box.min.y).toBeLessThan(cuff.min.y);
    expect(box.max.y).toBeGreaterThan(cuff.max.y);
    // Seen from the player's end of the arm, every face of the plate and the ring's lip looks at them.
    const ray = new THREE.Raycaster();
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    for (const [x, y] of [[0.0047, 0.0051], [-0.01, 0.01], [0.02, -0.008], [0.036, 0.005]]) {
      ray.set(new THREE.Vector3(x, y, 0.3), new THREE.Vector3(0, 0, -1));
      const hit = ray.intersectObject(mesh)[0];
      expect(hit.face!.a).toBeGreaterThanOrEqual(glove.vertexCount);
    }
  });
});

describe('what the router says the fingers do', () => {
  const calib = { x: 0, y: 1.5, z: 0, yaw: 0 };
  const still = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.3, -0.2, 1];
  const start = () => {
    const router = new InputRouter();
    router.beginFrame(1 / 72, true, calib);
    router.setCabGrab(true, calib, { x: -0.4, y: -0.392, z: -0.34 }, { x: 0.4, y: -0.378, z: -0.34 });
    return router;
  };

  it('on a controller: closed with the grip or the trigger, at rest without', () => {
    const frame = { getPose: () => ({ transform: { matrix: still } }) };
    const source = (handedness: 'left' | 'right', ...down: number[]) => ({
      handedness,
      targetRayMode: 'tracked-pointer',
      targetRaySpace: {},
      gripSpace: {},
      profiles: ['meta-quest-touch-plus'],
      gamepad: { mapping: 'xr-standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: down.includes(i), touched: false, value: down.includes(i) ? 1 : 0 })) },
    });
    const router = start();
    const fingers = (left: number[], right: number[]) => {
      const { grab } = router.sample([source('left', ...left), source('right', ...right)], frame, {}, still);
      expect([grab.driveGlove.controller, grab.toolGlove.controller]).toEqual([true, true]);
      return [grab.driveGlove.fingers, grab.toolGlove.fingers];
    };
    expect(fingers([], [])).toEqual(['open', 'open']);
    expect(fingers([], [XR_BUTTON.trigger])).toEqual(['open', 'grip']);
    expect(fingers([XR_BUTTON.squeeze], [])).toEqual(['grip', 'open']);
    expect(fingers([], [])).toEqual(['open', 'open']);
  });

  it.each([['right', 'left'], ['right', 'right'], ['left', 'left'], ['left', 'right']] as const)('one-handed, tool hand %s, only the %s controller: its trigger closes its glove, and no other glove', (hand, side) => {
    const router = start();
    router.setPrefs({ hand, oneHanded: true });
    const frame = { getPose: () => ({ transform: { matrix: still } }) };
    const fingers = (...down: number[]) => {
      const { grab } = router.sample([{
        handedness: side,
        targetRayMode: 'tracked-pointer',
        targetRaySpace: {},
        gripSpace: {},
        profiles: ['meta-quest-touch-plus'],
        gamepad: { mapping: 'xr-standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: down.includes(i), touched: false, value: down.includes(i) ? 1 : 0 })) },
      }], frame, {}, still);
      const [mine, other] = side === hand ? [grab.toolGlove, grab.driveGlove] : [grab.driveGlove, grab.toolGlove];
      expect([mine.visible, mine.controller, other.visible]).toEqual([true, true, false]);
      return mine.fingers;
    };
    expect([fingers(), fingers(XR_BUTTON.trigger), fingers(XR_BUTTON.squeeze), fingers()]).toEqual(['open', 'grip', 'grip', 'open']);
  });

  it('on a tracked hand: what that hand does, tried on hands recorded on a Quest', () => {
    const joints = { get: (name: string) => ({ name }) };
    const recorded = (pose: unknown): Float32Array => {
      const { jointTransforms } = pose as { jointTransforms: Record<string, { offsetMatrix: ArrayLike<number> }> };
      const out = new Float32Array(HAND_JOINT_NAMES.length * 16);
      HAND_JOINT_NAMES.forEach((name, i) => out.set(Array.from(jointTransforms[name].offsetMatrix), i * 16));
      return out;
    };
    const fist = recorded(pointHandPose);
    // The pointing hand with its index fingertip brought back beside the middle one.
    for (let c = 12; c < 15; c++) fist[JOINT_INDEX_TIP * 16 + c] = fist[JOINT_MIDDLE_TIP * 16 + c] + (c === 12 ? 0.02 : 0);
    for (const [hand, fingers] of [[recorded(relaxedHandPose), 'open'], [recorded(pointHandPose), 'point'], [recorded(pinchHandPose), 'hold'], [fist, 'grip']] as const) {
      const frame = {
        getPose: () => ({ transform: { matrix: still } }),
        fillPoses(_spaces: readonly unknown[], _base: unknown, out: Float32Array) {
          out.set(hand);
          return true;
        },
      };
      const { grab } = start().sample([{ handedness: 'left', targetRayMode: 'tracked-pointer', targetRaySpace: {}, hand: joints, profiles: ['generic-hand'] }], frame, {}, still);
      expect(grab.driveGlove.visible, fingers).toBe(true);
      expect(grab.driveGlove.controller).toBe(false);
      expect(grab.driveGlove.fingers).toBe(fingers);
    }
  });
});

describe('the same fingers elsewhere', () => {
  it('at Home a closed hand brings its fingertips together over the same few frames', () => {
    const paint = new CabPaint();
    const hands = createPlaceHands(paint, () => models, () => true);
    const axes = { right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, forward: { x: 0, y: 0, z: -1 } };
    const at = { x: 0, y: 1, z: -0.3 };
    hands.step(1, { pos: at, axes, held: false }, null, false);
    const mesh = hands.group.children[0] as THREE.Mesh;
    const open = point(mesh.geometry, MIDDLE);
    hands.step(1 / 72, { pos: at, axes, held: true }, null, false);
    const part = point(mesh.geometry, MIDDLE).distanceTo(open);
    hands.step(1, { pos: at, axes, held: true }, null, false);
    const all = point(mesh.geometry, MIDDLE).distanceTo(open);
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(0.4 * all);
    expect(all).toBeGreaterThan(0.008);
    // With Reduce Motion the whole of it in one frame, while the glove itself still fades.
    hands.step(1 / 72, { pos: at, axes, held: false }, null, false, 1, true);
    expect(point(mesh.geometry, MIDDLE).distanceTo(open)).toBeLessThan(1e-6);
    hands.step(1 / 72, null, null, false, 1, true);
    expect((mesh.material as THREE.Material).opacity).toBeGreaterThan(0.8);
    hands.dispose();
    paint.dispose();
  });

  it('the teaching glove shows the hand its step needs, at its own size', () => {
    expect((['sweep', 'scan', 'surge', 'floss'] as const).map(ghostFingers)).toEqual(['grip', 'point', 'point', 'hold']);
    const ghost = buildGhostGlove(new THREE.MeshBasicMaterial(), glove);
    const pilot = buildMeshyGloveGeometry(models, -1);
    bendFingers(ghost.geometry, 'grip', 1);
    bendFingers(pilot, 'grip', 1);
    // One hand, scaled and moved: distances between its points keep their ratio.
    const scale = point(ghost.geometry, 0).distanceTo(point(ghost.geometry, INDEX)) / point(pilot, 0).distanceTo(point(pilot, INDEX));
    for (let i = 3; i < glove.vertexCount; i += 97) {
      expect(point(ghost.geometry, i).distanceTo(point(ghost.geometry, INDEX))).toBeCloseTo(scale * point(pilot, i).distanceTo(point(pilot, INDEX)), 5);
    }
    ghost.geometry.dispose();
    pilot.dispose();
  });

  it('can be given to a geometry that is not bent yet without changing it', () => {
    const ghost = buildGhostGlove(new THREE.MeshBasicMaterial(), glove);
    const before = Array.from(positions(ghost.geometry).array);
    addFingers(ghost.geometry, false);
    expect(Array.from(positions(ghost.geometry).array)).toEqual(before);
    ghost.geometry.dispose();
  });
});
