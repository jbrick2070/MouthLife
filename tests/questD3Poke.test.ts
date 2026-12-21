import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { CONTROLS } from '../src/quest/cockpit/cabControls';
import {
  cabTipToDashButtonLocal,
  DASH_BUTTON_ORDER,
  DASH_BUTTONS,
  dashButtonFaceCentre,
  dashButtonNormal,
  type DashButtonId,
} from '../src/quest/cockpit/cabDashButtons';
import { CabLamps } from '../src/quest/cockpit/cabLamps';
import { CabShell } from '../src/quest/cockpit/CabShell';
import {
  combineTwoHandPoke,
  createFingerOwnership,
  createPokeResult,
  createPokeState,
  createSharedButtonPoke,
  pokeStep,
  stepOwnedPoke,
  type PokeBounds,
} from '../src/quest/input/poke';
import { OVERLAY_CARD, OverlayCard, stepCabCardReach } from '../src/quest/panel/OverlayCard';
import { buildPauseButtons } from '../src/quest/panel/cards/pauseCard';
import { resetTuning, TUNING } from '../src/quest/tuning';

const BTN_BOUNDS: PokeBounds = { halfW: 0.026, halfH: 0.026, maxDepthM: 0.008 };

afterEach(() => {
  resetTuning();
});

