/**
 * Writes the globe's map: `node scripts/web-models/buildEarthMap.mjs` (needs `cwebp`).
 *
 * Coastlines: Natural Earth 1:110m land (data/ne_110m_land.shp, public domain, naturalearthdata.com). Ice and dry land
 * are soft patches set by hand below. Out: src/assets/models/earth_map.webp and the same bytes for the Apple app.
 *
 * It is data, not colour. Longitude -180 to 180 runs left to right, latitude 90 to -90 top to bottom.
 *   red    how far inside the coast, in degrees: 0.5 on the coast, 1 is REACH inland, 0 is REACH out at sea
 *   green  ice
 *   blue   dry land
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

export const WIDTH = 1024;
export const HEIGHT = 512;
export const REACH = 6;
const RAD = Math.PI / 180;

/** [latitude, longitude, half height, half width in degrees, strength] */
const DRY = [
  [23, 8, 11, 26, 1], [24, 44, 11, 14, 1], [31, 61, 7, 11, 0.8], [27, 71, 5, 6, 0.6], [41, 62, 7, 14, 0.7], [41, 95, 8, 20, 0.95],
  [33, 88, 5, 13, 0.6], [-25, 133, 9, 17, 0.95], [-23, 19, 8, 7, 0.85], [34, -111, 8, 9, 0.8], [27, -104, 6, 5, 0.6], [-22, -69, 11, 3.5, 0.9],
  [-43, -69, 8, 4, 0.65], [8, 45, 7, 6, 0.7], [41, -102, 7, 6, 0.35], [39, -4, 4, 5, 0.3], [39, 34, 4, 8, 0.35],
];
const ICE = [[74, -41, 12, 22, 1.4], [79, -80, 7, 22, 0.8], [79, 20, 4, 12, 0.8], [80, 95, 3, 14, 0.6], [77, 60, 3, 8, 0.6], [65, -18, 1.5, 3, 0.4]];

/** Everything set by hand here. A test pins it with the picture's bytes, so a change without a new picture is caught. */
export const SETTINGS = JSON.stringify([WIDTH, HEIGHT, REACH, DRY, ICE]);

/** The land's rings, [longitude, latitude] each. Holes (the Caspian) are rings too: inside is an odd number of crossings. */
export function readLand(file) {
  const rings = [];
  for (let at = 100; at < file.length; ) {
    const next = at + 8 + file.readInt32BE(at + 4) * 2;
    if (file.readInt32LE(at + 8) === 5) {
      const parts = file.readInt32LE(at + 44);
      const points = file.readInt32LE(at + 48);
      const start = (i) => (i < parts ? file.readInt32LE(at + 52 + i * 4) : points);
      const xy = at + 52 + parts * 4;
      for (let i = 0; i < parts; i++) {
        const ring = [];
        for (let p = start(i); p < start(i + 1); p++) ring.push([file.readDoubleLE(xy + p * 16), file.readDoubleLE(xy + p * 16 + 8)]);
        rings.push(ring);
      }
    }
    at = next;
  }
  return rings;
}

const patch = (list, lat, lon) =>
  list.reduce((most, [la, lo, h, w, strength]) => {
    const dx = (((lon - lo + 540) % 360) - 180) / w;
    return Math.max(most, strength * Math.exp(-((((lat - la) / h) ** 2 + dx * dx) ** 1.5) * 0.7));
  }, 0);

