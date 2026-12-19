import { describe, expect, it } from 'vitest';
import type { MolarFinish } from '../src/config/cityFinale';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import type { AimRay } from '../src/quest/cockpit/reticle';
import { DEFAULT_COMFORT_PREFS, type QuestComfortPrefs } from '../src/quest/comfortPrefs';
import { computeCitiesHitRects } from '../src/quest/panel/cards/citiesCard';
import { computeSettingsHitRects } from '../src/quest/panel/cards/settingsCard';
import { computeVictoryHitRects } from '../src/quest/panel/cards/victoryCard';
import type { OverlayHit, ShowPauseCardOptions, ShowVictoryCardOptions } from '../src/quest/panel/OverlayCard';
import {
  OverlayController,
  type OverlayCardPort,
  type OverlayCityInfo,
  type OverlayStepInput,
} from '../src/quest/panel/overlayController';
import { validateButtonRects } from '../src/quest/panel/uiKit';
import {
  buildVictoryViewModel,
  type CityPickerItem,
  type CitySummary,
  type OverlayButtonLevels,
  type SettingsRowSpec,
  type VictoryViewModel,
} from '../src/quest/panel/victoryModel';
import type { QuestMissionReport } from '../src/quest/run';
import type { StageLook } from '../src/quest/stageLook';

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

function restLevels(): OverlayButtonLevels {
  return { a: false, b: false, x: false, y: false, trigger: false, stickY: 0, stickX: 0 };
}

function makeReport(worldId = 'world_1'): QuestMissionReport {
  return {
    worldId,
    mode: 'ARCADE',
    won: true,
    unlockedHistoryNoteId: null,
    bonusRescueIons: 0,
    newBest: true,
    campaignMastered: false,
    justMastered: false,
    unlockedUpgradeNames: [],
    nextWorldId: 'world_2',
    breakdown: {
      restorationPts: 4200,
      techniquePts: 2400,
      ecologyPts: 1620,
      parTimePts: 1200,
      totalScore: 9420,
      grade: 'S',
      cleanlinessPct: 97,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 112,
      ionsEarned: 18,
    },
  };
}

