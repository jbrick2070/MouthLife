import * as THREE from 'three';
import { WebXRManager } from 'three/src/renderers/webxr/WebXRManager.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { beginXrSession, DEFAULT_GRAPHICS, nextDetail, nextFramebufferScale, type QuestGraphics } from '../src/quest/xrGraphics';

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

const fakeGl = { getContextAttributes: () => ({ xrCompatible: true, antialias: true, depth: true, stencil: false, alpha: true }) };

afterEach(() => {
  vi.unstubAllGlobals();
  FakeLayer.made = [];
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

  it('defaults to full scale and high foveation', async () => {
    vi.stubGlobal('XRWebGLLayer', FakeLayer);
    const xr = new WebXRManager(fakeRenderer() as never, fakeGl as never);
    await beginXrSession(xr, fakeSession(), DEFAULT_GRAPHICS);
    expect(FakeLayer.made[0].init.framebufferScaleFactor).toBe(1);
    expect(FakeLayer.made[0].layer.fixedFoveation).toBe(1);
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
