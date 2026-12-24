// Draws the Home globe's two maps from the coast map, so the headset samples them instead of running
// noise per pixel: the parts of the flat game's EARTH_FRAG that do not depend on light or time.
//
//   PLAYWRIGHT_DIR=... node scripts/quest/bakeHomeEarth.mjs
//
// vr_home_earth.webp (2048 x 1024): the surface colour. vr_home_earth_mask.webp (1024 x 512): red
// clouds, green city lights (stored at 1/1.6), blue land. Noise is taken on the sphere, so both wrap.

import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? root, '/'));
const { chromium } = require('playwright');

const NOISE = `
  float hash3(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }
  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i);
    float n100 = hash3(i + vec3(1, 0, 0));
    float n010 = hash3(i + vec3(0, 1, 0));
    float n110 = hash3(i + vec3(1, 1, 0));
    float n001 = hash3(i + vec3(0, 0, 1));
    float n101 = hash3(i + vec3(1, 0, 1));
    float n011 = hash3(i + vec3(0, 1, 1));
    float n111 = hash3(i + vec3(1, 1, 1));
    vec4 nx0 = mix(vec4(n000, n010, n001, n011), vec4(n100, n110, n101, n111), f.x);
    vec2 nxy = mix(nx0.xz, nx0.yw, f.y);
    return mix(nxy.x, nxy.y, f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }
`;

const HEAD = `#version 300 es
  precision highp float;
  uniform sampler2D uMap;
  uniform vec2 uSize;
  out vec4 outColor;
  ${NOISE}
  // The direction at this pixel, as THREE.SphereGeometry's uv and latLonToUnitVec3 place it (north on the top row).
  vec3 dirHere(out vec2 mapUv) {
    mapUv = vec2(gl_FragCoord.x / uSize.x, 1.0 - gl_FragCoord.y / uSize.y);
    float lon = mapUv.x * 6.2831853 - 3.1415927;
    float colat = mapUv.y * 3.1415927;
    return vec3(sin(colat) * cos(lon), cos(colat), -sin(colat) * sin(lon));
  }
`;

const SURFACE = `${HEAD}
  void main() {
    vec2 uv;
    vec3 n = dirHere(uv);
    float lat = abs(n.y);
    float detail = noise3(n * 8.5);
    float broken = noise3(n * 21.0);
    float fine = fbm(n * 62.0);
    vec3 deepOcean = vec3(0.022, 0.12, 0.30);
    vec3 shallowSea = vec3(0.05, 0.36, 0.55);
    vec3 map = textureLod(uMap, uv, 0.0).rgb;
    // The source map is half this size: a little fine noise breaks up its rounded shores.
    float coast = map.r - 0.5 + (fbm(n * 48.0) - 0.47) * 0.1;
    float soft = clamp(fwidth(coast), 0.008, 0.04);
    float land = smoothstep(-soft, soft, coast);
    float shelf = smoothstep(-0.42, 0.0, coast + (detail - 0.5) * 0.16);
    float dry = smoothstep(0.22, 0.72, map.b + (detail - 0.5) * 0.3 + (broken - 0.5) * 0.22 + (fine - 0.47) * 0.3);
    // The coast map's ice is drawn as round patches: keep it to land (and the pole itself) so Greenland has a shore.
    float ice = smoothstep(0.36, 0.62, map.g + (broken - 0.5) * 0.22) * max(land, smoothstep(0.992, 0.996, lat));
    vec3 lush = mix(vec3(0.08, 0.34, 0.15), vec3(0.28, 0.40, 0.28), smoothstep(0.55, 0.92, lat)) * (0.62 + 0.5 * broken + 0.4 * fine);
    vec3 arid = vec3(0.76, 0.60, 0.37) * (0.70 + 0.24 * broken + 0.38 * fine);
    vec3 albedo = mix(mix(deepOcean, shallowSea, shelf * shelf), mix(lush, arid, dry), land);
    albedo = mix(albedo, vec3(0.90, 0.96, 1.0), ice);
    outColor = vec4(albedo, 1.0);
  }
`;

const MASK = `${HEAD}
  void main() {
    vec2 uv;
    vec3 n = dirHere(uv);
    float detail = noise3(n * 8.5);
    vec3 map = textureLod(uMap, uv, 0.0).rgb;
    float coast = map.r - 0.5;
    float land = smoothstep(-0.03, 0.03, coast);
    // Cloud swirls: EARTH_FRAG's bands, twisted by a second noise so they curl, with wisps inside them.
    vec3 p = n * vec3(3.2, 5.6, 3.2);
    vec3 twist = vec3(fbm(p * 0.9 + 11.0), fbm(p * 0.9 + 23.0), fbm(p * 0.9 + 37.0)) - 0.47;
    float body = smoothstep(0.47, 0.73, fbm(p + twist * 2.6));
    float wisp = fbm(n * 17.0 + twist * 5.0);
    float clouds = clamp(body * (0.35 + 1.35 * wisp), 0.0, 1.0);
    // City lights: clusters of bright dots, thicker along the coasts, none on ice or desert heart.
    float metro = smoothstep(0.47, 0.74, fbm(n * 6.5 + 3.7));
    float shore = 1.0 - smoothstep(0.0, 0.28, coast);
    float dots = smoothstep(0.62, 0.9, noise3(n * 58.0));
    float towns = smoothstep(0.55, 0.85, noise3(n * 24.0));
    float ice = smoothstep(0.36, 0.62, map.g);
    float lights = land * (1.0 - ice) * (1.0 - 0.6 * map.b) * (metro * 0.16 + dots * (metro * 1.2 + shore * 0.5) + towns * dots * 0.6);
    outColor = vec4(clouds, clamp(lights / 1.6, 0.0, 1.0), land, 1.0);
  }
`;

const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
const source = `data:image/webp;base64,${readFileSync(join(root, 'src/assets/models/earth_map.webp')).toString('base64')}`;

async function bake(frag, width, height, quality) {
  return page.evaluate(
    async ({ frag, width, height, quality, source }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
      const program = gl.createProgram();
      for (const [type, text] of [
        [gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }'],
        [gl.FRAGMENT_SHADER, frag],
      ]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(program, s);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const bitmap = await createImageBitmap(await (await fetch(source)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.uniform2f(gl.getUniformLocation(program, 'uSize'), width, height);
      gl.viewport(0, 0, width, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas.toDataURL('image/webp', quality);
    },
    { frag, width, height, quality, source },
  );
}

for (const [name, frag, width, height, quality] of [
  ['vr_home_earth', SURFACE, 2048, 1024, 0.86],
  ['vr_home_earth_mask', MASK, 1024, 512, 0.9],
]) {
  const url = await bake(frag, width, height, quality);
  const bytes = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  writeFileSync(join(root, `src/quest/assets/vr/${name}.webp`), bytes);
  console.log(name, `${width}x${height}`, `${Math.round(bytes.length / 1024)} KB`);
}
await browser.close();