function createHarness(opts?: {
  cityId?: string;
  museumMode?: boolean;
  inSanctuary?: boolean;
  finishes?: MolarFinish[];
  allowPassthrough?: boolean;
  inCab?: boolean;
}) {
  let currentCity: OverlayCityInfo | null = {
    id: opts?.cityId ?? 'world_1',
    title: 'Enamel Basin',
    museumMode: opts?.museumMode ?? false,
  };
  let prefs: QuestComfortPrefs = { ...DEFAULT_COMFORT_PREFS };
  let stageLook: StageLook = 'classic';
  let muted = false;
  let inSanctuary = opts?.inSanctuary ?? true;
  let finaleActive = inSanctuary;
  const finishes: MolarFinish[] = opts?.finishes ?? ['pristine', 'empty', 'empty', 'empty', 'empty'];
  const save = createDefaultSave(1_700_000_000_000);
  save.worlds.world_1 = {
    unlocked: true,
    completed: true,
    timesCleared: 1,
    bestScore: 9420,
    bestGrade: 'S',
    bestCleanlinessPct: 97,
    sitesRestoredMax: 10,
  };

  let nextHit: OverlayHit | null = null;
  const drawn = {
    hideCalls: 0,
    victory: null as {
      vm: VictoryViewModel;
      armProgress: number;
      selectedIndex: number;
      pointer: { u: number; v: number } | null;
      reveal01: number;
      hasTrophyBeside: boolean;
      opts?: ShowVictoryCardOptions;
    } | null,
    settings: null as {
      rows: readonly SettingsRowSpec[];
      selectedIndex: number;
      pointer: { u: number; v: number } | null;
    } | null,
    cities: null as {
      items: readonly CityPickerItem[];
      sparkleSummary: string;
      selectedIndex: number;
      pointer: { u: number; v: number } | null;
    } | null,
    pause: null as ShowPauseCardOptions | null,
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
    showVictory(vm, armProgress, selectedIndex, pointer, reveal01 = 1, hasTrophyBeside = false, vOpts) {
      drawn.victory = {
        vm,
        armProgress,
        selectedIndex,
        pointer: pointer ? { ...pointer } : null,
        reveal01,
        hasTrophyBeside,
        opts: vOpts ? { ...vOpts } : undefined,
      };
    },
    showSettings(rows, selectedIndex, pointer) {
      drawn.settings = {
        rows,
        selectedIndex,
        pointer: pointer ? { ...pointer } : null,
      };
    },
    showCities(items, sparkleSummary, selectedIndex, pointer) {
      drawn.cities = {
        items,
        sparkleSummary,
        selectedIndex,
        pointer: pointer ? { ...pointer } : null,
      };
    },
  };

  const events = {
    transitions: [] as string[],
    replayedFinales: [] as boolean[],
    exitedFinaleKeepVictory: 0,
    viewToggles: 0,
    heldNeutral: 0,
    uiTaps: 0,
    starLands: [] as number[],
    attached: 0,
    stateChanges: 0,
    savedStageLooks: [] as { look: StageLook; cityId: string }[],
  };

  let transitionAsync = true;
  let report: QuestMissionReport | null = {
    ...makeReport(currentCity.id),
    campaignMastered: finishes.every((f) => f !== 'empty'),
  };

  const buildVm = (): VictoryViewModel | null => {
    if (!report || !currentCity) return null;
    const summary = PLAYABLE.find((c) => c.id === currentCity!.id) ?? { id: currentCity.id, label: currentCity.id };
    return buildVictoryViewModel(
      report,
      summary,
      PLAYABLE,
      opts?.inCab ?? true,
      opts?.allowPassthrough ?? true,
      finishes,
      true,
    );
  };

  const ctrl = new OverlayController({
    card,
    getPlayableCities: () => PLAYABLE,
    getFallbackCityId: () => 'world_1',
    getCurrentCity: () => currentCity,
    getComfortPrefs: () => prefs,
    applyComfortPrefs: (next) => {
      prefs = { ...next };
    },
    getStageLook: () => stageLook,
    toggleAndSaveStageLook: (cityId) => {
      stageLook = stageLook === 'classic' ? 'museum' : 'classic';
      events.savedStageLooks.push({ look: stageLook, cityId });
    },
    isMuted: () => muted,
    setMuted: (m) => {
      muted = m;
    },
    getSave: () => save,
    getMolarFinishes: () => finishes,
    rebuildVictoryModel: buildVm,
    isInSanctuary: () => inSanctuary,
    attachOverlayToActiveView: () => {
      events.attached++;
    },
    startCityTransition: (cityId) => {
      events.transitions.push(cityId);
      if (!transitionAsync) {
        currentCity = { id: cityId, title: cityId, museumMode: false };
        ctrl.reset();
      }
      return transitionAsync;
    },
    beginReplayFinale: (ending) => {
      if (!report) return false;
      events.replayedFinales.push(ending);
      return true;
    },
    exitFinaleKeepVictory: () => {
      if (!finaleActive) return false;
      finaleActive = false;
      inSanctuary = false;
      events.exitedFinaleKeepVictory++;
      return true;
    },
    pressViewToggle: () => {
      events.viewToggles++;
    },
    holdInputNeutral: () => {
      events.heldNeutral++;
    },
    pulseUiTap: () => {
      events.uiTaps++;
    },
    onVictoryStarLand: (starNum) => {
      events.starLands.push(starNum);
    },
    onStateChange: () => {
      events.stateChanges++;
    },
  });

  function step(
    partial?: Omit<Partial<OverlayStepInput>, 'levels'> & { levels?: Partial<OverlayButtonLevels> },
  ) {
    const levels: OverlayButtonLevels = { ...restLevels(), ...(partial?.levels ?? {}) };
    ctrl.step({
      dt: partial?.dt ?? 0.05,
      presenting: partial?.presenting ?? true,
      away: partial?.away ?? false,
      reducedMotion: partial?.reducedMotion ?? false,
      ray: partial?.ray === undefined ? null : partial.ray,
      levels,
    });
  }

  function arm(reducedMotion = false) {
    for (let i = 0; i < 22; i++) {
      step({ dt: 0.05, reducedMotion, levels: restLevels() });
    }
  }

  function pressButton(key: 'a' | 'b' | 'x' | 'y' | 'trigger', ray: AimRay | null = null) {
    step({ dt: 0.02, ray, levels: { [key]: true } });
    step({ dt: 0.02, ray, levels: {} });
  }

  function flickStick(dir: -1 | 1, ray: AimRay | null = null) {
    step({ dt: 0.02, ray, levels: { stickY: dir * 0.9 } });
    step({ dt: 0.02, ray, levels: { stickY: 0 } });
  }

  function flickHoriz(dir: -1 | 1, ray: AimRay | null = null) {
    step({ dt: 0.02, ray, levels: { stickX: dir * 0.9 } });
    step({ dt: 0.02, ray, levels: { stickX: 0 } });
  }

  return {
    ctrl,
    drawn,
    events,
    getPrefs: () => prefs,
    getStageLook: () => stageLook,
    isMuted: () => muted,
    setHit: (hit: OverlayHit | null) => {
      nextHit = hit;
    },
    setInSanctuary: (v: boolean) => {
      inSanctuary = v;
      finaleActive = v;
    },
    setTransitionAsync: (v: boolean) => {
      transitionAsync = v;
    },
    setReport: (r: QuestMissionReport | null) => {
      report = r;
    },
    step,
    arm,
    pressButton,
    flickStick,
    flickHoriz,
  };
}

