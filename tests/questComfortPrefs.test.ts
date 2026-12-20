import { describe, expect, it } from 'vitest';
import { COACH_LANGUAGES } from '../src/config/brushCoach';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import type { FinaleViewMode, QuestComfortPrefs } from '../src/quest/comfortPrefs';
import {
  COMFORT_PREFS_SUBKEY,
  DEFAULT_COMFORT_PREFS,
  loadComfortPrefs,
  saveComfortPrefs,
  sanitizeComfortPrefs,
  SEAT_HEIGHT_MAX_M,
  SEAT_HEIGHT_MIN_M,
} from '../src/quest/comfortPrefs';
import { OverlayController } from '../src/quest/panel/overlayController';
import {
  applySettingsRow,
  buildSettingsGroups,
  buildSettingsRows,
  isSettingsRowWired,
  SETTINGS_GROUP_DEFINITIONS,
  SETTINGS_TABS,
  type SettingsRowId,
} from '../src/quest/panel/victoryModel';
import { memoryStorage, QUEST_KEY_PREFIX } from '../src/quest/save';
import type { StageLook } from '../src/quest/stageLook';

describe('B4: QuestComfortPrefs old saves, junk values, and round-trip persistence', () => {
  it('loads old 3-field comfort_v1 saves intact while populating safe defaults for all 12 new fields', () => {
    const store = memoryStorage();
    store.setItem(
      QUEST_KEY_PREFIX + COMFORT_PREFS_SUBKEY,
      JSON.stringify({ turnMode: 'smooth', speed: 'cruise', haptics: false }),
    );

    const loaded = loadComfortPrefs(store);
    expect(loaded).toEqual({
      turnMode: 'smooth',
      speed: 'cruise',
      haptics: false,
      vignette: 'normal',
      glass: 'canopy',
      hand: 'right',
      oneHanded: false,
      fullSpeed: 'hold',
      textSize: 1,
      highContrast: false,
      captions: true,
      mono: false,
      language: 'auto',
      quality: 'standard',
      seatHeightM: 0,
      reach: 'normal',
    });
  });

  it('rejects junk values per field, clamps numeric seatHeightM to [-0.25, 0.25], and recovers from malformed JSON', () => {
    expect(sanitizeComfortPrefs(null)).toEqual(DEFAULT_COMFORT_PREFS);
    expect(sanitizeComfortPrefs(undefined)).toEqual(DEFAULT_COMFORT_PREFS);
    expect(sanitizeComfortPrefs('junk')).toEqual(DEFAULT_COMFORT_PREFS);
    expect(sanitizeComfortPrefs(42)).toEqual(DEFAULT_COMFORT_PREFS);
    expect(sanitizeComfortPrefs(['snap45'])).toEqual(DEFAULT_COMFORT_PREFS);

    const junkFields = sanitizeComfortPrefs({
      turnMode: 'spin360',
      speed: 'warp',
      haptics: 'yes',
      vignette: 'extreme',
      glass: 'open-top',
      hand: 'both',
      oneHanded: 1,
      fullSpeed: 'latch',
      textSize: 1.3,
      highContrast: 'true',
      captions: null,
      mono: 0,
      language: 'klingon',
      quality: 'ultra',
      seatHeightM: 'tall',
      reach: 'far',
    });
    expect(junkFields).toEqual(DEFAULT_COMFORT_PREFS);

    // Out-of-range finite seatHeightM clamps cleanly; NaN and Infinity fall back to 0.
    expect(sanitizeComfortPrefs({ seatHeightM: -0.9 }).seatHeightM).toBe(SEAT_HEIGHT_MIN_M);
    expect(sanitizeComfortPrefs({ seatHeightM: 0.85 }).seatHeightM).toBe(SEAT_HEIGHT_MAX_M);
    expect(sanitizeComfortPrefs({ seatHeightM: NaN }).seatHeightM).toBe(0);
    expect(sanitizeComfortPrefs({ seatHeightM: Infinity }).seatHeightM).toBe(0);
    expect(Object.is(sanitizeComfortPrefs({ seatHeightM: -0 }).seatHeightM, 0)).toBe(true);

    // Malformed JSON in storage returns safe defaults.
    const badStore = memoryStorage();
    badStore.setItem(QUEST_KEY_PREFIX + COMFORT_PREFS_SUBKEY, '{not-valid-json');
    expect(loadComfortPrefs(badStore)).toEqual(DEFAULT_COMFORT_PREFS);
  });

  it('round-trips every non-default value and every CoachLanguage under Quest-prefixed storage only', () => {
    const store = memoryStorage();
    const custom: QuestComfortPrefs = {
      turnMode: 'snap45',
      speed: 'cruise',
      haptics: false,
      vignette: 'strong',
      glass: 'porthole',
      hand: 'left',
      oneHanded: true,
      fullSpeed: 'toggle',
      textSize: 1.4,
      highContrast: true,
      captions: false,
      mono: true,
      language: 'zh-HK',
      quality: 'high',
      seatHeightM: -0.15,
      reach: 'near',
    };
    saveComfortPrefs(custom, store);
    expect(store.keys()).toEqual([QUEST_KEY_PREFIX + COMFORT_PREFS_SUBKEY]);
    expect(loadComfortPrefs(store)).toEqual(custom);

    for (const lang of ['auto', ...COACH_LANGUAGES] as const) {
      saveComfortPrefs({ ...custom, language: lang, textSize: 1.2, vignette: 'off', seatHeightM: 0.2 }, store);
      const back = loadComfortPrefs(store);
      expect(back.language).toBe(lang);
      expect(back.textSize).toBe(1.2);
      expect(back.vignette).toBe('off');
      expect(back.seatHeightM).toBe(0.2);
    }
  });
});

