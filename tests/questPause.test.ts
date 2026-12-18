import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { MolarFinish } from '../src/config/cityFinale';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CONTROLS } from '../src/quest/cockpit/cabControls';
import { CabLamps } from '../src/quest/cockpit/cabLamps';
import {
  FIRST_RUN_PAUSE_LINE,
  FirstRunPauseHint,
  isFirstRunSave,
  PAUSE_BUTTON,
  PAUSE_LAMP_COLORS,
  pauseButtonFaceCentre,
  pauseButtonNormal,
} from '../src/quest/cockpit/cabPauseButton';
import { CabShell } from '../src/quest/cockpit/CabShell';
import type { AimRay } from '../src/quest/cockpit/reticle';
import { DEFAULT_COMFORT_PREFS, type QuestComfortPrefs } from '../src/quest/comfortPrefs';
import {
  PAUSE_HOLD_SEC,
  QuestInput,
  XR_BUTTON,
  type PadButtonLike,
  type PadLike,
} from '../src/quest/input/QuestInput';
import {
  buildPauseButtons,
  computePauseHitRects,
  drawPauseCard,
} from '../src/quest/panel/cards/pauseCard';
import type { OverlayHit, ShowPauseCardOptions } from '../src/quest/panel/OverlayCard';
import {
  OverlayController,
  type OverlayCardPort,
  type OverlayCityInfo,
} from '../src/quest/panel/overlayController';
import { stubTextMeasure, UI_BUTTON, validateButtonRects } from '../src/quest/panel/uiKit';
import type {
  CitySummary,
  OverlayButtonLevels,
} from '../src/quest/panel/victoryModel';
import { PlayClock } from '../src/quest/playClock';
import type { StageLook } from '../src/quest/stageLook';
import { TUNING } from '../src/quest/tuning';

const PLAYABLE: readonly CitySummary[] = [
  { id: 'world_1', label: '1. Enamel Basin (Toronto)' },
  { id: 'world_2', label: '2. GingivalMargin Harbor (New Orleans)' },
  { id: 'world_3', label: '3. Interdental Alley (Tokyo)' },
  { id: 'world_4', label: '4. Pit & Fissure Quay (Accra)' },
  { id: 'world_5', label: '5. Molar Crown Citadel (Orbit Aurora)' },
  { id: 'pulp_rescue', label: 'Bonus: Emergency Pulp Rescue' },
];

const TEST_RAY: AimRay = {
  origin: { x: 0, y: 1.2, z: 0 },
  direction: { x: 0, y: 0, z: -1 },
};

function makePad(pressedIndices: readonly number[] = [], axes: readonly [number, number] = [0, 0]): PadLike {
  const buttons: PadButtonLike[] = Array.from({ length: 6 }, (_v, idx) => {
    const down = pressedIndices.includes(idx);
    return { pressed: down, value: down ? 1 : 0 };
  });
  return {
    axes: [0, 0, axes[0], axes[1]],
    buttons,
  };
}

function makeFakeCanvasCtx(): { g: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = [];
  const grad = { addColorStop() {} };
  const state = { font: '700 38px sans-serif' };
  const g = {
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    fillStyle: '#fff',
    strokeStyle: '#fff',
    lineWidth: 1,
    lineCap: 'round',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    clearRect() {},
    fillRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    createLinearGradient: () => grad,
    measureText(str: string) {
      const m = /(\d+)\s+(\d+)px/.exec(state.font);
      const weight = m ? Number(m[1]) : 700;
      const px = m ? Number(m[2]) : 38;
      return { width: stubTextMeasure(str, px, weight) };
    },
    fillText(str: string) {
      texts.push(str);
    },
  } as unknown as CanvasRenderingContext2D;
  return { g, texts };
}

