// Direct gameplay verification that inter-section navigation & Floss Zip crossings are effortless
// across ALL 5 campaign cities (Toronto, New Orleans, Tokyo, Accra, Station Aurora) using the real,
// unmodified WorldSession, CityWayfinder, nextGoal(costFn), CabAssists (the module main.ts drives with),
// CabCloseUp gate beacon, CabLamps gate needle, and QuestHaptics.pulseCrossing.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { buildCartridgeStageGroup } from '../src/engine/render/CartridgeMeshBuilder';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import type { WorldCartridge } from '../src/engine/types';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { CabLamps, LAMP_COLORS } from '../src/quest/cockpit/cabLamps';
import { CabAssists } from '../src/quest/cockpit/cabAssists';
import { flossOffered } from '../src/quest/cockpit/reticle';
import { solidCabWalls } from '../src/quest/cockpit/cabWalls';
import { createGoalTargetScratch, DirtyPatchCache, nextGoal } from '../src/quest/guide';
import { QuestHaptics } from '../src/quest/haptics';
import { createFlossPullResult, FlossPull, type GestureHand } from '../src/quest/input/gestures';
import { QuestInput } from '../src/quest/input/QuestInput';
import { CityWayfinder, createRouteResultScratch } from '../src/quest/nav/wayfinding';
import { QUEST_CAMPAIGN_WORLD_IDS } from '../src/quest/run';
import { CabCloseUp, COLUMN_CAP, COLUMN_HEIGHT_M } from '../src/quest/stage/closeUp';
import { CAB_METRES_PER_UNIT } from '../src/quest/rig';

/** The corners of a level's contact ridges as drawn: the enamel mesh added just before the gum (CartridgeMeshBuilder). */
function ridgeVertices(cartridge: WorldCartridge): THREE.Vector3[] {
  const enamel = new THREE.ShaderMaterial();
  const stage = buildCartridgeStageGroup(cartridge, enamel);
  const meshes = stage.group.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh);
  const gum = meshes.findIndex((m) => m.material === stage.gingivaMaterials[0]);
  expect(meshes[gum - 1].material).toBe(enamel);
  const pos = meshes[gum - 1].geometry.getAttribute('position');
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i));
  stage.dispose();
  enamel.dispose();
  return out;
}

