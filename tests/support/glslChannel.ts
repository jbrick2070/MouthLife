// Runs a few GLSL statements in JavaScript, one colour channel at a time, so a test can say what a shader patch
// does to a colour. Only for statements whose every step is per channel (mix, smoothstep, vec3 constants).

const FUNCTIONS = {
  abs: Math.abs,
  max: Math.max,
  min: Math.min,
  sin: Math.sin,
  cos: Math.cos,
  pow: Math.pow,
  exp: Math.exp,
  fract: (x: number) => x - Math.floor(x),
  step: (edge: number, x: number) => (x < edge ? 0 : 1),
  clamp: (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
  mix: (a: number, b: number, t: number) => a + (b - a) * t,
  smoothstep: (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
};

/**
 * The colour `out` after the statements ran on it, as [r, g, b]. `colour` is where it starts; `vars` holds what else
 * the statements read, a vector's part as `N_y` for `N.y`.
 */
export function runGlslColour(glsl: string, out: string, colour: readonly number[], vars: Record<string, number | boolean>): number[] {
  return [0, 1, 2].map((channel) => {
    const js = glsl
      .replace(/\/\/.*$/gm, '')
      .replace(/vec3\(([^(),]+),([^(),]+),([^(),]+)\)/g, (_m, ...parts: string[]) => `(${parts[channel]})`)
      .replace(/vec3\(([^(),]+)\)/g, '($1)')
      .replace(/\b(?:float|vec3) (\w+) = /g, 'let $1 = ')
      .replace(/\b([A-Za-z]\w*)\.([xyzwrgb])\b/g, '$1_$2');
    const names = [...Object.keys(FUNCTIONS), out, ...Object.keys(vars)];
    const run = new Function(...names, `${js}\nreturn ${out};`) as (...values: unknown[]) => number;
    return run(...Object.values(FUNCTIONS), colour[channel], ...Object.values(vars));
  });
}
