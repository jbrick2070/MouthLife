import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { FinaleDirector } from '../src/quest/finale/finaleDirector';
import { createShelfStars } from '../src/quest/places/shelf';

describe('Astra Batch B regression tests', () => {
  it('#12: FinaleDirector ignores repeated X presses while a blink is already underway', () => {
    const dir = new FinaleDirector({
      kind: 'city',
      worldIndex: 0,
      plan: null,
      allPlans: [],
      finishes: ['clean', 'empty', 'empty', 'empty', 'empty'],
      reducedMotion: false,
      viewMode: 'ride',
      atTop: false,
      waitForLaunch: false,
    });
    const notes: never[] = [];
    const haptics: never[] = [];
    const peaks: number[] = [];
    let prevFade = 0;
    for (let f = 0; f < 120; f++) {
      const xHeld = f % 14 === 0;
      const out = dir.step(1 / 72, { bHeld: false, xHeld, aHeld: false }, notes, haptics);
      if (prevFade < 0.99 && out.fade >= 0.99) peaks.push(f / 72);
      prevFade = out.fade;
    }
    for (let i = 1; i < peaks.length; i++) {
      expect(peaks[i] - peaks[i - 1]).toBeGreaterThanOrEqual(0.5 - 0.02);
    }
  });

  it('#26: WorldSession.beginRenderInterpolation reuses the interpolated probe object', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
    const cmd = { moveX: 1, moveZ: 0, scrubHeld: false, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false, aimWorldPos: null };
    session.step(1 / 60, cmd);
    session.beginRenderInterpolation(0.5);
    const ref1 = session.probePos;
    session.endRenderInterpolation();
    session.step(1 / 60, cmd);
    session.beginRenderInterpolation(0.5);
    const ref2 = session.probePos;
    session.endRenderInterpolation();
    expect(ref1).toBe(ref2);
  });

  it('#38: createShelfStars renders five-point extruded stars in one instanced draw', () => {
    const mesh = createShelfStars([
      { worldId: 'world_1', label: 'Toronto', state: 'completed', gradeLabel: 'A', score: 1000, timeText: '1:30', stars: 4, finish: 'polished' },
      { worldId: 'world_2', label: 'New Orleans', state: 'empty', gradeLabel: '—', score: 0, timeText: '–', stars: 0, finish: 'empty' },
    ]);
    expect(mesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(mesh.geometry.type).toBe('ExtrudeGeometry');
    const pos = mesh.geometry.getAttribute('position');
    let maxR = 0;
    const tipAngles = new Set<number>();
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      if (r > maxR) maxR = r;
    }
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      if (Math.hypot(x, y) >= maxR - 1e-4) {
        tipAngles.add(Math.round(Math.atan2(y, x) * 100));
      }
    }
    expect(tipAngles.size).toBe(5);
    mesh.dispose();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });

  it('#5/#6/#7/#8/#14/#15/#16/#17 wiring guards in main.ts and finaleSession.ts', () => {
    const mainSrc = readFileSync(join(process.cwd(), 'src/quest/main.ts'), 'utf8');
    const fsSrc = readFileSync(join(process.cwd(), 'src/quest/finale/finaleSession.ts'), 'utf8');
    expect(mainSrc).toContain("const shouldPauseClock = paused || prewarmRun.state === 'running';");
    expect(mainSrc).toContain('clock.setPaused(shouldPauseClock, resumeNeedsNeutral);');
    expect(mainSrc).toContain('PREWARM_DEADLINE_MS');
    expect(mainSrc).toContain("if (finaleSession.stage !== 'idle') finaleSession.exit();");
    expect(mainSrc).toContain("placeSession.withGameplayRig(placeSession.holder ?? 'gameplay', poseTableRig);");
    expect(mainSrc).not.toMatch(/function onSessionEnd[\s\S]{0,80}clearPendingWinBreath/);
    expect(fsSrc).toContain('new THREE.DirectionalLight(0xffffff, 0)');
    expect(fsSrc).toContain('instancedStandIn(m.geometry, m.material');
    expect(fsSrc).toContain('materialTextures(scene)');
    expect(fsSrc).toContain('this.deps.isReducedMotion() || this.deps.isPassthrough()');
  });
});
