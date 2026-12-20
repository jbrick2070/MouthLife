import * as THREE from 'three';
import { WebXRManager } from 'three/src/renderers/webxr/WebXRManager.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { autoQuality, beginXrSession, DEFAULT_GRAPHICS, graphicsForQuality, nextDetail, nextFramebufferScale, pickFrameRate, requestTargetFrameRate, type QuestGraphics } from '../src/quest/xrGraphics';
import { hasStoredComfortPrefs, hasStoredQualityPref, saveComfortPrefs, DEFAULT_COMFORT_PREFS } from '../src/quest/comfortPrefs';
import { memoryStorage } from '../src/quest/save';

// Quest slice Q3b: the graphics settings reach the XR manager at session start. Through three.js's own
// WebXRManager (r174) with a mocked session and layer: the layer is built with the framebuffer scale we
// set (0.9 here, not the default), and the foveation lands on that layer, because both are set before
// setSession builds it. A plain recording mock checks the order too.

class FakeLayer {
  static made: Array<{ init: XRWebGLLayerInit; layer: FakeLayer }> = [];
  framebufferWidth: number;
  framebufferHeight: number;
  framebuffer = null;
  ignoreDepthValues = false;
  fixedFoveation: number | undefined = 0;
  constructor(_session: unknown, _gl: unknown, init: XRWebGLLayerInit) {
    const s = init.framebufferScaleFactor ?? 1;
    this.framebufferWidth = Math.round(1832 * s);
    this.framebufferHeight = Math.round(1920 * s);
    FakeLayer.made.push({ init, layer: this });
  }
}

/** The projection-layer path (the Quest browser has XRWebGLBinding with createProjectionLayer). */
class FakeBinding {
  static made: Array<{ init: XRProjectionLayerInit; layer: { textureWidth: number; textureHeight: number; ignoreDepthValues: boolean; fixedFoveation: number | undefined } }> = [];
  constructor(_session: unknown, _gl: unknown) {}
  createProjectionLayer(init: XRProjectionLayerInit) {
    const s = init.scaleFactor ?? 1;
    const layer = { textureWidth: Math.round(1832 * s), textureHeight: Math.round(1920 * s), ignoreDepthValues: false, fixedFoveation: 0 as number | undefined };
    FakeBinding.made.push({ init, layer });
    return layer;
  }
}

function fakeSession() {
  return {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    updateRenderState: vi.fn(),
    requestReferenceSpace: vi.fn(async () => ({})),
    requestAnimationFrame: vi.fn(() => 1),
    cancelAnimationFrame: vi.fn(),
    renderState: { layers: undefined },
    enabledFeatures: [],
  } as unknown as XRSession;
}

function fakeRenderer() {
  return {
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    getPixelRatio: () => 1,
    setPixelRatio: vi.fn(),
    getSize: (v: THREE.Vector2) => v.set(960, 600),
    setSize: vi.fn(),
    outputColorSpace: THREE.SRGBColorSpace,
  };
}

const fakeGl = { getContextAttributes: () => ({ xrCompatible: true, antialias: true, depth: true, stencil: false, alpha: true }), RGBA8: 0x8058, DEPTH_COMPONENT24: 0x81a6, DEPTH24_STENCIL8: 0x88f0 };

afterEach(() => {
  vi.unstubAllGlobals();
  FakeLayer.made = [];
  FakeBinding.made = [];
});