describe('B4: Grouped Settings rows, unwired filtering, and isolated single-field updates', () => {
  it('organizes settings into 4 tabs (<= 6 rows per tab) and hides unwired rows until their tasks wire them', () => {
    const visibleGroups = buildSettingsGroups({
      comfort: DEFAULT_COMFORT_PREFS,
      muted: false,
      currentCityLabel: 'Toronto',
      stageLookLabel: 'Classic',
    });
    expect(visibleGroups.map((g) => g.id)).toEqual([...SETTINGS_TABS]);
    for (const g of visibleGroups) {
      expect(g.rows.length).toBeLessThanOrEqual(6);
    }

    const shownRows = buildSettingsRows(DEFAULT_COMFORT_PREFS, false, 'Toronto', 'Classic');
    const shownIds = shownRows.map((r) => r.id);
    expect(shownIds).toEqual([
      'hand',
      'oneHanded',
      'fullSpeed',
      'speed',
      'quality',
      'look',
      'turn',
      'vignette',
      'glass',
      'ending',
      'seatHeight',
      'resetSeat',
      'musicVolume',
      'sfxVolume',
      'mono',
      'sound',
      'haptics',
      'musicSource',
      'textSize',
      'highContrast',
      'captions',
      'reach',
      'language',
    ]);

    const unwiredIds: SettingsRowId[] = [];
    for (const id of unwiredIds) {
      expect(isSettingsRowWired(id)).toBe(false);
      expect(shownIds).not.toContain(id);
    }

    // All 21 rows across the 4 tabs exist when includeUnwired is requested, with <= 6 rows per tab.
    const allGroups = buildSettingsGroups({
      comfort: DEFAULT_COMFORT_PREFS,
      muted: false,
      currentCityLabel: 'Toronto',
      stageLookLabel: 'Classic',
      includeUnwired: true,
    });
    expect(allGroups.map((g) => g.id)).toEqual([...SETTINGS_TABS]);
    for (const g of allGroups) {
      expect(g.rows.length).toBeLessThanOrEqual(6);
    }
    const allIds = allGroups.flatMap((g) => g.rows.map((r) => r.id));
    for (const id of [...shownIds, ...unwiredIds]) {
      expect(allIds).toContain(id);
    }
  });

  it('guarantees every shown row across all 4 tabs changes strictly its own field and no other', () => {
    const baseComfort: QuestComfortPrefs = { ...DEFAULT_COMFORT_PREFS };
    const visibleGroups = buildSettingsGroups({
      comfort: baseComfort,
      muted: false,
      musicVolume: 0.35,
      sfxVolume: 0.64,
      finaleMode: 'ride',
      currentCityLabel: 'Toronto',
      stageLookLabel: 'Classic',
    });

    const expectedFieldByRow: Record<
      string,
      | { target: 'comfort'; key: keyof QuestComfortPrefs }
      | { target: 'muted' }
      | { target: 'musicVolume' }
      | { target: 'sfxVolume' }
      | { target: 'readOnly' }
      | { target: 'finaleMode' }
      | { target: 'look' }
      | { target: 'resetSeat' }
    > = {
      hand: { target: 'comfort', key: 'hand' },
      oneHanded: { target: 'comfort', key: 'oneHanded' },
      fullSpeed: { target: 'comfort', key: 'fullSpeed' },
      speed: { target: 'comfort', key: 'speed' },
      quality: { target: 'comfort', key: 'quality' },
      look: { target: 'look' },
      turn: { target: 'comfort', key: 'turnMode' },
      vignette: { target: 'comfort', key: 'vignette' },
      glass: { target: 'comfort', key: 'glass' },
      ending: { target: 'finaleMode' },
      seatHeight: { target: 'comfort', key: 'seatHeightM' },
      resetSeat: { target: 'resetSeat' },
      musicVolume: { target: 'musicVolume' },
      sfxVolume: { target: 'sfxVolume' },
      mono: { target: 'comfort', key: 'mono' },
      musicSource: { target: 'readOnly' },
      sound: { target: 'muted' },
      haptics: { target: 'comfort', key: 'haptics' },
      textSize: { target: 'comfort', key: 'textSize' },
      highContrast: { target: 'comfort', key: 'highContrast' },
      captions: { target: 'comfort', key: 'captions' },
      reach: { target: 'comfort', key: 'reach' },
      language: { target: 'comfort', key: 'language' },
    };

    for (const group of visibleGroups) {
      for (let idx = 0; idx < group.rows.length; idx++) {
        const row = group.rows[idx];
        const rowBaseComfort: QuestComfortPrefs =
          row.id === 'resetSeat' ? { ...baseComfort, seatHeightM: 0.15 } : { ...baseComfort };
        let comfort: QuestComfortPrefs = { ...rowBaseComfort };
        let muted = false;
        let musicVolume = 0.35;
        let sfxVolume = 0.64;
        let finaleMode: FinaleViewMode = 'ride';
        let look: StageLook = 'classic';
        let seatResets = 0;

        const ctrl = new OverlayController({
          card: {
            hide: () => undefined,
            hitTest: (r) => (r ? { u: 0.5, v: 0.5, buttonIndex: idx } : null),
            showVictory: () => undefined,
            showSettings: () => undefined,
            showCities: () => undefined,
          },
          getPlayableCities: () => [{ id: 'world_1', label: 'Toronto' }],
          getFallbackCityId: () => 'world_1',
          getCurrentCity: () => ({ id: 'world_1', title: 'Toronto', museumMode: false }),
          getComfortPrefs: () => comfort,
          applyComfortPrefs: (next) => {
            comfort = { ...next };
          },
          getStageLook: () => look,
          toggleAndSaveStageLook: () => {
            look = look === 'classic' ? 'museum' : 'classic';
          },
          isMuted: () => muted,
          setMuted: (m) => {
            muted = m;
          },
          getMusicVolume: () => musicVolume,
          setMusicVolume: (v) => {
            musicVolume = v;
          },
          getSfxVolume: () => sfxVolume,
          setSfxVolume: (v) => {
            sfxVolume = v;
          },
          getFinaleViewMode: () => finaleMode,
          setFinaleViewMode: (mode) => {
            finaleMode = mode;
          },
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
          resetSeat: () => {
            seatResets++;
          },
          pulseUiTap: () => undefined,
          onStateChange: () => undefined,
        });

        ctrl.openSettings(0, false, 'none', group.id);
        const ray = { origin: { x: 0, y: 1.2, z: 0 }, direction: { x: 0, y: 0, z: -1 } };
        ctrl.step({
          dt: 0.05,
          presenting: true,
          away: false,
          reducedMotion: false,
          ray,
          levels: { a: false, b: false, x: false, y: false, trigger: false, stickY: 0 },
        });
        ctrl.step({
          dt: 0.05,
          presenting: true,
          away: false,
          reducedMotion: false,
          ray,
          levels: { a: false, b: false, x: false, y: false, trigger: true, stickY: 0 },
        });

        const spec = expectedFieldByRow[row.id];
        expect(spec).toBeDefined();

        const comfortKeys = Object.keys(baseComfort) as Array<keyof QuestComfortPrefs>;
        if (spec.target === 'comfort') {
          expect(comfort[spec.key]).not.toBe(baseComfort[spec.key]);
          for (const k of comfortKeys) {
            if (k !== spec.key) expect(comfort[k]).toBe(baseComfort[k]);
          }
          expect(muted).toBe(false);
          expect(musicVolume).toBe(0.35);
          expect(sfxVolume).toBe(0.64);
          expect(finaleMode).toBe('ride');
          expect(look).toBe('classic');
        } else if (spec.target === 'muted') {
          expect(muted).toBe(true);
          expect(comfort).toEqual(baseComfort);
          expect(musicVolume).toBe(0.35);
          expect(sfxVolume).toBe(0.64);
          expect(finaleMode).toBe('ride');
          expect(look).toBe('classic');
        } else if (spec.target === 'musicVolume') {
          expect(musicVolume).not.toBe(0.35);
          expect(sfxVolume).toBe(0.64);
          expect(muted).toBe(false);
          expect(comfort).toEqual(baseComfort);
          expect(finaleMode).toBe('ride');
          expect(look).toBe('classic');
        } else if (spec.target === 'sfxVolume') {
          expect(sfxVolume).not.toBe(0.64);
          expect(musicVolume).toBe(0.35);
          expect(muted).toBe(false);
          expect(comfort).toEqual(baseComfort);
          expect(finaleMode).toBe('ride');
          expect(look).toBe('classic');
        } else if (spec.target === 'readOnly') {
          expect(comfort).toEqual(baseComfort);
          expect(muted).toBe(false);
          expect(musicVolume).toBe(0.35);
          expect(sfxVolume).toBe(0.64);
          expect(finaleMode).toBe('ride');
          expect(look).toBe('classic');
        } else if (spec.target === 'finaleMode') {
          expect(finaleMode).toBe('lookouts');
          expect(comfort).toEqual(baseComfort);
          expect(muted).toBe(false);
          expect(musicVolume).toBe(0.35);
          expect(sfxVolume).toBe(0.64);
          expect(look).toBe('classic');
        } else if (spec.target === 'resetSeat') {
          expect(seatResets).toBe(1);
          expect(comfort).toEqual(rowBaseComfort);
          expect(comfort.seatHeightM).toBe(0.15);
          expect(muted).toBe(false);
          expect(musicVolume).toBe(0.35);
          expect(sfxVolume).toBe(0.64);
          expect(finaleMode).toBe('ride');
          expect(look).toBe('classic');
        } else {
          expect(look).toBe('museum');
          expect(comfort).toEqual(baseComfort);
          expect(muted).toBe(false);
          expect(musicVolume).toBe(0.35);
          expect(sfxVolume).toBe(0.64);
          expect(finaleMode).toBe('ride');
        }
      }
    }

    // Also verify every defined preference row in SETTINGS_GROUP_DEFINITIONS mutates strictly its own field.
    const prefFieldByRow: Partial<Record<SettingsRowId, keyof QuestComfortPrefs>> = {
      turn: 'turnMode',
      speed: 'speed',
      vignette: 'vignette',
      glass: 'glass',
      seatHeight: 'seatHeightM',
      mono: 'mono',
      hand: 'hand',
      oneHanded: 'oneHanded',
      fullSpeed: 'fullSpeed',
      haptics: 'haptics',
      textSize: 'textSize',
      highContrast: 'highContrast',
      captions: 'captions',
      reach: 'reach',
      language: 'language',
      quality: 'quality',
    };
    const allRowDefs = SETTINGS_GROUP_DEFINITIONS.flatMap((g) => g.rows);
    for (const def of allRowDefs) {
      const res = applySettingsRow(def.id, { comfort: baseComfort, muted: false });
      const targetKey = prefFieldByRow[def.id];
      if (targetKey) {
        expect(res.comfort[targetKey]).not.toBe(baseComfort[targetKey]);
        for (const k of Object.keys(baseComfort) as Array<keyof QuestComfortPrefs>) {
          if (k !== targetKey) expect(res.comfort[k]).toBe(baseComfort[k]);
        }
        expect(res.muted).toBe(false);
      }
    }
  });
});
