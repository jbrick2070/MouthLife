import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RAY_LENGTH_M,
  HOVER_TICK_DURATION_MS,
  HOVER_TICK_STRENGTH,
  LEAD_RAY_COLOR,
  LEAD_RAY_OPACITY,
  LEAD_RAY_WIDTH_M,
  PointerRayController,
  pulseHoverPad,
  SECONDARY_RAY_COLOR,
  SECONDARY_RAY_OPACITY,
  SECONDARY_RAY_WIDTH_M,
  type PointerRayStepInput,
  type PointerRayTargetHit,
} from '../src/quest/input/pointerRay';
import type { InputModality, UiRay } from '../src/quest/input/router';

function makeRay(
  id: number,
  hand: 'left' | 'right' | 'none',
  origin = { x: 0, y: 1.2, z: 0 },
  direction = { x: 0, y: 0, z: -1 },
  selecting = false,
): UiRay {
  return { id, hand, origin, direction, selecting };
}

describe('B3: PointerRayController visibility, brightness, and hover ticks', () => {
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

    // 3. Flight starts (inFlight = true, even if canPoint were true): immediately hidden and returned to gameplayScene.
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

    // Even under controllers modality, any transient hand='none' ray is skipped.
    stepWith('controllers', [makeRay(3, 'none')]);
    expect(ctrl.group.visible).toBe(false);
    expect(ctrl.visibleCount).toBe(0);
    expect(ticks).toEqual([]);
  });

  it('draws the leading hand ray brighter and wider than the secondary hand ray, scaled to hit distance or default reach', () => {
    const scene = new THREE.Scene();
    const ctrl = new PointerRayController(scene);
    const leftRay = makeRay(1, 'left', { x: -10, y: 5, z: 20 }, { x: 0, y: 0, z: -1 });
    const rightRay = makeRay(2, 'right', { x: 10, y: 5, z: 20 }, { x: 1, y: 0, z: 0 });

    // Left hand leads and hits the card at 35 world units; right hand is secondary and misses (null distance -> default reach).
    const scale = 20; // e.g. table rig scale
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
    expect(leadMesh.material.opacity).toBe(LEAD_RAY_OPACITY);
    expect(secMesh.material.opacity).toBe(SECONDARY_RAY_OPACITY);
    expect(leadMesh.material.opacity).toBeGreaterThan(secMesh.material.opacity);
    expect(leadMesh.material.color.getHex()).toBe(LEAD_RAY_COLOR);
    expect(secMesh.material.color.getHex()).toBe(SECONDARY_RAY_COLOR);

    expect(leadMesh.scale.x).toBeCloseTo(LEAD_RAY_WIDTH_M * scale, 6);
    expect(leadMesh.scale.z).toBeCloseTo(35, 6);
    expect(secMesh.scale.x).toBeCloseTo(SECONDARY_RAY_WIDTH_M * scale, 6);
    expect(secMesh.scale.z).toBeCloseTo(DEFAULT_RAY_LENGTH_M * scale, 6);

    // Swap leadership to right -> right mesh becomes brighter!
    ctrl.step({
      rays: [rightRay, leftRay],
      modality: 'controllers',
      leadingHand: 'right',
      canPoint: true,
      inFlight: false,
      away: false,
      worldUnitsPerMetre: scale,
      renderOrder: 921,
      hostScene: scene,
      inspectRay: (_r, out) => {
        out.distanceWorld = 30;
        out.targetScope = 0;
        out.targetIndex = -1;
      },
      onHoverTick: () => undefined,
    });
    expect(ctrl.meshes[0].material.opacity).toBe(LEAD_RAY_OPACITY);
    expect(ctrl.meshes[1].material.opacity).toBe(SECONDARY_RAY_OPACITY);
  });

  it('emits exactly one light haptic tick per target change, zero while resting or leaving, and re-arms after leaving or hiding', () => {
    const scene = new THREE.Scene();
    const ctrl = new PointerRayController(scene);
    const ticks: Array<'left' | 'right'> = [];
    const rightRay = makeRay(1, 'right');

    let currentScope = 0;
    let currentIndex = -1;

    const frame = (canPoint = true) => {
      ctrl.step({
        rays: [rightRay],
        modality: 'controllers',
        leadingHand: 'right',
        canPoint,
        inFlight: false,
        away: false,
        worldUnitsPerMetre: 1,
        renderOrder: 1011,
        hostScene: scene,
        inspectRay: (_r, out) => {
          out.distanceWorld = 1.5;
          out.targetScope = currentScope;
          out.targetIndex = currentIndex;
        },
        onHoverTick: (hand) => ticks.push(hand),
      });
    };

    // Blank card area -> 0 ticks
    frame();
    frame();
    expect(ticks).toEqual([]);

    // Enter button 0 -> 1 tick; stay for 5 frames -> still 1 tick
    currentScope = 1;
    currentIndex = 0;
    for (let i = 0; i < 6; i++) frame();
    expect(ticks).toEqual(['right']);

    // Slide directly to button 1 -> +1 tick (total 2); stay for 4 frames -> still 2
    currentIndex = 1;
    for (let i = 0; i < 5; i++) frame();
    expect(ticks).toEqual(['right', 'right']);

    // Leave button 1 onto empty background -> 0 ticks
    currentIndex = -1;
    frame();
    frame();
    expect(ticks).toEqual(['right', 'right']);

    // Re-enter button 1 -> +1 tick (total 3)
    currentIndex = 1;
    frame();
    expect(ticks).toEqual(['right', 'right', 'right']);

    // Hide during play, then re-open on button 1 -> +1 tick (total 4)
    frame(false);
    frame(true);
    expect(ticks).toEqual(['right', 'right', 'right', 'right']);
  });

  it('pulses gamepad hapticActuators and vibrationActuator with the light hover tick parameters', () => {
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
    expect(pulses).toEqual([{ strength: HOVER_TICK_STRENGTH, duration: HOVER_TICK_DURATION_MS }]);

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
