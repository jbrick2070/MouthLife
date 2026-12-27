// Bakes a city stage's painted evening sky as one flat strip (src/assets/models/sky/<host>.webp):
//   node scripts/web-models/sky/bake.mjs <look> <out.png> [width] [samples across a pixel]
// The top three quarters are sky (from the horizon up), the bottom quarter the same sky mirrored and darkened,
// as water or ground. <look>.glsl gives `vec3 sky(vec3 d)`, linear light from direction d (y up, -z ahead).
// Bake at twice the size and halve with an area filter, then `cwebp -q 88`. See README.md.
// Needs Playwright's Chromium: set PLAYWRIGHT_DIR to a folder that has `playwright` installed.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
/**
 * Which stretch of each sky (middle bearing, half its width, how high it goes; degrees), and what the flat
 * game's strip adds to the look: the drawing's own colours at the horizon (`glow`: colour, bearing, how wide
 * and how high, strength), its moon (`moon`: bearing, height, radius, how much is bitten out) and its sun
 * going down (`sun`: bearing, radius, height: high enough to clear the stage's wall of teeth).
 */
const STRIPS = {
  // sunrise over Lake Ontario: the drawing's gold and orange along the water
  toronto: { az: 90, half: 50, top: 24, glow: [0xfb923c, 82, 42, 4.6, 0.95] },
  new_orleans: { az: -75, half: 50, top: 24, moon: [-49, 13, 1.6, 0.75] },
  tokyo: { az: 70, half: 50, top: 24, moon: [57, 11.5, 1.7, 0] },
  accra: { az: 96, half: 50, top: 24, glow: [0xfbbf24, 73, 22, 3.5, 0.5], sun: [73, 4.6, 5.8] },
  geyser_reef: { az: 90, half: 50, top: 24, glow: [0xffce81, 70, 21, 5, 0.48], sun: [70, 4.25, 14.1] },
  lantern_canals: { az: 90, half: 50, top: 24, glow: [0xffad58, 95, 35, 4, 0.45], moon: [103, 17.3, 3.4, 0.7] },
  prism_vault: { az: 0, half: 50, top: 31 },
  aurora_strip: { az: 20, half: 50, top: 30 },    // in space: no water, the sky just goes on below
};
const [look, out, widthArg = '4096', ssArg = '1'] = process.argv.slice(2);
if (!STRIPS[look] || !out) throw new Error(`use: node bake.mjs <${Object.keys(STRIPS).join('|')}> <out.png> [width] [samples]`);
const strip = { ...STRIPS[look], ...JSON.parse(process.env.STRIP ?? '{}') };
const width = Number(widthArg);
const height = width / 4;
const ss = Number(ssArg);

