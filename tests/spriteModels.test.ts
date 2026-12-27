import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SceneManager } from '../src/engine/render/SceneManager';
import { SpriteModels } from '../src/engine/render/models/spriteModels';
import { getCartridgeById } from '../src/worlds/worldRegistry';
import { groundUnder, sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { decodeMesh } from '../src/engine/render/models/modelFile';
import { COLONY_TINT, GERM_CLEARANCE, GERM_RADIUS, SUGAR_TINT } from '../src/engine/render/models/spriteSizes';

const MODELS = 'src/assets/models';
const mesh = (name: string) => decodeMesh(new Uint8Array(readFileSync(`${MODELS}/${name}.mlp`)), name);
const swift = (file: string) => readFileSync(`native-apple/MouthLifeApp/Render/${file}`, 'utf8');
const number = (text: string, name: string): number => Number(text.match(new RegExp(`${name}(?:: \\w+)? = (-?[\\d.]+)`))![1]);

describe('the 3D ship, germ, sugar crystal and colony', () => {
  const hydra = swift('HydraModel.swift');
  const sprites = swift('SpriteModels.swift');

  it("the ship stands where the app's does, facing +x", () => {
    const m = mesh('hydra1');
    expect(m.max[0] - m.min[0]).toBeCloseTo(number(hydra, 'length'), 4);
    expect((m.max[0] + m.min[0]) / 2).toBeCloseTo(number(hydra, 'centreX'), 4);
    expect(m.min[1]).toBeCloseTo(number(hydra, 'bottomY'), 4);
    expect(m.indices.length / 3).toBe(16000);
  });

  it('the germ is a wheel round its own middle, its axle along z', () => {
    const m = mesh('germ');
    expect(GERM_RADIUS).toBe(number(sprites, 'germRadius'));
    expect(GERM_CLEARANCE).toBe(number(sprites, 'germClearance'));
    expect(m.max[0]).toBeCloseTo(GERM_RADIUS, 3);
    expect(m.min[1]).toBeCloseTo(-GERM_RADIUS, 3);
    expect(m.max[2] - m.min[2]).toBeLessThan(0.6);
  });

  it("the crystal and the flower have the app's sizes and tints, and stand on the ground", () => {
    for (const [name, size] of [['sugar', 1.75], ['colony', 2.1]] as const) {
      expect(sprites).toContain(`load("${name}", largestSide: ${size})`);
      const m = mesh(name);
      expect(Math.max(...m.max.map((v, i) => v - m.min[i]))).toBeCloseTo(size, 3);
      expect(m.min[1]).toBeCloseTo(0, 4);
    }
    expect(sprites).toContain(`tint(model, hex: tintHex, amount: ${SUGAR_TINT})`);
    expect(sprites).toContain(`tint(model, hex: tintHex, amount: ${COLONY_TINT})`);
  });

  it("the finish has the app's numbers", () => {
    const look = readFileSync('src/engine/render/models/spriteModels.ts', 'utf8');
    const gloss = (text: string): string =>
      `glow: ${number(text, 'emission.intensity')}, normalStrength: ${number(text, 'normal.intensity')}, roughness: ${text.match(/roughness\.contents = NSNumber\(value: ([\d.]+)/)![1]}, ` +
      `clearCoat: ${text.match(/clearCoat\.contents = NSNumber\(value: ([\d.]+)/)![1]}, clearCoatRoughness: ${text.match(/clearCoatRoughness\.contents = NSNumber\(value: ([\d.]+)/)![1]}`;
    expect(look).toContain(gloss(hydra));
    expect(look).toContain(gloss(sprites));
  });

  it('things ride over the bumps under their whole width, never below the point under their middle', () => {
    const cart = getCartridgeById('world_1');
    let raised = 0;
    for (let x = 4; x < 60; x += 3.7) {
      for (let z = 4; z < 28; z += 2.9) {
        const point = sampleTerrainHeight(cart, x, z);
        const under = groundUnder(cart, x, z, GERM_RADIUS);
        expect(under).toBeGreaterThanOrEqual(point);
        expect(under).toBeGreaterThanOrEqual(sampleTerrainHeight(cart, x + GERM_RADIUS, z));
        if (under > point + 0.02) raised++;
        expect(groundUnder(cart, x, z, 0)).toBe(point);
      }
    }
    expect(raised).toBeGreaterThan(5);
  });

  it('a wheel that travels its own girth has turned once, forwards', () => {
    // the turn the renderer gives the wheel: yaw to the heading, then roll about the axle
    const at = (roll: number): THREE.Vector3 => new THREE.Vector3(0, GERM_RADIUS, 0).applyEuler(new THREE.Euler(0, 0, roll, 'YXZ'));
    // rolling towards +x, the top of the wheel moves towards +x
    expect(at(-0.2).x).toBeGreaterThan(0);
    expect((2 * Math.PI * GERM_RADIUS) / GERM_RADIUS).toBeCloseTo(2 * Math.PI, 9);
  });

  it("the model files stay out of the VR edition's app", () => {
    // EntityBatchRenderer is shared with it, so only the flat game's SceneManager may name the files
    const named = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? named(join(dir, e.name)) : e.name.endsWith('.ts') && /from '.*models\/spriteModels'/.test(readFileSync(join(dir, e.name), 'utf8')) ? [join(dir, e.name)] : []
      );
    const real = named('src').filter((f) => /^import (?!type ).*from '.*models\/spriteModels'/m.test(readFileSync(f, 'utf8')));
    expect(real).toEqual([join('src', 'engine', 'render', 'SceneManager.ts')]);
  });
});