describe('5-City Inter-Section Crossing Bot (real unmodified WorldSession)', () => {
  it('reaches every walking area and visits every colony across all 5 campaign cities by simply following the needle and pressing A on ready/glide', () => {
    const dt = 1 / 60;
    const goalScratch = createGoalTargetScratch();
    const routeScratch = createRouteResultScratch();

    for (const worldId of QUEST_CAMPAIGN_WORLD_IDS) {
      const cart = PLAYABLE_CARTRIDGES[worldId];
      const bus = new EventBus();
      const session = new WorldSession(bus);
      session.loadCartridge(cart, createDefaultSave(), 'ARCADE');
      session.mutans = []; // isolate navigation & crossing geometry from random germ bumps
      session.setRunning(true);

      const wf = new CityWayfinder(cart);
      const cache = DirtyPatchCache.build(session.grid, cart.districts, true, wf.regionOfFn);
      const assists = new CabAssists();
      assists.mount(cart, solidCabWalls(cart));

      const visitedRegions = new Set<number>();
      let zipsCompleted = 0;
      let cabHeading = session.probeFacingRad;
      let prevZipping = false;
      let targetIdx = 0;

      // Visit every single colony spawn in order across every section/walking area of the city!
      const targets = cart.commensalSiteSpawns.map((s) => s.pos);
      const maxSteps = 3200; // <= 53 s of simulated driving to tour every colony in every section of the city
      for (let step = 0; step < maxSteps && targetIdx < targets.length; step++) {
        const reg = wf.regionAt(session.probePos.x, session.probePos.z);
        if (reg >= 0) visitedRegions.add(reg);

        const target = targets[targetIdx];
        if (Math.hypot(session.probePos.x - target.x, session.probePos.z - target.z) <= 1.35) {
          targetIdx++;
          continue;
        }

        if (session.probeZip === null) {
          wf.updateFrom(session.probePos.x, session.probePos.z);
          // Also verify nextGoal with wf.costFn runs cleanly alongside routing.
          if (step % 60 === 0) nextGoal(session, cabHeading, cache, null, goalScratch, wf.costFn);
          wf.route(target.x, target.z, routeScratch);
          cabHeading = Math.atan2(
            routeScratch.waypointZ - session.probePos.z,
            routeScratch.waypointX - session.probePos.x,
          );
        }

        const guidance = assists.refreshGuidance(session, cabHeading, false);
        // The bot holds the stick toward the waypoint all the time, and presses A ONLY when the route wants
        // a crossing gate and the dash says ready or glide for that gap.
        const gate = routeScratch.kind === 'gate' ? routeScratch.gate : null;
        const pressA =
          gate !== null && guidance !== null && guidance.mouth.alley.id === gate.alleyId && (guidance.kind === 'ready' || guidance.kind === 'glide') && !assists.gliding;
        const cmd = assists.shape(
          {
            moveX: Math.cos(cabHeading) * 0.85,
            moveZ: Math.sin(cabHeading) * 0.85,
            scrubHeld: false,
            aimWorldPos: null,
            fireFlossRequested: pressA,
            fireRinseRequested: false,
            fireDiscloseRequested: false,
          },
          { session, headingRad: cabHeading, aim: null, maxMove: 0.85, rampLevel: 1, knockedBack: false, dt },
        );

        prevZipping = session.probeZip !== null;
        session.step(dt, cmd);
        if (prevZipping && session.probeZip === null) {
          zipsCompleted++;
          wf.clearPreferredGate();
          wf.updateFrom(session.probePos.x, session.probePos.z, true);
        }
      }

      expect(targetIdx, `${worldId} visited all ${targets.length} colonies`).toBe(targets.length);
      expect(visitedRegions.size, `${worldId} reached all ${wf.regionCount} walking areas`).toBe(wf.regionCount);
      expect(zipsCompleted, `${worldId} performed real Floss Zip crossings`).toBeGreaterThanOrEqual(wf.regionCount - 1);
    }
  }, 30_000);

  it('F3: crosses every gap in all 5 campaign cities driven by FlossPull through QuestInput, with fireFlossRequested the only command field that differs', () => {
    const dt = 1 / 60;
    const goalScratch = createGoalTargetScratch();
    const routeScratch = createRouteResultScratch();
    const pullOut = createFlossPullResult();
    const driveHand: GestureHand = { present: true, closed: false, x: -0.05, y: -0.3, z: -0.35, tiltDeg: 0 };
    const toolHand: GestureHand = { present: true, closed: false, x: 0.05, y: -0.3, z: -0.35, tiltDeg: 0 };
    const boardCentre = { x: 32, y: 0, z: 16 };
    const head = { x: 0, y: 1.5, z: 0 };

    for (const worldId of QUEST_CAMPAIGN_WORLD_IDS) {
      const cart = PLAYABLE_CARTRIDGES[worldId];
      const bus = new EventBus();
      const session = new WorldSession(bus);
      session.loadCartridge(cart, createDefaultSave(), 'ARCADE');
      session.mutans = [];
      session.setRunning(true);

      const wf = new CityWayfinder(cart);
      const cache = DirtyPatchCache.build(session.grid, cart.districts, true, wf.regionOfFn);
      const assists = new CabAssists();
      assists.mount(cart, solidCabWalls(cart));
      const flossPull = new FlossPull();
      const gestureInput = new QuestInput();
      const baselineInput = new QuestInput();
      gestureInput.setView('cab');
      baselineInput.setView('cab');

      const visitedRegions = new Set<number>();
      let zipsCompleted = 0;
      let gestureFires = 0;
      let cabHeading = session.probeFacingRad;
      let prevZipping = false;
      let targetIdx = 0;
      let pullFramesLeft = 0;

      const targets = cart.commensalSiteSpawns.map((s) => s.pos);
      const maxSteps = 3600;
      for (let step = 0; step < maxSteps && targetIdx < targets.length; step++) {
        const nowSec = step * dt;
        const reg = wf.regionAt(session.probePos.x, session.probePos.z);
        if (reg >= 0) visitedRegions.add(reg);

        const target = targets[targetIdx];
        if (Math.hypot(session.probePos.x - target.x, session.probePos.z - target.z) <= 1.35) {
          targetIdx++;
          continue;
        }

        if (session.probeZip === null) {
          wf.updateFrom(session.probePos.x, session.probePos.z);
          if (step % 60 === 0) nextGoal(session, cabHeading, cache, null, goalScratch, wf.costFn);
          wf.route(target.x, target.z, routeScratch);
          cabHeading = Math.atan2(
            routeScratch.waypointZ - session.probePos.z,
            routeScratch.waypointX - session.probePos.x,
          );
        }

        const guidance = assists.refreshGuidance(session, cabHeading, false);
        const offered = flossOffered(null, guidance);
        const gate = routeScratch.kind === 'gate' ? routeScratch.gate : null;
        const wantsGate =
          gate !== null && guidance !== null && guidance.mouth.alley.id === gate.alleyId && offered && !assists.gliding;

        // Drive FlossPull with a realistic 10-frame (0.16 s) close-and-pull-apart hand motion when offered.
        if (pullFramesLeft === 0 && wantsGate && !flossPull.isPulling) {
          pullFramesLeft = 10;
        }
        if (pullFramesLeft > 0) {
          const frac = (10 - pullFramesLeft) / 9;
          const halfSpan = 0.05 + frac * 0.14; // 10 cm -> 38 cm (+28 cm >= 25 cm)
          driveHand.closed = true;
          toolHand.closed = true;
          driveHand.x = -halfSpan;
          toolHand.x = halfSpan;
          pullFramesLeft--;
        } else {
          driveHand.closed = false;
          toolHand.closed = false;
          driveHand.x = -0.25;
          toolHand.x = 0.25;
        }

        flossPull.step(dt, nowSec, driveHand, toolHand, offered, 'none', pullOut);
        const sample = {
          drive: null,
          tool: null,
          keys: { stickX: 0, stickY: -1, scrub: false, floss: false, surge: false, scan: false },
          head,
          boardCentre,
          aim: null,
          flossAim: null,
          flossDest: null,
          cabHeading,
          dt,
          suppressFullSpeed: flossPull.holdsFullSpeedOff,
        };
        if (pullOut.event === 'began') gestureInput.beginFlossGesture(null, null);
        else if (pullOut.event === 'cancelled') gestureInput.cancelFlossGesture();
        gestureInput.sampleFrame(sample);
        baselineInput.sampleFrame(sample);
        if (pullOut.event === 'fired') {
          gestureInput.fireFlossGesture();
          gestureFires++;
        }

        const gestureCmd = gestureInput.command(dt);
        const baselineCmd = baselineInput.command(dt);
        // Real non-tautological comparison between two independent QuestInput instances:
        // ONLY fireFlossRequested may differ when FlossPull fires!
        expect(gestureCmd.moveX).toBe(baselineCmd.moveX);
        expect(gestureCmd.moveZ).toBe(baselineCmd.moveZ);
        expect(gestureCmd.scrubHeld).toBe(baselineCmd.scrubHeld);
        expect(gestureCmd.aimWorldPos).toEqual(baselineCmd.aimWorldPos);
        expect(gestureCmd.fireRinseRequested).toBe(baselineCmd.fireRinseRequested);
        expect(gestureCmd.fireDiscloseRequested).toBe(baselineCmd.fireDiscloseRequested);
        expect(gestureCmd.brushSpeed).toBe(baselineCmd.brushSpeed);
        expect(gestureCmd.fireFlossRequested).toBe(pullOut.event === 'fired');
        expect(baselineCmd.fireFlossRequested).toBe(false);

        const cmd = assists.shape(gestureCmd, {
          session,
          headingRad: cabHeading,
          aim: null,
          maxMove: Math.hypot(gestureCmd.moveX, gestureCmd.moveZ) || 0.85,
          rampLevel: gestureInput.rampLevel,
          knockedBack: false,
          dt,
        });

        prevZipping = session.probeZip !== null;
        session.step(dt, cmd);
        if (prevZipping && session.probeZip === null) {
          zipsCompleted++;
          wf.clearPreferredGate();
          wf.updateFrom(session.probePos.x, session.probePos.z, true);
        }
      }

      expect(targetIdx, `${worldId} visited all ${targets.length} colonies via FlossPull`).toBe(targets.length);
      expect(visitedRegions.size, `${worldId} reached all ${wf.regionCount} walking areas via FlossPull`).toBe(
        wf.regionCount,
      );
      expect(zipsCompleted, `${worldId} completed Floss Zip crossings via FlossPull`).toBeGreaterThanOrEqual(
        wf.regionCount - 1,
      );
      expect(gestureFires, `${worldId} triggered crossings via FlossPull`).toBeGreaterThanOrEqual(zipsCompleted);
    }
  }, 30_000);
});