describe('D3: Pure pokeStep geometry and edge cases', () => {
  it('lights when near, presses once on crossing from the front, tracks sink depth, and requires pullback to re-arm', () => {
    const st = createPokeState();
    const out = createPokeResult();

    // Far in front (8 cm > pokeNearM 5 cm) -> idle, armed.
    pokeStep(st, { x: 0, y: 0, z: 0.08 }, BTN_BOUNDS, 1 / 72, out);
    expect(out).toMatchObject({ phase: 'idle', pressed: false, justPressed: false, depthM: 0 });

    // Near in front (3 cm <= 5 cm) -> near!
    pokeStep(st, { x: 0.01, y: -0.01, z: 0.03 }, BTN_BOUNDS, 1 / 72, out);
    expect(out).toMatchObject({ phase: 'near', pressed: false, justPressed: false, depthM: 0 });

    // Cross face to z = -0.004 -> presses ONCE, sinks 4 mm.
    pokeStep(st, { x: 0.01, y: -0.01, z: -0.004 }, BTN_BOUNDS, 1 / 72, out);
    expect(out.phase).toBe('pressed');
    expect(out.pressed).toBe(true);
    expect(out.justPressed).toBe(true);
    expect(out.depthM).toBeCloseTo(0.004, 6);

    // Resting finger deeper (-0.015 m) -> stays pressed, clamped to maxDepthM (0.008 m), never double-fires!
    for (let i = 0; i < 10; i++) {
      pokeStep(st, { x: 0.01, y: -0.01, z: -0.015 }, BTN_BOUNDS, 1 / 72, out);
      expect(out.pressed).toBe(true);
      expect(out.justPressed).toBe(false);
      expect(out.depthM).toBeCloseTo(0.008, 6);
    }

    // Pull back past releaseM (0.012 m) to 0.015 m (< rearmM 0.03 m) -> releases into cooldown.
    pokeStep(st, { x: 0.01, y: -0.01, z: 0.015 }, BTN_BOUNDS, 1 / 72, out);
    expect(out.pressed).toBe(false);
    expect(out.justReleased).toBe(true);
    expect(out.phase).toBe('cooldown');

    // Jitter back across z = -0.005 without clearing rearmM -> MUST NOT fire again!
    pokeStep(st, { x: 0.01, y: -0.01, z: -0.005 }, BTN_BOUNDS, 1 / 72, out);
    expect(out.pressed).toBe(false);
    expect(out.justPressed).toBe(false);
    expect(out.phase).toBe('cooldown');

    // Pull back past rearmM (0.035 m) -> re-armed (near), then cross again -> fires cleanly!
    pokeStep(st, { x: 0.01, y: -0.01, z: 0.035 }, BTN_BOUNDS, 1 / 72, out);
    expect(out.phase).toBe('near');
    pokeStep(st, { x: 0.01, y: -0.01, z: -0.003 }, BTN_BOUNDS, 1 / 72, out);
    expect(out.justPressed).toBe(true);
    expect(out.pressed).toBe(true);
  });

  it('never fires when approaching from behind or sliding in sideways behind the face', () => {
    // 1. Approach from behind (-0.04 -> -0.01 -> 0 -> +0.02): never fires.
    const behind = createPokeState();
    const out = createPokeResult();
    for (const z of [-0.04, -0.02, -0.005, 0, 0.005, 0.02]) {
      pokeStep(behind, { x: 0, y: 0, z }, BTN_BOUNDS, 1 / 72, out);
      expect(out.justPressed).toBe(false);
      expect(out.pressed).toBe(false);
    }

    // 2. Start outside bounds in front, push behind plane outside bounds, then slide inside behind plane -> never fires.
    const sideways = createPokeState();
    pokeStep(sideways, { x: 0.06, y: 0, z: 0.03 }, BTN_BOUNDS, 1 / 72, out);
    expect(out.justPressed).toBe(false);
    pokeStep(sideways, { x: 0.06, y: 0, z: -0.005 }, BTN_BOUNDS, 1 / 72, out);
    expect(out.justPressed).toBe(false);
    pokeStep(sideways, { x: 0.0, y: 0, z: -0.005 }, BTN_BOUNDS, 1 / 72, out);
    expect(out.justPressed).toBe(false);
    expect(out.pressed).toBe(false);
  });

  it('prevents sliding between two neighbouring buttons from triggering the second button before pulling back', () => {
    const stA = createPokeState();
    const stB = createPokeState();
    const own = createFingerOwnership();
    const resA = createPokeResult();
    const resB = createPokeResult();

    const stepPair = (worldX: number, z: number) => {
      // Button A at x = 0, Button B at x = 0.06 (6 cm right) — using production stepOwnedPoke helper.
      stepOwnedPoke(own, 0, stA, { x: worldX, y: 0, z }, BTN_BOUNDS, 1 / 72, resA);
      stepOwnedPoke(own, 1, stB, { x: worldX - 0.06, y: 0, z }, BTN_BOUNDS, 1 / 72, resB);
    };

    // Press button A from front.
    stepPair(0, 0.03);
    stepPair(0, -0.005);
    expect(resA.justPressed).toBe(true);
    expect(resB.justPressed).toBe(false);
    expect(own.lockedButton).toBe(0);

    // Slide sideways to B while slightly in front (0.015 m < rearmM) and push back in -> B MUST NOT fire!
    stepPair(0.03, 0.015);
    stepPair(0.06, 0.015);
    stepPair(0.06, -0.005);
    expect(resB.justPressed).toBe(false);
    expect(resB.pressed).toBe(false);

    // Pull back past rearmM (0.04 m) over B, then press B -> fires cleanly!
    stepPair(0.06, 0.04);
    expect(own.lockedButton).toBe(-1);
    stepPair(0.06, -0.005);
    expect(resB.justPressed).toBe(true);
    expect(resB.pressed).toBe(true);
  });

  it('deduplicates two hands poking the same button at once so one press gives one action', () => {
    const left = createPokeState();
    const right = createPokeState();
    const shared = createSharedButtonPoke();
    const resL = createPokeResult();
    const resR = createPokeResult();

    // Both hands approach from the front.
    pokeStep(left, { x: 0, y: 0, z: 0.03 }, BTN_BOUNDS, 1 / 72, resL);
    pokeStep(right, { x: 0, y: 0, z: 0.03 }, BTN_BOUNDS, 1 / 72, resR);
    combineTwoHandPoke(shared, resL, resR);
    expect(shared.near).toBe(true);
    expect(shared.justPressed).toBe(false);

    // Left hand crosses first -> fires ONCE.
    pokeStep(left, { x: 0, y: 0, z: -0.004 }, BTN_BOUNDS, 1 / 72, resL);
    pokeStep(right, { x: 0, y: 0, z: 0.02 }, BTN_BOUNDS, 1 / 72, resR);
    combineTwoHandPoke(shared, resL, resR);
    expect(shared.pressed).toBe(true);
    expect(shared.justPressed).toBe(true);

    // Right hand also crosses while left still holds -> MUST NOT fire a second action!
    pokeStep(left, { x: 0, y: 0, z: -0.005 }, BTN_BOUNDS, 1 / 72, resL);
    pokeStep(right, { x: 0, y: 0, z: -0.005 }, BTN_BOUNDS, 1 / 72, resR);
    combineTwoHandPoke(shared, resL, resR);
    expect(shared.pressed).toBe(true);
    expect(shared.justPressed).toBe(false);

    // Left hand pulls away while right still holds -> stays pressed, no release yet.
    pokeStep(left, { x: 0, y: 0, z: 0.04 }, BTN_BOUNDS, 1 / 72, resL);
    pokeStep(right, { x: 0, y: 0, z: -0.005 }, BTN_BOUNDS, 1 / 72, resR);
    combineTwoHandPoke(shared, resL, resR);
    expect(shared.pressed).toBe(true);
    expect(shared.justReleased).toBe(false);

    // Right hand pulls away -> cleanly releases.
    pokeStep(left, { x: 0, y: 0, z: 0.04 }, BTN_BOUNDS, 1 / 72, resL);
    pokeStep(right, { x: 0, y: 0, z: 0.04 }, BTN_BOUNDS, 1 / 72, resR);
    combineTwoHandPoke(shared, resL, resR);
    expect(shared.pressed).toBe(false);
    expect(shared.justReleased).toBe(true);
  });
});

