/**
 * Paints the four crystal faces of the flights' mountain: node scripts/quest/paintCrystals.mjs
 *
 * In:  assets-src/vr/ride/crystal_faces.webp, a generated picture of four crystal faces side by side, tips up.
 * Out: src/quest/assets/ride/crystal_faces.webp, 512 x 512, one face per column.
 *
 * The file is stored FOOT FIRST: with flipY off, a picture's first row is at v 0, and the mountain's crystals have
 * v 0 at the foot, 0.8 at the shoulder and 1 at the tip. Opened in a viewer it therefore stands on its head.
 *
 * The generated picture gives the veins, the mist and the depth. This script gives what a small crystal far away
 * needs: a dark foot and a bright tip, veins wide enough to survive the reduction, and cut edges that catch the light
 * (left lit, right in shade, so two faces that meet always differ). Greys with a breath of blue only: each city's
 * tint makes the colour. Nothing is lighter than LIGHTEST, or the tips would burn out to white.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const FROM = join(root, 'assets-src/vr/ride/crystal_faces.webp');
const TO = process.env.CRYSTALS_OUT ?? join(root, 'src/quest/assets/ride/crystal_faces.webp');
const SIZE = 512;
const FACES = 4;
const WIDE = SIZE / FACES;
const SHOULDER = 0.8;
const LIGHTEST = 0.86;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** How light a face is on average, from the foot (v 0) to the tip (v 1). */
const LIGHT = [[0, 0.2], [0.2, 0.31], [0.45, 0.48], [0.8, 0.66], [1, 0.76]];
const lightAt = (v) => {
  const i = Math.max(1, LIGHT.findIndex(([at]) => at >= v));
  const [a, b] = [LIGHT[i - 1], LIGHT[i]];
  return a[1] + ((b[1] - a[1]) * (v - a[0])) / (b[0] - a[0]);
};

/** The picture as brightness 0..1. */
function readGrey(file, dir) {
  const ppm = join(dir, 'in.ppm');
  execFileSync('dwebp', ['-quiet', file, '-ppm', '-o', ppm]);
  const b = readFileSync(ppm);
  const [, w, h] = b.toString('latin1', 0, 20).match(/^P6\s(\d+)\s(\d+)\s255\s/).map(Number);
  const at = b.length - w * h * 3;
  const grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = (0.2126 * b[at + i * 3] + 0.7152 * b[at + i * 3 + 1] + 0.0722 * b[at + i * 3 + 2]) / 255;
  return { grey, w, h };
}

/** One face, reduced to its column. Fine light lines count double, or they would vanish in the reduction. */
function reduce({ grey, w, h }, face) {
  const rim = 5; // the generated faces' own borders
  const x0 = (face * w) / FACES + rim, wide = w / FACES - 2 * rim;
  const out = new Float32Array(WIDE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < WIDE; x++) {
    let sum = 0, n = 0, top = 0;
    for (let j = Math.floor((y * h) / SIZE); j < ((y + 1) * h) / SIZE; j++) for (let i = Math.floor(x0 + (x * wide) / WIDE); i < x0 + ((x + 1) * wide) / WIDE; i++) {
      const g = grey[Math.min(h - 1, j) * w + i];
      sum += g; n++; top = Math.max(top, g);
    }
    out[y * WIDE + x] = sum / n + 0.55 * (top - sum / n);
  }
  return out;
}

/** A soft copy, three box blurs of the given reach. */
function blur(src, reach) {
  let a = src;
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < WIDE; x++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += a[clamp(y + k * dy, 0, SIZE - 1) * WIDE + clamp(x + k * dx, 0, WIDE - 1)];
      b[y * WIDE + x] = sum / (2 * reach + 1);
    }
    a = b;
  }
  return a;
}

const dir = mkdtempSync(join(tmpdir(), 'crystals-'));
try {
  const source = readGrey(FROM, dir);
  const px = Buffer.alloc(SIZE * SIZE * 3);
  let light = 0, lightest = 0;
  for (let face = 0; face < FACES; face++) {
    const fine = reduce(source, face), soft = blur(fine, 9);
    for (let y = 0; y < SIZE; y++) {
      const v = 1 - (y + 0.5) / SIZE; // the source stands tip up
      let row = 0;
      for (let x = 0; x < WIDE; x++) row += soft[y * WIDE + x] / WIDE;
      for (let x = 0; x < WIDE; x++) {
        const u = (x + 0.5) / WIDE, i = y * WIDE + x;
        let g = lightAt(v) * (1 + 2.1 * (soft[i] - row)) + 2.3 * (fine[i] - soft[i]) * (0.55 + 0.6 * v);
        // The cut edges. Above the shoulder the face narrows to the tip, so its edges lean in with it.
        const lean = v > SHOULDER ? (0.5 * (v - SHOULDER)) / (1 - SHOULDER) : 0;
        const rough = 0.6 + 0.8 * fine[(y - (y % 3)) * WIDE + Math.floor(WIDE / 2)] / Math.max(0.05, row);
        const left = u - lean, right = 1 - lean - u, shoulder = Math.abs(v - SHOULDER) * 4;
        g += 0.2 * (0.5 + 0.5 * v) * Math.exp(-Math.pow(left / (0.028 * rough), 2));
        g -= 0.16 * Math.exp(-Math.pow(right / (0.05 * rough), 2));
        g += 0.13 * Math.exp(-Math.pow(shoulder / 0.03, 2));
        // Light from inside gathers under the shoulder.
        g += 0.07 * smooth(0.5, 0.78, v) * (1 - smooth(0.78, 0.86, v)) * (1 - Math.abs(2 * u - 1));
        g = clamp(g, 0.05, 2);
        if (g > 0.7) g = 0.7 + (LIGHTEST - 0.7) * (1 - Math.exp(-(g - 0.7) / (LIGHTEST - 0.7)));
        const o = ((SIZE - 1 - y) * SIZE + face * WIDE + x) * 3;
        const cold = 0.10 * (1 - g);
        [g * (1 - cold), g, Math.min(LIGHTEST, g * (1 + cold))].forEach((c, k) => { px[o + k] = Math.round(255 * c); });
        light += g / (SIZE * SIZE); lightest = Math.max(lightest, g);
      }
    }
  }
  const ppm = join(dir, 'out.ppm');
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${SIZE} ${SIZE}\n255\n`), px]));
  execFileSync('cwebp', ['-quiet', '-q', '82', '-m', '6', '-sharp_yuv', ppm, '-o', TO]);
  console.log(`crystal_faces.webp ${statSync(TO).size} B sha256 ${createHash('sha256').update(readFileSync(TO)).digest('hex')} mean ${light.toFixed(3)} lightest ${lightest.toFixed(3)}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
