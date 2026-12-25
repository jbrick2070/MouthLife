// Draws the Home globe's two maps from the coast map, so the headset samples them instead of running
// noise per pixel (src/quest/places/earthGlobe.ts lights them).
//
//   PLAYWRIGHT_DIR=... node scripts/quest/bakeHomeEarth.mjs
//
// vr_home_earth.webp (2048 x 1024): the surface colour. vr_home_earth_mask.webp (1024 x 512; clouds are
// soft, so half the pixels do): red clouds, green city lights (stored at 1/1.6), blue land. Noise is taken on the sphere, so both wrap.

import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? root, '/'));
const { chromium } = require('playwright');

// Value noise on the sphere, each octave turned so its grid never shows.
const NOISE = `
    float th3(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
    float tn3(vec3 p) {
      vec3 i = floor(p); vec3 f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      float a = mix(mix(th3(i), th3(i + vec3(1,0,0)), f.x), mix(th3(i + vec3(0,1,0)), th3(i + vec3(1,1,0)), f.x), f.y);
      float b = mix(mix(th3(i + vec3(0,0,1)), th3(i + vec3(1,0,1)), f.x), mix(th3(i + vec3(0,1,1)), th3(i + vec3(1,1,1)), f.x), f.y);
      return mix(a, b, f.z);
    }
    const mat3 TROT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
    float tfbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 6; i++) { v += a * tn3(p); p = TROT * p * 2.03; a *= 0.5; } return v; }
    float tfbm3(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 3; i++) { v += a * tn3(p); p = TROT * p * 2.03; a *= 0.5; } return v / 0.875; }
    // Thin bright threads: a ridged sum.
    float tridge(vec3 p) { float v = 0.0; float a = 0.5; float w = 1.0; for (int i = 0; i < 6; i++) { float n = 1.0 - abs(tn3(p) * 2.0 - 1.0); n *= n; v += a * n * w; w = clamp(n * 1.6, 0.0, 1.0); p = TROT * p * 2.07; a *= 0.5; } return v; }
`;

const HEAD = `#version 300 es
  precision highp float;
  uniform sampler2D uMap;
  uniform vec2 uSize;
  uniform vec2 uJit;
  out vec4 outColor;
  ${NOISE}
  // The direction at a map place, as THREE.SphereGeometry's uv and latLonToUnitVec3 put it (north on the top row).
  vec3 dirAt(vec2 uv) {
    float lon = uv.x * 6.2831853 - 3.1415927;
    float colat = uv.y * 3.1415927;
    return vec3(sin(colat) * cos(lon), cos(colat), -sin(colat) * sin(lon));
  }
  vec2 here() {
    return vec2((gl_FragCoord.x + uJit.x) / uSize.x, 1.0 - (gl_FragCoord.y + uJit.y) / uSize.y);
  }
  // One lake as an ellipse: its middle, half its size in degrees of longitude and latitude, and its lean.
  float lake(vec2 at, vec2 middle, vec2 half_, float lean) {
    vec2 d = at - middle;
    d = mat2(cos(lean), -sin(lean), sin(lean), cos(lean)) * d;
    return (length(d / half_) - 1.0) * min(half_.x, half_.y);
  }
  // The Great Lakes, which the coast map leaves out: Toronto stands on the last of them.
  float lakes(vec2 uv) {
    vec2 at = vec2(uv.x * 360.0 - 180.0, 90.0 - uv.y * 180.0);
    float d = lake(at, vec2(-87.6, 47.6), vec2(3.7, 1.0), 0.12);
    d = min(d, lake(at, vec2(-87.0, 43.8), vec2(0.95, 2.2), -0.1));
    d = min(d, lake(at, vec2(-82.4, 44.8), vec2(1.5, 1.35), -0.5));
    d = min(d, lake(at, vec2(-81.2, 42.2), vec2(2.2, 0.55), 0.35));
    return min(d, lake(at, vec2(-77.9, 43.65), vec2(1.8, 0.5), 0.1));
  }
  // The coast as a signed value. The source map is half this size, so finer and finer noise gives it bays and capes.
  float coastAt(vec2 uv, vec3 n) {
    return min(textureLod(uMap, uv, 0.0).r - 0.5, lakes(uv) * 0.32) + (tfbm(n * 44.0) - 0.49) * 0.17 + (tfbm(n * 170.0) - 0.49) * 0.07;
  }
  float heightAt(vec3 n) {
    return 0.62 * tridge(n * 13.0 + 3.0) + 0.38 * tfbm(n * 55.0);
  }
`;