describe('D3: Four merged dash buttons (Pause, Dye, Surge, Map), clearance, and lamps', () => {
  it('merges all 4 buttons into CabBody (0 extra draws), passes every reach & clearance gate, and lights Surge only when full', () => {
    const shell = new CabShell();
    shell.group.updateMatrixWorld(true);
    // Still exactly 3 merged static shell meshes and 2 lamp draws (0 extra draw calls).
    expect(shell.body.group.children.length).toBe(3);
    expect(shell.lamps.group.children).toEqual([shell.lamps.emissive, shell.lamps.halos]);

    const ray = new THREE.Raycaster();
    const stickPos = new THREE.Vector3(CONTROLS.stick.x, CONTROLS.stick.y, CONTROLS.stick.z);
    const leverPos = new THREE.Vector3(CONTROLS.lever.x, CONTROLS.lever.y, CONTROLS.lever.z);

    for (const id of DASH_BUTTON_ORDER) {
      const spec = DASH_BUTTONS[id];
      const face = dashButtonFaceCentre(id);
      const normal = dashButtonNormal(id);

      // Ray from calibrated eye hits this button's own cap part name.
      ray.set(new THREE.Vector3(0, 0, 0), face.clone().normalize());
      const hit = ray.intersectObject(shell.body.group, true)[0];
      expect(hit).toBeDefined();
      expect(shell.body.partOf(hit.object, hit.faceIndex!)).toBe(spec.partName);

      // Outward normal points toward the eye.
      expect(normal.dot(spec.centre.clone().negate().normalize())).toBeCloseTo(1, 6);

      // Inside seated arm reach (< 0.70 m), outside +-16 deg brush column, clear of stick & lever.
      expect(spec.centre.length()).toBeLessThan(0.7);
      const azDeg = Math.abs(THREE.MathUtils.radToDeg(Math.atan2(spec.centre.x, -spec.centre.z)));
      expect(azDeg).toBeGreaterThan(16);
      expect(spec.centre.distanceTo(stickPos)).toBeGreaterThan(0.14);
      expect(spec.centre.distanceTo(leverPos)).toBeGreaterThan(0.14);

      // Transform check: a point 2 cm in front of the face maps to (0, 0, +0.02) in button-local coords.
      const frontPt = face.clone().addScaledVector(normal, 0.021);
      const local = { x: 0, y: 0, z: 0 };
      cabTipToDashButtonLocal(id, frontPt, local);
      expect(Math.hypot(local.x, local.y)).toBeLessThan(1e-4);
      expect(local.z).toBeCloseTo(0.02, 3);
    }

    // Pairwise separation: no two buttons crowd each other (> 2 * rimOuterRadius + 2 cm clear gap).
    for (let i = 0; i < DASH_BUTTON_ORDER.length; i++) {
      for (let j = i + 1; j < DASH_BUTTON_ORDER.length; j++) {
        const a = DASH_BUTTONS[DASH_BUTTON_ORDER[i]];
        const b = DASH_BUTTONS[DASH_BUTTON_ORDER[j]];
        expect(a.centre.distanceTo(b.centre)).toBeGreaterThan(a.rimOuterRadius + b.rimOuterRadius + 0.02);
      }
    }

    // Center dash cyan trim and both slumped forward-left & forward-right road sightlines stay clear of all 4 buttons.
    const trimTarget = new THREE.Vector3(0, -0.5, -0.41);
    ray.set(new THREE.Vector3(0, 0, 0), trimTarget.clone().normalize());
    const trimHit = ray.intersectObject(shell.body.group, true)[0];
    expect(trimHit).toBeDefined();
    expect(shell.body.partOf(trimHit.object, trimHit.faceIndex!)).not.toMatch(/^cab-(pause|dye|surge|map)-/);

    for (const sign of [-1, 1]) {
      const slumpedEye = new THREE.Vector3(sign * 0.0315, -0.4, 0);
      const roadPoint = new THREE.Vector3(sign * 2.2, -1.26, -4.28);
      ray.set(slumpedEye, roadPoint.clone().sub(slumpedEye).normalize());
      const hits = ray.intersectObject(shell.body.group, true);
      const blocked = hits.some((h) => /^cab-(pause|dye|surge|map)-/.test(shell.body.partOf(h.object, h.faceIndex!) ?? ''));
      expect(blocked).toBe(false);
    }

    // CabLamps: Surge stays dark socket when meter not full, lights gold when full, and responds to near/pressed.
    const lamps = new CabLamps();
    lamps.setButtonState('surge', true, false, false);
    lamps.update(0, false);
    expect(lamps.state().buttons.surge.colorHex).toBe(DASH_BUTTONS.surge.colors.off);

    lamps.setButtonState('surge', false, false, true);
    lamps.update(0.1, false);
    expect(lamps.state().buttons.surge.colorHex).toBe(DASH_BUTTONS.surge.colors.idle);

    lamps.setButtonState('surge', true, false, true);
    lamps.update(0.2, false);
    expect(lamps.state().buttons.surge.colorHex).toBe(DASH_BUTTONS.surge.colors.near);

    lamps.setButtonState('surge', false, true, true);
    lamps.update(0.3, false);
    expect(lamps.state().buttons.surge.colorHex).toBe(DASH_BUTTONS.surge.colors.pressed);

    for (const id of ['dye', 'map'] as DashButtonId[]) {
      lamps.setButtonState(id, false, false, true);
      lamps.update(0.4, false);
      expect(lamps.state().buttons[id].colorHex).toBe(DASH_BUTTONS[id].colors.idle);
      lamps.setButtonState(id, true, false, true);
      lamps.update(0.5, false);
      expect(lamps.state().buttons[id].colorHex).toBe(DASH_BUTTONS[id].colors.near);
      lamps.setButtonState(id, false, true, true);
      lamps.update(0.6, false);
      expect(lamps.state().buttons[id].colorHex).toBe(DASH_BUTTONS[id].colors.pressed);
    }

    lamps.dispose();
    shell.dispose();
  });
});

