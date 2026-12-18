import type * as THREE from 'three';

type Gl = WebGLRenderingContext | WebGL2RenderingContext;

const asked = new WeakMap<object, Gl['getShaderInfoLog']>();

/**
 * The first time a program is used, three.js asks for both its shaders' error texts before it looks at whether the
 * program linked. When the program came from the browser's cache its shaders were never compiled, and on Android that
 * question compiles them there and then: 20 to 60 ms each on a Pixel 8a, in the middle of a show, for an empty
 * answer. From here on three.js gets the empty answer at once. A program that fails to link is still found and
 * reported (`onShaderError`), and `shaderLog` reads the real text for that.
 */
export function skipShaderLogs(renderer: THREE.WebGLRenderer): void {
  const gl = renderer.getContext();
  if (asked.has(gl)) return;
  asked.set(gl, gl.getShaderInfoLog);
  gl.getShaderInfoLog = () => '';
}

/** The shader's error text, also where `skipShaderLogs` is on: for reporting a program that did not link. */
export function shaderLog(gl: Gl, shader: WebGLShader): string | null {
  return (asked.get(gl) ?? gl.getShaderInfoLog).call(gl, shader);
}