describe('Cost-aware nextGoal, gate beacon, needle & crossing haptics', () => {
  it('walking-cost nextGoal finishes your own side of Toronto wall before sending you across', () => {
    const cart = PLAYABLE_CARTRIDGES.world_1;
    const session = new WorldSession(new EventBus());
    session.loadCartridge(cart, createDefaultSave(), 'ARCADE');
    const wf = new CityWayfinder(cart);
    const cache = DirtyPatchCache.build(session.grid, cart.districts, true, wf.regionOfFn);

    // Stand in District 1 west of the x=32 wall at (29.5, 16):
    // Put one open colony across the wall at (34.0, 16) [Euclidean 4.5 u] and another on OUR side at (24.5, 16) [Euclidean 5.0 u].
    for (const s of session.sites) s.restored = true;
    const d1Sites = session.sites.filter((s) => s.districtIdx === 1);
    d1Sites[0].restored = false;
    d1Sites[0].pos.x = 34.0;
    d1Sites[0].pos.z = 16;
    d1Sites[1].restored = false;
    d1Sites[1].pos.x = 24.5;
    d1Sites[1].pos.z = 16;

    session.probePos.x = 29.5;
    session.probePos.z = 16;
    wf.updateFrom(session.probePos.x, session.probePos.z, true);

    // Without costFn (Euclidean): picks the closer-through-wall colony (d1Sites[0]).
    expect(nextGoal(session, 0, cache)!.siteId).toBe(d1Sites[0].id);
    // With wf.costFn (walking distance): picks the colony on OUR side (d1Sites[1]) first!
    expect(nextGoal(session, 0, cache, null, undefined, wf.costFn)!.siteId).toBe(d1Sites[1].id);
  });

  it('draws gate beacon in the existing columns batch (0 extra draws), stays visible when district is sealed, clears every wall by >= 1 m, tints needle, and pulses crossing haptics', () => {
    const cart = PLAYABLE_CARTRIDGES.world_1;
    const session = new WorldSession(new EventBus());
    session.loadCartridge(cart, createDefaultSave(), 'ARCADE');
    const fx = new EntityBatchRenderer();
    const closeUp = new CabCloseUp(fx);
    closeUp.mount(cart, { uSurfaceTex: { value: null }, uWorldSize: { value: null }, uEpsDomeTint: { value: null } }, session);
    closeUp.setCab(true);

    // Even when District 0 is sealed (0 colony columns), the gate beacon still renders in the single `columns` mesh!
    session.sealedDistricts[0] = true;
    session.probePos.x = 12;
    session.probePos.z = 16;
    const gatePos = { x: 30.2, z: 10.5 };
    closeUp.update({
      cab: true,
      metresPerUnit: CAB_METRES_PER_UNIT,
      eye: { x: 12, y: 1, z: 16 },
      session,
      cartridge: cart,
      terrainY: (x, z) => sampleTerrainHeight(cart, x, z),
      nowSec: 1.0,
      reducedMotion: false,
      gateBeacon: gatePos,
    });
    expect(closeUp.drawnState.columns).toHaveLength(0);
    expect(closeUp.drawnState.gateBeacon).not.toBeNull();
    expect(closeUp.columns.visible).toBe(true);
    expect(closeUp.columns.count).toBe(1);

    // With open colonies AND gate beacon, both live inside the single InstancedMesh (max COLUMN_CAP + 1).
    session.sealedDistricts[0] = false;
    closeUp.update({
      cab: true,
      metresPerUnit: CAB_METRES_PER_UNIT,
      eye: { x: 12, y: 1, z: 16 },
      session,
      cartridge: cart,
      terrainY: (x, z) => sampleTerrainHeight(cart, x, z),
      nowSec: 1.5,
      reducedMotion: false,
      gateBeacon: gatePos,
    });
    const openD0 = session.sites.filter((s) => !s.restored && s.districtIdx === 0).length;
    expect(closeUp.drawnState.columns).toHaveLength(openD0);
    expect(closeUp.drawnState.gateBeacon).not.toBeNull();
    expect(closeUp.columns.count).toBe(Math.min(COLUMN_CAP, openD0) + 1);

    // The beacon's top stands at least 1 m above the contact ridges drawn round it, at every gap mouth in
    // every level.
    const beaconTop = COLUMN_HEIGHT_M / CAB_METRES_PER_UNIT;
    let mouths = 0;
    for (const c of Object.values(PLAYABLE_CARTRIDGES)) {
      const ridges = ridgeVertices(c);
      for (const alley of c.interdentalAlleys) {
        for (const end of [alley.endpointA, alley.endpointB]) {
          let crest = -Infinity;
          for (const v of ridges) if (Math.hypot(v.x - end.x, v.z - end.z) <= 3) crest = Math.max(crest, v.y);
          expect(crest, `${c.id} ${alley.id}: a ridge beside the gap`).toBeGreaterThan(0);
          const top = sampleTerrainHeight(c, end.x, end.z) + beaconTop;
          expect(top - crest, `${c.id} ${alley.id} (${end.x}, ${end.z})`).toBeGreaterThanOrEqual(1.0 / CAB_METRES_PER_UNIT);
          mouths++;
        }
      }
    }
    expect(mouths).toBeGreaterThan(20);

    closeUp.dispose();
    fx.dispose();

    // Gate needle mode tints binnacle needle with LAMP_COLORS.gate.
    const lamps = new CabLamps();
    lamps.setGoalNeedle(0.4, false, 'gate');
    lamps.update(0.2, true, 1 / 60);
    expect(lamps.state().needle.colorHex).toBe(LAMP_COLORS.gate);
    lamps.setGoalNeedle(0.4, false, 'goal');
    lamps.update(0.3, true, 1 / 60);
    expect(lamps.state().needle.colorHex).toBe(LAMP_COLORS.needle);
    lamps.dispose();

    // pulseCrossing fires two 0.3 / 25 ms pulses on both controllers spaced 90 ms apart.
    const leftPulses: Array<[number, number]> = [];
    const rightPulses: Array<[number, number]> = [];
    const left = { hapticActuators: [{ pulse: (v: number, d: number) => void leftPulses.push([v, d]) }] };
    const right = { hapticActuators: [{ pulse: (v: number, d: number) => void rightPulses.push([v, d]) }] };
    const haptics = new QuestHaptics();
    haptics.frame(0.016, left, right);
    haptics.pulseCrossing();
    for (let i = 0; i < 12; i++) haptics.frame(0.015, left, right);
    expect(leftPulses).toEqual([
      [0.3, 25],
      [0.3, 25],
    ]);
    expect(rightPulses).toEqual([
      [0.3, 25],
      [0.3, 25],
    ]);
  });
});
