import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SoundEngine } from '../src/engine/audio/SoundEngine';

/**
 * A city's ending opens with a 12-second flight round its landmarks, and its recorded song starts after it.
 * The dive's music ran on quietly under the whole flight (owner, 29 December 2026): with a song of its own,
 * the show stops the old music at once.
 */
interface Param {
  value: number;
  last: number;
  setTargetAtTime(v: number): void;
}
const param = (): Param => ({
  value: 0,
  last: -1,
  setTargetAtTime(v: number) {
    this.last = v;
  },
});

function engineInADive() {
  const engine = new SoundEngine();
  const music = param();
  const track = param();
  Object.assign(engine as unknown as Record<string, unknown>, {
    ctx: { currentTime: 10, sampleRate: 48000, state: 'running' },
    musicBus: { gain: music },
    trackBus: { gain: track },
    finaleBus: { gain: param() },
    musicFilter: { frequency: param() },
    seq: { theme: { id: 'world_1', mixGain: 1 }, start() {}, stop() {}, notesMuted: false },
    hidden: false,
    prefs: { muted: false, musicVolume: 0.8, sfxVolume: 0.8, masterVolume: 0.8 },
  });
  return { engine, music, track };
}

describe('the dive music at the start of an ending', () => {
  it('stops at once when the show has a recorded song, before that song starts', () => {
    const { engine, music, track } = engineInADive();
    engine.setFinaleDucked(true, true);
    expect(music.last).toBeLessThan(0.001);
    expect(track.last).toBeLessThan(0.001);
    engine.setFinaleDucked(false);
    expect(music.last).toBeGreaterThan(0.01);
  });

  it('gives way to the song in step when the sound is turned on during the show', async () => {
    const { engine, music } = engineInADive();
    const started: number[] = [];
    const finale = param();
    const inner = engine as unknown as Record<string, unknown> & {
      ctx: Record<string, unknown>; prefs: { muted: boolean }; finaleDecoded: Set<string>;
      finaleBuffers: Map<string, Promise<unknown>>; bundledFiles: string[]; applyPlaybackState(): void;
    };
    inner.bundledFiles = ['finale_toronto.mp3'];
    inner.finaleDecoded.add('finale_toronto.mp3');
    inner.finaleBuffers.set('finale_toronto.mp3', Promise.resolve({ duration: 30 }));
    Object.assign(inner.ctx, {
      createBufferSource: () => ({ connect() {}, stop() {}, start: (_at: number, offset: number) => started.push(offset) }),
      createGain: () => ({ gain: param(), connect() {} }),
    });
    inner.finaleBus = { gain: finale };
    inner.prefs.muted = true;
    expect(engine.hasFinaleTrack(0)).toBe(true);
    engine.setFinaleDucked(true, true);
    engine.playFinaleTrack(0, 4);
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toHaveLength(1);
    expect(started[0]).toBeGreaterThanOrEqual(4);
    expect(finale.last).toBeLessThan(0.001);
    inner.prefs.muted = false;
    inner.applyPlaybackState();
    expect(finale.last).toBeGreaterThan(0.01);
    expect(music.last).toBeLessThan(0.001);
  });

  it('comes back, sunk, under an ending whose song did not load', () => {
    const { engine, music } = engineInADive();
    engine.setFinaleDucked(true, true);
    expect(music.last).toBeLessThan(0.001);
    engine.stopFinaleTrack(); // the city's part is over and the ending has no song
    expect(music.last).toBeGreaterThan(0.001);
    engine.setFinaleDucked(false);
  });

  it('only sinks under a show the synth plays', () => {
    const { engine, music } = engineInADive();
    engine.setFinaleDucked(true);
    expect(music.last).toBeGreaterThan(0.001);
    engine.setFinaleDucked(false);
    engine.setFinaleDucked(true);
    expect(music.last).toBeGreaterThan(0.001);
  });

  it('is asked for by both editions, for the show that is about to play', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain("sound.setFinaleDucked(true, hasTrack(kind === 'ending' ? 'ending' : 'city'));");
    const app = readFileSync('native-apple/MouthLifeApp/AppCoordinator.swift', 'utf8');
    expect(app).toMatch(/setFinaleDucked\(true, ownSong: songIndex\.map \{ NativeSoundEngine\.shared\.hasFinaleTrack\(\$0\) \}/);
    const sound = readFileSync('native-apple/MouthLifeApp/Audio/NativeSoundEngine.swift', 'utf8');
    const vr = readFileSync('src/quest/finale/finaleSession.ts', 'utf8');
    expect(vr).toContain("setFinaleDucked(true, this.kind === 'ending' ? decided.ending : decided.city)");
    expect(sound).toContain('finaleDucked ? (finaleHasOwnSong || finalePlayer != nil ? 0.0 : 0.12) : 1.0');
  });
});