describe('B1 + C2: OverlayController — 3-view Victory card, More list, star reveal & non-overlapping hit boxes', () => {
  it('activates main 3 Victory buttons (primary, secondary, more) and every More list item (finale, cities, view, back) via stick + A', () => {
    // 1. Primary -> Next city (world_2)
    {
      const h = createHarness();
      h.ctrl.enterSanctuary();
      h.arm();
      expect(h.ctrl.activeVictoryButtons.map((b) => b.id)).toEqual(['primary', 'secondary', 'more']);
      h.pressButton('a');
      expect(h.events.transitions).toEqual(['world_2']);
      expect(h.ctrl.mode).toBe('none');
    }

    // 2. Secondary -> Replay (world_1)
    {
      const h = createHarness();
      h.ctrl.enterSanctuary();
      h.arm();
      h.flickStick(1);
      expect(h.ctrl.selected).toBe(1);
      h.pressButton('a');
      expect(h.events.transitions).toEqual(['world_1']);
      expect(h.ctrl.mode).toBe('none');
    }

    // 3. More -> opens [finale, cities, view, back], then activates each option via stick + A
    const moreExpectations: Array<{
      index: number;
      id: string;
      verify: (h: ReturnType<typeof createHarness>) => void;
    }> = [
      {
        index: 0,
        id: 'finale',
        verify: (h) => {
          expect(h.events.replayedFinales).toEqual([false]);
          expect(h.ctrl.mode).toBe('none');
        },
      },
      {
        index: 1,
        id: 'cities',
        verify: (h) => {
          expect(h.ctrl.mode).toBe('cities');
          expect(h.ctrl.citiesReturnMode).toBe('victory');
        },
      },
      {
        index: 2,
        id: 'view',
        verify: (h) => {
          expect(h.events.exitedFinaleKeepVictory).toBe(1);
          expect(h.events.viewToggles).toBe(1);
          expect(h.ctrl.mode).toBe('victory');
          expect(h.ctrl.victoryMoreOpen).toBe(false);
          expect(h.ctrl.isArmed).toBe(false);
        },
      },
      {
        index: 3,
        id: 'back',
        verify: (h) => {
          expect(h.ctrl.mode).toBe('victory');
          expect(h.ctrl.victoryMoreOpen).toBe(false);
          expect(h.ctrl.selected).toBe(2);
        },
      },
    ];

    for (const exp of moreExpectations) {
      const h = createHarness();
      h.ctrl.enterSanctuary();
      h.arm();
      h.flickStick(-1); // wraps to index 2 ('more')
      expect(h.ctrl.selected).toBe(2);
      h.pressButton('a');
      expect(h.ctrl.victoryMoreOpen).toBe(true);
      expect(h.ctrl.activeVictoryButtons.map((b) => b.id)).toEqual(['finale', 'cities', 'view', 'back']);
      h.step({ dt: 0.2 }); // clear 0.15s sub-menu guard
      for (let i = 0; i < exp.index; i++) h.flickStick(1);
      expect(h.ctrl.activeVictoryButtons[h.ctrl.selected]?.id).toBe(exp.id);
      h.pressButton('a');
      exp.verify(h);
    }
  });

  it('switches between Result, Details, and Did you know via stick left/right, page-dot tabs, and B back', () => {
    const h = createHarness();
    h.ctrl.enterSanctuary();
    h.arm();
    expect(h.ctrl.victoryView).toBe('result');

    // Stick right -> details -> fact -> result; stick left -> fact
    h.flickHoriz(1);
    expect(h.ctrl.victoryView).toBe('details');
    h.flickHoriz(1);
    expect(h.ctrl.victoryView).toBe('fact');
    h.flickHoriz(1);
    expect(h.ctrl.victoryView).toBe('result');
    h.flickHoriz(-1);
    expect(h.ctrl.victoryView).toBe('fact');

    // B on a sub-view returns to 'result'
    h.pressButton('b');
    expect(h.ctrl.victoryView).toBe('result');

    // Pointing at page-dot tabs (indices 3, 4, 5) + Trigger switches directly to each view
    h.setHit({ u: 0.5, v: 0.2, buttonIndex: 4 });
    h.pressButton('trigger', TEST_RAY);
    expect(h.ctrl.victoryView).toBe('details');

    h.setHit({ u: 0.8, v: 0.2, buttonIndex: 5 });
    h.step({ dt: 0.02, ray: TEST_RAY });
    expect(h.ctrl.selected).toBe(5);
    h.pressButton('a', TEST_RAY);
    expect(h.ctrl.victoryView).toBe('fact');

    // Opening More and pressing B closes More back to the main card
    h.setHit({ u: 0.8, v: 0.85, buttonIndex: 2 });
    h.pressButton('trigger', TEST_RAY);
    expect(h.ctrl.victoryMoreOpen).toBe(true);
    h.step({ dt: 0.2 });
    h.pressButton('b');
    expect(h.ctrl.victoryMoreOpen).toBe(false);
    expect(h.ctrl.selected).toBe(2);
  });

  it('lands stars one by one with sound/haptics normally and shows all stars immediately under Reduce Motion', () => {
    const hNormal = createHarness();
    hNormal.ctrl.enterSanctuary();
    for (let i = 0; i < 60; i++) {
      hNormal.step({ dt: 0.05, reducedMotion: false });
    }
    expect(hNormal.ctrl.victoryLitStars).toBe(5);
    expect(hNormal.events.starLands).toEqual([1, 2, 3, 4, 5]);

    const hReduced = createHarness();
    hReduced.ctrl.enterSanctuary();
    hReduced.step({ dt: 0.016, reducedMotion: true });
    expect(hReduced.ctrl.victoryLitStars).toBe(5);
    expect(hReduced.events.starLands).toEqual([]);
  });

  it('keeps non-overlapping >= 96 px hit boxes with >= 16 px gaps across Victory, More, Cities, and Settings', () => {
    const h = createHarness();
    h.ctrl.enterSanctuary();
    const vm = h.ctrl.victoryVm!;
    expect(validateButtonRects(computeVictoryHitRects(vm, false))).toEqual({ ok: true, errors: [] });
    expect(validateButtonRects(computeVictoryHitRects(vm, true))).toEqual({ ok: true, errors: [] });
    expect(validateButtonRects(computeCitiesHitRects(PLAYABLE.length))).toEqual({ ok: true, errors: [] });
    expect(validateButtonRects(computeSettingsHitRects(7))).toEqual({ ok: true, errors: [] });
  });

  it('activates Victory shortcuts X (flight, including 5-city ending), Y (Map Room), pointer + trigger, and Enter', () => {
    const hX = createHarness({ finishes: ['pristine', 'clean', 'polished', 'clean', 'pristine'] });
    hX.ctrl.enterSanctuary();
    hX.arm();
    hX.pressButton('x');
    expect(hX.events.replayedFinales).toEqual([true]);

    const hY = createHarness();
    hY.ctrl.enterSanctuary();
    hY.arm();
    hY.pressButton('y');
    expect(hY.events.exitedFinaleKeepVictory).toBe(1);
    expect(hY.events.viewToggles).toBe(1);

    const hEnter = createHarness();
    hEnter.ctrl.enterSanctuary();
    hEnter.ctrl.handleEnter(); // ignored while unarmed
    expect(hEnter.events.transitions).toEqual([]);
    hEnter.arm();
    hEnter.ctrl.handleEnter();
    expect(hEnter.events.transitions).toEqual(['world_2']);

    const hMiss = createHarness();
    hMiss.ctrl.enterSanctuary();
    hMiss.arm();
    hMiss.setHit({ u: 0.1, v: 0.1, buttonIndex: -1 });
    hMiss.pressButton('trigger', TEST_RAY);
    expect(hMiss.ctrl.mode).toBe('victory');
    expect(hMiss.events.uiTaps).toBe(0);
  });

  it('enforces 1 s arming guard, A4 away suspension, and passthrough view-button exclusion', () => {
    const h = createHarness({ allowPassthrough: false });
    h.ctrl.enterSanctuary();
    expect(h.ctrl.victoryVm?.moreButtons?.find((b) => b.id === 'view')).toBeUndefined();

    // Held buttons across 1.0 s arming window must never fire
    for (let i = 0; i < 25; i++) {
      h.step({ dt: 0.05, levels: { a: true, b: true, x: true, trigger: true, stickY: 0.9, stickX: 0.9 } });
    }
    expect(h.ctrl.isArmed).toBe(true);
    expect(h.events.transitions).toEqual([]);
    expect(h.ctrl.victoryView).toBe('result');

    // Away suspends pointer, timers, and held inputs
    const revBefore = h.ctrl.victoryRevealSec;
    h.setHit({ u: 0.5, v: 0.85, buttonIndex: 0 });
    h.step({ dt: 0.5, away: true, ray: TEST_RAY, levels: { a: false, trigger: false } });
    expect(h.ctrl.victoryRevealSec).toBe(revBefore);
    expect(h.drawn.victory?.pointer).toBeNull();
    h.step({ dt: 0.05, away: false, ray: TEST_RAY, levels: { a: true, trigger: true } });
    expect(h.events.transitions).toEqual([]);

    // Release, then press -> confirms!
    h.step({ dt: 0.02, away: false, levels: {} });
    h.pressButton('a');
    expect(h.events.transitions).toEqual(['world_2']);
  });
});

