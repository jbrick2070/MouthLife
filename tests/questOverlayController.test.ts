import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import type { MolarFinish } from '../src/config/cityFinale';
import type { AimRay } from '../src/quest/cockpit/reticle';
import { DEFAULT_COMFORT_PREFS, type QuestComfortPrefs } from '../src/quest/comfortPrefs';
import type { OverlayHit } from '../src/quest/panel/OverlayCard';
import {
  OverlayController,
  type OverlayCardPort,
  type OverlayCityInfo,
  type OverlayStepInput,
} from '../src/quest/panel/overlayController';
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
  return { a: false, b: false, x: false, y: false, trigger: false, stickY: 0 };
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
  };

  const card: OverlayCardPort = {
    hide() {
      drawn.hideCalls++;
    },
    hitTest(ray) {
      return ray ? nextHit : null;
    },
    showVictory(vm, armProgress, selectedIndex, pointer, reveal01 = 1, hasTrophyBeside = false) {
      drawn.victory = {
        vm,
        armProgress,
        selectedIndex,
        pointer: pointer ? { ...pointer } : null,
        reveal01,
        hasTrophyBeside,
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

  function arm() {
    step({ dt: 1.05, levels: restLevels() });
  }

  function pressButton(key: 'a' | 'b' | 'x' | 'y' | 'trigger', ray: AimRay | null = null) {
    step({ dt: 0.02, ray, levels: { [key]: true } });
    step({ dt: 0.02, ray, levels: {} });
  }

  function flickStick(dir: -1 | 1, ray: AimRay | null = null) {
    step({ dt: 0.02, ray, levels: { stickY: dir * 0.9 } });
    step({ dt: 0.02, ray, levels: { stickY: 0 } });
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
  };
}

describe('B1: OverlayController — Victory card', () => {
  it('activates every Victory button (primary, secondary, finale, cities, view) via stick navigation + A', () => {
    const expectations: Array<{
      index: number;
      id: string;
      verify: (h: ReturnType<typeof createHarness>) => void;
    }> = [
      {
        index: 0,
        id: 'primary',
        verify: (h) => {
          expect(h.events.transitions).toEqual(['world_2']);
          expect(h.ctrl.mode).toBe('none');
        },
      },
      {
        index: 1,
        id: 'secondary',
        verify: (h) => {
          expect(h.events.transitions).toEqual(['world_1']);
          expect(h.ctrl.mode).toBe('none');
        },
      },
      {
        index: 2,
        id: 'finale',
        verify: (h) => {
          expect(h.events.replayedFinales).toEqual([false]);
          expect(h.ctrl.mode).toBe('none');
        },
      },
      {
        index: 3,
        id: 'cities',
        verify: (h) => {
          expect(h.ctrl.mode).toBe('cities');
          expect(h.ctrl.citiesReturnMode).toBe('victory');
        },
      },
      {
        index: 4,
        id: 'view',
        verify: (h) => {
          expect(h.events.exitedFinaleKeepVictory).toBe(1);
          expect(h.events.viewToggles).toBe(1);
          expect(h.ctrl.mode).toBe('victory');
          expect(h.ctrl.isArmed).toBe(false);
        },
      },
    ];

    for (const exp of expectations) {
      const h = createHarness();
      h.ctrl.enterSanctuary();
      h.arm();
      expect(h.ctrl.victoryVm?.buttons[exp.index]?.id).toBe(exp.id);
      for (let i = 0; i < exp.index; i++) h.flickStick(1);
      expect(h.ctrl.selected).toBe(exp.index);
      h.pressButton('a');
      expect(h.events.uiTaps).toBe(1);
      exp.verify(h);
    }

    const hWrap = createHarness();
    hWrap.ctrl.enterSanctuary();
    hWrap.arm();
    hWrap.flickStick(-1);
    expect(hWrap.ctrl.selected).toBe(4);
  });

  it('activates every Victory button via pointer ray + trigger, and updates selection only on entering a new button', () => {
    for (let idx = 0; idx < 5; idx++) {
      const h = createHarness();
      h.ctrl.enterSanctuary();
      h.arm();
      h.setHit({ u: 0.4, v: 0.8, buttonIndex: idx });
      h.step({ dt: 0.02, ray: TEST_RAY });
      expect(h.ctrl.selected).toBe(idx);
      if (idx === 0) {
        h.flickStick(1, TEST_RAY);
        h.step({ dt: 0.02, ray: TEST_RAY });
        expect(h.ctrl.selected).toBe(1);
      }
      h.pressButton('trigger', TEST_RAY);
      expect(h.events.uiTaps).toBe(1);
    }

    const hMiss = createHarness();
    hMiss.ctrl.enterSanctuary();
    hMiss.arm();
    hMiss.setHit({ u: 0.1, v: 0.1, buttonIndex: -1 });
    hMiss.pressButton('trigger', TEST_RAY);
    expect(hMiss.ctrl.mode).toBe('victory');
    expect(hMiss.events.uiTaps).toBe(0);
  });

  it('activates Victory face shortcuts B (secondary), X (finale, including 5-city ending), Y (view), and Enter', () => {
    const hB = createHarness();
    hB.ctrl.enterSanctuary();
    hB.arm();
    hB.pressButton('b');
    expect(hB.events.transitions).toEqual(['world_1']);

    const hX = createHarness({ finishes: ['pristine', 'clean', 'polished', 'clean', 'pristine'] });
    hX.ctrl.enterSanctuary();
    hX.arm();
    hX.pressButton('x');
    expect(hX.events.replayedFinales).toEqual([true]);

    const hY = createHarness();
    hY.ctrl.enterSanctuary();
    hY.arm();
    hY.pressButton('y');
    expect(hY.events.viewToggles).toBe(1);
    expect(hY.ctrl.mode).toBe('victory');

    const hEnter = createHarness();
    hEnter.ctrl.enterSanctuary();
    hEnter.ctrl.handleEnter();
    expect(hEnter.events.transitions).toEqual([]);
    hEnter.arm();
    hEnter.ctrl.handleEnter();
    expect(hEnter.events.transitions).toEqual(['world_2']);
  });

  it('enforces A4 system-menu rules: while away (and while held across return), buttons, ray, stick and reveal freeze', () => {
    const h = createHarness();
    h.ctrl.enterSanctuary();
    h.arm();
    const revealBefore = h.ctrl.victoryRevealSec;

    h.setHit({ u: 0.5, v: 0.5, buttonIndex: 3 });
    h.step({
      dt: 0.25,
      away: true,
      ray: TEST_RAY,
      levels: { a: true, b: true, x: true, y: true, trigger: true, stickY: 1 },
    });
    expect(h.ctrl.victoryRevealSec).toBe(revealBefore);
    expect(h.drawn.victory?.pointer).toBeNull();
    expect(h.ctrl.selected).toBe(0);
    expect(h.ctrl.mode).toBe('victory');

    h.step({
      dt: 0.1,
      away: false,
      ray: null,
      levels: { a: true, b: true, x: true, y: true, trigger: true, stickY: 1 },
    });
    expect(h.ctrl.mode).toBe('victory');
    expect(h.ctrl.selected).toBe(0);
    expect(h.events.transitions).toEqual([]);

    h.step({ dt: 0.05, away: false, levels: restLevels() });
    h.pressButton('a');
    expect(h.events.transitions).toEqual(['world_2']);
  });
});

describe('B1: OverlayController — Settings card', () => {
  it('activates every Settings row (cities, look, turn, speed, sound, haptics, resume) via stick + A and via ray + trigger', () => {
    for (const via of ['a', 'trigger'] as const) {
      const h = createHarness({ cityId: 'world_1', inSanctuary: false });
      h.ctrl.openSettings(0.25, true);
      expect(h.ctrl.isSettingsPaused).toBe(true);
      expect(h.events.uiTaps).toBe(1);
      h.step({ dt: 0.3 });

      const rowIds = h.drawn.settings!.rows.map((r) => r.id);
      expect(rowIds).toEqual(['cities', 'look', 'turn', 'speed', 'sound', 'haptics', 'resume']);

      const activateAt = (idx: number) => {
        if (via === 'a') {
          while (h.ctrl.selected !== idx) h.flickStick(1);
          h.pressButton('a');
        } else {
          h.setHit({ u: 0.5, v: 0.3 + idx * 0.08, buttonIndex: idx });
          h.pressButton('trigger', TEST_RAY);
        }
      };

      // 1: look
      activateAt(1);
      expect(h.getStageLook()).toBe('museum');
      expect(h.drawn.settings?.rows[1]?.value).toContain('(next visit)');

      // 2: turn (snap30 -> snap45)
      activateAt(2);
      expect(h.getPrefs().turnMode).toBe('snap45');

      // 3: speed (gentle -> cruise)
      activateAt(3);
      expect(h.getPrefs().speed).toBe('cruise');

      // 4: sound (false -> true)
      activateAt(4);
      expect(h.isMuted()).toBe(true);

      // 5: haptics (true -> false)
      activateAt(5);
      expect(h.getPrefs().haptics).toBe(false);

      // X and Y do nothing on Settings
      h.pressButton('x');
      h.pressButton('y');
      expect(h.ctrl.mode).toBe('settings');

      // 0: cities -> opens cities picker with returnTo='settings', then B returns to settings
      activateAt(0);
      expect(h.ctrl.mode).toBe('cities');
      expect(h.ctrl.citiesReturnMode).toBe('settings');
      expect(h.ctrl.isSettingsPaused).toBe(true);
      h.step({ dt: 0.3 });
      h.pressButton('b');
      expect(h.ctrl.mode).toBe('settings');
      h.step({ dt: 0.3 });

      // 6: resume -> closes card and holds input neutral
      const neutralBefore = h.events.heldNeutral;
      activateAt(6);
      expect(h.ctrl.mode).toBe('none');
      expect(h.ctrl.isSettingsPaused).toBe(false);
      expect(h.events.heldNeutral).toBe(neutralBefore + 1);
    }
  });

  it('closes Settings with B and toggles Settings / returns from Cities with Escape', () => {
    const h = createHarness({ inSanctuary: false });
    h.ctrl.openSettings(0.25, false);
    h.step({ dt: 0.3 });
    h.pressButton('b');
    expect(h.ctrl.mode).toBe('none');
    expect(h.events.heldNeutral).toBe(1);

    h.ctrl.handleEscape();
    expect(h.ctrl.mode).toBe('settings');
    h.ctrl.openCitySelector('settings');
    expect(h.ctrl.mode).toBe('cities');
    h.ctrl.handleEscape();
    expect(h.ctrl.mode).toBe('settings');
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
    h.pressButton('a'); // primary -> world_2 mounts synchronously and calls ctrl.reset()
    expect(h.events.transitions).toEqual(['world_2']);
    expect(h.ctrl.mode).toBe('none');
    expect(h.ctrl.victoryVm).toBeNull();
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
