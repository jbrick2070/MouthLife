import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { CabAudioController, type CabSound } from '../src/quest/cabAudio';
import { QuestHaptics } from '../src/quest/haptics';
import { MOMENT_DURATION_SEC, momentLook, zoneSealDialBoost, type MomentKind } from '../src/quest/stage/bursts';
import { ENAMEL_STREET_PATCHES } from '../src/quest/stage/streetShader';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

describe('G5: Four moments (bursts, shader patch count, haptics, audio cues)', () => {
  const kinds: readonly MomentKind[] = ['zoneSeal', 'cityWon', 'surge', 'dyeScan'];

  it('produces smooth non-strobing envelopes and calm Reduce Motion forms for all 4 moments', () => {
    for (const kind of kinds) {
      const dur = MOMENT_DURATION_SEC[kind];
      expect(momentLook(kind, -0.1, false).active).toBe(false);
      expect(momentLook(kind, dur, false).active).toBe(false);
      expect(momentLook(kind, dur + 1, false).intensity).toBe(0);

      // Sample at 60 Hz across the full moment: intensity must never reverse direction > 1 time.
      let prevDelta = 0;
      let reversals = 0;
      let prev = momentLook(kind, 0, false).intensity;
      for (let t = 1 / 60; t < dur; t += 1 / 60) {
        const cur = momentLook(kind, t, false).intensity;
        const delta = cur - prev;
        if (Math.abs(delta) > 1e-6) {
          if (prevDelta !== 0 && Math.sign(delta) !== Math.sign(prevDelta)) reversals++;
          prevDelta = delta;
        }
        prev = cur;
      }
      expect(reversals, `${kind} reversals`).toBeLessThanOrEqual(1);

      const calm = momentLook(kind, dur * 0.5, true);
      expect(calm.active).toBe(true);
      expect(calm.calm).toBe(true);
      expect(calm.intensity).toBeGreaterThan(0);
      expect(calm.intensity).toBeLessThanOrEqual(0.5);
    }
    expect(MOMENT_DURATION_SEC.zoneSeal).toBe(2.0);
    expect(MOMENT_DURATION_SEC.cityWon).toBe(0.8);
  });

  it('zoneSealDialBoost holds static at 1 under Reduce Motion and sweeps left-to-right under normal motion', () => {
    for (let st = 0; st < 4; st++) {
      expect(zoneSealDialBoost(0.1, st, 4, true)).toBe(1);
      expect(zoneSealDialBoost(0.8, st, 4, true)).toBe(1);
      expect(zoneSealDialBoost(1.5, st, 4, true)).toBe(1);
    }
    // Normal motion peaks on left blocks early and right blocks later.
    expect(zoneSealDialBoost(0.3, 0, 4, false)).toBeGreaterThan(zoneSealDialBoost(0.3, 3, 4, false));
    expect(zoneSealDialBoost(1.7, 3, 4, false)).toBeGreaterThan(zoneSealDialBoost(1.7, 0, 4, false));
    expect(zoneSealDialBoost(0.3, 0, 4, false)).toBeGreaterThan(1.05);
    expect(zoneSealDialBoost(MOMENT_DURATION_SEC.zoneSeal, 0, 4, false)).toBe(1);
  });

  it('keeps ENAMEL_STREET_PATCHES entry count unchanged with Surge foam crest inside light pool', () => {
    const lightPool = ENAMEL_STREET_PATCHES.find((p) => p.name === 'light pool');
    expect(lightPool).toBeDefined();
    expect(lightPool?.after).toContain('uRinseStrength');
    expect(lightPool?.after).toContain('qRCrest');
    // No new patch entry was added for G5 (G2 invariant: light pool holds the foam crest).
    expect(ENAMEL_STREET_PATCHES.some((p) => p.name.toLowerCase().includes('foam'))).toBe(false);
  });

  it('supports pulseDyeScan and calm reducedMotion patterns within the 12-item haptic queue', () => {
    const leftCalls: Array<[number, number]> = [];
    const rightCalls: Array<[number, number]> = [];
    const makePad = (out: Array<[number, number]>) => ({
      hapticActuators: [{ pulse: (s: number, d: number) => out.push([s, d]) }],
    });
    const haptics = new QuestHaptics();
    const lp = makePad(leftCalls) as never;
    const rp = makePad(rightCalls) as never;
    haptics.frame(0, lp, rp);

    haptics.pulseDyeScan(false);
    expect(leftCalls.length).toBe(1);
    expect(rightCalls.length).toBe(1);
    // Calm variants emit a single gentle pulse with no multi-beat queue entries.
    haptics.reset();
    leftCalls.length = 0;
    rightCalls.length = 0;
    haptics.pulseZoneSeal(true);
    haptics.pulseVictory(true);
    haptics.pulseRinse(true);
    haptics.pulseDyeScan(true);
    expect(leftCalls.length).toBe(4);
    expect(rightCalls.length).toBe(4);
    haptics.frame(1.0, lp, rp);
    // No queued bursts fired after the calm pulses.
    expect(leftCalls.length).toBe(4);
    expect(rightCalls.length).toBe(4);
    for (const [s] of leftCalls) expect(s).toBeLessThanOrEqual(0.3);
  });

  it('forwards playMomentCue only while live', () => {
    const cueSpy = vi.fn();
    const sound = {
      unlockOnGesture: vi.fn(),
      setAppBackgrounded: vi.fn(),
      setPaused: vi.fn(),
      setAmbientMode: vi.fn(),
      setWorldContext: vi.fn(),
      setAcidTension: vi.fn(),
      setUrgency: vi.fn(),
      updateScrub: vi.fn(),
      stopScrub: vi.fn(),
      playSiteRestored: vi.fn(),
      playDistrictSealed: vi.fn(),
      playFlossSnap: vi.fn(),
      playIonRinseWave: vi.fn(),
      playSurgeReady: vi.fn(),
      playDisclosePulse: vi.fn(),
      playMutansBoing: vi.fn(),
      playMutansPop: vi.fn(),
      playGermApproach: vi.fn(),
      playSalivaSpring: vi.fn(),
      playCrystalShatter: vi.fn(),
      playAcidSip: vi.fn(),
      playAcidWarn: vi.fn(),
      playGumTender: vi.fn(),
      playEpsDeflect: vi.fn(),
      playEpsCrack: vi.fn(),
      playFluorapatiteInfuse: vi.fn(),
      playErosionWash: vi.fn(),
      playSynergyRankUp: vi.fn(),
      playSmoothBaskSparkle: vi.fn(),
      playMissionEnd: vi.fn(),
      playMomentCue: cueSpy,
      isMuted: () => false,
      setMuted: vi.fn(),
      getMusicVolume: () => 0.35,
      setMusicVolume: vi.fn(),
      getSfxVolume: () => 0.64,
      setSfxVolume: vi.fn(),
      getPrefs: () => ({ muted: false, musicVolume: 0.35, sfxVolume: 0.64, defaultsVersion: 2 }),
      getDebugInfo: () => ({}),
    } satisfies CabSound;

    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
    const ctrl = new CabAudioController(sound);
    ctrl.attach(bus, session, 'ARCADE', 'world_1');

    ctrl.setLive(false);
    ctrl.playMomentCue('dyeScan');
    expect(cueSpy).not.toHaveBeenCalled();

    ctrl.setLive(true);
    ctrl.playMomentCue('zoneSeal');
    expect(cueSpy).toHaveBeenCalledWith('zoneSeal');

    // Fallback path when SoundEngine has no playMomentCue: plays distinct glass-harp shimmer notes.
    const harpSpy = vi.fn();
    const fallbackSound: CabSound = { ...sound, playMomentCue: undefined, playGlassHarpNote: harpSpy };
    const ctrl2 = new CabAudioController(fallbackSound);
    ctrl2.attach(bus, session, 'ARCADE', 'world_1');
    ctrl2.setLive(false);
    ctrl2.playMomentCue('dyeScan');
    expect(harpSpy).not.toHaveBeenCalled();
    ctrl2.setLive(true);
    ctrl2.playMomentCue('dyeScan');
    ctrl2.playMomentCue('surge');
    ctrl2.playMomentCue('zoneSeal');
    ctrl2.playMomentCue('cityWon');
    expect(harpSpy.mock.calls.map((c) => c[0])).toEqual([3, 2, 5, 7]);
  });
});