describe('B1: OverlayController — Settings card', () => {
  it('switches across all 4 Settings tabs via stick left/right and tab buttons and toggles rows via stick + A and pointer + trigger (C4)', () => {
    for (const via of ['a', 'trigger'] as const) {
      const h = createHarness({ cityId: 'world_1', museumMode: false, inSanctuary: false });
      h.ctrl.openSettings(0.25, true);
      expect(h.ctrl.isSettingsPaused).toBe(true);
      expect(h.ctrl.settingsTab).toBe('play');
      expect(h.events.uiTaps).toBe(1);
      h.step({ dt: 0.3 });

      const activateAt = (idx: number) => {
        if (via === 'a') {
          while (h.ctrl.selected !== idx) h.flickStick(1);
          h.pressButton('a');
        } else {
          h.setHit({ u: 0.5, v: 0.3 + idx * 0.08, buttonIndex: idx });
          h.pressButton('trigger', TEST_RAY);
        }
      };

      // Play tab: Handedness (0), One-handed play (1), Full speed (2), Drive speed (3), Quality (4), City look (5).
      activateAt(0);
      expect(h.getPrefs().hand).toBe('left');
      activateAt(1);
      expect(h.getPrefs().oneHanded).toBe(true);
      activateAt(2);
      expect(h.getPrefs().fullSpeed).toBe('toggle');
      activateAt(3);
      expect(h.getPrefs().speed).toBe('cruise');
      activateAt(4);
      expect(h.getPrefs().quality).toBe('high');
      expect(h.drawn.settings?.rows[4]?.value).toContain('scale next VR');
      activateAt(5);
      expect(h.getStageLook()).toBe('museum');
      expect(h.drawn.settings?.rows[5]?.value).toContain('(next visit)');

      // Switch to Comfort tab via stick right (for 'a') or pointing at Comfort tab button (rowCount + 1).
      if (via === 'a') {
        h.step({ dt: 0.02, levels: { stickX: 0.85 } });
        h.step({ dt: 0.02, levels: { stickX: 0 } });
      } else {
        const rowCount = h.drawn.settings!.rows.length;
        h.setHit({ u: 0.4, v: 0.16, buttonIndex: rowCount + 1 });
        h.pressButton('trigger', TEST_RAY);
      }
      expect(h.ctrl.settingsTab).toBe('comfort');
      activateAt(0);
      expect(h.getPrefs().turnMode).toBe('snap45');
      activateAt(1);
      expect(h.getPrefs().vignette).toBe('strong');
      activateAt(2);
      expect(h.getPrefs().glass).toBe('porthole');

      // Switch to Sound tab (musicVolume=0, sfxVolume=1, mono=2, sound=3, haptics=4, musicSource=5).
      h.step({ dt: 0.02, levels: { stickX: 0.85 } });
      h.step({ dt: 0.02, levels: { stickX: 0 } });
      expect(h.ctrl.settingsTab).toBe('sound');
      activateAt(2);
      expect(h.getPrefs().mono).toBe(true);
      activateAt(3);
      expect(h.isMuted()).toBe(true);
      activateAt(4);
      expect(h.getPrefs().haptics).toBe(false);

      // Switch to Access tab.
      h.step({ dt: 0.02, levels: { stickX: 0.85 } });
      h.step({ dt: 0.02, levels: { stickX: 0 } });
      expect(h.ctrl.settingsTab).toBe('access');
      activateAt(0);
      expect(h.getPrefs().textSize).toBe(1.2);
      activateAt(1);
      expect(h.getPrefs().highContrast).toBe(true);

      // Top-right Back button (rowCount + 4) closes Settings and holds input neutral.
      const neutralBefore = h.events.heldNeutral;
      const accessRowCount = h.drawn.settings!.rows.length;
      h.setHit({ u: 0.9, v: 0.05, buttonIndex: accessRowCount + 4 });
      h.pressButton('trigger', TEST_RAY);
      expect(h.ctrl.mode).toBe('none');
      expect(h.ctrl.isSettingsPaused).toBe(false);
      expect(h.events.heldNeutral).toBe(neutralBefore + 1);
    }
  });

  it('closes Settings with B and navigates Pause <-> Settings / Cities with Escape (C3)', () => {
    const h = createHarness({ inSanctuary: false });
    h.ctrl.openSettings(0.25, false);
    h.step({ dt: 0.3 });
    h.pressButton('b');
    expect(h.ctrl.mode).toBe('none');
    expect(h.events.heldNeutral).toBe(1);

    // Escape from gameplay opens Pause; Settings/Cities opened from Pause return to Pause on Escape.
    h.ctrl.handleEscape();
    expect(h.ctrl.mode).toBe('pause');
    h.ctrl.openSettings(0.25, false, 'pause');
    expect(h.ctrl.mode).toBe('settings');
    h.ctrl.openCitySelector('settings');
    expect(h.ctrl.mode).toBe('cities');
    h.ctrl.handleEscape();
    expect(h.ctrl.mode).toBe('settings');
    h.ctrl.handleEscape();
    expect(h.ctrl.mode).toBe('pause');
    h.ctrl.handleEscape();
    expect(h.ctrl.mode).toBe('none');
  });
});

