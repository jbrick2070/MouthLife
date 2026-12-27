import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { BONUS_WORLD_IDS, getCartridgeById } from '../src/worlds/worldRegistry';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { hydraIIMesh } from '../src/engine/render/models/hydraII';

const idle = { moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null,
  fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };

function cross(s: WorldSession, gap = 0, reverse = false) {
  const { endpointA: a, endpointB: b } = s.cartridge.interdentalAlleys[gap];
  const [from, to] = reverse ? [b, a] : [a, b];
  const k = 0.8 / Math.hypot(from.x - to.x, from.z - to.z);
  s.probePos = { x: from.x + (from.x - to.x) * k, z: from.z + (from.z - to.z) * k };
  s.step(1 / 60, { ...idle, fireFlossRequested: true, aimWorldPos: to });
  expect(s.probeZip).toBeTruthy();
}

describe('HYDRA-II', () => {
  for (const id of BONUS_WORLD_IDS) {
    it(id + ' pays once per crossing, resets between dives, and never banks overflow', () => {
      const s = new WorldSession(new EventBus());
      const restart = () => s.loadCartridge(getCartridgeById(id), createDefaultSave());
      const wait = () => { for (let i = 0; i < 120; i++) s.step(1 / 60, idle); };
      restart();
      expect(s.hydraII).toBe(true);
      cross(s);
      expect(s.hydraCharge).toBe(6);
      wait();
      s.surgeMeter = 0;
      cross(s, 0, true);
      expect(s.hydraCharge).toBe(0);
      wait();
      s.surgeMeter = 0;
      cross(s, 1);
      expect(s.hydraCharge).toBe(6);
      restart();
      expect(s.hydraCharge).toBe(0);
      s.surgeMeter = 99;
      cross(s);
      expect(s.surgeMeter).toBe(100);
      expect(s.hydraCharge).toBeLessThanOrEqual(1);
      wait();
      s.surgeMeter = 0;
      cross(s);
      expect(s.hydraCharge).toBe(0);
      restart();
      cross(s, 0, true);
      expect(s.hydraCharge).toBe(6);
      s.loadCartridge(getCartridgeById('world_1'), createDefaultSave());
      cross(s);
      expect(s.hydraII).toBe(false);
      expect(s.hydraCharge).toBe(0);
    });
  }
  it('releases both foils and the wake on the return to Toronto, then equips a fresh kit', () => {
    const session = new WorldSession(new EventBus());
    const batch = new EntityBatchRenderer();
    const visit = (id: string) => {
      session.loadCartridge(getCartridgeById(id), createDefaultSave());
      batch.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    };
    const rig = batch as unknown as { foils?: ReturnType<typeof hydraIIMesh>; jetWash?: ReturnType<typeof hydraIIMesh> };
    visit('world_6');
    const first = rig.foils!;
    const jets = rig.jetWash!;
    let freed = 0;
    for (const mesh of [first, jets]) {
      mesh.geometry.addEventListener('dispose', () => freed++);
      mesh.material.addEventListener('dispose', () => freed++);
    }
    visit('world_8');
    expect(rig.foils).toBe(first);
    expect(freed).toBe(0);
    visit('world_1');
    expect(freed).toBe(4);
    expect(first.parent).toBeNull();
    expect(jets.parent).toBeNull();
    visit('world_7');
    expect(rig.foils).not.toBe(first);
    expect(rig.foils?.visible).toBe(true);
    batch.dispose();
  });

  it('keeps the mirrored hull and wake finite and bounded on the phone', () => {
    for (const wash of [true, false]) {
      const mesh = hydraIIMesh(wash);
      const pos = mesh.geometry.getAttribute('position');
      expect(pos.count).toBeGreaterThan(0);
      expect(pos.count / 3).toBeLessThan(1600);
      expect(pos.count).toBe(mesh.geometry.getAttribute('color').count);
      for (const v of Object.values(mesh.geometry.attributes)) expect(v.array.every(Number.isFinite)).toBe(true);
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      expect(box.max.z).toBeCloseTo(-box.min.z);
      expect(box.max.z).toBeLessThan(1.45);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  });
});