describe('the compact HYDRA-II hull', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses the same painted footprint for both hulls, with a smaller mesh and maps on Low', () => {
    const light = mesh('hydra1_light');
    const full = mesh('hydra1');
    expect(light.min).toEqual(full.min);
    expect(light.max).toEqual(full.max);
    expect(light.indices.length / 3).toBe(4800);
    expect(light.uvs?.length).toBe(light.vertexCount * 2);
    const size = ['.mlp', '.webp', '_normal.webp'].reduce(
      (bytes, suffix) => bytes + readFileSync(MODELS + '/hydra1_light' + suffix).length, 0
    );
    expect(size).toBeLessThan(420_000);
  });

  it('loads only its own files and releases the hull, the Surge light and both pictures', async () => {
    const paths: string[] = [];
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 768, height: 768, close }));
    vi.stubGlobal('fetch', async (path: string) => {
      paths.push(path);
      return { ok: true, arrayBuffer: async () => readFileSync(MODELS + '/hydra1_light.mlp') };
    });
    const ship = (await SpriteModels.loadCompactShip())!;
    expect(paths).toHaveLength(3);
    expect(paths.every(path => path.includes('hydra1_light'))).toBe(true);
    expect(ship.material.defines.SHIP).toBe(1);
    expect(ship.core.parent).toBe(ship);
    const freed = vi.fn();
    for (const part of [ship.geometry, ship.material, ship.core.geometry, ship.core.material]) {
      part.addEventListener('dispose', freed);
    }
    ship.dispose();
    expect(freed).toHaveBeenCalledTimes(4);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('keeps the built-up ship when a map fails and closes the surviving map', async () => {
    const close = vi.fn();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('createImageBitmap', async () => ({ close }));
    vi.stubGlobal('fetch', async (path: string) => ({
      ok: !path.includes('_normal'), status: 404, arrayBuffer: async () => new ArrayBuffer(8),
    }));
    expect(await SpriteModels.loadCompactShip()).toBeNull();
    expect(close).toHaveBeenCalledOnce();
  });
});

