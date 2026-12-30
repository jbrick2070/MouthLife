import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FINALE_HOST_IDS, FINALE_TIMES } from '../src/config/cityFinale';
import { cityArtForHost } from '../src/config/citySkylines';
import { heroBurstX, heroSkyAt, isShapedBurst } from '../src/config/finaleFraming';
import { SKYLINE_BEND_RADIUS } from '../src/config/finale3d';
import { EventBus } from '../src/engine/EventBus';
import { FinaleStage3D } from '../src/engine/render/FinaleStage3D';
import { SceneManager } from '../src/engine/render/SceneManager';
import { driftSheetNow, finaleEarthNow, followQuality } from '../src/engine/render/models/finaleDriftArt';
import { warmForFinale } from '../src/engine/render/models/finaleWarm';
import { SpriteModels } from '../src/engine/render/models/spriteModels';
import { warmObject } from '../src/engine/render/models/warm';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settle = async (until: () => boolean): Promise<void> => {
  for (let i = 0; i < 400 && !until(); i++) await new Promise((r) => setTimeout(r, 5));
};

describe('the light of a firework on the city', () => {
  it('falls under the shell where it is drawn, the ones that bloom into the emblem too', () => {
    let shaped = 0;
    FINALE_HOST_IDS.forEach((host) => {
      const plan = cityArtForHost(host)!.finale!;
      const delay = plan.show === 'meteors' ? 0 : 0.9;
      plan.bursts.forEach((burst, b) => {
        const stage = Object.assign(Object.create(FinaleStage3D.prototype), {
          reducedMotion: false, outline: [[0, 0]], colA: new THREE.Color(), burstA: new THREE.Vector4(), burstB: new THREE.Vector4(),
        }) as { burstA: THREE.Vector4; computeBurstFlash(p: unknown, showT: number, dim: number, hero: number | null): void };
        const before = plan.bursts.map((other, i) => (i === b ? other : { ...other, t: 1e6 }));
        const only = { ...plan, bursts: before };
        for (const tall of [0, 0.5, 1]) {
          stage.computeBurstFlash(only, burst.t + delay + 0.05, 1, tall);
          const at = heroSkyAt(heroBurstX(burst.x, isShapedBurst(b)), burst.y, FINALE_TIMES.blazeEnd + burst.t + delay, tall, false);
          // the relief's shader reads the drawing's x back from the curve this way
          const under = 32 + Math.atan2(at[0], at[2] + SKYLINE_BEND_RADIUS) * SKYLINE_BEND_RADIUS;
          expect(stage.burstA.w, `${host} shell ${b}`).toBeCloseTo(under, 6);
        }
        if (isShapedBurst(b) && Math.abs(burst.x - 32) > 4) shaped++;
        // the credits have the shared show: its own x
        stage.computeBurstFlash(only, burst.t + delay + 0.05, 1, null);
        expect(stage.burstA.w).toBe(burst.x);
      });
    });
    expect(shaped).toBeGreaterThan(3);
  });
});

describe('the last city, with the grand ending right after it', () => {
  it('its own show has the models; its credit is the drawing', () => {
    const drawn = new Map<number, { group: THREE.Group }>();
    const standing = { group: new THREE.Group() };
    const stage = Object.assign(Object.create(FinaleStage3D.prototype), {
      reliefs: drawn, standing,
      relief: (i: number) => drawn.get(i) ?? (drawn.set(i, { group: new THREE.Group() }), drawn.get(i)!),
    }) as { standing: unknown; showOnly(i: number, standing?: boolean): unknown };
    const shown = () => [standing, ...drawn.values()].filter((r) => r.group.visible);
    for (let i = 0; i < 5; i++) stage.showOnly(i);
    expect(stage.showOnly(4, true)).toBe(standing);
    expect(shown()).toEqual([standing]);
    for (let i = 0; i < 5; i++) {
      expect(stage.showOnly(i)).toBe(drawn.get(i));
      expect(shown()).toEqual([drawn.get(i)]);
    }
    expect(stage.showOnly(-1)).toBeNull();
    expect(shown()).toEqual([]);
    // a city without its models has its drawing in both
    stage.standing = null;
    standing.group.visible = false;
    expect(stage.showOnly(4, true)).toBe(drawn.get(4));
  });
});

