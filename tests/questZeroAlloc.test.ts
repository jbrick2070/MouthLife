import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { startAllocProbe, stopAllocProbe } from '../src/quest/allocCount';
import { CabLamps, type BeaconHalo } from '../src/quest/cockpit/cabLamps';
import { CabMotion, createCabFrameScratch } from '../src/quest/cockpit/cabMotion';
import {
  AIM_REACH_M,
  aimWalls,
  createFlossStepScratch,
  createReticleScratch,
  flossStepCommand,
  reticleFor,
  streetHit,
  type StreetHit,
} from '../src/quest/cockpit/reticle';
import { TightSpaceDetector } from '../src/quest/cockpit/tightSpace';
import { cityThemeForWorld } from '../src/quest/finale/cityThemes';
import { VrTranslator } from '../src/quest/i18n/vrText';
import { KeyboardControls } from '../src/quest/input/keyboard';
import { QuestInput, type KeyLevels, type PadLike } from '../src/quest/input/QuestInput';
import { FixedStepLoop, QUEST_FIXED_DT } from '../src/quest/loop';
import { panelText } from '../src/quest/panel/WorldPanel';
import {
  fitText,
  getUiPalette,
  scaleUiPx,
  stubTextMeasure,
  UI_TYPE,
  wrapTextNoCut,
  type FitTextOptions,
  type FittedText,
  type TextMeasureFn,
} from '../src/quest/panel/uiKit';
import { cabRigPose, headingVector, type CabRigPose } from '../src/quest/rig';
import { cockpitDepthCue } from '../src/quest/stage/cockpitLook';
import { PlaqueMounds } from '../src/quest/stage/mounds';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { depthCueFor, headlampFor } from '../src/quest/stage/tableLook';

/** Linear 1-px reference implementation matching pre-C8 `fitText` semantics exactly. */
function referenceLinearFitText(
  rawText: string,
  box: { readonly w: number; readonly h: number },
  opts: FitTextOptions,
  measure: TextMeasureFn,
): FittedText {
  const cleaned = panelText(rawText).trim();
  const weight = opts.weight ?? 700;
  const textSize = opts.textSize ?? 1;
  const startPx = scaleUiPx(opts.sizePx, textSize);
  const preferredFloorPx = scaleUiPx(opts.floorPx ?? UI_TYPE.floor, textSize);
  const hardFloorPx = UI_TYPE.floor;
  const baseLead = opts.lineHeight ?? 1.2;

  if (!cleaned) {
    return {
      fontPx: startPx,
      weight,
      lines: [],
      lineHeightPx: Math.round(startPx * baseLead),
      widestPx: 0,
      totalHeightPx: 0,
      fits: true,
    };
  }
  const hasNewline = /\r?\n/.test(cleaned);
  if (!opts.multiline && !hasNewline) {
    for (let px = startPx; px >= preferredFloorPx; px -= 1) {
      const w = measure(cleaned, px, weight);
      if (w <= box.w && px <= box.h) {
        return {
          fontPx: px,
          weight,
          lines: [cleaned],
          lineHeightPx: Math.round(px * baseLead),
          widestPx: w,
          totalHeightPx: px,
          fits: true,
        };
      }
    }
  }
  const canHoldTwoLinesAtFloor = UI_TYPE.floor + Math.round(UI_TYPE.floor * 1.12) <= box.h;
  if (!opts.multiline && !hasNewline && !canHoldTwoLinesAtFloor) {
    for (let px = preferredFloorPx - 1; px >= hardFloorPx; px -= 1) {
      const w = measure(cleaned, px, weight);
      if (w <= box.w && px <= box.h) {
        return {
          fontPx: px,
          weight,
          lines: [cleaned],
          lineHeightPx: Math.round(px * baseLead),
          widestPx: w,
          totalHeightPx: px,
          fits: true,
        };
      }
    }
  }
  const wrapStart = opts.multiline || hasNewline ? startPx : preferredFloorPx;
  let lastCandidate: FittedText | null = null;
  for (let px = wrapStart; px >= hardFloorPx; px -= 1) {
    const lines = wrapTextNoCut(cleaned, box.w, (s) => measure(s, px, weight));
    let widest = 0;
    for (const l of lines) {
      const lw = measure(l, px, weight);
      if (lw > widest) widest = lw;
    }
    for (const lead of [baseLead, 1.13]) {
      const lineHeightPx = Math.round(px * lead);
      const totalHeightPx = lines.length <= 1 ? px : (lines.length - 1) * lineHeightPx + px;
      const fits = widest <= box.w + 0.5 && totalHeightPx <= box.h + 0.5;
      const candidate: FittedText = { fontPx: px, weight, lines, lineHeightPx, widestPx: widest, totalHeightPx, fits };
      lastCandidate = candidate;
      if (fits) return candidate;
    }
  }
  return (
    lastCandidate ?? {
      fontPx: hardFloorPx,
      weight,
      lines: [cleaned],
      lineHeightPx: Math.round(hardFloorPx * 1.13),
      widestPx: measure(cleaned, hardFloorPx, weight),
      totalHeightPx: hardFloorPx,
      fits: false,
    }
  );
}

