import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GlowPass } from '../src/engine/render/GlowPass';

describe('GlowPass.strengthFor', () => {
  it('never glows on the low level', () => {
    expect(GlowPass.strengthFor('low', false, false)).toBe(0);
    expect(GlowPass.strengthFor('low', true, true)).toBe(0);
  });

  it('skips the glow on a stage on a touch screen, like the native stage', () => {
    expect(GlowPass.strengthFor('ultra', true, true)).toBe(0);
    expect(GlowPass.strengthFor('medium', true, true)).toBe(0);
  });

  it('keeps the glow on home screens of touch devices and everywhere with a mouse', () => {
    expect(GlowPass.strengthFor('ultra', false, true)).toBe(0.55);
    expect(GlowPass.strengthFor('medium', false, true)).toBe(0.42);
    expect(GlowPass.strengthFor('ultra', true, false)).toBe(0.55);
    expect(GlowPass.strengthFor('medium', true, false)).toBe(0.42);
  });
});

describe('GlowPass.compileEffects', () => {
  it('queues the screen and existing glow target without drawing, even for hidden effects', () => {
    const glow = new GlowPass();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const effect = new THREE.Object3D();
    effect.visible = false;
    const previous = new THREE.WebGLRenderTarget();
    let current: THREE.WebGLRenderTarget | null = previous;
    let draws = 0;
    let glowTarget: THREE.WebGLRenderTarget | null = null;
    const targets: (THREE.WebGLRenderTarget | null)[] = [];
    const renderer = {
      getDrawingBufferSize: (size: THREE.Vector2) => size.set(844, 390),
      getRenderTarget: () => current,
      setRenderTarget: (target: THREE.WebGLRenderTarget | null) => { current = target; },
      clear: () => {},
      render: (root: THREE.Scene) => {
        if (root === scene) glowTarget = current;
        draws++;
      },
      compile: (object: THREE.Object3D, eye: THREE.Camera, world: THREE.Scene) => {
        expect(object).toBe(effect);
        expect(eye).toBe(camera);
        expect(world).toBe(scene);
        targets.push(current);
      },
    } as unknown as THREE.WebGLRenderer;
    const queue = () => glow.compileEffects(renderer, scene, camera, [effect]);
    queue();
    expect(targets).toEqual([null]);
    expect(current).toBe(previous);
    expect(draws).toBe(0);
    glow.prepare(renderer, scene, camera);
    glow.discardPrepared(renderer);
    expect(glowTarget).not.toBeNull();
    const before = draws;
    glow.strength = 0;
    renderer.setRenderTarget(previous);
    queue();
    expect(targets).toEqual([null, null, glowTarget]);
    expect(current).toBe(previous);
    expect(effect.visible).toBe(false);
    expect(glow.strength).toBe(0);
    expect(draws).toBe(before);
    renderer.compile = () => {
      if (current === glowTarget) throw new Error('compile failed');
      return new Set();
    };
    expect(queue).toThrow('compile failed');
    expect(current).toBe(previous);
    glow.dispose();
    previous.dispose();
  });
});