const SURFACE = `${HEAD}
  void main() {
    vec2 uv = here();
    vec3 n = dirAt(uv);
    vec3 map = textureLod(uMap, uv, 0.0).rgb;
    float lat = abs(n.y);
    float c = coastAt(uv, n);
    float land = smoothstep(-0.015, 0.015, c);
    float broad = tfbm(n * 6.0 + 2.0);
    float mid = tfbm(n * 23.0);
    float fine = tfbm(n * 90.0);
    // Sea: deep navy with faint swells of the sea bed, and a turquoise shelf that hugs the shore.
    float shelf = smoothstep(-0.36, -0.01, c + (mid - 0.5) * 0.12);
    vec3 sea = mix(vec3(0.010, 0.060, 0.190), vec3(0.016, 0.105, 0.280), broad);
    sea = mix(sea, vec3(0.030, 0.330, 0.460), shelf * shelf * shelf);
    // Land: forest, savanna, desert and tundra, with hills lit from the upper left.
    float dry = smoothstep(0.24, 0.66, map.b + (broad - 0.5) * 0.30 + (mid - 0.5) * 0.35);
    vec3 forest = mix(vec3(0.040, 0.215, 0.075), vec3(0.130, 0.370, 0.115), mid);
    vec3 grass = mix(vec3(0.210, 0.410, 0.120), vec3(0.390, 0.490, 0.180), fine);
    vec3 desert = mix(vec3(0.560, 0.390, 0.200), vec3(0.820, 0.640, 0.390), mid);
    vec3 ground = mix(mix(forest, grass, smoothstep(0.44, 0.60, broad + (mid - 0.5) * 0.4)), desert, dry);
    ground = mix(ground, vec3(0.270, 0.300, 0.240), smoothstep(0.78, 0.92, lat));
    vec3 east = normalize(vec3(-n.z, 0.0, n.x) + 1e-5);
    vec3 north = cross(east, n);
    float h0 = heightAt(n);
    float h1 = heightAt(normalize(n + (north * 0.8 - east * 0.8) * 0.0042));
    float hill = clamp((h0 - h1) * 5.5, -1.0, 1.0);
    ground *= 1.0 + 0.55 * hill * (0.45 + 0.55 * smoothstep(0.35, 0.75, h0));
    ground = mix(ground, ground * vec3(0.80, 0.70, 0.62), smoothstep(0.62, 0.86, h0) * 0.5);
    // The coast map's ice is drawn as round patches: keep it to land (and the pole itself) so Greenland has a shore.
    float ice = smoothstep(0.34, 0.58, map.g + (mid - 0.5) * 0.30) * max(land, smoothstep(0.990, 0.996, lat));
    vec3 snow = vec3(0.80, 0.90, 0.98) * (1.0 + 0.22 * hill);
    vec3 col = mix(sea, ground, land);
    // Surf along the shore.
    float off = (c + 0.012) / 0.020;
    col += vec3(0.10, 0.20, 0.20) * exp(-off * off) * (1.0 - land) * 0.7;
    col = mix(col, snow, ice);
    outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

const MASK = `${HEAD}
  void main() {
    vec2 uv = here();
    vec3 n = dirAt(uv);
    vec3 map = textureLod(uMap, uv, 0.0).rgb;
    float c = coastAt(uv, n);
    float land = smoothstep(-0.015, 0.015, c);
    // Weather: bands along the latitudes, twisted by a second noise so they curl, broken up into puffs and threads.
    vec3 p = n * vec3(2.6, 5.2, 2.6);
    vec3 twist = vec3(tfbm3(p * 0.9 + 11.0), tfbm3(p * 0.9 + 23.0), tfbm3(p * 0.9 + 37.0)) - 0.5;
    float body = tfbm(p + twist * 3.1);
    float puffs = tfbm(n * 30.0 + twist * 7.0);
    float threads = tridge(n * 11.0 + twist * 6.0);
    float cover = smoothstep(0.535, 0.74, body + (puffs - 0.5) * 0.42 + (threads - 0.4) * 0.16);
    float clouds = cover * (0.62 + 0.75 * smoothstep(0.30, 0.70, puffs));
    // City lights: round dots in clusters, thicker along the coasts, none on ice or desert heart. No dot is
    // under two pixels of this map, or it would melt away.
    float metro = smoothstep(0.47, 0.72, tfbm(n * 6.5 + 3.7));
    float shore = 1.0 - smoothstep(0.0, 0.26, c);
    float dots = 0.0;
    for (int k = 0; k < 2; k++) {
      vec3 q = TROT * n * (k == 0 ? 58.0 : 92.0);
      vec3 id = floor(q);
      vec3 off = fract(q) - 0.5 - (vec3(th3(id), th3(id + 5.0), th3(id + 9.0)) - 0.5) * 0.7;
      dots += exp(-dot(off, off) * 26.0) * step(0.50, th3(id + 2.0)) * 2.1;
    }
    float ice = smoothstep(0.36, 0.62, map.g);
    float lights = land * (1.0 - ice) * (1.0 - 0.6 * map.b) * (dots * (metro * 1.2 + shore * 0.7) + metro * 0.10);
    outColor = vec4(clamp(clouds, 0.0, 1.0), clamp(lights / 1.6, 0.0, 1.0), land, 1.0);
  }