function createPauseHarness(opts?: {
  cityId?: string;
  homeAvailable?: boolean;
  clock?: PlayClock;
}) {
  const city: OverlayCityInfo = {
    id: opts?.cityId ?? 'world_1',
    title: 'Enamel Basin',
    museumMode: false,
  };
  let prefs: QuestComfortPrefs = { ...DEFAULT_COMFORT_PREFS };
  let stageLook: StageLook = 'classic';
  let muted = false;
  let homeAvailable = opts?.homeAvailable ?? false;
  const save = createDefaultSave(1_700_000_000_000);
  let nextHit: OverlayHit | null = null;
  const drawn = {
    hideCalls: 0,
    pause: null as ShowPauseCardOptions | null,
  };
  const events = {
    transitions: [] as string[],
    wentHome: 0,
    pauseOpened: 0,
    heldNeutral: 0,
    uiTaps: 0,
  };

  const card: OverlayCardPort = {
    hide() {
      drawn.hideCalls++;
    },
    hitTest(ray) {
      return ray ? nextHit : null;
    },
    showPause(pOpts) {
      drawn.pause = {
        ...pOpts,
        buttons: [...pOpts.buttons],
        pointer: pOpts.pointer ? { ...pOpts.pointer } : null,
      };
    },
    showVictory() {},
    showSettings() {},
    showCities() {},
  };

  const ctrl = new OverlayController({
    card,
    getPlayableCities: () => PLAYABLE,
    getFallbackCityId: () => 'world_1',
    getCurrentCity: () => city,
    getComfortPrefs: () => prefs,
    applyComfortPrefs: (next) => {
      prefs = { ...next };
    },
    getStageLook: () => stageLook,
    toggleAndSaveStageLook: () => {
      stageLook = stageLook === 'classic' ? 'museum' : 'classic';
    },
    isMuted: () => muted,
    setMuted: (m) => {
      muted = m;
    },
    getSave: () => save,
    getMolarFinishes: (): readonly MolarFinish[] => ['empty', 'empty', 'empty', 'empty', 'empty'],
    rebuildVictoryModel: () => null,
    isInSanctuary: () => false,
    attachOverlayToActiveView: () => {},
    startCityTransition: (cityId) => {
      events.transitions.push(cityId);
      return true;
    },
    beginReplayFinale: () => false,
    exitFinaleKeepVictory: () => false,
    pressViewToggle: () => {},
    holdInputNeutral: () => {
      events.heldNeutral++;
      opts?.clock?.input.holdUntilNeutral();
    },
    pulseUiTap: () => {
      events.uiTaps++;
    },
    canGoHome: () => homeAvailable,
    goHome: () => {
      events.wentHome++;
      return true;
    },
    onPauseOpened: () => {
      events.pauseOpened++;
    },
    onStateChange: () => {
      if (opts?.clock) {
        const paused = ctrl.isSettingsPaused;
        opts.clock.setPaused(paused);
        if (paused) opts.clock.input.releaseAll();
      }
    },
  });

  const restLevels = (): OverlayButtonLevels => ({
    a: false,
    b: false,
    x: false,
    y: false,
    trigger: false,
    stickX: 0,
    stickY: 0,
  });

  function step(dt = 0.05, levels: Partial<OverlayButtonLevels> = {}, ray: AimRay | null = null) {
    ctrl.step({
      dt,
      presenting: true,
      away: false,
      reducedMotion: false,
      ray,
      levels: { ...restLevels(), ...levels },
    });
  }

  function pressButton(btn: 'a' | 'b' | 'trigger', ray: AimRay | null = null) {
    step(0.02, {}, ray);
    step(0.02, { [btn]: true }, ray);
    step(0.02, {}, ray);
  }

  function flickStick(dir: -1 | 1) {
    step(0.02, { stickY: dir * 0.85 });
    step(0.02, { stickY: 0 });
  }

  return {
    ctrl,
    drawn,
    events,
    setHit(hit: OverlayHit | null) {
      nextHit = hit;
    },
    setHomeAvailable(v: boolean) {
      homeAvailable = v;
    },
    step,
    pressButton,
    flickStick,
  };
}

