import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { controlDefaults } from '../src/engine/controls/controlBindings';
import { ClockController } from '../src/engine/ClockController';
import { EventBus } from '../src/engine/EventBus';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import {
  AUDIO_DEFAULTS_VERSION,
  AUDIO_PREFS_KEY,
  COSMIC_BEAT_BARS,
  DEFAULT_AUDIO_PREFS,
  OLD_DEFAULT_SFX_VOLUME,
  SFX_WET_REFERENCE,
  THEMES,
  chordAtBar,
  chordMidis,
  chordPitchClasses,
  generateStep,
  harmonicSfxMidi,
  loadAudioPrefs,
  midiToFreq,
  migrateSfxVolume,
  sanitizeAudioPrefs,
  saveAudioPrefs,
  scaleMidi,
  selectTheme,
  snapToChord,
  synergyRankIndex,
  type ThemeId,
} from '../src/engine/audio/musicTheory';
import { SURGE_MAX } from '../src/config/gameConfig';
import {
  buildTimerPill,
  clampToScreen,
  wayfinderLabelY,
  formatClock,
  isEditableEventTarget,
  loadSeenHints,
  saveSeenHints,
  selectWayfinderTargets,
  globalKeyAction,
} from '../src/ui/hudHelpers';
import { buildReportHeadline } from '../src/ui/MissionReportOverlay';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { getCartridgeById } from '../src/worlds/worldRegistry';

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe('music theory & theme selection', () => {
  it('maps every mode/world to a distinct themed soundtrack', () => {
    expect(selectTheme({ mode: 'COSMIC_INTRO' })).toBe('cosmic');
    expect(selectTheme({ mode: 'BRUSH_ALONG' })).toBe('brush_along');
    expect(selectTheme({ mode: 'REPORT' })).toBe('report');
    expect(selectTheme({ mode: 'PULP_RESCUE' })).toBe('pulp');
    expect(selectTheme({ mode: 'HUB' })).toBe('hub');
    expect(selectTheme({ mode: 'HUB', hubGlobe: true })).toBe('hub_globe');
    expect(selectTheme({ mode: 'HUB', pulpZero: true })).toBe('hub_ready');
    const worlds = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'].map((w) =>
      selectTheme({ mode: 'ARCADE', worldId: w })
    );
    expect(new Set(worlds).size).toBe(5);
    expect(worlds).toEqual(['world_1', 'world_2', 'world_3', 'world_4', 'world_5']);
  });

  it('scale math and chord snapping stay in key', () => {
    expect(scaleMidi([0, 2, 4, 7, 9], 60, 0)).toBe(60);
    expect(scaleMidi([0, 2, 4, 7, 9], 60, 5)).toBe(72);
    expect(scaleMidi([0, 2, 4, 7, 9], 60, -1)).toBe(57);
    expect(midiToFreq(69)).toBeCloseTo(440, 5);
    const t = THEMES.hub;
    const pcs = chordPitchClasses(t, chordAtBar(t, 0));
    for (const deg of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const m = harmonicSfxMidi(t, chordAtBar(t, 0), deg, 36);
      expect(m).toBeGreaterThan(t.keyRoot + 30);
      expect(m).toBeLessThan(t.keyRoot + 70);
    }
    expect(pcs.has(snapToChord(61, pcs) % 12)).toBe(true);
  });

  it('every theme has 16 bars and valid 16-step patterns', () => {
    for (const id of Object.keys(THEMES) as ThemeId[]) {
      const t = THEMES[id];
      expect(t.progressionA.length).toBe(8);
      expect(t.progressionB.length).toBeGreaterThanOrEqual(8);
      for (const p of [t.bass, t.shaker, t.rim, t.kick, t.hat]) expect(p.length).toBe(16);
      expect(t.bpm).toBeGreaterThan(50);
      expect(t.bpm).toBeLessThan(140);
      if (t.mixGain !== undefined) {
        expect(t.mixGain).toBeGreaterThanOrEqual(0.5);
        expect(t.mixGain).toBeLessThanOrEqual(2.0);
      }
    }
  });

  it('COSMIC_BEAT_BARS gives each of the 4 Cosmic Intro beats a distinct chord', () => {
    expect(COSMIC_BEAT_BARS).toHaveLength(4);
    const roots = COSMIC_BEAT_BARS.map((bar) => chordAtBar(THEMES.cosmic, bar).root);
    expect(new Set(roots).size).toBe(4);
  });

  it('Brush-Along celesta arp layer blooms only when enabled (Q3–Q4 & Floss Bonus)', () => {
    const t = THEMES.brush_along;
    let earlyArp = 0;
    let lateArp = 0;
    for (let gs = 0; gs < 16; gs++) {
      earlyArp += generateStep(t, gs, { layers: { arp: false } }).notes.filter((n) => n.voice === 'celesta').length;
      lateArp += generateStep(t, gs, { layers: { arp: true } }).notes.filter((n) => n.voice === 'celesta').length;
    }
    expect(earlyArp).toBe(0);
    expect(lateArp).toBeGreaterThan(0);
  });

  it('generateStep is deterministic, finite and in a safe register', () => {
    for (const id of Object.keys(THEMES) as ThemeId[]) {
      const t = THEMES[id];
      let notes = 0;
      for (let gs = 0; gs < 16 * 16; gs++) {
        const a = generateStep(t, gs);
        const b = generateStep(t, gs);
        expect(a.notes.map((n) => n.midi)).toEqual(b.notes.map((n) => n.midi));
        for (const n of a.notes) {
          notes++;
          expect(Number.isFinite(n.midi)).toBe(true);
          expect(n.midi).toBeGreaterThan(24);
          expect(n.midi).toBeLessThan(110);
          expect(n.vel).toBeGreaterThan(0);
          expect(n.vel).toBeLessThan(1.3);
        }
      }
      expect(notes).toBeGreaterThan(40);
    }
  });

  it('A and B sections differ so loops stay fresh over minutes', () => {
    const t = THEMES.hub;
    const a = Array.from({ length: 16 * 8 }, (_, gs) => generateStep(t, gs).notes.map((n) => n.midi).join(','));
    const b = Array.from({ length: 16 * 8 }, (_, gs) => generateStep(t, gs + 16 * 8).notes.map((n) => n.midi).join(','));
    expect(a.join('|')).not.toBe(b.join('|'));
  });

  it('Brush-Along transposition evolves across quadrants & urgency adds hats', () => {
    const t = THEMES.brush_along;
    const q0 = generateStep(t, 0, { transpose: 0 }).notes.map((n) => n.midi);
    const q3 = generateStep(t, 0, { transpose: 7 }).notes.map((n) => n.midi);
    expect(q3).not.toEqual(q0);
    expect(q3[0] - q0[0]).toBe(7);
    const pulp = THEMES.pulp;
    const calm = generateStep(pulp, 6).drums.length;
    const urgent = generateStep(pulp, 6, { urgency: true }).drums.length;
    expect(urgent).toBeGreaterThanOrEqual(calm);
  });

  it('chordMidis builds voicings from chord tones', () => {
    const t = THEMES.hub;
    const ms = chordMidis(t, chordAtBar(t, 0), 0, 12);
    expect(ms[0]).toBe(t.keyRoot + 12);
    expect(ms.length).toBeGreaterThanOrEqual(4);
  });

  it('synergy ranks map 1.5x/2.0x/2.5x/3.0x', () => {
    expect(synergyRankIndex(1.0)).toBe(-1);
    expect(synergyRankIndex(1.5)).toBe(0);
    expect(synergyRankIndex(2.2)).toBe(1);
    expect(synergyRankIndex(2.5)).toBe(2);
    expect(synergyRankIndex(3.0)).toBe(3);
  });
});