describe('getting the finale ready before it starts', () => {
  it("draws only the parts it was given, under the scene's lights, and leaves the rest as it was", () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const mesh = (name: string) => Object.assign(new THREE.Mesh(), { name });
    const sky = mesh('sky');
    sky.layers.set(0);
    const craft = new THREE.Group();
    const ship = mesh('ship');
    const trail = mesh('trail');
    trail.add(new THREE.PointLight());
    craft.add(ship, trail);
    const sparks = Object.assign(new THREE.Points(), { name: 'sparks' });
    const hiddenModel = mesh('model');
    hiddenModel.visible = false;
    scene.add(sky, craft, sparks, hiddenModel, new THREE.HemisphereLight());
    const draws: string[][] = [];
    let fail = false;
    const renderer = {
      getRenderTarget: () => null,
      setRenderTarget: () => undefined,
      render: () => {
        const seen: string[] = [];
        scene.traverseVisible((o) => {
          if (!o.layers.test(camera.layers)) return;
          if ('isLight' in o) seen.push('light');
          else if ('material' in o) seen.push(o.name);
        });
        draws.push(seen);
        if (fail) throw new Error('lost');
      },
    } as unknown as THREE.WebGLRenderer;
    const masks = () => [sky, ship, trail, sparks, hiddenModel].map((o) => [o.layers.mask, o.visible]);
    const before = masks();
    warmForFinale(renderer, scene, camera, [ship, hiddenModel]);
    expect(draws).toEqual([['ship', 'light', 'model', 'light'], ['ship', 'light', 'model', 'light']]);
    expect(masks()).toEqual(before);
    fail = true;
    expect(() => warmForFinale(renderer, scene, camera, [ship])).toThrow('lost');
    expect(masks()).toEqual(before);
  });
});

/** A renderer whose graphics can be lost and come back, with programs that link when the test says so. */
function phone() {
  const state = { lost: false, linked: false, runs: true, compiled: 0, checked: 0 };
  const notes = () => {
    const held = new Map<object, { programs?: Map<string, unknown> }>();
    return { get: (m: object) => held.get(m) ?? (held.set(m, {}), held.get(m)!) };
  };
  const gl = { isContextLost: () => state.lost, getProgramInfoLog: () => '', getShaderInfoLog: () => '' };
  let target: unknown = null;
  const renderer = {
    properties: notes(),
    debug: { onShaderError: null as null | ((...a: unknown[]) => void) },
    getContext: () => gl,
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => void (target = t),
    compile(object: THREE.Object3D) {
      if (state.lost) throw new TypeError('no shader');
      state.compiled++;
      const mine = renderer.properties;
      const key = target === null ? 'screen' : 'glow';
      object.traverse((o) => {
        const held = mine.get((o as THREE.Mesh).material as THREE.Material);
        (held.programs ??= new Map()).set(key, {
          // a program of lost graphics never answers
          isReady: () => state.linked && mine === renderer.properties,
          getUniforms: () => {
            state.checked++;
            if (!state.runs) renderer.debug.onShaderError?.(gl, {}, {}, {});
          },
        });
      });
    },
  };
  return {
    state,
    renderer: renderer as unknown as THREE.WebGLRenderer,
    target: () => target,
    lose: () => void (state.lost = true),
    comeBack: () => {
      renderer.properties = notes();
      state.lost = false;
    },
  };
}

describe('a model on its way to the GPU when the phone takes the graphics away', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const warm = (p: ReturnType<typeof phone>, wanted?: () => boolean) => {
    let answer: boolean | undefined;
    void warmObject(p.renderer, scene, camera, new THREE.Mesh(), wanted).then((a) => (answer = a));
    return () => answer;
  };

  it('is made ready for the screen and the glow, and says whether its shaders run', async () => {
    for (const runs of [true, false]) {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const p = phone();
      Object.assign(p.state, { runs });
      const answer = warm(p);
      await settle(() => p.state.compiled === 2);
      expect(answer()).toBeUndefined();
      p.state.linked = true;
      await settle(() => answer() !== undefined);
      expect([answer(), p.state.compiled, p.target()]).toEqual([runs, 2, null]);
    }
  });

  it('starts again once they are back, whether or not it noticed them go', async () => {
    for (const noticed of [true, false]) {
      const p = phone();
      const answer = warm(p);
      await settle(() => p.state.compiled === 2);
      p.lose();
      if (noticed) await new Promise((r) => setTimeout(r, 60));
      expect(answer()).toBeUndefined();
      p.comeBack();
      p.state.linked = true;
      await settle(() => answer() !== undefined);
      expect([answer(), p.state.compiled]).toEqual([true, 4]);
    }
  });

  it('is not given up when the browser calls its shaders failed just before it tells that the graphics are gone', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const p = phone();
    Object.assign(p.state, { linked: true, runs: false });
    const answer = warm(p);
    await settle(() => p.state.checked === 2);
    await new Promise((r) => setTimeout(r, 30));
    expect(answer()).toBeUndefined();
    p.lose();
    p.state.runs = true;
    await new Promise((r) => setTimeout(r, 30));
    p.comeBack();
    await settle(() => answer() !== undefined);
    expect([answer(), p.state.compiled]).toEqual([true, 4]);
  });

  it('gives up when it is no longer wanted, with the graphics still away', async () => {
    const p = phone();
    let wanted = true;
    const answer = warm(p, () => wanted);
    await settle(() => p.state.compiled === 2);
    p.lose();
    wanted = false;
    await settle(() => answer() !== undefined);
    expect(answer()).toBe(false);
  });
});

