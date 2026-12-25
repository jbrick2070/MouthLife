import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BRUSH_BASE_ARC_RAD, BRUSH_BASE_RADIUS, BRUSH_BASS_ARC_RAD, BRUSH_OVERDRIVE_RADIUS_MULT } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { buildCartridgeStageGroup } from '../src/engine/render/CartridgeMeshBuilder';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { BrushPose, drawnStreet, type Ground } from '../src/quest/stage/brushPose';
import { CabCloseUp } from '../src/quest/stage/closeUp';
import { SWEEP, sweepPicture } from '../src/quest/stage/sweepArc';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Graphics night, lane B4: the mark of the brush's sweep in the cab (src/quest/stage/sweepArc.ts), in place of
// the flat green fan that stood in the air like a sheet of glass. The table keeps the fan.

const CITY = PLAYABLE_CARTRIDGES.world_2;

/** A city's cab with the brush parked on it. */
function scene(x = 21, z = 14, facing = 0.4) {
  const stage = buildCartridgeStageGroup(CITY, new THREE.ShaderMaterial());
  const ground: Ground = drawnStreet(stage.group)!;
  const session = new WorldSession(new EventBus());
  session.loadCartridge(CITY, createDefaultSave(), 'ARCADE');
  session.setRunning(true);
  session.probePos.x = x;
  session.probePos.z = z;
  session.probeFacingRad = facing;
  const fx = new EntityBatchRenderer();
  const pass = new CabCloseUp(fx);
  const fan = (fx as unknown as { bristleArcMesh: THREE.Mesh }).bristleArcMesh;
  const brush = new BrushPose();
  let nowSec = 10;
  return {
    fan,
    pass,
    session,
    ground,
    /** One frame of the cab, as the stage draws it: the flat game's entities first, then the cab's pass. */
    frame(scrubbing: boolean, dt = 1 / 72, reducedMotion = false) {
      nowSec += dt;
      fx.update({ dt, nowSec, mode: 'ARCADE', session, scrubbingActive: scrubbing, companionSmoothness: 0, reducedMotion, companionVisible: false });
      brush.step({ x, y: sampleTerrainHeight(CITY, x, z), z, facing, heading: facing, ahead: 0, side: 0, scrubbing, nowSec, reducedMotion }, ground, dt);
      pass.update({ cab: true, metresPerUnit: 1, eye: { x, y: 1.6, z }, session, cartridge: CITY, terrainY: ground, street: ground, brush, nowSec, reducedMotion, scrubbing });
      fan.updateWorldMatrix(true, false);
      return (fan.material as THREE.MeshBasicMaterial).opacity;
    },
    /** The arc's corners in the world. */
    corners(): THREE.Vector3[] {
      const p = fan.geometry.getAttribute('position');
      return Array.from({ length: p.count }, (_v, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(fan.matrixWorld));
    },
    dispose() {
      pass.dispose();
      fx.dispose();
      stage.dispose();
    },
  };
}

describe('the brush’s sweep in the cab', () => {
  it('is not there at rest, comes softly while the brush scrubs, and goes again', () => {
    const s = scene();
    for (let i = 0; i < 5; i++) s.frame(false);
    expect(s.fan.visible).toBe(false);
    const first = s.frame(true);
    expect(s.fan.visible).toBe(true);
    expect(first).toBeLessThan(SWEEP.opacity / 2);
    let most = 0;
    for (let i = 0; i < 90; i++) most = Math.max(most, s.frame(true));
    expect(most).toBeGreaterThan(SWEEP.opacity * 0.95);
    expect(most).toBeLessThanOrEqual(SWEEP.opacity);
    s.frame(false);
    expect(s.fan.visible).toBe(true);
    for (let i = 0; i < 40; i++) s.frame(false);
    expect(s.fan.visible).toBe(false);
    s.dispose();
  });

  it('lies two centimetres over the drawn enamel at every corner, bumps and all, ahead of the brush', () => {
    for (const [x, z, facing] of [[21, 14, 0.4], [24, 21, 2], [40, 12, -1.1]]) {
      const s = scene(x, z, facing);
      s.frame(true, 0);
      const corners = s.corners();
      expect(corners.length).toBeGreaterThan(100);
      const heights = corners.map((c) => c.y);
      for (const c of corners) expect(c.y - s.ground(c.x, c.z)).toBeCloseTo(SWEEP.lift, 3);
      expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.03); // this street is not flat
      for (const c of corners) {
        const away = Math.hypot(c.x - x, c.z - z);
        expect(away).toBeGreaterThan(SWEEP.inner - SWEEP.run - 0.01);
        expect(away).toBeLessThan(SWEEP.outer + 0.01);
      }
      s.dispose();
    }
  });

  it('runs like a ripple from the brush to where the cleaning ends, too slowly to flash and with no jump', () => {
    const s = scene();
    const reach = () => Math.max(...s.corners().map((c) => Math.hypot(c.x - 21, c.z - 14)));
    for (let i = 0; i < 40; i++) s.frame(true);
    let runs = 0;
    let last = { opacity: s.frame(true), reach: reach() };
    const seen: number[] = [];
    for (let i = 0; i < 72 * 3; i++) {
      const now = { opacity: s.frame(true), reach: reach() };
      expect(Math.abs(now.opacity - last.opacity)).toBeLessThan(0.05);
      if (now.reach < last.reach - 0.1) {
        runs++;
        expect(now.opacity).toBeLessThan(0.05); // it starts over unseen
      } else expect(now.reach).toBeGreaterThan(last.reach - 0.001);
      seen.push(now.reach);
      last = now;
    }
    expect(runs).toBeGreaterThanOrEqual(3);
    expect(runs / 3).toBeLessThan(3);
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.35);
    expect(Math.max(...seen)).toBeLessThan(SWEEP.outer + 0.01);
    s.dispose();
  });

  it('lies still under Reduce Motion, and only fades', () => {
    const s = scene();
    const opacity: number[] = [];
    const reach = new Set<string>();
    for (let i = 0; i < 72; i++) {
      opacity.push(s.frame(true, 1 / 72, true));
      reach.add(Math.max(...s.corners().map((c) => Math.hypot(c.x - 21, c.z - 14))).toFixed(3));
    }
    expect([...reach]).toEqual([SWEEP.outer.toFixed(3)]);
    for (let i = 1; i < opacity.length; i++) expect(opacity[i]).toBeGreaterThanOrEqual(opacity[i - 1]);
    s.dispose();
  });

  it('shows how far and how wide the brush cleans, with the upgrades too', () => {
    const s = scene();
    const span = () => {
      s.frame(true, 0, true); // still, so it lies where the cleaning ends
      const seen = s.corners().map((c) => ({ away: Math.hypot(c.x - 21, c.z - 14), aside: Math.atan2(c.z - 14, c.x - 21) - 0.4 }));
      return { reach: Math.max(...seen.map((c) => c.away)), half: Math.max(...seen.map((c) => Math.abs(c.aside))) };
    };
    const plain = span();
    // Its line of light runs along the edge of the sim's own fan (1.75 units).
    expect(SWEEP.inner).toBeLessThan(BRUSH_BASE_RADIUS);
    expect(plain.reach).toBeGreaterThan(BRUSH_BASE_RADIUS);
    expect(plain.reach).toBeLessThan(BRUSH_BASE_RADIUS + 0.12);
    expect(plain.half).toBeCloseTo(BRUSH_BASE_ARC_RAD / 2, 2);
    s.session.hasBassUpgrade = true;
    s.session.overdriveActive = true;
    const best = span();
    expect(best.half).toBeCloseTo(BRUSH_BASS_ARC_RAD / 2, 2);
    expect(best.reach / plain.reach).toBeCloseTo(BRUSH_OVERDRIVE_RADIUS_MULT, 2);
    s.dispose();
  });

  it('has no hard edge: its picture fades to nothing at every side, with no step on the way', () => {
    const w = 64;
    const px = sweepPicture(w, w);
    const a = (i: number, j: number) => px[(j * w + i) * 4 + 3];
    let most = 0;
    let step = 0;
    let sum = 0;
    for (let j = 0; j < w; j++) {
      for (let i = 0; i < w; i++) {
        sum += a(i, j) / 255;
        if (i === 0 || j === 0 || i === w - 1 || j === w - 1) expect(a(i, j)).toBe(0);
        most = Math.max(most, a(i, j));
        if (i > 0) step = Math.max(step, Math.abs(a(i, j) - a(i - 1, j)));
        if (j > 0) step = Math.max(step, Math.abs(a(i, j) - a(i, j - 1)));
      }
    }
    expect(most).toBeGreaterThan(240);
    expect(step).toBeLessThan(40);
    // A fine line, not a sheet: over its whole band it is less than half as strong as the 0.18 it may be.
    expect((sum / (w * w)) * SWEEP.opacity).toBeLessThan(0.09);
  });

  it('gives the table its own fan back, and draws nothing with a program of its own', () => {
    const fx = new EntityBatchRenderer();
    const fan = (fx as unknown as { bristleArcMesh: THREE.Mesh }).bristleArcMesh;
    const table = { geometry: fan.geometry, material: fan.material as THREE.MeshBasicMaterial };
    const pass = new CabCloseUp(fx);
    expect(table.material.forceSinglePass).toBe(true); // one draw and one program for a flat fan
    pass.setCab(true);
    const cab = fan.material as THREE.MeshBasicMaterial;
    expect(cab).not.toBe(table.material);
    expect(fan.geometry).not.toBe(table.geometry);
    // The dash cards' kind: a picture, see-through, no fog, colours as painted.
    const card = new THREE.MeshBasicMaterial({ map: new THREE.Texture(), transparent: true, toneMapped: false, fog: false });
    const kind = (m: THREE.MeshBasicMaterial) => [m.type, m.map !== null, m.vertexColors, m.fog, m.toneMapped, m.side, m.alphaTest, m.customProgramCacheKey()];
    expect(kind(cab)).toEqual(kind(card));
    expect(pass.otherFan.map((m) => m.material)).toEqual([table.material]);
    pass.setCab(false);
    expect(fan.geometry).toBe(table.geometry);
    expect(fan.material).toBe(table.material);
    expect(fan.visible).toBe(true);
    expect(fan.matrixAutoUpdate).toBe(true);
    expect(pass.otherFan.map((m) => m.material)).toEqual([cab]);
    pass.dispose();
    fx.dispose();
  });
});