describe('audio preference persistence', () => {
  it('starts sound effects a quarter quieter than the old default, with the echo in step', () => {
    expect(OLD_DEFAULT_SFX_VOLUME).toBe(0.85);
    expect(DEFAULT_AUDIO_PREFS.sfxVolume).toBe(0.64);
    expect(DEFAULT_AUDIO_PREFS.sfxVolume / OLD_DEFAULT_SFX_VOLUME).toBeCloseTo(0.75, 2);
    expect(DEFAULT_AUDIO_PREFS.musicVolume).toBe(0.7);
    // The echo and reverb are still measured against the level they were tuned at, so they drop
    // by the same quarter instead of staying as loud as before.
    expect(SFX_WET_REFERENCE).toBe(0.85);
    const engine = readFileSync('src/engine/audio/SoundEngine.ts', 'utf8');
    expect(engine.match(/this\.prefs\.sfxVolume \/ SFX_WET_REFERENCE/g)).toHaveLength(2);
    expect(engine).not.toContain('sfxVolume / DEFAULT_AUDIO_PREFS.sfxVolume');
  });

  it('moves a level saved under the old default, and keeps one the player chose', () => {
    // saved before the change, never touched: the old default
    expect(migrateSfxVolume(0.85, undefined)).toBe(0.64);
    expect(migrateSfxVolume(0.85, 1)).toBe(0.64);
    // any other saved level is a choice
    expect(migrateSfxVolume(0.5, undefined)).toBe(0.5);
    expect(migrateSfxVolume(1, undefined)).toBe(1);
    expect(migrateSfxVolume(0, undefined)).toBe(0);
    // 0.85 saved since the change is a choice too
    expect(migrateSfxVolume(0.85, AUDIO_DEFAULTS_VERSION)).toBe(0.85);

    const store = new Map<string, string>();
    const st = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    store.set(AUDIO_PREFS_KEY, JSON.stringify({ muted: true, musicVolume: 0.4, sfxVolume: 0.85 }));
    expect(loadAudioPrefs(st)).toEqual({ muted: true, musicVolume: 0.4, sfxVolume: 0.64 });
    // the player then picks 85% on purpose: it is saved with the version and stays
    saveAudioPrefs({ muted: true, musicVolume: 0.4, sfxVolume: 0.85 }, st);
    expect(JSON.parse(store.get(AUDIO_PREFS_KEY)!).defaultsVersion).toBe(AUDIO_DEFAULTS_VERSION);
    expect(loadAudioPrefs(st)).toEqual({ muted: true, musicVolume: 0.4, sfxVolume: 0.85 });
  });

  it('keeps the same numbers in the native app', () => {
    const swift = readFileSync('native-apple/Sources/MouthLifeCore/Config/AudioDefaults.swift', 'utf8');
    expect(swift).toContain(`public static let sfxVolume: Float = ${DEFAULT_AUDIO_PREFS.sfxVolume}`);
    expect(swift).toContain(`public static let oldSfxVolume: Float = ${OLD_DEFAULT_SFX_VOLUME}`);
    expect(swift).toContain(`public static let version = ${AUDIO_DEFAULTS_VERSION}`);
    expect(swift).toContain('public static let musicVolume: Float = 0.70');
  });

  it('round-trips {muted, musicVolume, sfxVolume} under mouthlife.audioPrefs', () => {
    expect(AUDIO_PREFS_KEY).toBe('mouthlife.audioPrefs');
    const st = memStore();
    expect(loadAudioPrefs(st)).toEqual(DEFAULT_AUDIO_PREFS);
    saveAudioPrefs({ muted: true, musicVolume: 0.3, sfxVolume: 0.1 }, st);
    expect(loadAudioPrefs(st)).toEqual({ muted: true, musicVolume: 0.3, sfxVolume: 0.1 });
  });
  it('sanitizes corrupt / out-of-range data and tolerates broken storage', () => {
    expect(sanitizeAudioPrefs({ muted: 'yes', musicVolume: 9, sfxVolume: -4 })).toEqual({
      muted: false,
      musicVolume: 1,
      sfxVolume: 0,
    });
    const bad = { getItem: () => '{not json', setItem: () => {} };
    expect(loadAudioPrefs(bad)).toEqual(DEFAULT_AUDIO_PREFS);
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadAudioPrefs(throwing)).toEqual(DEFAULT_AUDIO_PREFS);
    expect(() => saveAudioPrefs(DEFAULT_AUDIO_PREFS, throwing)).not.toThrow();
  });
});