describe('C3: Lit dash Pause button & pictogram in the merged cockpit', () => {
  it('merges cab-pause-button into CabBody with 0 extra meshes and keeps clear of bristles and controls', () => {
    const shell = new CabShell();
    shell.group.updateMatrixWorld(true);
    // Still exactly 3 merged static shell meshes (gloss, satin, rubber).
    expect(shell.body.group.children.length).toBe(3);

    // A ray from the calibrated eye (0, 0, 0) to the Pause button face names 'cab-pause-button'.
    const ray = new THREE.Raycaster();
    const face = pauseButtonFaceCentre();
    ray.set(new THREE.Vector3(0, 0, 0), face.clone().normalize());
    const hit = ray.intersectObject(shell.body.group, true)[0];
    expect(hit).toBeDefined();
    expect(shell.body.partOf(hit.object, hit.faceIndex!)).toBe('cab-pause-button');

    // Outward normal points toward the eye (positive dot with -centre).
    const normal = pauseButtonNormal();
    expect(normal.dot(PAUSE_BUTTON.centre.clone().negate().normalize())).toBeCloseTo(1, 6);

    // Inside seated arm reach (< 0.70 m for D3 poke), outside +-16 deg brush column, and clear of stick/lever.
    const c = PAUSE_BUTTON.centre;
    expect(c.length()).toBeLessThan(0.7);
    const azimuthDeg = Math.abs(THREE.MathUtils.radToDeg(Math.atan2(c.x, -c.z)));
    expect(azimuthDeg).toBeGreaterThan(16);
    expect(c.distanceTo(new THREE.Vector3(CONTROLS.stick.x, CONTROLS.stick.y, CONTROLS.stick.z))).toBeGreaterThan(0.14);
    expect(c.distanceTo(new THREE.Vector3(CONTROLS.lever.x, CONTROLS.lever.y, CONTROLS.lever.z))).toBeGreaterThan(0.5);

    // Center dash shelf cyan trim (0, -0.5, -0.41) must stay clear of cab-pause-pod/rim/button.
    const trimTarget = new THREE.Vector3(0, -0.5, -0.41);
    ray.set(new THREE.Vector3(0, 0, 0), trimTarget.clone().normalize());
    const trimHit = ray.intersectObject(shell.body.group, true)[0];
    expect(trimHit).toBeDefined();
    expect(shell.body.partOf(trimHit.object, trimHit.faceIndex!)).not.toMatch(/^cab-pause-/);

    // Seated slumped forward-left road sightline (eye 0.40 m below calibrated seat -> (-2.2, -1.26, -4.28)) must clear the Pause button.
    const slumpedEye = new THREE.Vector3(-0.0315, -0.4, 0);
    const roadPoint = new THREE.Vector3(-2.2, -1.26, -4.28);
    ray.set(slumpedEye, roadPoint.clone().sub(slumpedEye).normalize());
    const roadHits = ray.intersectObject(shell.body.group, true);
    const hitPause = roadHits.some((h) => /^cab-pause-/.test(shell.body.partOf(h.object, h.faceIndex!) ?? ''));
    expect(hitPause).toBe(false);

    shell.dispose();
  });

  it('lights the "||" pause pictogram inside CabLamps.emissive (0 extra draws) across idle, first-run highlight, and paused states', () => {
    const lamps = new CabLamps();
    // Still exactly 2 draws: 1 emissive mesh + 1 instanced halo batch.
    expect(lamps.group.children).toEqual([lamps.emissive, lamps.halos]);

    lamps.update(0, false);
    expect(lamps.state().pause.colorHex).toBe(PAUSE_LAMP_COLORS.idle);
    expect(lamps.state().pause.paused).toBe(false);

    lamps.setPauseState(false, true);
    lamps.update(0.5, false);
    expect(lamps.state().pause.highlighted).toBe(true);
    expect(lamps.state().pause.colorHex).toBe(PAUSE_LAMP_COLORS.highlighted);

    lamps.setPauseState(true, true);
    lamps.update(1.0, false);
    expect(lamps.state().pause.paused).toBe(true);
    expect(lamps.state().pause.colorHex).toBe(PAUSE_LAMP_COLORS.paused);

    lamps.dispose();
  });
});

