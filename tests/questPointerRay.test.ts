import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { DEFAULT_COMFORT_PREFS } from '../src/quest/comfortPrefs';
import {
  LEAD_RAY_COLOR,
  PointerRayController,
  pulseHoverPad,
  SECONDARY_RAY_COLOR,
  type PointerRayStepInput,
  type PointerRayTargetHit,
} from '../src/quest/input/pointerRay';
import type { InputModality, UiRay } from '../src/quest/input/router';
import { OverlayController } from '../src/quest/panel/overlayController';
import { applyTuneSearch, resetTuning, TUNING } from '../src/quest/tuning';

function makeRay(
  id: number,
  hand: 'left' | 'right' | 'none',
  origin = { x: 0, y: 1.2, z: 0 },
  direction = { x: 0, y: 0, z: -1 },
  selecting = false,
): UiRay {
  return { id, hand, origin, direction, selecting, justSelected: false };
}

describe('B3: PointerRayController visibility, brightness, highlight, and hover ticks', () => {
  afterEach(() => {
    resetTuning();
  });

  it('stays hidden during normal play and during flights, and shows only while something can be pointed at', () => {
    const gameplayScene = new THREE.Scene();
    const sanctuaryScene = new THREE.Scene();
    const ctrl = new PointerRayController(gameplayScene);
    const ticks: Array<'left' | 'right'> = [];

    const rightRay = makeRay(1, 'right');
    const leftRay = makeRay(2, 'left', { x: -0.2, y: 1.2, z: 0 });

    const runStep = (overrides: Partial<PointerRayStepInput> = {}) => {
      ctrl.step({
        rays: [rightRay, leftRay],
        modality: 'controllers',
        leadingHand: 'right',
        canPoint: false,
        inFlight: false,
        away: false,
        worldUnitsPerMetre: 2.38,
        renderOrder: 1011,
        hostScene: gameplayScene,
        inspectRay: (_ray, out) => {
          out.distanceWorld = 1.5;
          out.targetScope = 1;
          out.targetIndex = 0;
        },
        onHoverTick: (hand) => ticks.push(hand),
        ...overrides,
      });
    };

    // 1. Normal gameplay (canPoint = false): hidden, 0 ticks.
    runStep({ canPoint: false, inFlight: false });
    expect(ctrl.group.visible).toBe(false);
    expect(ctrl.visibleCount).toBe(0);
    expect(ctrl.meshes.every((m) => !m.visible)).toBe(true);
    expect(ticks).toEqual([]);

    // 2. Open card (canPoint = true) in Sanctuary: shown in sanctuaryScene, 2 visible rays.
    runStep({ canPoint: true, inFlight: false, hostScene: sanctuaryScene, worldUnitsPerMetre: 1.0 });
    expect(ctrl.group.visible).toBe(true);
    expect(ctrl.group.parent).toBe(sanctuaryScene);
    expect(ctrl.visibleCount).toBe(2);
    expect(ctrl.meshes[0].visible).toBe(true);
    expect(ctrl.meshes[1].visible).toBe(true);
    expect(ctrl.meshes[2].visible).toBe(false);

    // 3. Flight starts (inFlight = true): immediately hidden and returned to gameplayScene.
    runStep({ canPoint: true, inFlight: true, hostScene: sanctuaryScene });
    expect(ctrl.group.visible).toBe(false);
    expect(ctrl.visibleCount).toBe(0);
    expect(ctrl.group.parent).toBe(gameplayScene);

    // 4. Away in headset system menu (away = true): hidden and emits no ticks.
    ticks.length = 0;
    runStep({ canPoint: true, inFlight: false, away: true });
    expect(ctrl.group.visible).toBe(false);
    expect(ctrl.visibleCount).toBe(0);
    expect(ticks).toEqual([]);
  });

  it('never shows rays for look-and-pinch (gaze modality or hand="none")', () => {
    const scene = new THREE.Scene();
    const ctrl = new PointerRayController(scene);
    const ticks: string[] = [];

    const stepWith = (modality: InputModality, rays: UiRay[]) => {
      ctrl.step({
        rays,
        modality,
        leadingHand: 'right',
        canPoint: true,
        inFlight: false,
        away: false,
        worldUnitsPerMetre: 1,
        renderOrder: 921,
        hostScene: scene,
        inspectRay: (_r, out) => {
          out.distanceWorld = 1.4;
          out.targetScope = 1;
          out.targetIndex = 0;
        },
        onHoverTick: (h) => ticks.push(h),
      });
    };

    stepWith('gaze', [makeRay(1, 'none'), makeRay(2, 'right')]);
    expect(ctrl.group.visible).toBe(false);
    expect(ctrl.visibleCount).toBe(0);
    expect(ticks).toEqual([]);

    stepWith('controllers', [makeRay(3, 'none')]);
    expect(ctrl.group.visible).toBe(false);
    expect(ctrl.visibleCount).toBe(0);
    expect(ticks).toEqual([]);
  });

  it('draws the leading hand ray brighter and wider than the secondary ray and responds to ?tune overrides', () => {
    const scene = new THREE.Scene();
    const ctrl = new PointerRayController(scene);
    const leftRay = makeRay(1, 'left', { x: -10, y: 5, z: 20 }, { x: 0, y: 0, z: -1 });
    const rightRay = makeRay(2, 'right', { x: 10, y: 5, z: 20 }, { x: 1, y: 0, z: 0 });
    const scale = 20;

    ctrl.step({
      rays: [leftRay, rightRay],
      modality: 'controllers',
      leadingHand: 'left',
      canPoint: true,
      inFlight: false,
      away: false,
      worldUnitsPerMetre: scale,
      renderOrder: 921,
      hostScene: scene,
      inspectRay: (r, out: PointerRayTargetHit) => {
        if (r.hand === 'left') {
          out.distanceWorld = 35;
          out.targetScope = 2;
          out.targetIndex = 1;
        } else {
          out.distanceWorld = null;
          out.targetScope = 0;
          out.targetIndex = -1;
        }
      },
      onHoverTick: () => undefined,
    });

    const leadMesh = ctrl.meshes[0];
    const secMesh = ctrl.meshes[1];
    expect(leadMesh.material.opacity).toBe(TUNING.leadRayOpacity.default);
    expect(secMesh.material.opacity).toBe(TUNING.secondaryRayOpacity.default);
    expect(leadMesh.material.opacity).toBeGreaterThan(secMesh.material.opacity);
    expect(leadMesh.material.color.getHex()).toBe(LEAD_RAY_COLOR);
    expect(secMesh.material.color.getHex()).toBe(SECONDARY_RAY_COLOR);

    expect(leadMesh.scale.x).toBeCloseTo(TUNING.leadRayWidthM.default * scale, 6);
    expect(leadMesh.scale.z).toBeCloseTo(35, 6);
    expect(secMesh.scale.x).toBeCloseTo(TUNING.secondaryRayWidthM.default * scale, 6);
    expect(secMesh.scale.z).toBeCloseTo(TUNING.defaultRayLengthM.default * scale, 6);

    // Override via ?tune and verify dynamic update + brighter leading invariant
    expect(applyTuneSearch('?tune=leadRayWidthM:0.008,defaultRayLengthM:2.5,leadRayOpacity:0.7,secondaryRayOpacity:0.75')).toBeNull();
    expect(TUNING.leadRayOpacity.value).toBeGreaterThan(TUNING.secondaryRayOpacity.value);
    ctrl.step({
      rays: [rightRay, leftRay],
      modality: 'controllers',
      leadingHand: 'right',
      canPoint: true,
      inFlight: false,
      away: false,
      worldUnitsPerMetre: 1,
      renderOrder: 921,
      hostScene: scene,
      inspectRay: (_r, out) => {
        out.distanceWorld = null;
        out.targetScope = 0;
        out.targetIndex = -1;
      },
      onHoverTick: () => undefined,
    });
    expect(ctrl.meshes[0].scale.x).toBeCloseTo(0.008, 6);
    expect(ctrl.meshes[0].scale.z).toBeCloseTo(2.5, 6);
    expect(ctrl.meshes[0].material.opacity).toBeGreaterThan(ctrl.meshes[1].material.opacity);
  });

  it('lights up hovered card targets and emits exactly one light haptic tick per target change (without double-buzzing on open)', () => {
    const scene = new THREE.Scene();
    const rays = new PointerRayController(scene);
    const ticks: Array<'left' | 'right'> = [];
    const rightRay = makeRay(1, 'right');

    let hoveredButton = -1;
    let litButtonOnCard = -1;

    const overlay = new OverlayController({
      card: {
        hide: () => undefined,
        hitTest: (r) => (r ? { u: 0.5, v: 0.5, buttonIndex: hoveredButton } : null),
        showVictory: () => undefined,
        showSettings: (_rows, selectedIndex) => {
          litButtonOnCard = selectedIndex;
        },
        showCities: () => undefined,
      },
      getPlayableCities: () => [{ id: 'world_1', label: 'Toronto' }],
      getFallbackCityId: () => 'world_1',
      getCurrentCity: () => ({ id: 'world_1', title: 'Toronto', museumMode: false }),
      getComfortPrefs: () => ({ ...DEFAULT_COMFORT_PREFS }),
      applyComfortPrefs: () => undefined,
      getStageLook: () => 'classic',
      toggleAndSaveStageLook: () => undefined,
      isMuted: () => false,
      setMuted: () => undefined,
      getSave: () => createDefaultSave(1_700_000_000_000),
      getMolarFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'],
      rebuildVictoryModel: () => null,
      isInSanctuary: () => false,
      attachOverlayToActiveView: () => undefined,
      startCityTransition: () => true,
      beginReplayFinale: () => false,
      exitFinaleKeepVictory: () => false,
      pressViewToggle: () => undefined,
      holdInputNeutral: () => undefined,
      pulseUiTap: () => undefined,
      onStateChange: () => undefined,
    });

    const frame = () => {
      overlay.step({
        dt: 0.05,
        presenting: true,
        away: false,
        reducedMotion: false,
        ray: rightRay,
        levels: { a: false, b: false, x: false, y: false, trigger: false, stickY: 0 },
      });
      rays.step({
        rays: [rightRay],
        modality: 'controllers',
        leadingHand: 'right',
        canPoint: overlay.isOpen,
        inFlight: false,
        away: false,
        worldUnitsPerMetre: 1,
        renderOrder: 1011,
        hostScene: scene,
        inspectRay: (_r, out) => {
          out.distanceWorld = 1.5;
          out.targetScope = overlay.mode === 'settings' ? 2 : 0;
          out.targetIndex = hoveredButton;
        },
        onHoverTick: (hand) => ticks.push(hand),
      });
    };

    // Open Settings while ray is already on button 0 -> button 0 is lit, 0 extra hover ticks on opening frame
    hoveredButton = 0;
    overlay.openSettings(0.25, false);
    frame();
    expect(litButtonOnCard).toBe(0);
    expect(ticks).toEqual([]);

    // Slide to button 2 -> button 2 lights up on card + 1 hover tick; staying for 5 frames emits 0 extra ticks
    hoveredButton = 2;
    for (let i = 0; i < 6; i++) frame();
    expect(litButtonOnCard).toBe(2);
    expect(ticks).toEqual(['right']);

    // Slide to button 4 -> button 4 lights up + 1 hover tick
    hoveredButton = 4;
    frame();
    expect(litButtonOnCard).toBe(4);
    expect(ticks).toEqual(['right', 'right']);

    // Move off buttons onto card background -> 0 ticks
    hoveredButton = -1;
    frame();
    frame();
    expect(ticks).toEqual(['right', 'right']);

    // Move back onto button 4 -> 1 hover tick
    hoveredButton = 4;
    frame();
    expect(ticks).toEqual(['right', 'right', 'right']);
  });

  it('pulses gamepad hapticActuators and vibrationActuator using TUNING hoverTickStrength and hoverTickDurationMs', () => {
    expect(applyTuneSearch('?tune=hoverTickStrength:0.22,hoverTickDurationMs:24')).toBeNull();
    const pulses: Array<{ strength: number; duration: number }> = [];
    const ok = pulseHoverPad({
      hapticActuators: [
        {
          pulse(value, duration) {
            pulses.push({ strength: value, duration });
            return Promise.resolve(true);
          },
        },
      ],
    });
    expect(ok).toBe(true);
    expect(pulses).toEqual([{ strength: 0.22, duration: 24 }]);

    let dualRumbleCalls = 0;
    const okVib = pulseHoverPad({
      vibrationActuator: {
        playEffect(type) {
          if (type === 'dual-rumble') dualRumbleCalls++;
          return Promise.resolve('complete');
        },
      },
    });
    expect(okVib).toBe(true);
    expect(dualRumbleCalls).toBe(1);
    expect(pulseHoverPad(null)).toBe(false);
  });
});
