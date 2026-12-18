import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { requestPrograms } from '../src/engine/render/models/finaleWarm';
import { shaderLog, skipShaderLogs } from '../src/engine/render/shaderLogs';

/** A renderer that only remembers which target was set, and how a material looked, each time it was asked to compile. */
function recorder(look: () => unknown, failAt = -1) {
  const first = new THREE.WebGLRenderTarget(8, 8);
  let target: THREE.WebGLRenderTarget | null = first;
  const asked: unknown[] = [];
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => {
      target = t;
    },
    compile: () => {
      if (asked.length === failAt) throw new Error('lost');
      asked.push([target === null ? 'screen' : 'glow', look()]);
    },
  } as unknown as THREE.WebGLRenderer;
  return { renderer, asked, target: () => target, first };
}

describe('asking for the finale\'s shader programs', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();

  it('asks for both targets, and for the fading materials both solid and see-through, ending as the show starts', () => {
    const solid = new THREE.MeshBasicMaterial();
    const faint = new THREE.MeshBasicMaterial({ transparent: true });
    const r = recorder(() => [solid.transparent, faint.transparent]);
    requestPrograms(r.renderer, scene, camera, [solid, faint, solid]);
    expect(r.asked).toEqual([
      ['glow', [true, false]],
      ['screen', [true, false]],
      ['glow', [false, true]],
      ['screen', [false, true]],
    ]);
    expect(r.target()).toBe(r.first);
  });

  it.each([0, 1, 2, 3])('leaves the materials and the target as they were when request %i fails', (failAt) => {
    const solid = new THREE.MeshBasicMaterial();
    const r = recorder(() => solid.transparent, failAt);
    expect(() => requestPrograms(r.renderer, scene, camera, [solid])).toThrow('lost');
    expect(solid.transparent).toBe(false);
    expect(r.target()).toBe(r.first);
  });
});

describe('the shader error texts', () => {
  const shader = {} as WebGLShader;
  const context = () => {
    let asked = 0;
    const gl = {
      getShaderInfoLog(this: unknown, s: WebGLShader) {
        asked++;
        return this === gl && s === shader ? 'ERROR: 0:1' : null;
      },
    } as unknown as WebGL2RenderingContext;
    return { gl, asked: () => asked };
  };

  it('are not asked for by three.js any more, and still read for a report', () => {
    const { gl, asked } = context();
    const renderer = { getContext: () => gl } as unknown as THREE.WebGLRenderer;
    skipShaderLogs(renderer);
    skipShaderLogs(renderer);
    expect(gl.getShaderInfoLog(shader)).toBe('');
    expect(asked()).toBe(0);
    expect(shaderLog(gl, shader)).toBe('ERROR: 0:1');
  });

  it('are read the usual way on a context that was left alone', () => {
    const { gl } = context();
    expect(shaderLog(gl, shader)).toBe('ERROR: 0:1');
  });
});