describe('D3: Reachable overlay cards (< 0.7 m with hands) and local fingertip hit testing', () => {
  it('places cab cards at cardReachM (0.65 m) with matching angular size and maps world fingertips into metric poke space', () => {
    const savedDoc = globalThis.document;
    const fakeCtx = {
      font: '700 32px sans-serif',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textAlign: 'left',
      textBaseline: 'alphabetic',
      clearRect: () => undefined,
      fillRect: () => undefined,
      strokeRect: () => undefined,
      beginPath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      arcTo: () => undefined,
      arc: () => undefined,
      closePath: () => undefined,
      fill: () => undefined,
      stroke: () => undefined,
      save: () => undefined,
      restore: () => undefined,
      clip: () => undefined,
      measureText: (s: string) => ({ width: s.length * 16 }),
      fillText: () => undefined,
      createLinearGradient: () => ({ addColorStop: () => undefined }),
    };
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({ width: 1536, height: 1088, getContext: () => fakeCtx }),
    };
    try {
      const cabFrame = new THREE.Group();
      const card = new OverlayCard(4, () => 1000);

      // Standard controller placement: 1.56 m, scale 0.84.
      card.attachToCab(cabFrame, false);
      expect(card.isCabReachMode).toBe(false);
      expect(card.mesh.position.length()).toBeCloseTo(OVERLAY_CARD.cabDistance, 4);
      const angularFar = card.mesh.scale.x / card.mesh.position.length();

      // Hands-in-use placement: 0.65 m (< 0.7 m reach!), scaled so angular size is identical!
      card.attachToCab(cabFrame, true);
      expect(card.isCabReachMode).toBe(true);
      expect(card.mesh.position.length()).toBeCloseTo(TUNING.cardReachM.value, 4);
      expect(card.mesh.position.length()).toBeLessThan(0.7);
      const angularNear = card.mesh.scale.x / card.mesh.position.length();
      expect(angularNear).toBeCloseTo(angularFar, 6);

      // Show Pause card and verify fingertip 2 cm in front of button 0 maps to hitTestLocal button 0 and metric z = +0.02 m.
      card.showPause({
        cityId: 'world_1',
        cityTitle: 'Toronto',
        buttons: buildPauseButtons(),
        confirmRestart: false,
        selectedIndex: 0,
        pointer: null,
        textSize: 1,
        highContrast: false,
      });
      cabFrame.updateMatrixWorld(true);

      // Button 0 (Resume) centre in card-local coords.
      const r0 = card.currentHitRects[0];
      const u0 = (r0.x + r0.w * 0.5) / OVERLAY_CARD.px;
      const v0 = (r0.y + r0.h * 0.5) / OVERLAY_CARD.py;
      const lx0 = (u0 - 0.5) * OVERLAY_CARD.width;
      const ly0 = (0.5 - v0) * OVERLAY_CARD.height;

      // Build a world point exactly 0.02 m in front of button 0 (with cabFrame scaled at 1 / 0.2 = 5 world units per metre).
      cabFrame.scale.setScalar(5);
      cabFrame.updateMatrixWorld(true);
      const worldOnFace = new THREE.Vector3(lx0, ly0, 0).applyMatrix4(card.mesh.matrixWorld);
      const worldNormal = new THREE.Vector3(0, 0, 1).transformDirection(card.mesh.matrixWorld).normalize();
      // 0.02 m = 0.02 * 5 = 0.10 world units in front.
      const worldTip = worldOnFace.clone().addScaledVector(worldNormal, 0.1);

      const localXY = { x: 0, y: 0 };
      const metricTip = { x: 0, y: 0, z: 0 };
      const halfSize = { halfW: 0, halfH: 0 };
      expect(card.worldTipToPokeSpace(worldTip, 0.2, localXY, metricTip, halfSize)).toBe(true);
      expect(metricTip.z).toBeCloseTo(0.02, 4);
      const hit = card.hitTestLocal(localXY.x, localXY.y);
      expect(hit?.buttonIndex).toBe(0);

      // writeNormalRayAt produces a ray that hits button 0 through normal ray hitTest and reuses the scratch hit object!
      const ray = { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: -1 } };
      card.writeNormalRayAt(localXY.x, localXY.y, ray);
      const rayHit1 = card.hitTest(ray);
      const rayHit2 = card.hitTest(ray);
      expect(rayHit1?.buttonIndex).toBe(0);
      expect(rayHit2).toBe(rayHit1);

      card.dispose();
    } finally {
      (globalThis as unknown as { document: unknown }).document = savedDoc;
    }
  });

  it('stepCabCardReach waits cardReachLeaveSec before pulling back across hand-tracking flicker', () => {
    const timer = { sec: 0 };
    expect(stepCabCardReach(false, false, 1 / 72, timer)).toBe(false);
    expect(stepCabCardReach(false, true, 1 / 72, timer)).toBe(true);
    // Brief drop shorter than cardReachLeaveSec holds reach mode.
    expect(stepCabCardReach(true, false, TUNING.cardReachLeaveSec.value * 0.5, timer)).toBe(true);
    // Hand returns -> timer resets and stays in reach.
    expect(stepCabCardReach(true, true, 1 / 72, timer)).toBe(true);
    expect(timer.sec).toBe(0);
    // Drop lasting >= cardReachLeaveSec pulls back.
    expect(stepCabCardReach(true, false, TUNING.cardReachLeaveSec.value * 0.6, timer)).toBe(true);
    expect(stepCabCardReach(true, false, TUNING.cardReachLeaveSec.value * 0.5, timer)).toBe(false);
    expect(timer.sec).toBe(0);
  });

  it('Sprint 07: resolveTwoHandCardPoke assigns press strictly to the crossing finger and honours toolHand on simultaneous edges', async () => {
    const pokeMod = await import('../src/quest/input/poke');
    expect('resolveTwoHandCardPoke' in pokeMod).toBe(true);
    expect('createCardPokePressResult' in pokeMod).toBe(true);

    const resolve = pokeMod.resolveTwoHandCardPoke as (...args: unknown[]) => {
      finger: 'none' | 'left' | 'right';
      buttonIndex: number;
      localX: number;
      localY: number;
      justPressed: boolean;
      pressed: boolean;
    };
    const out = (pokeMod.createCardPokePressResult as () => unknown)();
    const leftSt = createPokeState();
    const rightSt = createPokeState();
    const leftOwn = createFingerOwnership();
    const rightOwn = createFingerOwnership();
    const shared = createSharedButtonPoke();
    const resL = createPokeResult();
    const resR = createPokeResult();

    // Start both fingers 12 mm above buttons 0 (left) and 1 (right) using card-sized bounds.
    const cardBounds: PokeBounds = { halfW: 0.5, halfH: 0.35, maxDepthM: 0.008 };
    stepOwnedPoke(leftOwn, 0, leftSt, { x: -0.2, y: 0, z: 0.012 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: 0.012 }, cardBounds, 1 / 72, resR);
    resolve(shared, resL, leftOwn, 0, -0.2, 0, resR, rightOwn, 1, 0.2, 0, 'right', out);
    expect((out as { justPressed: boolean }).justPressed).toBe(false);

    // Push ONLY left tip 1 mm through button 0 while right keeps hovering 12 mm above button 1.
    stepOwnedPoke(leftOwn, 0, leftSt, { x: -0.2, y: 0, z: -0.001 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: 0.012 }, cardBounds, 1 / 72, resR);
    const leftWin = resolve(shared, resL, leftOwn, 0, -0.2, 0.05, resR, rightOwn, 1, 0.2, -0.05, 'right', out);
    expect(leftWin).toMatchObject({
      finger: 'left',
      buttonIndex: 0,
      localX: -0.2,
      localY: 0.05,
      justPressed: true,
      pressed: true,
    });

    // Slide left onto button 1 while held -> still blocked, no second press.
    stepOwnedPoke(leftOwn, 1, leftSt, { x: 0.2, y: 0, z: -0.001 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: -0.001 }, cardBounds, 1 / 72, resR);
    const heldSlide = resolve(shared, resL, leftOwn, 1, 0.2, -0.05, resR, rightOwn, 1, 0.2, -0.05, 'right', out);
    expect(heldSlide.justPressed).toBe(false);

    // Pull both back to rearm, reverse sides: right presses button 1 while left hovers button 0.
    stepOwnedPoke(leftOwn, 0, leftSt, { x: -0.2, y: 0, z: 0.04 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: 0.04 }, cardBounds, 1 / 72, resR);
    resolve(shared, resL, leftOwn, 0, -0.2, 0, resR, rightOwn, 1, 0.2, 0, 'right', out);
    stepOwnedPoke(leftOwn, 0, leftSt, { x: -0.2, y: 0, z: 0.012 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: -0.001 }, cardBounds, 1 / 72, resR);
    const rightWin = resolve(shared, resL, leftOwn, 0, -0.2, 0.05, resR, rightOwn, 1, 0.2, -0.05, 'right', out);
    expect(rightWin).toMatchObject({
      finger: 'right',
      buttonIndex: 1,
      localX: 0.2,
      localY: -0.05,
      justPressed: true,
      pressed: true,
    });

    // Pull both back to rearm, then push BOTH simultaneously -> configured toolHand wins once.
    stepOwnedPoke(leftOwn, 0, leftSt, { x: -0.2, y: 0, z: 0.04 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: 0.04 }, cardBounds, 1 / 72, resR);
    resolve(shared, resL, leftOwn, 0, -0.2, 0, resR, rightOwn, 1, 0.2, 0, 'right', out);
    stepOwnedPoke(leftOwn, 0, leftSt, { x: -0.2, y: 0, z: -0.002 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: -0.002 }, cardBounds, 1 / 72, resR);
    const tieRight = resolve(shared, resL, leftOwn, 0, -0.2, 0.05, resR, rightOwn, 1, 0.2, -0.05, 'right', out);
    expect(tieRight).toMatchObject({ finger: 'right', buttonIndex: 1, justPressed: true });

    // Pull back and tie again with toolHand = 'left' -> left wins.
    stepOwnedPoke(leftOwn, 0, leftSt, { x: -0.2, y: 0, z: 0.04 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: 0.04 }, cardBounds, 1 / 72, resR);
    resolve(shared, resL, leftOwn, 0, -0.2, 0, resR, rightOwn, 1, 0.2, 0, 'left', out);
    stepOwnedPoke(leftOwn, 0, leftSt, { x: -0.2, y: 0, z: -0.002 }, cardBounds, 1 / 72, resL);
    stepOwnedPoke(rightOwn, 1, rightSt, { x: 0.2, y: 0, z: -0.002 }, cardBounds, 1 / 72, resR);
    const tieLeft = resolve(shared, resL, leftOwn, 0, -0.2, 0.05, resR, rightOwn, 1, 0.2, -0.05, 'left', out);
    expect(tieLeft).toMatchObject({ finger: 'left', buttonIndex: 0, justPressed: true });
  });
});