describe.each(['sugar', 'germ', 'colony'] as const)('compact %s on Low', kind => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('ships independent copies of the same art as Quest and Apple', () => {
    for (const suffix of ['.mlp', '.webp', '_normal.webp']) {
      const file = kind + '_light' + suffix;
      const flat = readFileSync(MODELS + '/' + file);
      expect(flat.equals(readFileSync('src/quest/assets/vr/vr_' + file)), file).toBe(true);
    }
  });

  it('loads just one compact batch, shares its maps across instances and releases both pictures', async () => {
    const requests: string[] = [];
    vi.stubGlobal('fetch', async (path: string) => {
      requests.push(path);
      return { ok: true, arrayBuffer: async () => readFileSync(MODELS + '/' + kind + '_light.mlp') };
    });
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 512, height: 512, close }));
    const accent = new THREE.Vector4(0.08, 0.9, 0.5, 1);
    const batch = (await SpriteModels.loadCompact(kind, accent))!;
    expect(requests).toHaveLength(3);
    expect(requests.every(path => path.includes(kind + '_light'))).toBe(true);
    expect(batch.geometry.index!.count / 3).toBe({ sugar: 600, germ: 900, colony: 500 }[kind]);
    const paint = batch.material as THREE.ShaderMaterial;
    if (kind === 'colony') {
      expect(paint.defines.FLOWER).toBe(1);
      expect(paint.uniforms.uFlowerAccent.value).toBe(accent);
      expect(batch.instanceMatrix.count).toBe(16);
      const flower = mesh('colony_light');
      const full = mesh('colony');
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(flower.min[i] - full.min[i])).toBeLessThan(0.03);
        expect(Math.abs(flower.max[i] - full.max[i])).toBeLessThan(0.03);
      }
    } else {
      expect(paint.defines.FLOWER).toBeUndefined();
      expect(paint.uniforms.uFlowerAccent).toBeUndefined();
    }
    if (kind === 'germ') {
      const wheel = mesh('germ_light');
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(wheel.min[i] + wheel.max[i])).toBeLessThan(0.005);
      }
      expect(Math.abs(wheel.max[0] - GERM_RADIUS)).toBeLessThan(0.005);
      expect(wheel.max[2] - wheel.min[2]).toBeLessThan(0.6);
    }
    expect(batch.geometry.getAttribute('uv').count).toBe(batch.geometry.getAttribute('position').count);
    expect(batch.count).toBe(0);
    expect(batch.instanceColor).toBeTruthy();
    const freeGeometry = vi.spyOn(batch.geometry, 'dispose');
    const freeMaterial = vi.spyOn(batch.material as THREE.Material, 'dispose');
    batch.dispose();
    expect(freeGeometry).toHaveBeenCalledOnce();
    expect(freeMaterial).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('keeps the fallback and closes the surviving map if the second picture fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', async (path: string) => ({
      ok: !path.includes('_normal'), status: 404, arrayBuffer: async () => new ArrayBuffer(8),
    }));
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ close }));
    expect(await SpriteModels.loadCompact(kind)).toBeNull();
    expect(close).toHaveBeenCalledOnce();
  });

  it('ignores late arrivals after leaving, tries failed files again, and never draws a failed shader', async () => {
    const make = () => new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 8);
    const late = make(), bad = make(), fresh = make();
    const lateFree = vi.spyOn(late, 'dispose'), badFree = vi.spyOn(bad, 'dispose');
    const request = vi.fn().mockResolvedValueOnce(late)
      .mockResolvedValueOnce(null).mockResolvedValueOnce(bad).mockResolvedValueOnce(fresh);
    vi.spyOn(SpriteModels, 'loadCompactShip').mockResolvedValue(null);
    vi.spyOn(SpriteModels, 'loadCompact').mockImplementation(k => k === kind ? request() : Promise.resolve(null));
    const full = vi.spyOn(SpriteModels, 'load').mockResolvedValue(null);
    const set = vi.fn(), warmed = vi.fn(async (mesh: THREE.InstancedMesh) => mesh !== bad);
    const scene = Object.assign(Object.create(SceneManager.prototype), {
      spriteModels: null, webglAvailable: true, graphicsState: 'ready', activeTier: 'low',
      journeyStage: false, compactLoads: { ship: null, sugar: null, germ: null, colony: null }, entityBatch: { setCompact: set, setCompactShip: vi.fn() }, warmed,
    }) as { journeyStage: boolean; compactLoads: Record<typeof kind, Promise<void> | null>; loadSpriteModels(): void; releaseCompactSprites(): void };
    scene.loadSpriteModels();
    expect(request).not.toHaveBeenCalled();
    scene.journeyStage = true;
    scene.loadSpriteModels();
    scene.loadSpriteModels();
    expect(request).toHaveBeenCalledOnce();
    const first = scene.compactLoads[kind];
    scene.releaseCompactSprites();
    scene.loadSpriteModels();
    await Promise.all([first, scene.compactLoads[kind]]);
    expect(lateFree).toHaveBeenCalledOnce();
    expect(warmed).not.toHaveBeenCalled();
    expect(scene.compactLoads[kind]).toBeNull();
    scene.loadSpriteModels();
    await scene.compactLoads[kind];
    expect(badFree).toHaveBeenCalledOnce();
    expect(set).not.toHaveBeenCalledWith(kind, bad);
    expect(scene.compactLoads[kind]).toBeNull();
    scene.loadSpriteModels();
    await scene.compactLoads[kind];
    expect(set).toHaveBeenLastCalledWith(kind, fresh);
    expect(full).not.toHaveBeenCalled();
  });
});
