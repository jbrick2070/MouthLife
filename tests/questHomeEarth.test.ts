import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prewarm } from '../src/quest/stage/prewarm';

const bitmap = () => ({ width: 32, height: 16, close: vi.fn() });
const response = { ok: true, blob: async () => new Blob() };

describe('optional Quest Home maps', () => {
  beforeEach(() => {
    vi.resetModules(); // one pair of maps per page
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([true, false])('compiles the fallback across city changes when the mask stalls (%s)', async (stallMask) => {
    const earth = await import('../src/quest/places/earthGlobe');
    const ready = bitmap();
    const fetchMap = vi.fn(async (url: string, opts: RequestInit) => {
      if (url.includes('_mask') !== stallMask) return response;
      // Also cover a fetch implementation that never rejects on abort.
      return new Promise<Response>(() => { expect(opts.signal?.aborted).toBe(false); });
    });
    vi.stubGlobal('fetch', fetchMap);
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(ready));
    const pending = earth.loadHomeEarth();
    const globe = earth.homeEarth();
    const renderer = {
      compile: vi.fn(() => new Set<THREE.Material>()),
      properties: { get: () => ({}) },
      initTexture: vi.fn(),
    };
    for (let mount = 0; mount < 3; mount++) {
      expect(earth.loadHomeEarth()).toBe(pending);
      expect(earth.homeEarth().material).toBe(globe.material);
      expect(await prewarm({
        scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer,
        warmups: () => ({ objects: [new THREE.Mesh(globe.geometry, globe.material)], dispose: () => undefined }),
        textures: earth.homeEarthTextures, current: () => true,
      })).toBe('done');
      expect(earth.homeEarthSettled()).toBe(false);
    }
    expect(fetchMap).toHaveBeenCalledTimes(2);
    expect(renderer.compile).toHaveBeenCalledTimes(6);
    expect(renderer.initTexture).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(earth.HOME_MAP_TIMEOUT_MS);
    await pending;
    expect(fetchMap.mock.calls.every(([, opts]) => opts.signal?.aborted)).toBe(true);
    expect(ready.close).toHaveBeenCalledOnce();
    expect(earth.homeEarthSettled()).toBe(true);
    expect(earth.homeEarthTextures()).toHaveLength(0);
    expect(globe.material.uniforms.uReady.value).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['rejected', 'late'] as const)('cleans up a %s decode without publishing half a pair or overwriting a retry', async (failure) => {
    const earth = await import('../src/quest/places/earthGlobe');
    const [first, late, color, mask] = [bitmap(), bitmap(), bitmap(), bitmap()];
    let complete!: (value: ReturnType<typeof bitmap>) => void;
    const delayed = new Promise<ReturnType<typeof bitmap>>((resolve) => { complete = resolve; });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    const decode = vi.fn().mockResolvedValueOnce(first);
    if (failure === 'late') decode.mockReturnValueOnce(delayed);
    else decode.mockRejectedValueOnce(new Error('decode failed'));
    decode.mockResolvedValueOnce(color).mockResolvedValueOnce(mask);
    vi.stubGlobal('createImageBitmap', decode);
    const material = earth.homeEarth().material;
    const pending = earth.loadHomeEarth();
    await vi.advanceTimersByTimeAsync(failure === 'late' ? earth.HOME_MAP_TIMEOUT_MS : 0);
    await pending;
    expect(first.close).toHaveBeenCalledOnce();
    expect(material.uniforms.uReady.value).toBe(0);
    expect(earth.homeEarthTextures()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    await earth.loadHomeEarth(2);
    complete(late);
    await vi.advanceTimersByTimeAsync(0);
    expect(late.close).toHaveBeenCalledTimes(failure === 'late' ? 1 : 0);
    expect(material.uniforms.uReady.value).toBe(1);
    expect(material.uniforms.uColor.value.image).toBe(color);
    expect(material.uniforms.uMask.value.image).toBe(mask);
    expect(earth.homeEarthTextures()).toHaveLength(2);
    expect(earth.homeEarthTextures().every((texture) => texture.anisotropy === 2)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await earth.loadHomeEarth();
    expect(decode).toHaveBeenCalledTimes(4);
    for (const texture of earth.homeEarthTextures()) texture.dispose();
    expect(color.close).toHaveBeenCalledOnce();
    expect(mask.close).toHaveBeenCalledOnce();
  });
});