describe('graphics settings at session start', () => {
  it('builds the session layer with the chosen framebuffer scale and foveation (three.js’s own manager)', async () => {
    vi.stubGlobal('XRWebGLLayer', FakeLayer);
    const xr = new WebXRManager(fakeRenderer() as never, fakeGl as never);
    const g: QuestGraphics = { foveation: 0.5, framebufferScale: 0.9, detail: 1 };
    await beginXrSession(xr, fakeSession(), g);
    expect(FakeLayer.made).toHaveLength(1);
    expect(FakeLayer.made[0].init.framebufferScaleFactor).toBe(0.9);
    expect(FakeLayer.made[0].layer.fixedFoveation).toBe(0.5);
    expect(xr.getFoveation()).toBe(0.5);
  });

  it('builds a projection layer with the chosen scale and foveation where the browser has WebXR Layers', async () => {
    vi.stubGlobal('XRWebGLLayer', FakeLayer);
    vi.stubGlobal('XRWebGLBinding', FakeBinding);
    const xr = new WebXRManager(fakeRenderer() as never, fakeGl as never);
    const session = fakeSession();
    await beginXrSession(xr, session, { foveation: 0.5, framebufferScale: 0.9, detail: 1 });
    // three.js took the layers path, not the plain WebGL layer.
    expect(FakeLayer.made).toHaveLength(0);
    expect(FakeBinding.made).toHaveLength(1);
    expect(FakeBinding.made[0].init.scaleFactor).toBe(0.9);
    expect(FakeBinding.made[0].layer.fixedFoveation).toBe(0.5);
    expect(session.updateRenderState).toHaveBeenCalledWith({ layers: [FakeBinding.made[0].layer] });
  });

  it('defaults to full scale and high foveation', async () => {
    vi.stubGlobal('XRWebGLLayer', FakeLayer);
    const xr = new WebXRManager(fakeRenderer() as never, fakeGl as never);
    await beginXrSession(xr, fakeSession(), DEFAULT_GRAPHICS);
    expect(FakeLayer.made[0].init.framebufferScaleFactor).toBe(1);
    expect(FakeLayer.made[0].layer.fixedFoveation).toBe(1);
  });

  it('G7: autoQuality selects high only on non-touch Windows or Linux desktops and detects stored prefs', () => {
    const cases: Array<{ name: string; env: { userAgent?: string; platform?: string; maxTouchPoints?: number }; want: 'standard' | 'high' }> = [
      { name: 'Meta Quest 3 browser', env: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/35.0 Mobile VR Safari/537.36', platform: 'Linux x86_64', maxTouchPoints: 0 }, want: 'standard' },
      { name: 'Pico browser', env: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Pico 4) AppleWebKit/537.36', platform: 'Linux x86_64', maxTouchPoints: 0 }, want: 'standard' },
      { name: 'Windows desktop', env: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36', platform: 'Win32', maxTouchPoints: 0 }, want: 'high' },
      { name: 'Linux desktop', env: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', platform: 'Linux x86_64', maxTouchPoints: 0 }, want: 'high' },
      { name: 'Windows touch laptop', env: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36', platform: 'Win32', maxTouchPoints: 10 }, want: 'standard' },
      { name: 'macOS desktop', env: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0', platform: 'MacIntel', maxTouchPoints: 0 }, want: 'standard' },
      { name: 'Android phone', env: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0.0.0 Mobile', platform: 'Linux armv8l', maxTouchPoints: 5 }, want: 'standard' },
      { name: 'empty', env: { userAgent: '', platform: '', maxTouchPoints: 0 }, want: 'standard' },
    ];
    for (const c of cases) {
      expect(autoQuality(c.env), c.name).toBe(c.want);
    }
    expect(graphicsForQuality('high').framebufferScale).toBe(1.2);
    expect(graphicsForQuality('standard').framebufferScale).toBe(1);

    const store = memoryStorage();
    expect(hasStoredComfortPrefs(store)).toBe(false);
    expect(hasStoredQualityPref(store)).toBe(false);
    expect(hasStoredComfortPrefs(null)).toBe(false);
    // Saving other settings while quality is auto-chosen omits `quality` so auto-High stays active next launch.
    saveComfortPrefs({ ...DEFAULT_COMFORT_PREFS, haptics: false, quality: 'high' }, store, { omitQuality: true });
    expect(hasStoredComfortPrefs(store)).toBe(true);
    expect(hasStoredQualityPref(store)).toBe(false);
    // Explicit quality choice persists `quality`.
    saveComfortPrefs({ ...DEFAULT_COMFORT_PREFS, quality: 'standard' }, store);
    expect(hasStoredQualityPref(store)).toBe(true);
  });

  it('a scale set after the session starts is too late for its layer (why the order matters)', async () => {
    vi.stubGlobal('XRWebGLLayer', FakeLayer);
    const xr = new WebXRManager(fakeRenderer() as never, fakeGl as never);
    await xr.setSession(fakeSession());
    xr.setFramebufferScaleFactor(0.9);
    expect(FakeLayer.made[0].init.framebufferScaleFactor).toBe(1);
  });

  it('sets the scale, then the foveation, then the session', async () => {
    const calls: string[] = [];
    const xr = {
      setFramebufferScaleFactor: (v: number) => calls.push(`scale ${v}`),
      setFoveation: (v: number) => calls.push(`foveation ${v}`),
      setSession: async () => {
        calls.push('session');
      },
    };
    await beginXrSession(xr, fakeSession(), { foveation: 1, framebufferScale: 0.9, detail: 2 });
    expect(calls).toEqual(['scale 0.9', 'foveation 1', 'session']);
  });

  it('cycles the preview’s options', () => {
    expect(nextFramebufferScale(1)).toBe(0.9);
    expect(nextFramebufferScale(0.9)).toBe(1);
    expect([nextDetail(0), nextDetail(1), nextDetail(2)]).toEqual([1, 2, 0]);
  });
});

describe('A7: pickFrameRate and requestTargetFrameRate', () => {
  it('picks exact match, else lowest above, else highest available, else null', () => {
    expect(pickFrameRate([72, 90], 72)).toBe(72);
    expect(pickFrameRate([90, 72], 72)).toBe(72);
    expect(pickFrameRate(new Float32Array([72, 90, 120]), 72)).toBe(72);
    expect(pickFrameRate([90], 72)).toBe(90);
    expect(pickFrameRate([120, 90, 80], 72)).toBe(80);
    expect(pickFrameRate([60], 72)).toBe(60);
    expect(pickFrameRate([50, 60], 72)).toBe(60);
    expect(pickFrameRate([], 72)).toBeNull();
    expect(pickFrameRate(undefined, 72)).toBeNull();
  });

  it('asks for 72 Hz when supportedFrameRates and updateTargetFrameRate exist, and warns without throwing on refusal', async () => {
    const updateOk = vi.fn(async () => undefined);
    const chosen = await requestTargetFrameRate({
      supportedFrameRates: new Float32Array([72, 90]),
      updateTargetFrameRate: updateOk,
    });
    expect(chosen).toBe(72);
    expect(updateOk).toHaveBeenCalledWith(72);

    // Missing capability -> no-op
    expect(await requestTargetFrameRate({})).toBeNull();
    expect(await requestTargetFrameRate({ supportedFrameRates: new Float32Array([]) })).toBeNull();
    expect(await requestTargetFrameRate({ updateTargetFrameRate: updateOk })).toBeNull();

    // Async rejection -> console.warn only, never throws
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rejected = await requestTargetFrameRate({
      supportedFrameRates: [90],
      updateTargetFrameRate: async () => {
        throw new DOMException('not allowed', 'InvalidStateError');
      },
    });
    expect(rejected).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);

    // Synchronous throw -> console.warn only, never throws
    const syncThrown = await requestTargetFrameRate({
      supportedFrameRates: [60],
      updateTargetFrameRate: () => {
        throw new Error('sync refusal');
      },
    });
    expect(syncThrown).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
  });
});