const read = (f) => readFileSync(join(here, f), 'utf8').replace(/^#include "(.+)"$/gm, (_m, g) => read(g));
// The range of crystal spires the VR skies stand on the horizon would fight the city's own skyline: left out.
const own = read(`${look}.glsl`).replace(/^#define (RANGE_H|PEAK_H) .*$/gm, '#define $1 0.');
// Looks built on city.glsl have clouds, which the sun and moon go behind.
const frag = read('common.glsl') + (/^\/\/! space/m.test(own) ? '#define SPACE 1\n' : '') + own + (own.includes('#include') || own.includes('vec4 clouds(') ? '#define HAS_CLOUDS 1\n' : '');

const from = process.env.PLAYWRIGHT_DIR ? resolve(process.env.PLAYWRIGHT_DIR, 'package.json') : import.meta.url;
const { chromium } = createRequire(from)('playwright');
const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(m.text()));
  const png = await page.evaluate(async ({ frag, width, height, ss, strip }) => {
    // Small pieces: the graphics card gives up on a piece that takes it too long.
    const TILE = 64;
    const c = document.createElement('canvas');
    c.width = c.height = TILE;
    const gl = c.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
    const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; precision highp int;
uniform vec2 uSize; uniform int uSS; uniform vec2 uOrigin; uniform vec3 uStrip;
uniform vec4 uGlow; uniform vec2 uGlowShape; uniform vec4 uMoon; uniform vec3 uSun; uniform vec3 uGlowColour;
out vec4 outColor;
${frag}
vec3 stripDir(float azDeg, float elDeg) {
  float az = azDeg * 3.14159265 / 180., el = elDeg * 3.14159265 / 180.;
  return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
}
/** The look's sky at a bearing and height, with the strip's glow, moon and setting sun. */
vec3 painted(float az, float el, bool discs) {
  // On the stage the picture stands lower than it is wide: across is stretched here so discs stand round there.
  float across = (66. / (2. * uStrip.y)) / (8.5 / uStrip.z);
  vec3 d = stripDir(az, el);
  vec3 c = sky(d);
  float clear = 1.;
#ifdef HAS_CLOUDS
  if (uMoon.z > 0. || uSun.y > 0.) clear = clouds(d, vec3(0.)).a;
#endif
  if (uGlow.w > 0.) c += uGlowColour * uGlow.w * exp(-pow((az - uGlow.x) / uGlow.y, 2.)) * exp(-(el - .8) / uGlow.z) * (.35 + .65 * clear);
  if (discs && uMoon.z > 0.) {
    vec2 m = vec2((az - uMoon.x) * across, el - uMoon.y);
    float r = length(m) / uMoon.z;
    float disc = smoothstep(1.06, .94, r);
    if (uMoon.w > 0.) disc *= smoothstep(.94, 1.06, length(m / uMoon.z - vec2(.55, .35)) / .98);
    // soft seas, so it reads as a moon and not a hole
    vec3 face = srgb(0xf4e6c4) * (.82 + .28 * gfbm(vec3(m * 1.3, 3.), 3));
    c = mix(c, face * .84, disc * mix(.6, 1., clear));
    c += srgb(0xfde9c0) * .07 * exp(-max(0., r - 1.) * 1.3) * (1. - disc) * (uMoon.w > 0. ? .6 : 1.);
  }
  if (discs && uSun.y > 0.) {
    vec2 s = vec2((az - uSun.x) * across, el - uSun.z);
    float r = length(s) / uSun.y;
    vec3 face = mix(srgb(0xff6a2a), srgb(0xffea92), smoothstep(-.8, .8, s.y / uSun.y));
    c = mix(c, face, smoothstep(1.03, .97, r) * mix(.85, 1., clear));
    c += srgb(0xffb050) * .45 * exp(-max(0., r - 1.) * 2.6) * step(1., r);
  }
  return c;
}
vec3 at(vec2 q) { // q: 0..1 from the left, 0..1 from the top
  float az = uStrip.x + (q.x * 2. - 1.) * uStrip.y;
  // (The clouds stop just above the true horizon, with a ruler line: the strip starts where they are whole.)
  if (q.y <= .75) return painted(az, .8 + (.75 - q.y) / .75 * uStrip.z, true);
  // Below the horizon: the sky again, upside down, broken by ripples that lengthen toward the viewer, and darker.
  float t = (q.y - .75) / .25;
#ifdef SPACE
  return sky(stripDir(az, .8 - t * uStrip.z * .5));
#endif
  float ripple = gnoise(vec3(az * .10, 5. * log(t * 8. + .5), 2.3)) + .5 * gnoise(vec3(az * .23, 11. * log(t * 8. + .5), 7.1));
  vec3 c = painted(az + ripple * 1.6 * t, max(.8, .8 + t * uStrip.z * .75 + ripple * 2.2 * sqrt(t)), false);
  float dim = mix(.66, .10, smoothstep(0., .8, t)) * (1. + .45 * ripple * (1. - t));
  c *= dim * vec3(.94, .86, 1.04);    // toward rose: a dimmed gold on its own reads green
  // Under the sun or the moon, a broken path of light in short level strokes.
  float across = (66. / (2. * uStrip.y)) / (8.5 / uStrip.z);
  float stroke = smoothstep(.05, .55, gnoise(vec3(az * .9, 38. * log(t * 3. + .25), 4.7)));
  if (uSun.y > 0.) c += srgb(0xffb04a) * .75 * stroke * (1. - t) * exp(-pow((az - uSun.x) * across / (uSun.y * (.7 + .9 * t)), 2.));
  if (uMoon.z > 0.) c += srgb(0xf4e6c4) * .22 * stroke * (1. - t * .7) * exp(-pow((az - uMoon.x) * across / (uMoon.z * (.8 + 1.4 * t)), 2.));
  return c;
}
vec3 enc(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  vec2 px = gl_FragCoord.xy + uOrigin;
  vec3 sum = vec3(0.);
  for (int j = 0; j < uSS; j++) for (int i = 0; i < uSS; i++) sum += at((px - .5 + (vec2(float(i), float(j)) + .5) / float(uSS)) / uSize);
  vec3 col = enc(sum / float(uSS * uSS));
  // half a level of noise: no steps in the dark parts once it is stored in 8 bits
  float n = fract(sin(dot(px, vec2(12.9898, 78.233))) * 43758.5453) - fract(sin(dot(px, vec2(39.3468, 11.135))) * 24634.6345);
  outColor = vec4(col + n * .5 / 255., 1.);
}`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n) => gl.getUniformLocation(p, n);
    gl.uniform2f(U('uSize'), width, height); gl.uniform1i(U('uSS'), ss); gl.uniform3f(U('uStrip'), strip.az, strip.half, strip.top);
    const [hex, gAz, gWide, gHigh, gStrong] = strip.glow ?? [0, 0, 1, 1, 0];
    const linear = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    gl.uniform4f(U('uGlow'), gAz, gWide, gHigh, gStrong);
    gl.uniform3f(U('uGlowColour'), linear((hex >> 16) & 255), linear((hex >> 8) & 255), linear(hex & 255));
    gl.uniform4f(U('uMoon'), ...(strip.moon ?? [0, 0, 0, 0]));
    gl.uniform3f(U('uSun'), ...(strip.sun ?? [0, 0, 0]));
    const out = new OffscreenCanvas(width, height); const g = out.getContext('2d'); const img = g.createImageData(width, height);
    const buf = new Uint8Array(TILE * TILE * 4);
    for (let y = 0; y < height; y += TILE) for (let x = 0; x < width; x += TILE) {
      gl.viewport(0, 0, TILE, TILE); gl.uniform2f(U('uOrigin'), x, y); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, TILE, TILE, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      if (gl.isContextLost() || gl.getError()) throw new Error(`the graphics card gave up at ${x}, ${y}`);
      for (let j = 0; j < TILE && y + j < height; j++) img.data.set(buf.subarray(j * TILE * 4, j * TILE * 4 + Math.min(TILE, width - x) * 4), ((y + j) * width + x) * 4);
    }
    g.putImageData(img, 0, 0);
    const b = await out.convertToBlob({ type: 'image/png' });
    const a = new Uint8Array(await b.arrayBuffer()); let str = ''; for (let i = 0; i < a.length; i += 32768) str += String.fromCharCode(...a.subarray(i, i + 32768));
    return btoa(str);
  }, { frag, width, height, ss, strip });
  writeFileSync(out, Buffer.from(png, 'base64'));
} finally {
  await browser.close();
}