`;

const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage();
const source = `data:image/webp;base64,${readFileSync(join(root, 'src/assets/models/earth_map.webp')).toString('base64')}`;

/** Draws one map with 3 x 3 samples a texel, so shores and dots have smooth edges. */
async function bake(frag, width, height, quality) {
  return page.evaluate(
    async ({ frag, width, height, quality, source }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
      for (const need of ['EXT_color_buffer_float', 'EXT_float_blend']) if (!gl.getExtension(need)) throw new Error(`no ${need}`);
      const link = (text) => {
        const program = gl.createProgram();
        for (const [type, code] of [
          [gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }'],
          [gl.FRAGMENT_SHADER, text],
        ]) {
          const s = gl.createShader(type);
          gl.shaderSource(s, code);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
          gl.attachShader(program, s);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        return program;
      };
      const bitmap = await createImageBitmap(await (await fetch(source)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      const sum = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, sum);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0);
      const draw = link(frag);
      gl.useProgram(draw);
      gl.viewport(0, 0, width, height);
      gl.uniform2f(gl.getUniformLocation(draw, 'uSize'), width, height);
      gl.uniform1i(gl.getUniformLocation(draw, 'uMap'), 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let s = 0; s < 9; s++) {
        gl.uniform2f(gl.getUniformLocation(draw, 'uJit'), ((s % 3) + 0.5) / 3 - 0.5, (Math.floor(s / 3) + 0.5) / 3 - 0.5);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.finish();
      }
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const show = link('#version 300 es\nprecision highp float; uniform sampler2D uSum; out vec4 o; void main(){ o = vec4(texelFetch(uSum, ivec2(gl_FragCoord.xy), 0).rgb / 9.0, 1.0); }');
      gl.useProgram(show);
      gl.uniform1i(gl.getUniformLocation(show, 'uSum'), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas.toDataURL('image/webp', quality);
    },
    { frag, width, height, quality, source },
  );
}

for (const [name, frag, width, height, quality] of [
  ['vr_home_earth', SURFACE, 2048, 1024, 0.92],
  ['vr_home_earth_mask', MASK, 1024, 512, 0.9],
]) {
  const url = await bake(frag, width, height, quality);
  const bytes = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  writeFileSync(join(root, `src/quest/assets/vr/${name}.webp`), bytes);
  console.log(name, `${width}x${height}`, `${Math.round(bytes.length / 1024)} KB`);
}
await browser.close();
