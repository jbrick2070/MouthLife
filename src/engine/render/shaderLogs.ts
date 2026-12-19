import type * as THREE from 'three';

type Gl = WebGLRenderingContext | WebGL2RenderingContext;

const asked = new WeakMap<object, Gl['getShaderInfoLog']>();

/**
 * The first time a program is used, three.js asks for both its shaders' error texts before it looks at whether the
 * program linked. When the program came from the browser's cache its shaders were never compiled, and on Android that
 * question compiles them there and then: 20 to 60 ms each on a Pixel 8a, in the middle of a show, for an empty
 * answer. From here on three.js gets the empty answer at once. A program that fails to link is still found and
 * reported (`onShaderError`), and `shaderLog` reads the real text for that.
 *
 * Also keeps three.js from stopping on the missing answer (null) it gets once the graphics are lost.
 */
export function skipShaderLogs(renderer: THREE.WebGLRenderer): void {
  const gl = renderer.getContext();
  if (asked.has(gl)) return;
  asked.set(gl, gl.getShaderInfoLog);
  gl.getShaderInfoLog = () => '';
  const programLog = gl.getProgramInfoLog;
  gl.getProgramInfoLog = (program) => programLog.call(gl, program) ?? '';
}

/**
 * How long to wait before believing a shader that failed without a word. When the graphics go while a shader is being
 * made, the browser first answers that the shader failed, and tells of the loss a moment later (seen on Windows,
 * 2026-12-18): nothing is wrong with the shader then, and it runs once the graphics are back.
 */
export const LOSS_NOTICE_MS = 500;

/** The shader's error text, also where `skipShaderLogs` is on: for reporting a program that did not link. */
export function shaderLog(gl: Gl, shader: WebGLShader): string | null {
  return (asked.get(gl) ?? gl.getShaderInfoLog).call(gl, shader);
}
