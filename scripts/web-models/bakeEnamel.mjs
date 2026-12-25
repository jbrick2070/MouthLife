#!/usr/bin/env node
/**
 * Bakes the cleared enamel's polish: src/assets/models/stage/enamel_polish.webp and its twin in the Apple app, one
 * 512-pixel tile that repeats without a seam. Data, not colour: red and green are a very slight tilt (128 is flat) of
 * soft dents and long polish streaks, blue a slow tone from warm ivory (0) to cool pearl (255). Needs cwebp.
 *
 *   node scripts/web-models/bakeEnamel.mjs
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';

const SIZE = 512;
const OUT = 'src/assets/models/stage/enamel_polish.webp';
const APPLE = 'native-apple/MouthLifeApp/AppleModels/stage/enamel_polish.webp';

const hash = (x, y, seed) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const ease = (t) => t * t * (3 - 2 * t);
/** Value noise that repeats every `px` by `py` cells. */
const noise = (x, y, px, py, seed) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = ease(x - ix);
  const fy = ease(y - iy);
  const at = (i, j) => hash(((i % px) + px) % px, ((j % py) + py) % py, seed);
  const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
  const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
  return a + (b - a) * fy;
};

/** The surface's height at (u, v), both 0..1 across the tile. */
const height = (u, v) => {
  const bend = noise(u * 3, v * 3, 3, 3, 5) - 0.5;
  const dents = noise(u * 5, v * 5, 5, 5, 1) + 0.4 * noise(u * 11, v * 11, 11, 11, 2);
  // long streaks run corner to corner: stretched one way, and bent by slow noise so none is straight
  const along = (u + v) * 3 + bend * 2.4;
  const across = (u - v) * 22 + bend * 3;
  const streaks = noise(along, across, 3, 22, 3) + 0.5 * noise(along * 2, across * 2, 6, 44, 4);
  return dents * 0.66 + streaks * 0.07;
};

const rows = Buffer.alloc(SIZE * (SIZE * 3 + 1));
const step = 1 / SIZE;
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE;
    const v = y / SIZE;
    const du = (height(u + step, v) - height(u - step, v)) / (2 * step);
    const dv = (height(u, v + step) - height(u, v - step)) / (2 * step);
    const tone = noise(u * 4, v * 4, 4, 4, 7) * 0.7 + noise(u * 9, v * 9, 9, 9, 8) * 0.3;
    const at = y * (SIZE * 3 + 1) + 1 + x * 3;
    const byte = (value) => Math.max(0, Math.min(255, Math.round(value)));
    rows[at] = byte(128 - du * 9);
    rows[at + 1] = byte(128 - dv * 9);
    rows[at + 2] = byte((tone - 0.5) * 1.7 * 255 + 128);
  }
}

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const head = Buffer.alloc(13);
head.writeUInt32BE(SIZE, 0);
head.writeUInt32BE(SIZE, 4);
head.set([8, 2, 0, 0, 0], 8);
const png = join(tmpdir(), `enamel_polish_${process.pid}.png`);
writeFileSync(png, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
execFileSync('cwebp', ['-quiet', '-q', '90', '-sharp_yuv', png, '-o', OUT]);
rmSync(png);
copyFileSync(OUT, APPLE);
