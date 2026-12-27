import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem, SAVE_GENERATION_KEY } from '../src/engine/persistence/SaveSystem';
import { CityStageSkyline, type CityStageHands } from '../src/engine/render/models/cityStage';
import { decodeMesh } from '../src/engine/render/models/modelFile';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

function read(rel: string): string {
  return readFileSync(join(process.cwd(), rel), 'utf8');
}

function makeGainParam() {
  return { value: 1, lastTarget: 1, setTargetAtTime(v: number) { this.lastTarget = v; this.value = v; } };
}

describe('Whole-repo agy flat-web & shared fixes', () => {
  it.each([true, false])('#23: cross-tab erase keeps 0 stamps with generation writes blocked=%s', (blocked) => {
    const map = new Map<string, string>();
    let blockGen = false;
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (blockGen && k === SAVE_GENERATION_KEY) throw new Error('blocked');
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
    const busA = new EventBus();
    const busB = new EventBus();
    const tabA = new SaveSystem(busA, storage);
    const tabB = new SaveSystem(busB, storage);
    tabA.getSave().totalBrushStamps = 44;
    tabA.save();
    // Same-lineage clamp still protects 44 -> 2.
    const same = { ...tabA.getSave(), totalBrushStamps: 2 };
    tabA.save(same);
    expect(tabA.getSave().totalBrushStamps).toBe(44);

    // The save's lineage must also protect an erase if its separate marker cannot be stored.
    blockGen = blocked;
    expect(tabB.eraseScopedSave()).toBe(true);
    expect(tabB.getSave().totalBrushStamps).toBe(0);
    // Stale Tab A saves and must adopt 0 stamps rather than resurrecting 44.
    const erased = new Map(map);
    const stale = tabA.save();
    expect(stale.totalBrushStamps).toBe(0);
    expect(stale.localEraseId).toBe(tabB.getSave().localEraseId);
    expect(map).toEqual(erased);
    expect(new SaveSystem(new EventBus(), storage).load().totalBrushStamps).toBe(0);
  });

  it('behavioral N2: stopFinaleTrack(fade, true) keeps background music silenced until setFinaleDucked(false)', () => {
    const engine = new SoundEngine();
    const musicGain = makeGainParam();
    const trackGain = makeGainParam();
    const finaleGain = makeGainParam();
    const internal = engine as unknown as {
      ctx: unknown;
      musicBus: unknown;
      trackBus: unknown;
      finaleBus: unknown;
      musicFilter: unknown;
      seq: unknown;
      finaleDucked: boolean;
      finaleVoice: unknown;
      finaleTrackSilenced: boolean;
      hidden: boolean;
      prefs: { muted: boolean; musicVolume: number; sfxVolume: number; masterVolume: number };
      applyPlaybackState(): void;
    };
    internal.ctx = { currentTime: 10, sampleRate: 48000, state: 'running' };
    internal.musicBus = { gain: musicGain };
    internal.trackBus = { gain: trackGain };
    internal.finaleBus = { gain: finaleGain };
    internal.musicFilter = { frequency: makeGainParam() };
    internal.seq = { theme: { id: 'world_1', mixGain: 1 }, start() {}, stop() {}, notesMuted: false };
    internal.hidden = false;
    internal.prefs = { muted: false, musicVolume: 0.8, sfxVolume: 0.8, masterVolume: 0.8 };
    internal.finaleDucked = true;
    internal.finaleVoice = { src: { stop: vi.fn() }, gain: { gain: makeGainParam() } };
    internal.finaleTrackSilenced = true;

    internal.applyPlaybackState();
    expect(musicGain.lastTarget).toBeCloseTo(0.0001, 5);

    engine.stopFinaleTrack(0.25, true);
    expect(musicGain.lastTarget).toBeCloseTo(0.0001, 5);

    engine.setFinaleDucked(false);
    expect(musicGain.lastTarget).toBeGreaterThan(0.01);
  });
  it('#17/#18: SceneManager guards warmObject, disposes stand geometry, and cancels dive on setMode', () => {
    const sm = read('src/engine/render/SceneManager.ts');
    expect(sm).toMatch(/warmObject\(this\.renderer, this\.scene, this\.camera, object,\s*\(\) => this\.graphicsState === 'ready' && \(wanted\?\.\(\) \?\? true\)\)/);
    expect(sm).toContain('stand.geometry.dispose();');
    expect(sm).toContain('if (this.diveActive && !SceneManager.showsStage(mode))');
  });

  it('#19: SpriteModels cleans up partial loads and disposes reparented meshes directly', () => {
    const sp = read('src/engine/render/models/spriteModels.ts');
    expect(sp).toContain('const results = await Promise.allSettled([');
    expect(sp).toContain('const meshes: THREE.Mesh[] = [this.ship, this.core, this.germs, this.sugars, this.sugarRings, this.colonies];');
    expect(sp).not.toContain('this.group.traverse((node) => {');
  });

  it('#20/#31: cityStage and streetProps dispose on early exit and drawOnceOffScreen restores target in finally', () => {
    const cs = read('src/engine/render/models/cityStage.ts');
    expect(cs).toContain('} finally {\n    if (!completed) out.dispose();\n  }');
    expect(cs).toContain('renderer.setRenderTarget(before);\n        mesh.frustumCulled = wasCulled;');

    const sp = read('src/engine/render/models/streetProps.ts');
    expect(sp).not.toContain('if (landmark && !out.disposables.includes(landmark.picture)) landmark.picture.dispose();');
  });

  it('#21/#30: FinaleStardustGpu draws into 1x1 target on smokeTest and GlowStreaks uses count * 4 vertices', () => {
    const gpu = read('src/engine/render/FinaleStardustGpu.ts');
    expect(gpu).toContain('const dot = new THREE.WebGLRenderTarget(1, 1);');
    expect(gpu).toContain('this.renderer.render(scene, camera);');
    expect(gpu).toContain('dot.dispose();');
    // the canvas program (sRGB, tone mapped) is compiled in the warm-up too, before the 1x1 draw
    expect(gpu).toMatch(/setRenderTarget\(null\);\s+this\.renderer\.compile\(scene, camera\);\s+this\.renderer\.setRenderTarget\(dot\);/);

    const stage3d = read('src/engine/render/FinaleStage3D.ts');
    expect(stage3d).toContain('attr.addUpdateRange(0, Math.max(1, this.count * 4) * attr.itemSize);');
  });

  it('#22: CityFinaleOverlay/SoundEngine respect pause/hidden', () => {
    const fo = read('src/ui/CityFinaleOverlay.ts');
    expect(fo).toContain('if (this.lead === 0 && this.pausedAtMs === null) this.soundtrack.begin();');
    expect(fo).toContain('if (!this.soundtrack.begun && this.pausedAtMs === null && t >= 0) this.soundtrack.begin();');

    const se = read('src/engine/audio/SoundEngine.ts');
    expect(se).toContain("if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {");
  });

  it('#47/#48: Duo releases held controls on detach/split change and rebuilds districts on language change', () => {
    const host = read('src/ui/duo/DuoScreenHost.ts');
    expect(host).toContain('this.stagePanel.releaseHeldControls();');
    const panel = read('src/ui/duo/DuoStagePanel.ts');
    expect(panel).toContain('const currentLang = uiTranslator.getLanguage();');
    expect(panel).toContain('this.renderedLanguage !== currentLang');
  });

  it('behavioral N7: CityStageSkyline disposes landmark picture exactly once on early cancel and on thrown error', async () => {
    const readMesh = (name: string) => {
      const b = readFileSync(join(process.cwd(), `src/assets/models/props/${name}.mlp`));
      return decodeMesh(new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), name);
    };
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      // Case 1: early cancel via setTier('low') before streetPropsSteps finishes.
      const cancelDispose = vi.fn();
      const cancelPicture = { dispose: cancelDispose } as unknown as THREE.Texture;
      let cancelStage: CityStageSkyline | null = null;
      const cancelHands: CityStageHands = {
        loadKit: () => Promise.resolve(null),
        loadProps: () => Promise.resolve({
          lamp: readMesh('kerb_lamp'),
          bulb: readMesh('kerb_lamp_bulb'),
          landmark: { mesh: readMesh('kerb_lamp'), picture: cancelPicture },
        }),
        ready: () => Promise.resolve(),
        nextFrame: () => {
          cancelStage?.setTier('low');
          return Promise.resolve();
        },
      };
      cancelStage = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_1, 'ultra', cancelHands);
      for (let i = 0; i < 20; i++) await Promise.resolve();
      expect(cancelDispose).toHaveBeenCalledTimes(1);
      cancelStage.dispose();

      // Case 2: streetPropsSteps/runInSteps throws midway.
      const throwDispose = vi.fn();
      const throwPicture = { dispose: throwDispose } as unknown as THREE.Texture;
      const throwHands: CityStageHands = {
        loadKit: () => Promise.resolve(null),
        loadProps: () => Promise.resolve({
          lamp: readMesh('kerb_lamp'),
          bulb: readMesh('kerb_lamp_bulb'),
          landmark: { mesh: readMesh('kerb_lamp'), picture: throwPicture },
        }),
        ready: () => Promise.resolve(),
        nextFrame: () => Promise.reject(new Error('boom in streetPropsSteps')),
      };
      const throwStage = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_1, 'ultra', throwHands);
      for (let i = 0; i < 20; i++) await Promise.resolve();
      expect(throwDispose).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalled();
      throwStage.dispose();
    } finally {
      warnSpy.mockRestore();
    }
  });
});