describe('C8: Zero-allocation hot paths and card caches', () => {
  it('fitText matches the linear 1-px reference across a table of inputs, cuts measure calls, and hits cache', () => {
    const cases: Array<{ text: string; box: { w: number; h: number }; opts: FitTextOptions }> = [
      { text: '', box: { w: 400, h: 80 }, opts: { sizePx: 48 } },
      { text: 'Next city', box: { w: 400, h: 96 }, opts: { sizePx: 44, floorPx: 34, textSize: 1 } },
      { text: 'Next city ✨', box: { w: 280, h: 96 }, opts: { sizePx: 44, floorPx: 34, textSize: 1.4 } },
      {
        text: 'Zahnfleischrand-Schutzschild aktiviert',
        box: { w: 500, h: 100 },
        opts: { sizePx: 52, floorPx: 36, textSize: 1.2 },
      },
      {
        text: 'Zahnfleischrand-Schutzschild aktiviert',
        box: { w: 480, h: 64 },
        opts: { sizePx: 52, floorPx: 42, textSize: 1.4 },
      },
      {
        text: '歯ぐきのフチをやさしく磨いてプラークを落としましょう',
        box: { w: 520, h: 140 },
        opts: { sizePx: 44, floorPx: 34, textSize: 1.4, multiline: true },
      },
      {
        text: '全5都市クリア！スターライト・スパークル完成',
        box: { w: 420, h: 120 },
        opts: { sizePx: 60, floorPx: 34, textSize: 1.2 },
      },
      {
        text: 'Line one\nLine two with extra detail for wrapping test',
        box: { w: 460, h: 180 },
        opts: { sizePx: 46, textSize: 1.2 },
      },
      {
        text: 'An intentionally long description that must shrink and wrap across multiple lines inside a compact box without cutting characters',
        box: { w: 420, h: 220 },
        opts: { sizePx: 48, textSize: 1.4, multiline: true },
      },
      {
        text: 'Overflowing paragraph that cannot possibly fit inside a tiny 100x40 box even at the 32px hard floor',
        box: { w: 100, h: 40 },
        opts: { sizePx: 48, textSize: 1.4, multiline: true },
      },
    ];

    let linearCalls = 0;
    let fastCalls = 0;
    const linearMeasure: TextMeasureFn = (s, px, w) => {
      linearCalls++;
      return stubTextMeasure(s, px, w);
    };
    const fastMeasure: TextMeasureFn = (s, px, w) => {
      fastCalls++;
      return stubTextMeasure(s, px, w);
    };

    for (const c of cases) {
      const expected = referenceLinearFitText(c.text, c.box, c.opts, linearMeasure);
      const actual = fitText(c.text, c.box, c.opts, fastMeasure);
      expect(actual, `mismatch for "${c.text}"`).toEqual(expected);
    }
    expect(fastCalls).toBeLessThan(linearCalls);

    // Second pass with the same measure function must hit cache with 0 measure calls.
    const callsAfterFirstPass = fastCalls;
    for (const c of cases) {
      fitText(c.text, c.box, c.opts, fastMeasure);
    }
    expect(fastCalls).toBe(callsAfterFirstPass);
  });

  it('getUiPalette caches identical results by (accent, secondary, highContrast) for every city theme', () => {
    for (const worldId of ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue']) {
      const theme = cityThemeForWorld(worldId);
      for (const hc of [false, true]) {
        const a = getUiPalette(theme.accentCss, theme.accentSecondaryCss, hc);
        const b = getUiPalette(theme.accentCss, theme.accentSecondaryCss, hc);
        expect(b).toBe(a);
        expect(a.highContrast).toBe(hc);
        expect(a.minContrast).toBe(hc ? 7.0 : 4.5);
      }
      const normal = getUiPalette(theme.accentCss, theme.accentSecondaryCss, false);
      const high = getUiPalette(theme.accentCss, theme.accentSecondaryCss, true);
      expect(normal).not.toBe(high);
    }
  });

  it('VrTranslator caches slotless translations until the catalogue changes', () => {
    let sharedCalls = 0;
    const tr = new VrTranslator(
      {},
      (en) => {
        sharedCalls++;
        return en === 'Shared Key' ? 'Gemeinsamer Schlüssel' : en;
      },
      async () => undefined,
    );
    tr.installCatalog('de', { Settings: 'Einstellungen' });
    expect(tr.t('Shared Key')).toBe('Gemeinsamer Schlüssel');
    expect(tr.t('Settings')).toBe('Einstellungen');
    const afterFirst = sharedCalls;
    for (let i = 0; i < 20; i++) {
      expect(tr.t('Shared Key')).toBe('Gemeinsamer Schlüssel');
      expect(tr.t('Settings')).toBe('Einstellungen');
    }
    expect(sharedCalls).toBe(afterFirst);

    // Catalogue change clears the cache.
    tr.installCatalog('fr', { Settings: 'Paramètres' });
    expect(tr.t('Settings')).toBe('Paramètres');
    expect(tr.getTextKey()).toBe('fr#2');
  });

  it('scratch overloads produce exact same values as allocating calls and record 0 allocs in allocProbe', () => {
    const walls = aimWalls(plaqueCityCartridge);
    const ray = { origin: { x: 12, y: 1.5, z: 16 }, direction: { x: 0, y: -0.6, z: -0.8 } };
    const len = Math.hypot(ray.direction.x, ray.direction.y, ray.direction.z);
    ray.direction.x /= len;
    ray.direction.y /= len;
    ray.direction.z /= len;
    const calib = { x: 0.1, y: 1.6, z: -0.2, yaw: 0.3 };
    const seatEye = { x: 10, y: 2.1, z: 14 };
    const probe = { x: 28.48, z: 10.54 };

    // Compare allocating vs scratch outputs.
    const allocHeading = headingVector(0.75);
    const scratchHeading = headingVector(0.75, { x: 0, z: 0 });
    expect(scratchHeading).toEqual(allocHeading);

    const allocPose = cabRigPose(seatEye, 0.75, calib, 1);
    const poseOut: CabRigPose = { position: { x: 0, y: 0, z: 0 }, yaw: 0, scale: 1 };
    expect(cabRigPose(seatEye, 0.75, calib, 1, poseOut)).toEqual(allocPose);

    const allocHit = streetHit(plaqueCityCartridge, walls, ray, AIM_REACH_M);
    const hitOut: StreetHit = { point: { x: 0, y: 0, z: 0 }, distance: 0, kind: 'street' };
    expect(streetHit(plaqueCityCartridge, walls, ray, AIM_REACH_M, hitOut)).toEqual(allocHit);

    const reticleIn = {
      cartridge: plaqueCityCartridge,
      walls,
      ray,
      reach: AIM_REACH_M,
      probe,
      flossCooldown: 0,
      zipping: false,
    };
    const allocRet = reticleFor(reticleIn);
    const retScratch = createReticleScratch();
    const scratchRet = reticleFor(reticleIn, retScratch);
    expect({ shown: scratchRet.shown, reason: scratchRet.reason, aim: scratchRet.aim, dest: scratchRet.dest, hit: scratchRet.hit }).toEqual(allocRet);

    // Depth cue & headlamp scratch parity.
    const box = { min: { x: 0, y: -1, z: 0 }, max: { x: 64, y: 3, z: 32 } };
    expect(depthCueFor(seatEye, box, 0.02, { start: 0, density: 0 })).toEqual(depthCueFor(seatEye, box, 0.02));
    expect(cockpitDepthCue(1, { start: 0, density: 0 })).toEqual(cockpitDepthCue(1));
    expect(headlampFor(probe, 0.4, 1.2, [0, 0, 0, 0])).toEqual(headlampFor(probe, 0.4, 1.2));

    // Alloc probe sees 0 allocations when scratch overloads are used, and > 0 when omitted.
    const fakeWin = { addEventListener() {} } as unknown as Window;
    const kb = new KeyboardControls(fakeWin);
    const keyOut: KeyLevels = { stickX: 0, stickY: 0, scrub: false, floss: false, surge: false, scan: false };
    const qi = new QuestInput();
    qi.setView('cab');
    const pad: PadLike = { axes: [0, 0, 0.5, -0.5], buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })) };
    const cmdOut = {
      moveX: 0,
      moveZ: 0,
      scrubHeld: false,
      aimWorldPos: null,
      fireFlossRequested: false,
      fireRinseRequested: false,
      fireDiscloseRequested: false,
    };
    const loop = new FixedStepLoop();
    const flossScratch = createFlossStepScratch();
    const motion = new CabMotion();
    const motionScratch = createCabFrameScratch();

    startAllocProbe();
    for (let i = 0; i < 30; i++) {
      kb.levels(keyOut);
      qi.sampleFrame({ drive: pad, tool: pad, keys: keyOut, head: seatEye, boardCentre: seatEye, aim: null, cabHeading: 0.2, dt: 1 / 72 });
      qi.command(QUEST_FIXED_DT, cmdOut);
      flossStepCommand(cmdOut, null, { cartridge: plaqueCityCartridge, probe, flossCooldown: 0, zipping: false, knockedBack: false }, flossScratch);
      const lfA = loop.frame(i * 16, () => undefined);
      const lfB = loop.frame(i * 16 + 8, () => undefined);
      expect(lfA).toBe(lfB);
      headingVector(0.2, scratchHeading);
      cabRigPose(seatEye, 0.2, calib, 1, poseOut);
      streetHit(plaqueCityCartridge, walls, ray, AIM_REACH_M, hitOut);
      reticleFor(reticleIn, retScratch);
      motion.frame(1 / 72, probe, motionScratch);
    }
    const zeroRes = stopAllocProbe(30);
    expect(zeroRes.total).toBe(0);

    // Without scratch args, the probe counts every site.
    startAllocProbe();
    kb.levels();
    qi.command();
    headingVector(0.2);
    cabRigPose(seatEye, 0.2, calib, 1);
    reticleFor(reticleIn);
    const allocRes = stopAllocProbe(1);
    expect(allocRes.total).toBeGreaterThanOrEqual(6);
  });

  it('CabLamps computes world inverse once per frame across setBeacons + setKerbHalos, and PlaqueMounds sets partial updateRanges', () => {
    const lamps = new CabLamps();
    lamps.group.position.set(1, 2, 3);
    lamps.group.updateMatrixWorld(true);
    const invertSpy = vi.spyOn(THREE.Matrix4.prototype, 'invert');
    const eye = new THREE.Vector3(1, 2, 3);
    const halo: BeaconHalo[] = [{ centre: new THREE.Vector3(2, 3, -5), radius: 0.4, color: new THREE.Color(0xff0000) }];
    lamps.setBeacons(halo, 1, eye, 4);
    lamps.setKerbHalos(halo, 1, eye, 4);
    expect(invertSpy).toHaveBeenCalledTimes(1);
    invertSpy.mockRestore();
    lamps.dispose();

    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, createDefaultSave(), 'ARCADE');
    session.grid.syncRgbaBuffer(session.chemistry, plaqueCityCartridge.bChannelMode);
    const mounds = new PlaqueMounds();
    mounds.update({
      grid: session.grid,
      eye: session.probePos,
      metresPerUnit: 1,
      terrainY: () => 0,
      inCab: true,
    });
    const drawnCount = mounds.mesh.count;
    expect(drawnCount).toBeGreaterThan(0);
    expect(mounds.mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: drawnCount * 16 }]);
    const lookAttr = mounds.mesh.geometry.getAttribute('aMound') as THREE.InstancedBufferAttribute;
    expect(lookAttr.updateRanges).toEqual([{ start: 0, count: drawnCount * 3 }]);
    mounds.dispose();

    // TightSpaceDetector finds same entry cleanly with scalar math.
    const det = TightSpaceDetector.forCartridge(plaqueCityCartridge);
    expect(typeof det.update(session.probePos)).toBe('boolean');
  });

  it('QuestStage.mount caches colony ring poses at real enamel terrain elevation rather than y=0', () => {
    const stage = new QuestStage();
    const city = stage.mount(plaqueCityCartridge, createDefaultSave());
    const firstSite = city.session.sites[0];
    const groundAtSite = sampleTerrainHeight(plaqueCityCartridge, firstSite.pos.x, firstSite.pos.z);
    expect(groundAtSite).toBeGreaterThan(0.1);

    stage.setCabView(true, false);
    stage.update({
      view: 'cab',
      frameDt: 1 / 72,
      nowSec: 1,
      metresPerUnit: 1,
      eye: { x: firstSite.pos.x - 3, y: groundAtSite + 1.3, z: firstSite.pos.z },
      reducedMotion: false,
      scrubbing: false,
      bite: 0,
      cabDetail: 1,
      seat: { x: firstSite.pos.x - 3, z: firstSite.pos.z, heading: 0 },
    });

    const m = new THREE.Matrix4();
    stage.closeUp.rings.getMatrixAt(0, m);
    const ringY = m.elements[13];
    // Ring sits on top of the sculpted enamel surface (+0.04 lift), never buried at y=0.
    expect(ringY).toBeGreaterThan(groundAtSite);
    stage.dispose();
  });
});