describe('HUD helpers', () => {
  it('formats the pulp countdown and arcade par readout', () => {
    expect(formatClock(90, true)).toBe('01:30');
    expect(buildTimerPill('PULP_RESCUE', 0, 0, 90)).toEqual({ text: '⏱ 01:30', warn: false });
    expect(buildTimerPill('PULP_RESCUE', 70, 0, 20).warn).toBe(true);
    expect(buildTimerPill('ARCADE', 42, 135, 0)).toEqual({ text: '⏱ 0:42 / 2:15', warn: false });
  });

  it('wayfinders appear only when < 3 sites remain in an open district, or while scanning', () => {
    const site = (x: number, d: number, restored = false) => ({ pos: { x, z: 0 }, districtIdx: d, restored });
    const base = {
      sealedDistricts: [false, true],
      crystals: [{ pos: { x: 50, z: 0 }, intact: true }],
      domes: [{ cx: 60, cz: 0 }],
      domesRemaining: true,
      probe: { x: 0, z: 0 },
    };
    const many = selectWayfinderTargets(
      { ...base, sites: [site(1, 0), site(2, 0), site(3, 0)], scanActive: false },
      6
    );
    expect(many.length).toBe(0);
    const few = selectWayfinderTargets(
      { ...base, sites: [site(1, 0), site(2, 0), site(3, 0, true)], scanActive: false },
      6
    );
    expect(few.map((t) => t.x)).toEqual([1, 2]);
    const sealed = selectWayfinderTargets({ ...base, sites: [site(9, 1)], scanActive: false }, 6);
    expect(sealed.length).toBe(0);
    const scan = selectWayfinderTargets({ ...base, sites: [site(1, 0)], scanActive: true }, 6);
    expect(scan.map((t) => t.kind).sort()).toEqual(['crystal', 'dome', 'site']);
  });

  it('clamps off-screen targets to the viewport edge and keeps on-screen ones', () => {
    const on = clampToScreen(100, 100, 400, 800, 20);
    expect(on.onScreen).toBe(true);
    const off = clampToScreen(900, 400, 400, 800, 20);
    expect(off.onScreen).toBe(false);
    expect(off.x).toBeCloseTo(380, 3);
    expect(off.y).toBeCloseTo(400, 3);
  });

  it('keeps the whole wayfinder below HUDs of different heights', () => {
    expect(wayfinderLabelY(30, 62, 22)).toBe(77);
    expect(wayfinderLabelY(70, 220, 22)).toBe(235);
    expect(wayfinderLabelY(300, 62, 22)).toBe(300);
  });

  it('persists seen contextual hints', () => {
    const st = memStore();
    const s = loadSeenHints(st);
    s.add('alley');
    saveSeenHints(s, st);
    expect(loadSeenHints(st).has('alley')).toBe(true);
  });

  it('global M mute key ignores text inputs/textareas while allowing buttons and range sliders', () => {
    expect(isEditableEventTarget({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableEventTarget({ isContentEditable: true })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isEditableEventTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isEditableEventTarget(null)).toBe(false);

    // Slice 2.3b: M is read by physical key (KeyboardEvent.code) from the controls table.
    const table = controlDefaults('legacy', 'web');
    const isMute = (e: { code: string; repeat?: boolean; ctrlKey?: boolean }, target: unknown) => globalKeyAction(e, target, table) === 'mute';
    expect(isMute({ code: 'KeyM' }, { tagName: 'BODY' })).toBe(true);
    expect(isMute({ code: 'KeyM' }, { tagName: 'INPUT', type: 'range' })).toBe(true);
    expect(isMute({ code: 'KeyM' }, { tagName: 'INPUT', type: 'text' })).toBe(false);
    expect(isMute({ code: 'KeyM' }, { tagName: 'TEXTAREA' })).toBe(false);
    expect(isMute({ code: 'KeyM', repeat: true }, { tagName: 'BODY' })).toBe(false);
    expect(isMute({ code: 'KeyM', ctrlKey: true }, { tagName: 'BODY' })).toBe(false);
    expect(isMute({ code: 'KeyP' }, { tagName: 'BODY' })).toBe(false);
  });

  it('every playable world and Pulp Rescue defines an onboarding challengeBlurb', () => {
    for (const id of ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue']) {
      const cart = getCartridgeById(id);
      expect(typeof cart.challengeBlurb).toBe('string');
      expect((cart.challengeBlurb ?? '').length).toBeGreaterThan(20);
    }
  });
});

describe('Mission report headline', () => {
  const base = {
    mode: 'ARCADE' as const,
    worldId: 'world_2',
    won: true,
    breakdown: {} as never,
    unlockedHistoryNoteId: null,
    bonusRescueIons: 0,
  };
  it('celebrates the actual cleared world instead of a hardcoded city', () => {
    const h = buildReportHeadline({ ...base, worldTitle: 'Gumline Crescent', hostCityLabel: 'New Orleans' });
    expect(h).toContain('Gumline Crescent');
    expect(h).toContain('New Orleans');
    expect(h).not.toContain('Plaque City');
  });
  it('keeps the Pulp Rescue wording', () => {
    expect(buildReportHeadline({ ...base, mode: 'PULP_RESCUE', won: false })).toContain('Safe Patch');
  });
});

describe('new gameplay audio events', () => {
  it("emits 'surge:ready' exactly once when the surge meter reaches SURGE_MAX", () => {
    const bus = new EventBus();
    const saveSys = new SaveSystem(bus);
    saveSys.load(1_700_000_000_000);
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, saveSys.getSave(), 'ARCADE');
    let ready = 0;
    bus.on('surge:ready', () => ready++);
    session.addSurge(SURGE_MAX * 0.6);
    expect(ready).toBe(0);
    session.addSurge(SURGE_MAX * 0.6);
    expect(ready).toBe(1);
    session.addSurge(10);
    expect(ready).toBe(1);
  });

  it("emits 'spring:triggered' when HYDRA-1 reaches a Saliva Spring", () => {
    const bus = new EventBus();
    const saveSys = new SaveSystem(bus);
    saveSys.load(1_700_000_000_000);
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, saveSys.getSave(), 'ARCADE');
    let springs = 0;
    bus.on('spring:triggered', () => springs++);
    const sp = plaqueCityCartridge.salivaSprings[0];
    session.probePos = { x: sp.x, z: sp.z };
    session.step(1 / 60, {
      moveX: 0,
      moveZ: 0,
      scrubHeld: false,
      aimWorldPos: null,
      fireFlossRequested: false,
      fireRinseRequested: false,
      fireDiscloseRequested: false,
    });
    expect(springs).toBe(1);
  });

  it("emits 'pacer:paused' when ClockController pauses or resumes an active pacer", () => {
    const bus = new EventBus();
    const clock = new ClockController(bus);
    const states: boolean[] = [];
    bus.on('pacer:paused', ({ paused }) => states.push(paused));

    // Not active yet -> no event
    clock.setPacerPaused(true);
    expect(states).toEqual([]);

    clock.startPacer();
    clock.setPacerPaused(true);
    clock.setPacerPaused(true); // duplicate state -> no duplicate emit
    clock.setPacerPaused(false);
    expect(states).toEqual([true, false]);
  });

  it("SoundEngine resumes iOS WebKit 'interrupted' AudioContext state on gesture", () => {
    const sound = new SoundEngine(memStore());
    let resumeCalls = 0;
    const fakeCtx = {
      state: 'interrupted',
      currentTime: 0,
      sampleRate: 44100,
      resume: () => {
        resumeCalls++;
        fakeCtx.state = 'running';
        return Promise.resolve();
      },
    };
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {};
    try {
      (sound as unknown as { ctx: unknown; gestureReceived: boolean }).ctx = fakeCtx;
      (sound as unknown as { ctx: unknown; gestureReceived: boolean }).gestureReceived = true;
      sound.unlockOnGesture();
      expect(resumeCalls).toBe(1);
      expect(fakeCtx.state).toBe('running');
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });

  it('the brushing sound cannot be switched on over a finale, the score screen or a pause', () => {
    const sound = new SoundEngine(memStore());
    const targets: number[] = [];
    const param = () => ({ setTargetAtTime: (v: number) => void targets.push(v), value: 0 });
    const quiet = () => ({ setTargetAtTime: () => undefined, value: 0 });
    const internals = sound as unknown as Record<string, unknown>;
    internals.ctx = { state: 'running', currentTime: 0, sampleRate: 44100 };
    internals.scrubGain = { gain: param() };
    internals.scrubBp = { frequency: quiet() };
    internals.scrubLfo = { frequency: quiet() };
    internals.scrubShimGain = { gain: quiet() };
    const brush = { active: true, probeSpeed: 3, newlyCleaned: 0, cleanRatio: 0.5 };
    const lastTarget = () => targets[targets.length - 1];

    sound.setAmbientMode('ARCADE');
    sound.updateScrub(brush);
    expect(lastTarget()).toBeGreaterThan(0); // brushing in a stage is heard

    sound.setFinaleDucked(true); // the last zone was sealed: the finale starts
    sound.updateScrub(brush); // a late update with the button still held
    expect(lastTarget()).toBe(0);
    sound.setFinaleDucked(false);

    sound.setAmbientMode('REPORT');
    sound.updateScrub(brush);
    expect(lastTarget()).toBe(0);

    sound.setAmbientMode('ARCADE');
    sound.setPaused(true);
    sound.updateScrub(brush);
    expect(lastTarget()).toBe(0);
  });
});