describe('C3: Pause triggers, frozen run, and held-button safety', () => {
  it('opens Pause once via 0.65 s centered stick hold, Escape, and dash button trigger without re-firing while open', () => {
    // 1. Centered left-stick hold (0.65 s): fires menu once, never twice while held, and requires release.
    const qi = new QuestInput();
    qi.setView('cab');
    // Controller present at rest first (a stick already held across a view switch is intentionally ignored).
    qi.sampleFrame({
      left: makePad(),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    const h1 = createPauseHarness();
    let opened = 0;
    for (let i = 0; i < 30; i++) {
      if (!h1.ctrl.isOpen) {
        qi.sampleFrame({
          left: makePad([XR_BUTTON.thumbstick], [0, 0]),
          right: makePad(),
          keys: null,
          head: { x: 0, y: 1.2, z: 0 },
          boardCentre: { x: 0, y: 0, z: 0 },
          aim: null,
          dt: 0.05,
        });
      }
      if (qi.takeViewActions().menu && !h1.ctrl.isOpen) {
        h1.ctrl.openPause(0.25, true);
        opened++;
      }
    }
    expect(PAUSE_HOLD_SEC).toBeCloseTo(0.65, 5);
    expect(opened).toBe(1);
    expect(h1.ctrl.mode).toBe('pause');
    expect(h1.events.pauseOpened).toBe(1);

    // 2. Dash Pause button trigger: opens once from gameplay; repeated triggers while open return false.
    const h2 = createPauseHarness();
    expect(h2.ctrl.pressPauseButton(0.25, true)).toBe(true);
    expect(h2.ctrl.mode).toBe('pause');
    h2.step(0.3);
    h2.flickStick(1);
    expect(h2.ctrl.selected).toBe(1);
    expect(h2.ctrl.pressPauseButton(0.25, true)).toBe(false);
    expect(h2.ctrl.selected).toBe(1); // Not reset!
    expect(h2.events.pauseOpened).toBe(1);

    // 3. Desktop Escape: opens Pause once from gameplay and closes it on second Escape.
    const h3 = createPauseHarness();
    h3.ctrl.handleEscape();
    expect(h3.ctrl.mode).toBe('pause');
    expect(h3.events.pauseOpened).toBe(1);
    h3.ctrl.handleEscape();
    expect(h3.ctrl.mode).toBe('none');
  });

  it('freezes the PlayClock while Pause (and Cities or Settings opened from Pause) is open', () => {
    const clock = new PlayClock();
    clock.input.setView('cab');
    const h = createPauseHarness({ clock });

    let simSteps = 0;
    let tMs = 1000;
    const advanceFrame = (dtSec: number) => {
      tMs += dtSec * 1000;
      return clock.frame(tMs, () => {
        simSteps++;
      });
    };

    advanceFrame(0.016);
    advanceFrame(0.05);
    expect(simSteps).toBeGreaterThan(0);
    const stepsBeforePause = simSteps;

    // Open Pause -> clock frozen across Pause, Restart prompt, Cities, and Settings.
    h.ctrl.openPause(0.25, true);
    expect(h.ctrl.isSettingsPaused).toBe(true);
    expect(clock.isPaused).toBe(true);
    for (let i = 0; i < 15; i++) {
      h.step(0.05);
      advanceFrame(0.05);
    }
    expect(simSteps).toBe(stepsBeforePause);

    // Navigate to Cities from Pause -> still frozen!
    h.flickStick(1);
    h.flickStick(1); // 'cities'
    h.pressButton('a');
    expect(h.ctrl.mode).toBe('cities');
    expect(clock.isPaused).toBe(true);
    advanceFrame(0.2);
    expect(simSteps).toBe(stepsBeforePause);

    // Return to Pause with B, then open Settings -> still frozen!
    h.step(0.3);
    h.pressButton('b');
    expect(h.ctrl.mode).toBe('pause');
    expect(h.ctrl.selected).toBe(2);
    h.step(0.3);
    h.flickStick(1); // 'settings'
    h.pressButton('a');
    expect(h.ctrl.mode).toBe('settings');
    expect(clock.isPaused).toBe(true);
    advanceFrame(0.2);
    expect(simSteps).toBe(stepsBeforePause);

    // Return to Pause with B, then Resume -> clock resumes cleanly without catching up paused time!
    h.step(0.3);
    h.pressButton('b');
    expect(h.ctrl.mode).toBe('pause');
    expect(h.ctrl.selected).toBe(3);
    h.step(0.3);
    h.setHit({ u: 0.5, v: 0.3, buttonIndex: 0 });
    h.pressButton('trigger', TEST_RAY);
    expect(h.ctrl.mode).toBe('none');
    expect(clock.isPaused).toBe(false);

    // First frame after resume absorbs paused wall-clock jump (0 catch-up steps), next frame steps normally.
    const resumeLf = advanceFrame(0.016);
    expect(resumeLf.steps).toBe(0);
    advanceFrame(0.02);
    expect(simSteps).toBeGreaterThan(stepsBeforePause);
  });

  it('ignores buttons and sticks held when Pause opens and when returning to play until released to neutral', () => {
    const clock = new PlayClock();
    const qi = clock.input;
    qi.setView('cab');
    const h = createPauseHarness({ clock });

    // Player is actively driving, scrubbing, holding grip (Full), holding A/B/X/Y, and holding left stick click.
    const heldLeft = makePad(
      [XR_BUTTON.squeeze, XR_BUTTON.thumbstick, XR_BUTTON.primary, XR_BUTTON.secondary, XR_BUTTON.trigger],
      [0, -0.9],
    );
    const heldRight = makePad([XR_BUTTON.trigger, XR_BUTTON.primary, XR_BUTTON.secondary], [0.9, 0]);
    qi.sampleFrame({
      left: heldLeft,
      right: heldRight,
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    expect(qi.scrubHeld).toBe(true);

    // Pause opens while everything is held -> immediately drops held scrub & move, and held A/trigger on card do NOT resume!
    h.ctrl.openPause(0.25, true);
    expect(qi.scrubHeld).toBe(false);
    expect(qi.stickHeld).toEqual({ x: 0, y: 0 });
    h.step(0.35, { a: true, trigger: true }, TEST_RAY);
    expect(h.ctrl.mode).toBe('pause');

    // Player releases card buttons, resumes via A, THEN holds every gameplay button/trigger/stick across the return frame!
    h.step(0.02, {});
    h.step(0.02, { a: true });
    expect(h.ctrl.mode).toBe('none');
    expect(h.events.heldNeutral).toBe(1);

    // While all buttons, triggers, grips, and sticks remain held on return: nothing fires and nothing moves!
    for (let i = 0; i < 20; i++) {
      qi.sampleFrame({
        left: heldLeft,
        right: heldRight,
        keys: null,
        head: { x: 0, y: 1.2, z: 0 },
        boardCentre: { x: 0, y: 0, z: 0 },
        aim: null,
        dt: 0.05,
      });
      const viewActs = qi.takeViewActions();
      expect(viewActs.snap).toBe(0);
      expect(viewActs.map).toBe(false);
      expect(viewActs.menu).toBe(false);
      const cmd = qi.command();
      expect(cmd.moveX).toBe(0);
      expect(cmd.moveZ).toBe(0);
      expect(cmd.scrubHeld).toBe(false);
      expect(cmd.fireFlossRequested).toBe(false);
      expect(cmd.fireRinseRequested).toBe(false);
      expect(cmd.fireDiscloseRequested).toBe(false);
    }

    // Releasing controls to neutral re-enables them cleanly on the next intentional input.
    qi.sampleFrame({
      left: makePad(),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    expect(qi.neutralWait).toEqual([]);
    qi.sampleFrame({
      left: makePad([], [0, -1]),
      right: makePad([XR_BUTTON.trigger, XR_BUTTON.primary]),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    const liveCmd = qi.command();
    expect(liveCmd.scrubHeld).toBe(true);
    expect(liveCmd.fireFlossRequested).toBe(true);
  });
});

describe('C3: Pause card actions, one-step Restart confirmation, Home hook, and first-run hint', () => {
  it('asks once before restarting the city and allows cancelling via Keep playing, B, or Escape', () => {
    const h = createPauseHarness({ cityId: 'world_3' });
    h.ctrl.openPause(0.25, false);
    h.step(0.3);

    // Select 'Restart city' (index 1) and press A -> asks once, 0 transitions yet!
    h.flickStick(1);
    expect(h.ctrl.activePauseButtons[h.ctrl.selected]?.id).toBe('restart');
    h.pressButton('a');
    expect(h.ctrl.pauseConfirmRestart).toBe(true);
    expect(h.events.transitions).toEqual([]);
    expect(h.ctrl.activePauseButtons.map((b) => b.id)).toEqual(['confirmRestart', 'cancelRestart']);

    // Cancel via B -> back on main Pause card with 'Restart city' selected, 0 transitions.
    h.step(0.25);
    h.pressButton('b');
    expect(h.ctrl.pauseConfirmRestart).toBe(false);
    expect(h.ctrl.mode).toBe('pause');
    expect(h.ctrl.activePauseButtons[h.ctrl.selected]?.id).toBe('restart');
    expect(h.events.transitions).toEqual([]);

    // Ask again, cancel via 'Keep playing' button -> back on Pause card, 0 transitions.
    h.step(0.25);
    h.pressButton('a');
    expect(h.ctrl.pauseConfirmRestart).toBe(true);
    h.step(0.25);
    h.flickStick(1);
    expect(h.ctrl.activePauseButtons[h.ctrl.selected]?.id).toBe('cancelRestart');
    h.pressButton('a');
    expect(h.ctrl.pauseConfirmRestart).toBe(false);
    expect(h.events.transitions).toEqual([]);

    // Ask again, confirm via 'Restart city' -> restarts current city once and closes Pause!
    h.step(0.25);
    h.pressButton('a');
    expect(h.ctrl.pauseConfirmRestart).toBe(true);
    h.step(0.25);
    expect(h.ctrl.activePauseButtons[h.ctrl.selected]?.id).toBe('confirmRestart');
    h.pressButton('a');
    expect(h.events.transitions).toEqual(['world_3']);
    expect(h.ctrl.mode).toBe('none');
  });

  it('offers Home when HomeWorld is available (H2) and validates non-overlapping >= 96 px hit boxes across all layouts', () => {
    expect(buildPauseButtons({ homeAvailable: false }).map((b) => b.label)).toEqual([
      'Resume',
      'Restart city',
      'Cities',
      'Settings',
    ]);
    expect(buildPauseButtons({ homeAvailable: true }).map((b) => b.label)).toEqual([
      'Resume',
      'Restart city',
      'Cities',
      'Settings',
      'Home',
    ]);

    for (const [count, confirm] of [
      [4, false],
      [5, false],
      [2, true],
    ] as const) {
      const rects = computePauseHitRects(count, confirm);
      expect(rects.length).toBe(count);
      for (const r of rects) {
        expect(r.h).toBeGreaterThanOrEqual(UI_BUTTON.minHeight);
      }
      expect(validateButtonRects(rects)).toEqual({ ok: true, errors: [] });
    }

    // Exercise Home activation when enabled + 2D drawPauseCard at 1.4x high-contrast.
    const h = createPauseHarness({ homeAvailable: true });
    h.ctrl.openPause(0.25, false);
    h.step(0.3);
    h.setHit({ u: 0.5, v: 0.85, buttonIndex: 4 });
    h.pressButton('trigger', TEST_RAY);
    expect(h.events.wentHome).toBe(1);
    expect(h.ctrl.mode).toBe('none');

    const { g, texts } = makeFakeCanvasCtx();
    const drawnRects = drawPauseCard(g, {
      cityId: 'world_1',
      cityTitle: 'Toronto',
      buttons: buildPauseButtons({ homeAvailable: true }),
      confirmRestart: false,
      selectedIndex: 0,
      textSize: 1.4,
      highContrast: true,
    });
    expect(drawnRects.length).toBe(5);
    expect(texts).toContain('Paused');
    expect(texts).toContain('Resume');
    expect(texts).toContain('Home');
  });

  it('shows the first-run pause instruction line only on a brand-new save during its active window until Pause opens', () => {
    const freshSave = createDefaultSave(1_700_000_000_000);
    expect(isFirstRunSave(freshSave)).toBe(true);

    const hint = new FirstRunPauseHint();
    const delaySec = TUNING.firstRunPauseDelaySec.value;
    const holdSec = TUNING.firstRunPauseHoldSec.value;

    // Before delaySec (e.g., initial goal reading at t = 0.1 s): inactive.
    expect(hint.isActive({ firstRunSave: true, elapsedSec: 0.1, delaySec, holdSec })).toBe(false);
    // Inside [delaySec, delaySec + holdSec): active!
    expect(hint.isActive({ firstRunSave: true, elapsedSec: delaySec + 0.5, delaySec, holdSec })).toBe(true);
    expect(FIRST_RUN_PAUSE_LINE.toLowerCase()).toContain('pause');

    // Past the window: auto-dismisses and does not reappear if the run restarts in the same session.
    expect(hint.isActive({ firstRunSave: true, elapsedSec: delaySec + holdSec + 0.1, delaySec, holdSec })).toBe(false);
    expect(hint.isActive({ firstRunSave: true, elapsedSec: delaySec + 0.5, delaySec, holdSec })).toBe(false);

    // Erase Save resets the hint, and opening Pause dismisses it immediately.
    hint.reset();
    expect(hint.isActive({ firstRunSave: true, elapsedSec: delaySec + 1.0, delaySec, holdSec })).toBe(true);
    hint.dismiss();
    expect(hint.isActive({ firstRunSave: true, elapsedSec: delaySec + 1.5, delaySec, holdSec })).toBe(false);

    // Any save with a cleared city or recorded brush stamp is not a first-run save.
    const veteranSave = createDefaultSave(1_700_000_000_000);
    veteranSave.worlds.world_1.completed = true;
    expect(isFirstRunSave(veteranSave)).toBe(false);
  });
});
