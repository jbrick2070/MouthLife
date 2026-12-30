import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { eraseQuestSave, QUEST_ERASED_SUBKEYS } from '../src/quest/eraseSave';
import { cabReliefLoaded, cabReliefUniforms, loadCabRelief, publishCabRelief, resetCabReliefForTest } from '../src/quest/cockpit/cabRelief';
import { FinalePlaques } from '../src/quest/finale/FinalePlaques';
import { FinaleSong } from '../src/quest/finale/finaleSong';
import { formatFirstRunPauseLine, formatZipGlidePrompt, formatZipReadyPrompt } from '../src/quest/input/controlLabels';
import { createFingerOwnership, createPokeState, stepOwnedPoke } from '../src/quest/input/poke';
import { PointerRayController } from '../src/quest/input/pointerRay';
import { InputRouter, PinchGesture } from '../src/quest/input/router';
import { loadPlaqueFilm, plaqueFilmUniforms, publishPlaqueFilm, resetPlaqueFilmForTest } from '../src/quest/stage/plaqueFilm';
import { OverlayCard } from '../src/quest/panel/OverlayCard';
import { TableHandBar } from '../src/quest/panel/TableHandBar';
import { memoryStorage } from '../src/quest/save';
import { ENDING_TIMES, FINALE_TIMES } from '../src/config/cityFinale';

function read(rel: string): string {
  return readFileSync(join(process.cwd(), rel), 'utf8');
}