/** The map as RGB bytes. */
export function earthMap(rings) {
  const inside = new Uint8Array(WIDTH * HEIGHT);
  const near = new Float32Array(WIDTH * HEIGHT).fill(REACH);
  const latOf = (y) => 90 - ((y + 0.5) / HEIGHT) * 180;
  const lonOf = (x) => ((x + 0.5) / WIDTH) * 360 - 180;
  for (let y = 0; y < HEIGHT; y++) {
    const lat = latOf(y);
    const cuts = [];
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
        if (ay > lat !== by > lat) cuts.push(ax + ((lat - ay) / (by - ay)) * (bx - ax));
      }
    }
    cuts.sort((a, b) => a - b);
    for (let x = 0; x < WIDTH; x++) {
      const lon = lonOf(x);
      let n = 0;
      while (n < cuts.length && cuts[n] < lon) n++;
      inside[y * WIDTH + x] = n % 2;
    }
  }
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
      // where the map itself is cut (the date line, the South Pole) is no coast
      if ((Math.abs(ax) > 179.99 && Math.abs(bx) > 179.99) || (ay < -89.9 && by < -89.9)) continue;
      const top = Math.max(0, Math.floor(((90 - Math.max(ay, by) - REACH) / 180) * HEIGHT));
      const end = Math.min(HEIGHT - 1, Math.ceil(((90 - Math.min(ay, by) + REACH) / 180) * HEIGHT));
      for (let y = top; y <= end; y++) {
        const lat = latOf(y);
        const narrow = Math.max(0.02, Math.cos(lat * RAD)); // a degree of longitude is this much of one at the equator
        const wide = Math.min(180, REACH / narrow);
        const from = Math.floor(((Math.min(ax, bx) - wide + 180) / 360) * WIDTH);
        const to = Math.min(from + WIDTH - 1, Math.ceil(((Math.max(ax, bx) + wide + 180) / 360) * WIDTH));
        const ex = (bx - ax) * narrow, ey = by - ay, long = ex * ex + ey * ey;
        for (let u = from; u <= to; u++) {
          const px = (lonOf(u) - ax) * narrow, py = lat - ay;
          const k = long ? Math.min(1, Math.max(0, (px * ex + py * ey) / long)) : 0;
          const at = y * WIDTH + (((u % WIDTH) + WIDTH) % WIDTH);
          near[at] = Math.min(near[at], Math.hypot(px - k * ex, py - k * ey));
        }
      }
    }
  }
  const out = Buffer.alloc(WIDTH * HEIGHT * 3);
  for (let y = 0; y < HEIGHT; y++) {
    const lat = latOf(y);
    const south = Math.min(1, Math.max(0, (-58 - lat) / 6));
    const north = Math.min(1, Math.max(0, (lat - 80) / 7)); // the frozen sea round the pole
    for (let x = 0; x < WIDTH; x++) {
      const i = y * WIDTH + x, lon = lonOf(x);
      const land = inside[i] ? 1 : 0;
      out[i * 3] = Math.round((0.5 + ((land ? 1 : -1) * near[i]) / (2 * REACH)) * 255);
      out[i * 3 + 1] = Math.round(255 * Math.min(1, Math.max(north, south, patch(ICE, lat, lon))));
      out[i * 3 + 2] = Math.round(255 * patch(DRY, lat, lon));
    }
  }
  return out;
}

/** What the globe's shader reads for a place, bilinear as the graphics chip does it: { land, ice, dry }, 0 to 1. */
export function readMap(map, lat, lon) {
  const u = ((lon + 180) / 360) * WIDTH - 0.5, v = ((90 - lat) / 180) * HEIGHT - 0.5;
  const x = Math.floor(u), y = Math.floor(v);
  const [land, ice, dry] = [0, 1, 2].map((c) => {
    let sum = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const at = Math.min(HEIGHT - 1, Math.max(0, y + dy)) * WIDTH + ((((x + dx) % WIDTH) + WIDTH) % WIDTH);
      sum += map[at * 3 + c] * (dx ? u - x : 1 - u + x) * (dy ? v - y : 1 - v + y);
    }
    return sum / 255;
  });
  return { land, ice, dry };
}

export const LAND_FILE = new URL('data/ne_110m_land.shp', import.meta.url);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const map = earthMap(readLand(readFileSync(LAND_FILE)));
  const rows = Buffer.concat(Array.from({ length: HEIGHT }, (_, y) => Buffer.concat([Buffer.from([0]), map.subarray(y * WIDTH * 3, (y + 1) * WIDTH * 3)])));
  const chunk = (tag, body) => {
    const b = Buffer.concat([Buffer.from(tag), body]);
    const size = Buffer.alloc(4), sum = Buffer.alloc(4);
    size.writeUInt32BE(body.length);
    sum.writeUInt32BE(crc32(b) >>> 0);
    return Buffer.concat([size, b, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(WIDTH, 0);
  head.writeUInt32BE(HEIGHT, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const png = join(tmpdir(), `earth-map-${process.pid}.png`);
  writeFileSync(png, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
  const out = fileURLToPath(new URL('../../src/assets/models/earth_map.webp', import.meta.url));
  execFileSync('cwebp', ['-quiet', '-lossless', '-exact', '-m', '6', png, '-o', out]);
  rmSync(png);
  copyFileSync(out, fileURLToPath(new URL('../../native-apple/MouthLifeApp/AppleModels/earth_map.webp', import.meta.url)));
  console.log(`${out}: ${readFileSync(out).length} bytes`);
}