describe('B1: OverlayController — All-Cities card', () => {
  it('preselects the current city and activates every city slot + Back slot via stick + A, trigger, and B', () => {
    const hResume = createHarness({ cityId: 'world_3', inSanctuary: false });
    hResume.ctrl.openCitySelector('settings');
    expect(hResume.ctrl.selected).toBe(2);
    hResume.step({ dt: 0.3 });
    hResume.pressButton('a');
    expect(hResume.ctrl.mode).toBe('none');
    expect(hResume.events.transitions).toEqual([]);
    expect(hResume.events.heldNeutral).toBe(1);

    for (let slot = 0; slot < PLAYABLE.length; slot++) {
      for (const via of ['a', 'trigger'] as const) {
        const h = createHarness({ cityId: 'world_3', inSanctuary: true });
        h.ctrl.enterSanctuary();
        h.ctrl.openCitySelector('victory');
        h.step({ dt: 0.3 });
        if (via === 'a') {
          while (h.ctrl.selected !== slot) h.flickStick(1);
          h.pressButton('a');
        } else {
          h.setHit({ u: 0.5, v: 0.5, buttonIndex: slot });
          h.pressButton('trigger', TEST_RAY);
        }
        expect(h.events.transitions).toEqual([PLAYABLE[slot].id]);
        expect(h.ctrl.mode).toBe('none');
      }
    }

    for (const via of ['a', 'trigger', 'b'] as const) {
      const h = createHarness({ cityId: 'world_1', inSanctuary: true });
      h.ctrl.enterSanctuary();
      h.ctrl.openCitySelector('victory');
      h.step({ dt: 0.3 });
      h.pressButton('x');
      h.pressButton('y');
      expect(h.ctrl.mode).toBe('cities');
      if (via === 'a') {
        h.flickStick(-1);
        expect(h.ctrl.selected).toBe(PLAYABLE.length);
        h.pressButton('a');
      } else if (via === 'trigger') {
        h.setHit({ u: 0.5, v: 0.9, buttonIndex: PLAYABLE.length });
        h.pressButton('trigger', TEST_RAY);
      } else {
        h.pressButton('b');
      }
      expect(h.ctrl.mode).toBe('victory');
      expect(h.ctrl.selected).toBe(0);
    }
  });

  it('handles synchronous desktop city switches where startCityTransition mounts and resets mid-step', () => {
    const h = createHarness({ cityId: 'world_1', inSanctuary: true });
    h.setTransitionAsync(false);
    h.ctrl.enterSanctuary();
    h.arm();
    h.pressButton('a');
    expect(h.events.transitions).toEqual(['world_2']);
    expect(h.ctrl.mode).toBe('none');
    expect(h.ctrl.victoryVm).toBeNull();
  });

  it('keeps Victory card open across leaving VR, and differentiates report-scene trophy vs Map Room attachment', () => {
    const hSanctuary = createHarness({ inSanctuary: true, inCab: true });
    hSanctuary.ctrl.enterSanctuary();
    hSanctuary.step({ dt: 0.05 });
    expect(hSanctuary.drawn.victory?.hasTrophyBeside).toBe(true);
    expect(hSanctuary.events.attached).toBe(0); // FinaleSession places card in report scene
    hSanctuary.ctrl.onSessionEnd(false); // Leaving VR normally leaves Victory card available
    expect(hSanctuary.ctrl.mode).toBe('victory');

    const hMapRoom = createHarness({ inSanctuary: false, inCab: false });
    hMapRoom.ctrl.enterSanctuary();
    hMapRoom.step({ dt: 0.05 });
    expect(hMapRoom.drawn.victory?.hasTrophyBeside).toBe(false);
    expect(hMapRoom.events.attached).toBe(1);
    expect(hMapRoom.ctrl.victoryVm?.moreButtons?.find((b) => b.id === 'view')?.label).toBe('Back to Cab');
  });

    it('recovers Victory card on session end when a city transition from Sanctuary was aborted', () => {
    const h = createHarness({ inSanctuary: true });
    h.ctrl.enterSanctuary();
    h.ctrl.close(false);
    h.ctrl.onSessionEnd(true);
    expect(h.ctrl.mode).toBe('victory');
    expect(h.ctrl.isArmed).toBe(false);
  });
});