describe('Whole-repo agy VR fixes', () => {
  it('#1: OverlayCard.hitTest normalizes ray direction under Table scale (~58.18)', () => {
    const fakeCtx = new Proxy(
      { measureText: () => ({ width: 80 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) },
      { get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : () => {}) },
    );
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
    try {
      const card = new OverlayCard();
      // Place the card inside a scaled parent simulating Table/Passthrough view (rig.scale = 58.18).
      const room = new THREE.Group();
      room.scale.setScalar(58.18);
      room.add(card.mesh);
      card.mesh.position.set(0, 0, -1.2);
      card.mesh.scale.setScalar(0.76);
      card.showPause({
        cityId: 'world_1',
        cityTitle: 'Toronto',
        buttons: [{ id: 'resume', label: 'Resume' }],
        selectedIndex: 0,
        pointer: null,
        confirmRestart: false,
      });
      card.mesh.visible = true;
      room.updateMatrixWorld(true);

      // Ray starting 1.0 m away in room space (58.18 world units, scaled unit dir in cartridge space).
      const worldOrigin = new THREE.Vector3(0, 0, -0.2).applyMatrix4(room.matrixWorld);
      const hit = card.hitTest({
        origin: { x: worldOrigin.x, y: worldOrigin.y, z: worldOrigin.z },
        direction: { x: 0, y: 0, z: -1 },
      });
      expect(hit).not.toBeNull();
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('#3: FinaleSong.sync stops an already-playing track once partT >= songLimit', () => {
    const stopFinaleTrack = vi.fn();
    const playFinaleTrack = vi.fn();
    const song = new FinaleSong({
      hasFinaleTrack: () => true,
      playFinaleTrack,
      stopFinaleTrack,
    });
    song.decide(0, 'city');
    song.sync({ part: 'city', partT: 5, waiting: false, paused: false, away: false });
    expect(playFinaleTrack).toHaveBeenCalledTimes(1);
    expect(stopFinaleTrack).toHaveBeenCalledTimes(0);

    song.sync({ part: 'city', partT: FINALE_TIMES.end + 0.1, waiting: false, paused: false, away: false });
    expect(stopFinaleTrack).toHaveBeenCalledTimes(1);

    song.decide(-1, 'ending');
    song.sync({ part: 'ending', partT: 10, waiting: false, paused: false, away: false });
    expect(playFinaleTrack).toHaveBeenCalledTimes(2);
    song.sync({ part: 'ending', partT: ENDING_TIMES.songEnd + 0.1, waiting: false, paused: false, away: false });
    expect(stopFinaleTrack).toHaveBeenCalledTimes(2);
  });

  it('FinaleSong: a skip in the opening flight to an ending without a song gives the game music back, once', () => {
    const stopFinaleTrack = vi.fn();
    const playFinaleTrack = vi.fn();
    const song = new FinaleSong({ hasFinaleTrack: (i) => i >= 0, playFinaleTrack, stopFinaleTrack });
    song.decide(0, 'city+ending');
    song.sync({ part: 'city', partT: -8, waiting: false, paused: false, away: false });
    expect(stopFinaleTrack).not.toHaveBeenCalled();
    song.sync({ part: 'ending', partT: 0, waiting: false, paused: false, away: false });
    song.sync({ part: 'ending', partT: 0.1, waiting: false, paused: false, away: false });
    expect(playFinaleTrack).not.toHaveBeenCalled();
    expect(stopFinaleTrack).toHaveBeenCalledTimes(1);
    expect(stopFinaleTrack.mock.calls[0]?.[1] ?? false).toBe(false);
  });

  it('FinaleSong: the ride flies on after the city song; an ending without a song then gives the game music back, once', () => {
    const stopFinaleTrack = vi.fn();
    const song = new FinaleSong({ hasFinaleTrack: (i) => i >= 0, playFinaleTrack: vi.fn(), stopFinaleTrack });
    song.decide(0, 'city+ending');
    song.sync({ part: 'city', partT: 1, waiting: false, paused: false, away: false });
    song.sync({ part: 'city', partT: FINALE_TIMES.end + 1, waiting: false, paused: false, away: false });
    expect(stopFinaleTrack.mock.calls).toEqual([[0.25, true]]); // the rings fly in silence, on purpose
    song.sync({ part: 'ending', partT: 0, waiting: false, paused: false, away: false });
    song.sync({ part: 'ending', partT: 0.1, waiting: false, paused: false, away: false });
    expect(stopFinaleTrack).toHaveBeenCalledTimes(2);
    expect(stopFinaleTrack.mock.calls[1]?.[1] ?? false).toBe(false);
  });

  it('#9: PinchGesture seeds prev on first finite handPos and rotates displacement by -calibYaw', () => {
    const pinch = new PinchGesture();
    const src = {};
    // Start with neither handPos nor pose.
    pinch.onSelectStart(src, null, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], null, 0, () => 'free');
    // First tracked sample at a large reference offset must NOT slam stick to +-1.
    pinch.frame({ x: 0.5, y: 1.2, z: -0.8 }, 0.05, Math.PI / 2);
    expect(pinch.stickX).toBe(0);
    expect(pinch.stickY).toBe(0);

    // Move +0.08 m along ref +X while player is turned +90° (calibYaw = +pi/2 => cab forward is -X, cab right is -Z).
    // Moving ref +Z corresponds to cab -X; moving ref +X corresponds to cab +Z.
    pinch.frame({ x: 0.5, y: 1.2, z: -0.72 }, 0.1, Math.PI / 2);
    expect(pinch.stickX).toBeLessThan(-0.9);
    expect(Math.abs(pinch.stickY)).toBeLessThan(0.05);
  });

  it('#11: PointerRayController tracks hover memory per ray id so same-hand rays do not thrash', () => {
    const scene = new THREE.Scene();
    const ctrl = new PointerRayController(scene);
    const onHoverTick = vi.fn();
    const stepOnce = () =>
      ctrl.step({
        hostScene: scene,
        canPoint: true,
        inFlight: false,
        away: false,
        modality: 'controllers',
        leadingHand: 'right',
        worldUnitsPerMetre: 1,
        renderOrder: 10,
        rays: [
          { id: 1, hand: 'right', origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: -1 }, selecting: false, justSelected: false },
          { id: 2, hand: 'right', origin: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 }, selecting: false, justSelected: false },
        ],
        inspectRay: (ray, out) => {
          if (ray.id === 1) {
            out.distanceWorld = 1;
            out.targetScope = 1;
            out.targetIndex = 2;
          } else {
            out.distanceWorld = null;
            out.targetScope = 0;
            out.targetIndex = -1;
          }
        },
        onHoverTick,
      });

    stepOnce();
    stepOnce();
    stepOnce();
    stepOnce();
    expect(onHoverTick).not.toHaveBeenCalled();
  });

  it('#12: TableHandBar.place uses YXZ Euler order', () => {
    const fakeCtx = new Proxy(
      { measureText: () => ({ width: 40 }) },
      { get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : () => {}) },
    );
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
    try {
      const bar = new TableHandBar();
      bar.place({ x: 0, y: 1.2, z: 0, yaw: Math.PI / 2 }, 0.6);
      expect(bar.mesh.rotation.order).toBe('YXZ');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('#15: eraseQuestSave restores QUEST_ERASED_SUBKEYS if eraseScopedSave fails', () => {
    const storage = memoryStorage();
    for (const k of QUEST_ERASED_SUBKEYS) {
      storage.setItem(`mouthlife.vr.${k}`, 'saved-value');
    }
    const ok = eraseQuestSave({ eraseScopedSave: () => false }, 1000, storage);
    expect(ok).toBe(false);
    for (const k of QUEST_ERASED_SUBKEYS) {
      expect(storage.getItem(`mouthlife.vr.${k}`)).toBe('saved-value');
    }
  });

  it('#37: controlLabels handle gaze modality without controller strings', () => {
    const gazeNames = {
      key: 'gaze:default',
      inputKind: 'gaze' as const,
      driveHand: 'left' as const,
      toolHand: 'right' as const,
      oneHanded: false,
      steer: 'Move',
      scrub: 'Pinch',
      floss: 'Quick pinch',
      surge: 'Surge',
      scan: 'Scan',
      turn: 'Turn',
      confirm: 'Pinch',
      back: 'Back',
      skip: 'Skip',
      views: 'X',
      map: 'Y',
      driveStick: 'Left Stick' as const,
      pauseButton: null,
    };
    expect(formatZipReadyPrompt(gazeNames)).toBe('Quick pinch to Floss Zip!');
    expect(formatZipGlidePrompt(gazeNames)).toBe('Quick pinch to glide into the gap');
    expect(formatFirstRunPauseLine(gazeNames)).toBe('Look for || on the dash to pause.');
  });

  it('#39: stepOwnedPoke clears lockedButton when tracking is lost', () => {
    const own = createFingerOwnership();
    const state = createPokeState();
    const bounds = { halfW: 0.05, halfH: 0.05, touchZ: 0.004, releaseZ: 0.015 };
    stepOwnedPoke(own, 3, state, { x: 0, y: 0, z: 0.03 }, bounds, 0.016);
    stepOwnedPoke(own, 3, state, { x: 0, y: 0, z: 0 }, bounds, 0.016);
    expect(own.lockedButton).toBe(3);
    stepOwnedPoke(own, 3, state, null, bounds, 0.016);
    expect(own.lockedButton).toBe(-1);
  });

  it('#2/#4/#5/#6/#7/#8/#10/#13/#14/#15/#25/#26/#33/#34/#35/#36/#38/#40-#46 wiring guards', () => {
    const ride = read('src/quest/finale/RideWorld.ts');
    expect(ride).toContain('private readonly tooth: THREE.InstancedMesh;');
    expect(ride).toContain('place.open ? `${place.model}:open:${place.open}/${place.size}` : place.model');
    expect(ride).toContain('if (!this.look.space) this.mirror.setMatrixAt(i, this.m);');

    const fs = read('src/quest/finale/finaleSession.ts');
    expect(fs).toContain('this.restoreRigToGameplay();\n      this.stage = \'curtain\';');
    expect(fs).toContain('const compilePromise = ready.then(() => {\n        if (gen !== this.gen) return;');

    const stage = read('src/quest/stage/QuestStage.ts');
    expect(stage).toContain('if ((o as THREE.InstancedMesh).isInstancedMesh) seen.add(o as THREE.InstancedMesh);');
    expect(stage).toContain('this.propFrame.grid = null as unknown as MoundGrid;');
    expect(stage).toContain('this.entityModelFrame.session = null as unknown as WorldSession;');

    const router = read('src/quest/input/router.ts');
    expect(router).toContain('const driveHandActive = driveHandState.tracked || (driveHandState.palm.valid && driveHandState.gloveAlpha > 0.01);');
    expect(router).toContain("else if (this.seenTransient || this.pinch.isActive || this.pinch.flossPulse || this.pinch.cardReleasePulse) this.out.modality = 'gaze';");
    expect(router).toContain("slot.hand = 'none';");
    expect(router).toContain('this.currentToolRay = toolCtrlRay ?? (otherSide === toolHand ? otherHandRay : null);');

    const main = read('src/quest/main.ts');
    expect(main).toContain('enteredVrOnce = false;');
    expect(main).toContain('!(overlay.mode === \'none\' && (prologueWorld.isActive || homeWorld.isActive))');
    // Each also stays dark while its sky is on its way (tests/questPlaceSky.test.ts).
    expect(main).toContain('const recenterLvl = recenterFade.frame(frameDt, !prologueNeedsRecenter && !prologueWorld.awaitsSky);');
    expect(main).toContain('const recenterLvl = recenterFade.frame(frameDt, !homeNeedsRecenter && !homeWorld.awaitsSky);');
    expect(main).toContain('lastCoachStep = null;');
    expect(main).toContain('showCity(worldId);\n    recenterFade.trigger();');
    expect(main).toContain("mountChoice(choice, 'acidRush');\n    recenterFade.trigger();");

    const sw = read('src/quest/offlineWorker.js');
    expect(sw).toContain('bundles.length === 0 || missing.length > 0');
    expect(sw).toContain("reqPath.includes('/assets/')");
    expect(sw).toContain('!res || res.status !== 200 || res.redirected');

    const plaques = read('src/quest/finale/FinalePlaques.ts');
    expect(plaques).toContain("vrT('{0}: View • Still', viewsButton)");
    expect(plaques).toContain("vrT('{0}: View • Flight', viewsButton)");

    const prologue = read('src/quest/places/PrologueWorld.ts');
    expect(prologue).toContain('this.beatIdx === 1 && this.hitTestSample(ray) >= 0');
    expect(prologue).toContain('this.crystalBaseLocal.lerp(this.crystalHomeLocal');

    const relief = read('src/quest/cockpit/cabRelief.ts');
    expect(relief).toContain('prevImg?.close?.();');
    expect(relief).toContain('(loadedTexture.image as ImageBitmap | null)?.close?.();');

    const overlay = read('src/quest/panel/overlayController.ts');
    expect(overlay).toContain("this.mode === 'cities' && this.citiesReturnMode !== 'victory'");
    expect(overlay).toContain("} else if (this.mode === 'cities') {");
  });

  it('Astra follow-up behavioral #3/#4: router headRefScratch, PointerRay meshes, and PinchGesture prev zero on loss/reset', () => {
    const pinch = new PinchGesture();
    const src = {};
    pinch.onSelectStart(src, null, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], { x: 0.4, y: 1.3, z: -0.7 }, 0, () => 'free');
    pinch.frame(null, 0.2, 0);
    const pInt = pinch as unknown as { prevX: number; prevY: number; prevZ: number; hasPrev: boolean };
    expect(pInt.prevX).toBe(0);
    expect(pInt.prevY).toBe(0);
    expect(pInt.prevZ).toBe(0);
    expect(pInt.hasPrev).toBe(false);

    const scene = new THREE.Scene();
    const ctrl = new PointerRayController(scene);
    ctrl.step({
      hostScene: scene,
      canPoint: true,
      inFlight: false,
      away: false,
      modality: 'controllers',
      leadingHand: 'right',
      worldUnitsPerMetre: 1,
      renderOrder: 10,
      rays: [{ id: 1, hand: 'right', origin: { x: 2, y: 3, z: -4 }, direction: { x: 0, y: 0, z: -1 }, selecting: false, justSelected: false }],
      inspectRay: (_r, out) => {
        out.distanceWorld = 1.5;
        out.targetScope = 0;
        out.targetIndex = -1;
      },
      onHoverTick: () => {},
    });
    expect(ctrl.meshes[0].position.x).toBe(2);
    ctrl.hide();
    expect(ctrl.meshes[0].position.x).toBe(0);
    expect(ctrl.meshes[0].position.y).toBe(0);
    expect(ctrl.meshes[0].position.z).toBe(0);
    expect(ctrl.meshes[0].scale.z).toBe(0);
  });

  it('Astra follow-up behavioral #2/#9/#15/#16/#26/N2-N6: finaleSong keepSilence, cached isFirstRunSave, and wiring guards', () => {
    const stopFinaleTrack = vi.fn();
    const song = new FinaleSong({
      hasFinaleTrack: () => true,
      playFinaleTrack: vi.fn(),
      stopFinaleTrack,
    });
    song.decide(0, 'city');
    song.sync({ part: 'city', partT: 1, waiting: false, paused: false, away: false });
    song.sync({ part: 'city', partT: FINALE_TIMES.end + 0.1, waiting: false, paused: false, away: false });
    expect(stopFinaleTrack).toHaveBeenCalledWith(0.25, true);

    const routerSrc = read('src/quest/input/router.ts');
    expect(routerSrc).toContain('this.headRefScratch.x = 0;\n      this.headRefScratch.y = 0;\n      this.headRefScratch.z = 0;\n      this.hasHeadRef = false;');

    const main = read('src/quest/main.ts');
    expect(main).toContain('homeWorld.guardInput();\n        prologueWorld.guardInput();');
    expect(main).toContain('const expiredGen = ++prewarmRun.gen;');
    expect(main).toContain('let rushSaveWriteFailed = false;');
    expect(main).toContain('let replayingPrologue = false;');
    expect(main).toContain('openHome(wasReplay && hasUnfinishedRun());');
    expect(main).toContain('prologueLeftHandScratch.pos.x = prologueLeftHandScratch.pos.y = prologueLeftHandScratch.pos.z = 0;');
    expect(main).toContain('strandAnchorScratch.x = strandAnchorScratch.y = strandAnchorScratch.z = 0;');
    expect(main).toContain('gazeFlightSkipLeftSec = 0.65;');

    const fs = read('src/quest/finale/finaleSession.ts');
    expect(fs).toContain('private readonly directorInputScratch = { bHeld: false, xHeld: false, aHeld: false };');
    expect(fs).toContain('private readonly celebrateOptsScratch = { won: true, roomShowing: false, still: false };');

    const pw = read('src/quest/places/PrologueWorld.ts');
    expect(pw).toContain('this.crystalBaseLocal.copy(this.crystalHomeLocal);');
  });

  it('Astra delta behavioral #3: releaseLatches clears headRef, PointerRay.hide zeroes cached matrices, hitTestPill zeroes scratches', () => {
    const router = new InputRouter();
    const identityMat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    router.beginFrame(0.016, true, { x: 1.2, y: 1.6, z: -0.9 });
    const rInt = router as unknown as { headRefScratch: { x: number; y: number; z: number }; hasHeadRef: boolean };
    expect(rInt.hasHeadRef).toBe(true);
    expect(rInt.headRefScratch.x).toBeCloseTo(1.2);
    router.releaseLatches();
    expect(rInt.hasHeadRef).toBe(false);
    expect(rInt.headRefScratch).toEqual({ x: 0, y: 0, z: 0 });
    router.beginFrame(0.016, true, { x: 2.0, y: 1.5, z: -0.4 });
    router.beginFrame(0.016, false, null);
    expect(rInt.hasHeadRef).toBe(false);
    expect(rInt.headRefScratch).toEqual({ x: 0, y: 0, z: 0 });
    expect(read('src/quest/main.ts')).toContain('if (viewer && !(presenting && life.isAway))');

    const scene = new THREE.Scene();
    const ctrl = new PointerRayController(scene);
    ctrl.step({
      hostScene: scene,
      canPoint: true,
      inFlight: false,
      away: false,
      modality: 'controllers',
      leadingHand: 'right',
      worldUnitsPerMetre: 1,
      renderOrder: 10,
      rays: [{ id: 1, hand: 'right', origin: { x: 3, y: 4, z: -5 }, direction: { x: 0, y: 0, z: -1 }, selecting: false, justSelected: false }],
      inspectRay: (_r, out) => {
        out.distanceWorld = 2;
        out.targetScope = 0;
        out.targetIndex = -1;
      },
      onHoverTick: () => {},
    });
    ctrl.meshes[0].updateMatrixWorld(true);
    expect(ctrl.meshes[0].matrixWorld.elements[12]).toBe(3);
    ctrl.hide();
    expect(ctrl.meshes[0].matrixWorld.elements[12]).toBe(0);
    expect(ctrl.meshes[0].matrixWorld.elements[13]).toBe(0);
    expect(ctrl.meshes[0].matrixWorld.elements[14]).toBe(0);

    const fakeCtx = new Proxy(
      { measureText: () => ({ width: 40 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) },
      { get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : () => {}) },
    );
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
    try {
      const plaques = new FinalePlaques(0, ['clean', 'clean', 'clean', 'clean', 'clean']);
      plaques.placeHud(1, 1.5, 0, 0, 2.4);
      plaques.hudMesh.visible = true;
      (plaques as unknown as { skipPill: { visible: boolean; x: number; y: number; w: number; h: number } }).skipPill = {
        visible: true,
        x: 10,
        y: 10,
        w: 200,
        h: 60,
      };
      plaques.hitTestPill({ origin: { x: 1.5, y: 1.4, z: -0.2 }, direction: { x: 0, y: 0, z: -1 } });
      const pInt = plaques as unknown as {
        rayOriginLocal: THREE.Vector3;
        rayDirLocal: THREE.Vector3;
        invHudMat: THREE.Matrix4;
      };
      expect(pInt.rayOriginLocal.toArray()).toEqual([0, 0, 0]);
      expect(pInt.rayDirLocal.toArray()).toEqual([0, 0, 0]);
      expect(pInt.invHudMat.equals(new THREE.Matrix4())).toBe(true);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }

    // Confirm identityMat is unused-safe reference check (no lint warning).
    expect(identityMat.length).toBe(16);
  });

  it('Astra delta behavioral #9: InputRouter.sample exposes cardReleasePulse after 150 ms confirmed pinch and clears it next frame / on cancel', () => {
    const router = new InputRouter();
    const idMat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const src = { targetRayMode: 'transient-pointer', handedness: 'none' as const, targetRaySpace: {} };
    const fakeFrame = {
      getPose: () => ({ transform: { matrix: idMat } }),
      getJointPose: () => null,
    };

    // Confirmed 150 ms card pinch release -> routed.cardReleasePulse is true for exactly one frame.
    router.pinch.onSelectStart(src, idMat, idMat, { x: 0, y: 1.5, z: -0.4 }, 0, () => 'card');
    router.beginFrame(0.15, true, { x: 0, y: 1.5, z: 0 });
    router.pinch.frame({ x: 0, y: 1.5, z: -0.4 }, 0.15, 0);
    router.pinch.onSelect(src);
    router.pinch.onSelectEnd(src, 0.15);
    const onRelease = router.sample([src], fakeFrame, {}, idMat);
    expect(onRelease.cardReleasePulse).toBe(true);
    const nextFrame = router.sample([src], fakeFrame, {}, idMat);
    expect(nextFrame.cardReleasePulse).toBe(false);

    // Unconfirmed / canceled pinch (no `onSelect` event) -> routed.cardReleasePulse stays false.
    router.pinch.onSelectStart(src, idMat, idMat, { x: 0, y: 1.5, z: -0.4 }, 1, () => 'card');
    router.pinch.frame({ x: 0, y: 1.5, z: -0.4 }, 1.2, 0);
    router.pinch.onSelectEnd(src, 1.2);
    const afterCancel = router.sample([src], fakeFrame, {}, idMat);
    expect(afterCancel.cardReleasePulse).toBe(false);

    // Regression: confirmed Pinch 1 followed BEFORE sample() by an unconfirmed Pinch 2 must NOT transfer Pinch 1's pulse.
    router.pinch.onSelectStart(src, idMat, idMat, { x: 0, y: 1.5, z: -0.4 }, 2, () => 'card');
    router.pinch.frame({ x: 0, y: 1.5, z: -0.4 }, 2.15, 0);
    router.pinch.onSelect(src);
    router.pinch.onSelectEnd(src, 2.15);
    expect(router.pinch.cardReleasePulse).toBe(true);
    router.pinch.onSelectStart(src, idMat, idMat, { x: 0, y: 1.5, z: -0.4 }, 2.18, () => 'card');
    expect(router.pinch.cardReleasePulse).toBe(false);
    router.pinch.onSelectEnd(src, 2.2);
    expect(router.sample([src], fakeFrame, {}, idMat).cardReleasePulse).toBe(false);
  });

  it('Astra delta behavioral #15: stageOnly keeps plaqueFilm and cabRelief live uniforms neutral until publish*', async () => {
    resetPlaqueFilmForTest();
    resetCabReliefForTest();
    try {
      const fakeBitmap = { close: vi.fn() } as unknown as ImageBitmap;
      await loadPlaqueFilm(() => Promise.resolve(new ArrayBuffer(8)), () => Promise.resolve(fakeBitmap), true);
      expect(plaqueFilmUniforms.uQuestFilm.value).toBeNull();
      expect(plaqueFilmUniforms.uQuestFilmLook.value.x).toBe(0);
      publishPlaqueFilm();
      expect(plaqueFilmUniforms.uQuestFilm.value).not.toBeNull();
      expect(plaqueFilmUniforms.uQuestFilmLook.value.x).toBeGreaterThan(0);

      const fakeCabBitmap = { close: vi.fn() } as unknown as ImageBitmap;
      await loadCabRelief(() => Promise.resolve(new ArrayBuffer(8)), () => Promise.resolve(fakeCabBitmap), true);
      expect(cabReliefLoaded()).toBe(false);
      expect(cabReliefUniforms.uQuestCabReliefLoaded.value).toBe(0);
      publishCabRelief();
      expect(cabReliefLoaded()).toBe(true);
      expect(cabReliefUniforms.uQuestCabReliefLoaded.value).toBe(1);
    } finally {
      resetPlaqueFilmForTest();
      resetCabReliefForTest();
    }
  });
});
