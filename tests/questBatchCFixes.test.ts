import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error untyped ESM helper imported by smoke.mjs and Vitest
import { maxReversalsInWindow } from '../scripts/quest/flashWindow.mjs';
// @ts-expect-error untyped ESM helper used by the parity command
import { parityBases } from '../scripts/quest/webParity.mjs';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { recordRushBest } from '../src/quest/modes/acidRush';
import { OverlayController } from '../src/quest/panel/overlayController';
import { memoryStorage } from '../src/quest/save';

describe('Astra Batch C regression tests', () => {
  it('#20: vite.config.ts hashes VR_WORKER into the Quest build id', () => {
    const src = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(src).toContain('.update(readFileSync(VR_WORKER))');
  });

  it('#23: OverlayController passes replay=true on restart/replay and omits it on ordinary city pick', () => {
    const calls: Array<[string, boolean | undefined]> = [];
    const ctrl = new OverlayController({
      getCurrentCity: () => ({ id: 'world_3', label: 'Tokyo', museumMode: false }),
      getFallbackCityId: () => 'world_1',
      getCities: () => [
        { id: 'world_1', label: 'Toronto', museumMode: false },
        { id: 'world_3', label: 'Tokyo', museumMode: false },
      ],
      getSave: () => ({ worlds: {} }) as never,
      getMolarFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'],
      rebuildVictoryModel: () => null,
      isInSanctuary: () => false,
      attachOverlayToActiveView: () => undefined,
      startCityTransition: (cityId: string, replay?: boolean) => {
        calls.push([cityId, replay]);
        return true;
      },
      beginReplayFinale: () => false,
      exitFinaleKeepVictory: () => false,
      pressViewToggle: () => undefined,
      holdInputNeutral: () => undefined,
      getControlNames: () => ({ confirm: 'A', back: 'B', views: 'X', map: 'Y' }) as never,
      getComfortPrefs: () => ({}) as never,
      setComfortPrefs: () => undefined,
      getSoundPrefs: () => ({}) as never,
      setSoundPrefs: () => undefined,
      getStageLook: () => 'vr',
      setStageLook: () => undefined,
      getViewMode: () => 'cab',
      isPresenting: () => true,
      hasSession: () => true,
      card: { hide: () => undefined, show: () => undefined, setHitRects: () => undefined, setPointerDot: () => undefined, isVisible: () => false },
      onModeChange: () => undefined,
      onStateChange: () => undefined,
      pulseUiTap: () => undefined,
    } as never);
    ctrl.openPause(0.25, true);
    ctrl.executePauseAction('restart', true);
    ctrl.executePauseAction('confirmRestart', true);
    ctrl.executeVictoryAction({ kind: 'replay' });
    expect(calls).toEqual([
      ['world_3', true],
      ['world_3', true],
    ]);
  });

  it('#24: recordRushBest returns stored=false when storage throws or ignores writes', () => {
    const base = memoryStorage();
    const throwing = {
      getItem: (k: string) => base.getItem(k),
      setItem: () => { throw new Error('quota'); },
      removeItem: (k: string) => base.removeItem?.(k),
    };
    expect(recordRushBest(throwing, 'world_1', 90, 5000).stored).toBe(false);
    expect(recordRushBest(null, 'world_1', 90, 5000).stored).toBe(false);
    expect(recordRushBest(base, 'world_1', 90, 5000).stored).toBe(true);
  });

  it('#25: SoundEngine ignores evicted pending finale decode completions', async () => {
    const engine = new SoundEngine() as unknown as {
      ctx: { decodeAudioData: () => Promise<AudioBuffer> };
      finaleBuffers: Map<string, Promise<AudioBuffer | null>>;
      finaleDecoded: Set<string>;
      isRecordingsOnline: () => boolean;
      loadFinaleBuffer: (file: string) => Promise<AudioBuffer | null>;
    };
    const resolvers: Array<(buf: ArrayBuffer) => void> = [];
    vi.stubGlobal('fetch', vi.fn(() => new Promise((r) => resolvers.push(() => r({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) } as unknown as ArrayBuffer)))));
    try {
      engine.ctx = { decodeAudioData: async () => ({ duration: 30 } as AudioBuffer) };
      engine.isRecordingsOnline = () => true;
      const pA = engine.loadFinaleBuffer('a.mp3');
      void engine.loadFinaleBuffer('b.mp3');
      void engine.loadFinaleBuffer('c.mp3');
      expect(engine.finaleBuffers.has('a.mp3')).toBe(false);
      resolvers[0](new ArrayBuffer(0));
      await pA;
      expect(engine.finaleDecoded.has('a.mp3')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('#27: deploy-pages.yml builds the website before running npm test', () => {
    const yml = readFileSync(join(process.cwd(), '.github/workflows/deploy-pages.yml'), 'utf8');
    expect(yml.indexOf('npm run build:pages')).toBeGreaterThan(-1);
    expect(yml.indexOf('npm run build:pages')).toBeLessThan(yml.indexOf('npm test'));
  });

  it('#28: GPU_ROUNDS omits cab:G3, home, and prologue; smokeChecks.json covers dev additions', () => {
    const smoke = readFileSync(join(process.cwd(), 'scripts/quest/smoke.mjs'), 'utf8');
    const line = smoke.match(/const GPU_ROUNDS = new Set\(\[.*?\]\);/s)?.[0] ?? '';
    expect(line).not.toContain("'G3'");
    expect(line).not.toContain("'home'");
    expect(line).not.toContain("'prologue'");
    const checks = JSON.parse(readFileSync(join(process.cwd(), 'scripts/quest/smokeChecks.json'), 'utf8'));
    expect(checks.dev.checks.length).toBeGreaterThanOrEqual(518);
  });

  it('#29: maxReversalsInWindow catches a 6-reversal burst in 0.8 s and rejects under-sampled captures', () => {
    const times: number[] = [];
    const samples: number[][] = [];
    const pattern = [10, 80, 10, 80, 10, 80, 10, 80, 10, 80, 10, 10, 10, 10, 10, 10];
    for (let i = 0; i < pattern.length; i++) {
      times.push(i * 0.08);
      samples.push([pattern[i]]);
    }
    const burst = maxReversalsInWindow(samples, times, 1);
    expect(burst.adequateSampling).toBe(true);
    expect(burst.worstRev).toBeGreaterThanOrEqual(3);

    const sparse = maxReversalsInWindow([[10], [80], [10]], [0, 2, 4], 1);
    expect(sparse.adequateSampling).toBe(false);

    const step120 = Array.from({ length: 14 }, (_, i) => i * 0.12);
    expect(maxReversalsInWindow(step120.map(() => [50]), step120, 1).adequateSampling).toBe(true);
    const step250 = Array.from({ length: 14 }, (_, i) => i * 0.25);
    expect(maxReversalsInWindow(step250.map(() => [50]), step250, 1).adequateSampling).toBe(false);

    const hitchTimes = [0];
    for (let i = 1; i < 14; i++) hitchTimes.push(hitchTimes[i - 1] + (i === 4 ? 0.22 : 0.11));
    expect(maxReversalsInWindow(hitchTimes.map(() => [50]), hitchTimes, 1).adequateSampling).toBe(true);
    const stallTimes = [0];
    for (let i = 1; i < 14; i++) stallTimes.push(stallTimes[i - 1] + (i === 4 ? 0.45 : 0.11));
    expect(maxReversalsInWindow(stallTimes.map(() => [50]), stallTimes, 1).adequateSampling).toBe(false);

    const closeUp = readFileSync(join(process.cwd(), 'src/quest/stage/closeUp.ts'), 'utf8');
    expect(closeUp).toContain('wakeRingInst?: THREE.InstancedMesh;');
    const updateIdx = closeUp.indexOf('update(f: CloseUpFrame): void');
    const guardIdx = closeUp.indexOf('if (!f.cab) return;', updateIdx);
    const hideIdx = closeUp.indexOf('if (this.fx.wakeRingInst) this.fx.wakeRingInst.visible = false;', updateIdx);
    expect(updateIdx).toBeGreaterThan(-1);
    expect(guardIdx).toBeGreaterThan(updateIdx);
    expect(hideIdx).toBeGreaterThan(guardIdx);
  });

  it('agy scripts/CI fixes (#27/#28/#29/#52-#55): peak tracking, real timestamps, lock guard, Pages concurrency', () => {
    // #27: staircase strobe peaking at 123 and dropping to 101 (22-level swing) must NOT evade minDelta=12.
    const stair = [100, 112, 123, 112, 101, 112, 123, 112, 101, 112, 123, 112, 101];
    const stairTimes = stair.map((_, i) => i * 0.09);
    const stairRes = maxReversalsInWindow(stair.map((v) => [v]), stairTimes, 1);
    expect(stairRes.adequateSampling).toBe(true);
    expect(stairRes.worstRev).toBeGreaterThanOrEqual(3);

    // #29A: ambiguous starting sample (101) before repeated 90<->112 swings must still report 9 reversals.
    const ambig = [101, 90, 112, 90, 112, 90, 112, 90, 112, 90, 112, 90];
    const ambigRes = maxReversalsInWindow(ambig.map((v) => [v]), ambig.map((_, i) => i * 0.1), 1);
    expect(ambigRes.adequateSampling).toBe(true);
    expect(ambigRes.worstRev).toBe(9);

    // N8: 120 Hz static trace spanning 1.0 s (121 frames) passes adequateSampling.
    const hz120 = Array.from({ length: 121 }, (_, i) => i / 120);
    expect(maxReversalsInWindow(hz120.map(() => [50]), hz120, 1).adequateSampling).toBe(true);

    // #29C: allowOneGapSec=0.75 accepts ONE 0.55 s load-frame gap, but rejects TWO 0.50 s gaps.
    const oneGap = [0];
    for (let i = 1; i < 14; i++) oneGap.push(oneGap[i - 1] + (i === 2 ? 0.55 : 0.11));
    expect(maxReversalsInWindow(oneGap.map(() => [50]), oneGap, 1, 12, 0.165, 0.35, 0.75).adequateSampling).toBe(true);
    expect(maxReversalsInWindow(oneGap.map(() => [50]), oneGap, 1, 12, 0.165, 0.35, 0.35).adequateSampling).toBe(false);
    const twoGaps = [0];
    for (let i = 1; i < 14; i++) twoGaps.push(twoGaps[i - 1] + (i === 2 || i === 8 ? 0.50 : 0.11));
    expect(maxReversalsInWindow(twoGaps.map(() => [50]), twoGaps, 1, 12, 0.165, 0.35, 0.75).adequateSampling).toBe(false);

    const smoke = readFileSync(join(process.cwd(), 'scripts/quest/smoke.mjs'), 'utf8');
    expect(smoke).toContain('if (Number.isInteger(pid) && pid > 0)');
    expect(smoke).toContain("process.on('exit', () => { void server.stop(); });");
    expect(smoke).toContain("await measureMoment('dyeScan', () => press(page, 'left', 'x-button'), 4000);");
    expect(smoke).toContain('maxReversalsInWindow(samples, visualTimes, 1, step, 0.165, 0.35, allowOneGapSec)');
    expect(smoke).toContain('allowOneGapSec = 0.35, step = 12)');
    const capIdx = smoke.indexOf('const captureMoment = async');
    const capBody = smoke.slice(capIdx, smoke.indexOf('const measureMoment = async', capIdx));
    expect(capBody).not.toContain('if (!warmed)');
    expect(capBody).not.toContain('fallbackStartMs');
    expect(capBody).toContain('const maxSamples = Math.max(360, Math.ceil((durSec + 0.5) * 144));');
    expect(capBody).toContain('samples.length >= maxSamples');
    expect(smoke).toContain('sealFixture(0, true, true)');

    const pagesCheck = readFileSync(join(process.cwd(), 'scripts/quest/pagesCheck.mjs'), 'utf8');
    expect(pagesCheck).toContain("locator('.companion-hub').waitFor({ state: 'visible'");

    const parity = readFileSync(join(process.cwd(), 'scripts/quest/webParity.mjs'), 'utf8');
    expect(parity).toContain("['ls-files', '--others', '--exclude-standard'");
    expect(parityBases()).toEqual({ base: 'c493f1364f0d', indexBase: 'c493f1364f0d' });
    expect(parityBases('ownBase')).toEqual({ base: 'ownBase', indexBase: 'ownBase' });
    expect(parityBases('ownBase', 'ownIndex')).toEqual({ base: 'ownBase', indexBase: 'ownIndex' });

    const wf = readFileSync(join(process.cwd(), '.github/workflows/deploy-pages.yml'), 'utf8');
    expect(wf).toContain('cancel-in-progress: false');
  });

  it('#31/#18/#35/#37 wiring guards', () => {
    const rig = readFileSync(join(process.cwd(), 'src/engine/render/PacerPropRig.ts'), 'utf8');
    expect(rig).toContain('sign(det)');
    expect(rig).toContain('#include <colorspace_fragment>');
    expect(rig).toContain('this.warm(mesh)');

    const sw = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8');
    expect(sw).toContain('storeLater(event, req, res.clone());');

    const main = readFileSync(join(process.cwd(), 'src/quest/main.ts'), 'utf8');
    expect(main).toContain("bindQuestControls(");
    const startup = readFileSync(join(process.cwd(), 'src/quest/startup.ts'), 'utf8');
    expect(startup).toContain("vrT('For grown-ups')");
    expect(startup).toContain("vrT('Not Now')");
  });

  it('#39: docs/vr-assets.md checksums match real bytes and list quest-icon PNGs', () => {
    const doc = readFileSync(join(process.cwd(), 'docs/vr-assets.md'), 'utf8');
    for (const [rel, file] of [
      ['vr/vr_cab_lever.webp', 'src/quest/assets/vr/vr_cab_lever.webp'],
      ['public-quest/quest-icon-192.png', 'public-quest/quest-icon-192.png'],
      ['public-quest/quest-icon-512.png', 'public-quest/quest-icon-512.png'],
    ]) {
      const digest = createHash('sha256').update(readFileSync(join(process.cwd(), file))).digest('hex');
      expect(doc, `${rel} entry`).toContain(rel);
      expect(doc, `${rel} sha256`).toContain(digest);
    }
  });
});