describe("a shader of the game's own that does not link", () => {
  const game = () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const gl = { lost: false, isContextLost: () => gl.lost };
    const emit = vi.fn();
    const scene = Object.assign(Object.create(SceneManager.prototype), {
      graphicsState: 'ready', losses: 0, lostWatchdog: { fail: vi.fn() }, bus: { emit },
    }) as { losses: number; graphicsState: string; shaderFailed(gl: unknown, logs: (string | null)[]): void };
    return { gl, emit, scene };
  };
  afterEach(() => vi.useRealTimers());

  it('ends the 3D at once when the driver says why', () => {
    const { gl, emit, scene } = game();
    scene.shaderFailed(gl, ['', null, "ERROR: 0:1: 'this' : syntax error"]);
    expect(scene.graphicsState).toBe('failed');
    expect(emit).toHaveBeenCalledWith('webgl:failed', { reason: 'compile' });
  });

  it('ends it a moment later when the driver says nothing and the graphics are there', () => {
    const { gl, emit, scene } = game();
    scene.shaderFailed(gl, ['', '', null]);
    expect(scene.graphicsState).toBe('ready');
    vi.advanceTimersByTime(1000);
    expect(scene.graphicsState).toBe('failed');
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('is left to the watchdog when the graphics turn out to be gone, or gone and back', () => {
    for (const back of [false, true]) {
      const { gl, emit, scene } = game();
      scene.shaderFailed(gl, ['', '', '']);
      scene.losses++;
      gl.lost = !back;
      vi.advanceTimersByTime(1000);
      expect([scene.graphicsState, emit.mock.calls.length]).toEqual(['ready', 0]);
    }
  });
});

describe('the 3D ship and germs', () => {
  const game = (warmed: boolean) => {
    const set = vi.fn();
    const scene = Object.assign(Object.create(SceneManager.prototype), {
      spriteModels: null, webglAvailable: true, graphicsState: 'ready', activeTier: 'medium',
      compactLoads: { ship: null, sugar: null, germ: null, colony: null },
      entityBatch: { setSpriteModels: set, setCompact: vi.fn(), setCompactShip: vi.fn() }, warmed: () => Promise.resolve(warmed),
    }) as {
      spriteModels: unknown; loadSpriteModels(): void; releaseCompactSprites(): void;
      activeTier: string; journeyStage: boolean; entityBatch: { setCompact: ReturnType<typeof vi.fn> };
      compactLoads: Record<'germ' | 'sugar' | 'colony', Promise<void> | null>;
    };
    return { scene, set };
  };
  const models = () => ({ group: new THREE.Group(), dispose: vi.fn() }) as unknown as SpriteModels;

  it('retries only the missing Low sprite and discards a late wheel when the stage is gone', async () => {
    const { scene } = game(true);
    scene.activeTier = 'low';
    scene.journeyStage = true;
    const sugar = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
    const germ = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
    const colony = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
    const disposed = vi.spyOn(germ, 'dispose');
    let finish!: (mesh: THREE.InstancedMesh) => void;
    const delayed = new Promise<THREE.InstancedMesh>((resolve) => { finish = resolve; });
    let retry = false;
    vi.spyOn(SpriteModels, 'loadCompactShip').mockResolvedValue(null);
    const load = vi.spyOn(SpriteModels, 'loadCompact').mockImplementation(async (kind) =>
      kind === 'sugar' ? sugar : kind === 'colony' ? colony : retry ? delayed : null
    );
    scene.loadSpriteModels();
    scene.loadSpriteModels();
    await Promise.all(Object.values(scene.compactLoads));
    expect(scene.entityBatch.setCompact).toHaveBeenCalledTimes(2);
    expect(scene.entityBatch.setCompact).toHaveBeenCalledWith('sugar', sugar);
    expect(scene.entityBatch.setCompact).toHaveBeenCalledWith('colony', colony);
    retry = true;
    scene.loadSpriteModels();
    expect(load.mock.calls.filter(([kind]) => kind === 'germ')).toHaveLength(2);
    expect(load.mock.calls.filter(([kind]) => kind === 'sugar')).toHaveLength(1);
    expect(load.mock.calls.filter(([kind]) => kind === 'colony')).toHaveLength(1);
    const pending = scene.compactLoads.germ;
    scene.releaseCompactSprites();
    finish(germ);
    await pending;
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(scene.entityBatch.setCompact).not.toHaveBeenCalledWith('germ', germ);
    expect(scene.compactLoads).toEqual({ ship: null, sugar: null, germ: null, colony: null });
  });

  it('keeps the small ones on a stage raised from Low until the full pack is in', async () => {
    const { scene, set } = game(true);
    scene.activeTier = 'low';
    scene.journeyStage = true;
    const batch = () => new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
    vi.spyOn(SpriteModels, 'loadCompactShip').mockResolvedValue(null);
    vi.spyOn(SpriteModels, 'loadCompact').mockImplementation(async () => batch());
    const dropped = () => scene.entityBatch.setCompact.mock.calls.filter(([, mesh]) => mesh === null).length;
    scene.loadSpriteModels();
    await Promise.all(Object.values(scene.compactLoads));

    // the full pack does not come through: the small ones stay
    const load = vi.spyOn(SpriteModels, 'load').mockResolvedValueOnce(null);
    scene.activeTier = 'medium';
    scene.loadSpriteModels();
    await scene.spriteModels;
    expect(dropped()).toBe(0);

    let arrive!: (pack: SpriteModels) => void;
    load.mockReturnValueOnce(new Promise((resolve) => { arrive = resolve; }));
    scene.loadSpriteModels();
    expect(dropped()).toBe(0);
    arrive(models());
    await scene.spriteModels;
    expect(set).toHaveBeenCalledTimes(1);
    expect(dropped()).toBe(3);
    expect(scene.compactLoads).toEqual({ ship: null, sugar: null, germ: null, colony: null });
  });

  it('are asked for again at the next stage when a file did not come through', async () => {
    const load = vi.spyOn(SpriteModels, 'load').mockResolvedValueOnce(null).mockResolvedValue(models());
    const { scene, set } = game(true);
    scene.loadSpriteModels();
    scene.loadSpriteModels(); // still on the way: not asked twice
    expect(load).toHaveBeenCalledTimes(1);
    await settle(() => scene.spriteModels === null);
    scene.loadSpriteModels();
    await settle(() => set.mock.calls.length > 0);
    scene.loadSpriteModels();
    expect([load.mock.calls.length, set.mock.calls.length]).toEqual([2, 1]);
  });

  it('are not asked for again where their shaders cannot run', async () => {
    const one = models();
    const load = vi.spyOn(SpriteModels, 'load').mockResolvedValue(one);
    const { scene, set } = game(false);
    scene.loadSpriteModels();
    await settle(() => vi.mocked(one.dispose).mock.calls.length > 0);
    scene.loadSpriteModels();
    expect([load.mock.calls.length, set.mock.calls.length]).toEqual([1, 0]);
  });
});

describe("the ending's pictures", () => {
  it('load when the quality rises in a stage that opened on the low level', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const asked: string[] = [];
    vi.stubGlobal('fetch', (url: string) => (asked.push(url), Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })));
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 8, height: 8, close: () => undefined }));
    const bus = new EventBus();
    let stage = -1;
    followQuality(bus, () => stage, () => ['clean', 'empty', 'empty', 'empty', 'empty']);
    bus.emit('quality:changed', { tier: 'ultra', fps: 60 });
    expect(asked).toEqual([]); // no stage up
    stage = 4;
    bus.emit('quality:changed', { tier: 'low', fps: 30 });
    expect(asked).toEqual([]);
    bus.emit('quality:changed', { tier: 'medium', fps: 60 });
    await settle(() => finaleEarthNow() !== null && driftSheetNow(1) !== null);
    expect(finaleEarthNow()).not.toBeNull();
    expect(driftSheetNow(1)).not.toBeNull(); // the next city's, out of the ring
    const all = asked.length;
    bus.emit('quality:changed', { tier: 'ultra', fps: 60 });
    expect(asked.filter((u) => /earth|new_orleans/.test(u))).toHaveLength(2);
    expect(asked.length).toBeGreaterThanOrEqual(all);
  });
});
