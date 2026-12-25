// Bakes the VR edition's painted skies (src/quest/stage/paintedSky.ts):
//   PLAYWRIGHT_DIR=<folder with playwright> node scripts/quest/sky/bakeSky.mjs <look> [<look> ...] [--preview]
// The looks are the .glsl files here that define `vec3 sky(vec3 d)`: the light (linear) from direction d, y up,
// -z ahead (a city's north), x right. Each is drawn on the graphics card at twice its size, halved for smooth edges,
// and written as six cube faces to src/quest/assets/sky/<look>/. --preview writes only a 2:1 picture of it to the
// system's temporary folder. Needs ffmpeg and cwebp. One to two minutes a sky; run one at a time.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
const SIZE = 1024;
const preview = process.argv.includes('--preview');
const looks = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!looks.length) throw new Error('which sky? e.g. bakeSky.mjs tokyo');
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'package.json'))('playwright');
const read = (f) => readFileSync(join(here, f), 'utf8').replace(/^#include "(.+)"$/gm, (_m, g) => read(g));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('console', (m) => console.log(m.text()));

async function bake(look) {
  const own = read(`${look}.glsl`);
  // A look can read pictures: a line `//! map <uniform> <file>` for each.
  const maps = [...own.matchAll(/^\/\/! map (\w+) (\S+)/gm)].map(([, name, f]) => ({ name, url: `data:image/${f.split('.').pop()};base64,${readFileSync(join(here, f)).toString('base64')}` }));
  const frag = maps.map((m) => `uniform sampler2D ${m.name};\n`).join('') + read('common.glsl') + own;
  return page.evaluate(
    async ({ frag, size, names, preview, maps }) => {
      // Small pieces: the graphics card gives up on a piece that takes it too long.
      const TILE = 64;
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
      const mk = (t, s) => {
        const o = gl.createShader(t);
        gl.shaderSource(o, s);
        gl.compileShader(o);
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
        return o;
      };
      const p = gl.createProgram();
      gl.attachShader(
        p,
        mk(
          gl.VERTEX_SHADER,
          `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`,
        ),
      );
      gl.attachShader(
        p,
        mk(
          gl.FRAGMENT_SHADER,
          `#version 300 es
precision highp float; precision highp int;
uniform int uFace; uniform vec2 uSize; uniform int uSS; uniform vec2 uOrigin;
out vec4 outColor;
${frag}
vec3 dirOf(int f, vec2 st) { // st in -1..1, s right and t down on the face as WebGL stores it
  if (f == 0) return vec3(1., -st.y, -st.x);
  if (f == 1) return vec3(-1., -st.y, st.x);
  if (f == 2) return vec3(st.x, 1., st.y);
  if (f == 3) return vec3(st.x, -1., -st.y);
  if (f == 4) return vec3(st.x, -st.y, 1.);
  if (f == 5) return vec3(-st.x, -st.y, -1.);
  float az = st.x * 3.14159265, el = -st.y * 1.57079633;
  return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
}
vec3 enc(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, gl_FragCoord.y) + uOrigin;
  vec3 sum = vec3(0.);
  for (int j = 0; j < uSS; j++) for (int i = 0; i < uSS; i++) {
    vec2 q = (px - .5 + (vec2(float(i), float(j)) + .5) / float(uSS)) / uSize * 2. - 1.;
    sum += sky(normalize(dirOf(uFace, q)));
  }
  vec3 col = enc(sum / float(uSS * uSS));
  // half a level of noise: no steps in the dark parts once it is stored in 8 bits
  float n = fract(sin(dot(px + float(uFace) * 37., vec2(12.9898, 78.233))) * 43758.5453) - fract(sin(dot(px + float(uFace) * 11., vec2(39.3468, 11.135))) * 24634.6345);
  outColor = vec4(col + n * .5 / 255., 1.);
}`,
        ),
      );
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.bindAttribLocation(p, 0, 'a');
      const loc = gl.getAttribLocation(p, 'a');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const U = (n) => gl.getUniformLocation(p, n);
      for (const [k, m] of maps.entries()) {
        const img = new Image();
        img.src = m.url;
        await img.decode();
        gl.activeTexture(gl.TEXTURE0 + k);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(U(m.name), k);
      }
      c.width = c.height = TILE;
      const buf = new Uint8Array(TILE * TILE * 4);
      const render = async (face, w, h, s) => {
        const out = new OffscreenCanvas(w, h);
        const g = out.getContext('2d');
        const img = g.createImageData(w, h);
        gl.uniform1i(U('uFace'), face);
        gl.uniform2f(U('uSize'), w, h);
        gl.uniform1i(U('uSS'), s);
        for (let y = 0; y < h; y += TILE)
          for (let x = 0; x < w; x += TILE) {
            gl.viewport(0, 0, TILE, TILE);
            gl.uniform2f(U('uOrigin'), x, y);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.readPixels(0, 0, TILE, TILE, gl.RGBA, gl.UNSIGNED_BYTE, buf);
            if (gl.getError()) throw new Error(`the graphics card gave up at ${x}, ${y}`);
            for (let j = 0; j < TILE && y + j < h; j++) img.data.set(buf.subarray(j * TILE * 4, j * TILE * 4 + Math.min(TILE, w - x) * 4), ((y + j) * w + x) * 4);
          }
        g.putImageData(img, 0, 0);
        const b = await out.convertToBlob({ type: 'image/png' });
        const a = new Uint8Array(await b.arrayBuffer());
        let str = '';
        for (let i = 0; i < a.length; i += 32768) str += String.fromCharCode(...a.subarray(i, i + 32768));
        let sum = 0,
          white = 0,
          top = 0;
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
          sum += l;
          if (l >= 235) white++;
          if (l > top) top = l;
        }
        return { png: btoa(str), mean: +(sum / (d.length / 4)).toFixed(1), nearWhitePct: +((400 * white) / d.length).toFixed(3), top: Math.round(top) };
      };
      if (preview) return { preview: await render(9, 2048, 1024, 1) };
      const res = {};
      for (let f = 0; f < 6; f++) res[names[f]] = await render(f, size, size, 1);
      return res;
    },
    { frag, size: SIZE * 2, names: FACES, preview, maps },
  );
}

try {
  for (const look of looks) {
    const result = await bake(look);
    const work = mkdtempSync(join(tmpdir(), `sky-${look}-`));
    for (const [k, v] of Object.entries(result)) {
      writeFileSync(join(work, `${k}.png`), Buffer.from(v.png, 'base64'));
      console.log(look, k, 'mean', v.mean, 'near white', v.nearWhitePct, 'top', v.top);
    }
    if (preview) {
      console.log(join(work, 'preview.png'));
      continue;
    }
    const out = join(here, '../../../src/quest/assets/sky', look);
    mkdirSync(out, { recursive: true });
    for (const f of FACES) {
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(work, `${f}.png`), '-vf', `scale=${SIZE}:${SIZE}:flags=area`, join(work, `half-${f}.png`)]);
      execFileSync('cwebp', ['-quiet', '-q', '90', '-m', '6', '-sharp_yuv', '-af', join(work, `half-${f}.png`), '-o', join(out, `${f}.webp`)]);
    }
    rmSync(work, { recursive: true });
  }
} finally {
  await browser.close();
}
