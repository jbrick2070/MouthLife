#!/usr/bin/env node
// Paints the Earth below Station Aurora once, as the station sees it, so the flight need not work it out per pixel.
//
//   PLAYWRIGHT_DIR=<folder with playwright> node scripts/quest/paintEarthCap.mjs
//
// For trying things out: EARTH_OUT=<file>, EARTH_SIZE=768 and EARTH_PASSES=1 paint a quick copy somewhere else.
//
// It writes src/quest/assets/ride/earth_cap.webp (1536 x 1536). How the flight reads it: the middle of the picture is
// straight down, (0, -0.8211, -0.5707) from the eye; ahead (north) is the picture's top, right is east. A place e
// radians from the middle lies e / 0.86 of the half width out. The globe's own rim is at 0.784; past it the rim's blue
// goes on, so that no dark line shows where the flight cuts the globe out.
//
// In it: land colours from Home's globe (src/quest/assets/vr/vr_home_earth.webp and its mask, or the folder EARTH_FROM
// names), coasts from Natural Earth 1:110m (public domain, already here for the web globe's map), and by hand, from an
// atlas: islands, lakes, reefs, mountain chains and the big cities. Clouds, waves and small towns are noise.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LAND_FILE, readLand } from '../web-models/buildEarthMap.mjs';

const root = resolve(import.meta.dirname, '../..');
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR ?? root, '/'))('playwright');
const FROM = process.env.EARTH_FROM ?? join(root, 'src/quest/assets/vr');
const TO = process.env.EARTH_OUT ?? join(root, 'src/quest/assets/ride/earth_cap.webp');
const SIZE = Number(process.env.EARTH_SIZE ?? 1536);

/** The view, as the flight's sky shader has it (rideShaders.ts, SPACE): the eye seen from the globe's middle. */
const EYE = [0, 0.82, 0.57];
const RADIUS = Math.sqrt(EYE[1] ** 2 + EYE[2] ** 2 - 0.5);
const DOWN = [0, -0.8211, -0.5707];
const AHEAD = [0, 0.5707, -0.8211];
const SPAN = 0.86;
/** The place under the station. */
const UNDER = { lat: 9, lon: -82 };
const RAD = Math.PI / 180;

// ── By hand, from an atlas: [latitude, longitude, half height, half width] in degrees ──
const ISLANDS = [
  [18.34, -64.8, 0.1, 0.22], [17.3, -62.75, 0.1, 0.12], [17.1, -61.8, 0.13, 0.13], [16.2, -61.5, 0.2, 0.22], [15.42, -61.35, 0.22, 0.12],
  [14.65, -61.0, 0.2, 0.14], [13.9, -60.97, 0.17, 0.11], [13.25, -61.2, 0.14, 0.09], [12.1, -61.68, 0.14, 0.09], [13.17, -59.55, 0.15, 0.11],
  [12.2, -69.0, 0.13, 0.24], [12.5, -69.97, 0.09, 0.14], [11.0, -63.9, 0.13, 0.26], [21.65, -82.85, 0.24, 0.26], [20.45, -86.9, 0.2, 0.1],
  [19.32, -81.25, 0.07, 0.17], [21.8, -71.8, 0.1, 0.2], [22.4, -73.0, 0.12, 0.25], [24.05, -74.5, 0.16, 0.07], [23.5, -75.8, 0.22, 0.09],
  [24.7, -76.2, 0.4, 0.06], [16.3, -86.5, 0.06, 0.2], [-0.75, -91.1, 0.4, 0.22], [-0.65, -90.35, 0.16, 0.18], [-0.9, -89.5, 0.12, 0.2],
];
const LAKES = [
  [47.7, -87.6, 0.9, 3.2], [44.0, -87.0, 2.0, 0.75], [44.8, -82.4, 1.2, 1.1], [42.2, -81.2, 0.38, 1.9], [43.65, -77.9, 0.3, 1.45],
  [11.55, -85.4, 0.42, 0.42], [9.75, -71.5, 0.75, 0.42], [26.95, -80.85, 0.2, 0.2], [52.8, -98.0, 1.6, 0.6],
];
/** Reefs and banks where the sea turns turquoise, with how strongly. */
const BANKS = [
  [24.0, -77.8, 1.7, 1.0, 1], [22.8, -76.3, 0.8, 1.5, 0.75], [26.9, -78.4, 0.55, 1.2, 0.95], [23.6, -75.6, 0.9, 0.5, 0.7], [21.6, -71.9, 0.35, 0.55, 0.9],
  [22.2, -82.6, 0.45, 1.0, 1], [21.2, -79.4, 0.45, 1.1, 0.9], [23.0, -80.4, 0.3, 1.2, 0.55], [21.9, -89.8, 1.2, 2.3, 0.55], [24.9, -81.1, 0.4, 0.9, 0.85],
  [27.6, -83.6, 1.8, 0.9, 0.42], [15.0, -82.6, 1.3, 1.0, 0.6], [17.3, -87.9, 1.0, 0.35, 0.95], [17.0, -80.0, 0.5, 0.7, 0.45], [11.6, -71.0, 0.5, 0.7, 0.5],
  [29.0, -91.4, 0.55, 3.0, 0.36], [8.4, -79.3, 0.5, 0.6, 0.4], [10.4, -61.9, 0.5, 0.7, 0.45], [30.6, -113.9, 1.0, 0.7, 0.35], [6.4, -56.5, 0.7, 4.0, 0.32],
];
/** Mountain chains, [latitude, longitude] after the half width and height of each. */
const RANGES = [
  [1.5, 1, [10.8, -73.6], [7, -73], [4.5, -75.2], [1, -77.5], [-3, -79], [-8, -78], [-13, -73.5], [-18, -69], [-24, -67], [-33, -70]],
  [1.0, 0.7, [10.2, -67], [9, -70.5], [7, -72.6]], [0.8, 0.55, [10.9, -73.7], [10.6, -73.6]],
  [1.4, 0.85, [31, -109], [27, -107], [23, -104.6], [20, -103], [17.6, -99.5], [16.6, -96]], [1.1, 0.75, [26, -100.6], [23, -99.2], [19.5, -97.2], [17, -96.2]],
  [0.8, 0.75, [16.5, -93], [15.3, -91], [14, -88.4], [13, -86.2]], [0.5, 0.65, [11, -85], [9.6, -83.8], [8.7, -82], [8.4, -80.6]],
  [2.2, 0.95, [50, -115.5], [46, -112.5], [42, -109.5], [39, -106.3], [35.6, -105.8], [32.5, -105.5]], [1.3, 0.75, [49, -121.3], [44, -121.8], [39.5, -120.5], [36, -118.4], [33, -116.5]],
  [1.2, 0.42, [34.5, -84.3], [37, -81], [40, -78], [43, -74], [45, -70.5]], [0.45, 0.6, [19.1, -71.1], [18.4, -72.4]], [0.3, 0.4, [20, -76.8], [20, -75.8]], [1.6, 0.4, [5, -61.5], [4, -64.5]],
];
/** Cities, with their size from 1 to 10. */
const CITIES = [
  [43.7, -79.4, 9], [29.95, -90.1, 7], // the game's own two, lit again: Toronto and New Orleans
  [40.7, -74, 10], [42.35, -71.05, 6], [39.95, -75.15, 6], [38.95, -76.9, 7], [36.9, -76.2, 3], [35.8, -78.7, 4], [35.2, -80.8, 5], [33.75, -84.4, 7], [32.8, -80, 3],
  [30.3, -81.7, 4], [28.5, -81.4, 5], [27.95, -82.4, 5], [25.9, -80.2, 7], [41.85, -87.7, 9], [42.35, -83.1, 7], [41.5, -81.7, 5], [40.45, -80, 5], [39.1, -84.5, 5],
  [39.97, -83, 4], [39.8, -86.15, 4], [43.05, -87.95, 4], [44.95, -93.2, 5], [38.6, -90.2, 5], [35.15, -90, 4], [36.15, -86.8, 4], [33.5, -86.8, 4], [30.7, -88.1, 3],
  [30.45, -91.1, 3], [32.3, -90.2, 2], [39.1, -94.6, 4], [35.5, -97.5, 4], [32.8, -96.9, 7], [29.75, -95.4, 7], [29.45, -98.5, 5], [30.3, -97.7, 4], [27.8, -97.4, 2],
  [39.75, -105, 5], [33.45, -112, 6], [35.1, -106.6, 3], [31.8, -106.4, 4], [36.2, -115.1, 5], [34.05, -118.2, 9], [32.7, -117.1, 5], [37.6, -122.1, 7], [40.75, -111.9, 4],
  [45.5, -73.6, 6], [45.4, -75.7, 4], [46.8, -71.2, 3], [44.65, -63.6, 2], [49.9, -97.1, 3], [25.7, -100.3, 6], [19.4, -99.1, 10], [20.67, -103.35, 6], [21.1, -101.7, 4],
  [19.05, -98.2, 4], [22.2, -101, 2], [20.95, -89.6, 3], [21.15, -86.85, 3], [19.2, -96.1, 3], [17.95, -92.9, 2], [16.85, -99.9, 2], [28.65, -106.1, 2], [29.1, -110.95, 2],
  [23.1, -82.4, 5], [20, -75.8, 2], [21.4, -77.9, 2], [22.4, -79.95, 1], [18, -76.8, 3], [18.5, -72.3, 4], [18.5, -69.9, 5], [19.45, -70.7, 3], [18.4, -66.1, 5], [18, -66.6, 2],
  [25.05, -77.35, 2], [14.6, -90.5, 5], [13.7, -89.2, 4], [14.1, -87.2, 3], [15.5, -88, 3], [12.15, -86.3, 3], [9.95, -84.1, 4], [9, -79.5, 4], [4.65, -74.1, 7], [6.25, -75.55, 5],
  [3.45, -76.5, 4], [10.95, -74.8, 4], [10.4, -75.5, 3], [7.1, -73.1, 3], [10.65, -71.65, 4], [10.05, -69.3, 3], [10.2, -68, 4], [10.5, -66.9, 6], [8.3, -62.7, 3], [10.6, -61.4, 3],
  [13.1, -59.6, 2], [14.6, -61.05, 2], [16.25, -61.55, 2], [6.8, -58.15, 2], [5.85, -55.2, 2], [4.9, -52.3, 1], [-0.2, -78.5, 4], [-2.2, -79.9, 5], [-5.2, -80.6, 2], [-8.1, -79, 2],
  [-12.05, -77.05, 7], [-16.4, -71.5, 2], [-16.5, -68.1, 3], [-17.8, -63.2, 3], [-3.1, -60, 4], [-1.45, -48.5, 4], [-3.75, -38.5, 5], [-8.05, -34.9, 5], [-12.95, -38.5, 5],
  [-15.8, -47.9, 5], [-19.9, -43.95, 6], [-22.9, -43.2, 8], [-23.55, -46.65, 9], [-25.4, -49.3, 4], [-30.05, -51.2, 5], [-34.6, -58.4, 8], [-31.4, -64.2, 4], [-33.45, -70.65, 6], [-25.3, -57.6, 3],
];
const OWN = 2; // the first two

/** The coasts, as degrees inside the land, in a window of latitude and longitude. */
const WINDOW = { south: -40, north: 57, west: -131, east: -33, step: 0.06 };
function coastMap() {
  const { south, north, west, east, step } = WINDOW;
  const w = Math.round((east - west) / step), h = Math.round((north - south) / step), reach = 4;
  const near = new Float32Array(w * h).fill(reach), inside = new Uint8Array(w * h);
  const latOf = (y) => north - (y + 0.5) * step, lonOf = (x) => west + (x + 0.5) * step;
  const rings = readLand(readFileSync(LAND_FILE));
  for (let y = 0; y < h; y++) {
    const lat = latOf(y), cuts = [];
    for (const ring of rings) for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
      if (ay > lat !== by > lat) cuts.push(ax + ((lat - ay) / (by - ay)) * (bx - ax));
    }
    cuts.sort((a, b) => a - b);
    for (let x = 0, n = 0; x < w; x++) { while (n < cuts.length && cuts[n] < lonOf(x)) n++; inside[y * w + x] = n % 2; }
  }
  for (const ring of rings) for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i], wide = reach / Math.cos(57 * RAD);
    if (Math.max(ax, bx) < west - wide || Math.min(ax, bx) > east + wide || Math.max(ay, by) < south - reach || Math.min(ay, by) > north + reach) continue;
    const y0 = Math.max(0, Math.floor((north - Math.max(ay, by) - reach) / step)), y1 = Math.min(h - 1, Math.ceil((north - Math.min(ay, by) + reach) / step));
    for (let y = y0; y <= y1; y++) {
      const lat = latOf(y), narrow = Math.cos(lat * RAD), ex = (bx - ax) * narrow, ey = by - ay, long = ex * ex + ey * ey;
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach / narrow - west) / step)), x1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx) + reach / narrow - west) / step));
      for (let x = x0; x <= x1; x++) {
        const px = (lonOf(x) - ax) * narrow, py = lat - ay, k = long ? Math.min(1, Math.max(0, (px * ex + py * ey) / long)) : 0;
        near[y * w + x] = Math.min(near[y * w + x], Math.hypot(px - k * ex, py - k * ey));
      }
    }
  }
  const inIt = ([la, lo, hh, hw], lat, lon) => (1 - Math.hypot((lat - la) / hh, (lon - lo) / hw)) * Math.min(hh, hw * Math.cos(la * RAD));
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let d = inside[y * w + x] ? near[y * w + x] : -near[y * w + x];
    const lat = latOf(y), lon = lonOf(x);
    for (const i of ISLANDS) d = Math.max(d, inIt(i, lat, lon));
    for (const l of LAKES) d = Math.min(d, -inIt(l, lat, lon));
    out[y * w + x] = d;
  }
  const at = (lat, lon) => out[Math.min(h - 1, Math.max(0, Math.floor((north - lat) / step))) * w + Math.min(w - 1, Math.max(0, Math.floor((lon - west) / step)))];
  return { w, h, data: out, at };
}

/** Where a place stands in the picture, in pixels, and how far it is turned away (0 at the rim, 1 facing the eye). */
function place(lat, lon) {
  const la = UNDER.lat * RAD, lo = UNDER.lon * RAD, a = lat * RAD, b = lon * RAD;
  const g = [Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)];
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const up = dot(g, [Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)]);
  const north = dot(g, [-Math.sin(la) * Math.cos(lo), Math.cos(la), -Math.sin(la) * Math.sin(lo)]);
  const east = dot(g, [-Math.sin(lo), 0, Math.cos(lo)]);
  const n = [0, 1, 2].map((i) => -DOWN[i] * up + AHEAD[i] * north + (i === 0 ? east : 0));
  const ray = n.map((v, i) => v * RADIUS - EYE[i]), long = Math.hypot(...ray);
  const facing = -dot(ray, n) / long, d = ray.map((v) => v / long);
  const e = Math.acos(Math.min(1, dot(d, DOWN))), x = d[0], y = dot(d, AHEAD), out = Math.hypot(x, y) || 1;
  return { x: (0.5 + (0.5 * (x / out) * e) / SPAN) * SIZE, y: (0.5 - (0.5 * (y / out) * e) / SPAN) * SIZE, facing };
}

/** The lights of towns, cities and the roads between them, as the picture sees them. */
function lightMap(coast) {
  let seed = 20261225;
  const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bell = () => (roll() + roll() + roll() + roll() - 2) * 1.0;
  const out = new Float32Array(SIZE * SIZE), k = SIZE / 1536;
  const dab = (lat, lon, bright, size) => {
    if (coast.at(lat, lon) < 0.02) return;
    const { x, y, facing } = place(lat, lon);
    if (facing < 0.03) return;
    const s = size * k, r = Math.ceil(s * 3);
    for (let j = Math.floor(y) - r; j <= y + r; j++) for (let i = Math.floor(x) - r; i <= x + r; i++) {
      if (i < 0 || j < 0 || i >= SIZE || j >= SIZE) continue;
      out[j * SIZE + i] += bright * Math.exp(-((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (2 * s * s));
    }
  };
  CITIES.forEach(([lat, lon, size], c) => {
    const own = c < OWN ? 2.8 : 1.2, wide = 0.055 * size ** 0.95, n = Math.round(9 * size ** 1.45 * (c < OWN ? 1.4 : 1));
    for (let i = 0; i < n; i++) {
      const a = roll() * 2 * Math.PI, r = Math.abs(bell()) * wide * 1.5;
      dab(lat + r * Math.sin(a), lon + (r * Math.cos(a)) / Math.cos(lat * RAD), (0.1 + 0.3 * roll()) * own, 0.62 + 0.3 * roll());
    }
    dab(lat, lon, 0.16 * own * (size / 6), 1.4 + 0.42 * size); // the glow over the middle
  });
  // Roads to the nearest neighbours, with villages along them.
  for (const [i, a] of CITIES.entries()) {
    const near = CITIES.map((b, j) => [Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(a[0] * RAD)), j]).filter(([d, j]) => j !== i && d < 9).sort((p, q) => p[0] - q[0]).slice(0, 4);
    for (const [d, j] of near) {
      const b = CITIES[j], bend = bell() * 0.35, n = Math.round(d * 4.2);
      for (let s = 1; s < n; s++) {
        if (roll() < 0.35) continue; // a road is villages and gaps, not a string of beads
        const t = (s + roll() - 0.5) / n, sag = Math.sin(t * Math.PI) * bend;
        dab(a[0] + (b[0] - a[0]) * t + sag + bell() * 0.07, a[1] + (b[1] - a[1]) * t + sag + bell() * 0.07, (0.05 + 0.26 * roll() ** 2) * Math.min(1, 4 / d), 0.55 + 0.2 * roll());
      }
    }
  }
  // Small towns: many in the east of North America, on the islands and in the highlands, few in deserts and jungle.
  const crowd = (lat, lon) => {
    const spot = (la, lo, h, w) => Math.exp(-(((lat - la) / h) ** 2 + ((lon - lo) / w) ** 2));
    return spot(38, -83, 7, 11) + 0.55 * spot(20, -100, 4, 6) + 0.6 * spot(18.5, -70, 2, 9) + 0.5 * spot(14, -89, 2.5, 4) + 0.55 * spot(8, -73, 4.5, 5) + 0.4 * spot(-2, -79, 5, 2) + 0.7 * spot(-21, -46, 7, 6) + 0.35 * spot(-34, -62, 4, 6) + 0.05;
  };
  for (let i = 0; i < 26000; i++) {
    const lat = -38 + roll() * 93, lon = -128 + roll() * 92, shore = Math.exp(-Math.max(0, coast.at(lat, lon)) / 0.5);
    if (roll() < (crowd(lat, lon) * (0.6 + 0.6 * shore)) * Math.cos(lat * RAD)) dab(lat, lon, 0.04 + 0.22 * roll() ** 3, 0.5 + 0.2 * roll());
  }
  for (let i = 0; i < out.length; i++) out[i] = 1 - Math.exp(-out[i]);
  return out;
}

const glsl = (v) => v.map((x) => x.toFixed(4)).join(', ');
const patches = (name, list) => `float ${name}(vec2 p) { float v = 0.0; vec2 q;\n${list.map(([la, lo, h, w, k]) => `q = (p - vec2(${glsl([lo, la])})) / vec2(${glsl([w, h])}); v = max(v, ${k.toFixed(3)} * exp(-pow(dot(q, q), 1.5)));`).join('\n')}\nreturn v; }`;
const ranges = `float ranges(vec2 p) { float v = 0.0;\n${RANGES.map(([wide, high, ...at]) => at.slice(1).map((b, i) => `v = max(v, ${high.toFixed(2)} * exp(-pow(toLine(p, vec2(${glsl([at[i][1], at[i][0]])}), vec2(${glsl([b[1], b[0]])})) / ${wide.toFixed(2)}, 2.0)));`).join(' ')).join('\n')}\nreturn v; }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uMap, uMask, uCoast, uLights; uniform float uSize; uniform vec2 uJit; out vec4 outColor;
const vec3 EYE = vec3(${glsl(EYE)}), DOWN = vec3(${glsl(DOWN)}), AHEAD = vec3(${glsl(AHEAD)});
// The sun of the station's models, a little lower, so the night lies over the north-east.
const vec3 SUN = normalize(vec3(-0.72, 0.30, 0.62));
float h3(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
const mat3 TURN = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p, int k) { float v = 0.0, a = 0.5, s = 0.0; for (int i = 0; i < k; i++) { v += a * n3(p); s += a; p = TURN * p * 2.03 + 3.1; a *= 0.5; } return v / s; }
float ridge(vec3 p, int k) { float v = 0.0, a = 0.5, w = 1.0; for (int i = 0; i < k; i++) { float n = 1.0 - abs(n3(p) * 2.0 - 1.0); n *= n; v += a * n * w; w = clamp(n * 1.6, 0.0, 1.0); p = TURN * p * 2.07 + 1.7; a *= 0.5; } return v; }
vec3 three(vec3 p) { return vec3(n3(p), n3(p + 17.3), n3(p + 41.9)) - 0.5; }
float toLine(vec2 p, vec2 a, vec2 b) { vec2 narrow = vec2(cos(radians(p.y)), 1.0); vec2 q = (p - a) * narrow, l = (b - a) * narrow; return length(q - l * clamp(dot(q, l) / dot(l, l), 0.0, 1.0)); }
${patches('banks', BANKS)}
${ranges}
const float LA = ${(UNDER.lat * RAD).toFixed(6)}, LO = ${(UNDER.lon * RAD).toFixed(6)};
vec3 toGlobe(vec3 n) {
  vec3 U = vec3(cos(LA) * cos(LO), sin(LA), cos(LA) * sin(LO)), N = vec3(-sin(LA) * cos(LO), cos(LA), -sin(LA) * sin(LO)), E = vec3(-sin(LO), 0.0, cos(LO));
  return U * dot(n, -DOWN) + N * dot(n, AHEAD) + E * n.x;
}
vec2 lonLat(vec3 g) { return degrees(vec2(atan(g.z, g.x), asin(clamp(g.y, -1.0, 1.0)))); }
vec2 onMap(vec2 p) { return vec2(p.x / 360.0 + 0.5, 0.5 - p.y / 180.0); }
float inland(vec2 p) { return texture(uCoast, vec2((p.x - (${WINDOW.west.toFixed(1)})) / ${(WINDOW.east - WINDOW.west).toFixed(1)}, (${WINDOW.north.toFixed(1)} - p.y) / ${(WINDOW.north - WINDOW.south).toFixed(1)})).r; }
// The coast data is a polygon with a corner every degree or so: noise at four sizes gives it bays and capes.
float coastAt(vec3 g) { return inland(lonLat(normalize(g + three(g * 42.0) * 0.0105 + three(g * 105.0) * 0.0058 + three(g * 250.0) * 0.0028 + three(g * 590.0) * 0.0013))); }
float height(vec3 g, vec2 p) { float m = ranges(p); return m * (0.35 + 0.9 * ridge(g * 52.0, 6)) + 0.16 * fbm(g * 95.0, 4); }
// Clouds: a rain belt near the equator, a long front over the Atlantic, fair-weather puffs elsewhere, the Gulf mostly clear.
float cover(vec3 g, vec2 p) {
  vec3 q = g * vec3(1.0, 1.9, 1.0);
  vec3 w = vec3(fbm(q * 4.1 + 11.0, 4), fbm(q * 4.1 + 23.0, 4), fbm(q * 4.1 + 37.0, 4)) - 0.5;
  vec2 s = p + w.xy * 9.0;
  float belt = exp(-pow((s.y - 5.5 - 2.0 * sin(p.x * 0.13)) / 2.7, 2.0));
  float front = exp(-pow(min(toLine(s, vec2(-47.0, 49.0), vec2(-60.0, 38.0)), toLine(s, vec2(-60.0, 38.0), vec2(-71.0, 28.0))) / 2.6, 2.0));
  float north = exp(-pow(toLine(s, vec2(-122.0, 47.0), vec2(-96.0, 41.0)) / 3.4, 2.0)), deck = exp(-pow((s.y + 15.0) / 9.0, 2.0)) * smoothstep(-74.0, -84.0, s.x);
  float clear = exp(-pow(length((p - vec2(-90.5, 25.0)) / vec2(8.0, 5.0)), 3.0)) + 0.75 * exp(-pow(length((p - vec2(-79.0, 22.0)) / vec2(7.5, 3.2)), 3.0)) + 0.6 * exp(-pow(length((p - vec2(-79.5, 43.0)) / vec2(6.0, 3.0)), 3.0));
  float body = fbm(q * 5.2 + w * 3.0, 6), puffs = fbm(g * 62.0 + w * 9.0, 5), threads = ridge(q * 9.0 + w * 7.0, 5);
  float v = body + 0.17 * belt + 0.26 * front + 0.15 * north + 0.14 * deck - 0.11 * clear + (puffs - 0.5) * 0.52 + (threads - 0.42) * 0.17;
  return smoothstep(0.53, 0.77, v);
}
void main() {
  vec2 q = (gl_FragCoord.xy + uJit) / uSize * 2.0 - 1.0;
  float rim = asin(sqrt(dot(EYE, EYE) - 0.5) / length(EYE)), e = min(length(q) * ${SPAN}, rim - 0.0010), ph = atan(q.y, q.x);
  vec3 d = DOWN * cos(e) + (vec3(1, 0, 0) * cos(ph) + AHEAD * sin(ph)) * sin(e);
  float b = dot(d, EYE), disc = max(0.0, b * b - 0.5);
  vec3 n = normalize(d * (-b - sqrt(disc)) + EYE), g = normalize(toGlobe(n)), sun = toGlobe(SUN);
  vec2 p = lonLat(g);
  float up = dot(n, SUN), day = smoothstep(0.28, 0.66, up), low = exp(-pow((up - 0.42) / 0.12, 2.0));
  vec3 toSun = normalize(sun - g * dot(g, sun));
  // Sea: deep blue, lighter over the shelves, turquoise on the banks.
  float c = coastAt(g), deepNoise = fbm(g * 38.0, 5);
  float shelf = 1.0 - smoothstep(0.0, 0.75, -c + (deepNoise - 0.5) * 0.9);
  float shallow = clamp(0.42 * shelf + banks(p + three(g * 60.0).xy * 1.5) * (0.55 + 0.9 * fbm(g * 85.0, 5)), 0.0, 1.0);
  vec3 sea = mix(vec3(0.004, 0.042, 0.165), vec3(0.008, 0.078, 0.240), fbm(g * vec3(9.0, 17.0, 9.0) + three(g * 5.0) * 2.0, 5));
  sea = mix(sea, vec3(0.012, 0.150, 0.270), smoothstep(0.08, 0.42, shallow)); sea = mix(sea, vec3(0.045, 0.330, 0.390), smoothstep(0.40, 0.78, shallow)); sea = mix(sea, vec3(0.180, 0.520, 0.500), smoothstep(0.78, 1.0, shallow) * 0.8);
  sea += vec3(0.10, 0.20, 0.19) * exp(-pow(c / 0.05, 2.0)) * 0.45;
  // Land: the globe's own colours, gathered from land only, so that the finer coast here keeps no blue border.
  vec3 sum = vec3(0.020, 0.075, 0.022) * 0.05; float many = 0.05;
  for (int i = 0; i < 20; i++) { float a = float(i) * 2.39996, r = 1.5 * sqrt((float(i) + 0.5) / 20.0); vec2 at = onMap(p + r * vec2(cos(a), sin(a))); float k = textureLod(uMask, at, 0.0).b; k = k * k * exp(-r * r * 0.6); sum += pow(textureLod(uMap, at, 0.0).rgb, vec3(2.2)) * k; many += k; }
  vec3 land = sum / many;
  float patchy = fbm(g * 33.0, 6), fine = fbm(g * 150.0, 5), m = ranges(p + three(g * 30.0).xy * 1.2);
  land = mix(land, land * vec3(1.75, 1.35, 1.15) + vec3(0.012, 0.010, 0.002), smoothstep(0.42, 0.68, patchy)); land *= 0.62 + 0.76 * fine;
  land = mix(land, vec3(0.150, 0.125, 0.070) * (0.5 + fine), smoothstep(0.30, 0.95, m) * 0.62);
  float hill = clamp((height(g, p) - height(normalize(g + toSun * 0.0034), lonLat(normalize(g + toSun * 0.0034)))) * 3.4, -0.85, 1.1);
  land *= 1.0 + 0.85 * hill;
  float dry = smoothstep(0.02, 0.10, c); vec3 col = mix(sea, mix(vec3(0.26, 0.25, 0.15), land, 0.45 + 0.55 * dry), smoothstep(-0.012, 0.012, c));
  // Clouds with a lit side and a shadow on the ground.
  float cl = cover(g, p); vec3 gs = normalize(g + toSun * 0.0085); float toward = cover(gs, lonLat(gs));
  col *= 1.0 - 0.55 * toward * (1.0 - cl);
  vec3 white = vec3(0.78, 0.83, 0.90) * (0.50 + 0.62 * clamp(0.5 + (cl - toward) * 1.5, 0.0, 1.0)) * (0.70 + 0.52 * fbm(g * 120.0, 4));
  vec3 lit = mix(col, white, cl * 0.93);
  vec3 r = reflect(d, n); float glint = pow(max(0.0, dot(r, SUN)), 70.0) * (1.0 - smoothstep(-0.012, 0.012, c)) * (1.0 - cl);
  vec3 sunlight = mix(vec3(1.0, 0.98, 0.95), vec3(1.36, 0.82, 0.60), low * 0.85);
  vec3 o = lit * sunlight * day + vec3(0.55, 0.62, 0.66) * glint * 0.34 * (0.4 + fbm(g * vec3(130.0, 260.0, 130.0), 4)) * day;
  // Night: moonlight just enough to tell sea from land, and the towns.
  o += (lit * vec3(0.030, 0.045, 0.085) + vec3(0.0010, 0.0022, 0.0060)) * (1.0 - day);
  float town = texture(uLights, vec2(gl_FragCoord.x + uJit.x, uSize - gl_FragCoord.y - uJit.y) / uSize).r;
  o += mix(vec3(1.0, 0.56, 0.20), vec3(1.0, 0.74, 0.42), town) * town * 0.95 * (1.0 - smoothstep(0.40, 0.72, up)) * (1.0 - 0.88 * cl);
  // Air: blue toward the rim, and the bright line that meets the flight's own glow outside the globe.
  float brink = 1.0 - abs(dot(n, d)), air = 0.05 + 0.95 * day;
  o = mix(o, vec3(0.085, 0.27, 0.60) * air, max(0.97 * pow(brink, 2.9), smoothstep(rim - 0.006, rim, length(q) * ${SPAN})));
  o += vec3(0.19, 0.50, 0.80) * exp(-disc * 46.0) * (0.55 + 0.35 * day);
  // Bright, but never burnt out: nothing comes near white.
  float bright = dot(o, vec3(0.2126, 0.7152, 0.0722));
  if (bright > 0.50) o *= (0.50 + 0.28 * (1.0 - exp(-(bright - 0.50) / 0.28))) / bright;
  outColor = vec4(min(o, vec3(1.0)), 1.0);
}`;

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas><script type="module">
const FRAG = ${JSON.stringify(FRAG)};
window.paint = async ({ N, cw, ch, passes }) => {
  const c = document.getElementById('c'); c.width = c.height = N;
  const gl = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false }); if (!gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('EXT_float_blend')) throw new Error('no float pictures here');
  const make = (fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){ vec2 a = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(a * 2.0 - 1.0, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); return p; };
  const p = make(FRAG); gl.useProgram(p); let unit = 0;
  const bind = (name, put, wrap) => { gl.activeTexture(gl.TEXTURE0 + unit); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); put(); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.uniform1i(gl.getUniformLocation(p, name), unit++); };
  for (const [name, url] of [['uMap', '/globe'], ['uMask', '/mask']]) { const pic = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); bind(name, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pic), gl.REPEAT); }
  for (const [name, url, w, h] of [['uCoast', '/coast', cw, ch], ['uLights', '/lights', N, N]]) { const data = new Float32Array(await (await fetch(url)).arrayBuffer()); bind(name, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, data), gl.CLAMP_TO_EDGE); }
  gl.activeTexture(gl.TEXTURE0 + unit); const sum = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, sum); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, N, N); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0);
  gl.viewport(0, 0, N, N); gl.uniform1f(gl.getUniformLocation(p, 'uSize'), N); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST);
  // In tiles, one at a time: a single long draw would stall every other window on this computer.
  const T = 256; for (let s = 0; s < passes * passes; s++) { gl.uniform2f(gl.getUniformLocation(p, 'uJit'), ((s % passes) + 0.5) / passes - 0.5, (Math.floor(s / passes) + 0.5) / passes - 0.5); for (let y = 0; y < N; y += T) { for (let x = 0; x < N; x += T) { gl.scissor(x, y, T, T); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.finish(); } }
  gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const out = make('#version 300 es\\nprecision highp float; uniform sampler2D uA; uniform float uN; out vec4 o; void main(){ o = vec4(pow(texelFetch(uA, ivec2(gl_FragCoord.xy), 0).rgb / uN, vec3(0.4545)), 1.0); }'); gl.useProgram(out); gl.uniform1i(gl.getUniformLocation(out, 'uA'), unit); gl.uniform1f(gl.getUniformLocation(out, 'uN'), passes * passes); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const px = new Uint8Array(N * N * 4); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px); if (gl.getError()) throw new Error('webgl error');
  let text = ''; for (let i = 0; i < px.length; i += 32766) text += String.fromCharCode(...px.subarray(i, i + 32766)); return btoa(text);
};
window.ready = true;
</script>`;

const coast = coastMap();
const lights = lightMap(coast);
const server = createServer((req, res) => {
  const [type, body] =
    { '/': ['text/html', PAGE], '/globe': ['image/webp', () => readFileSync(join(FROM, 'vr_home_earth.webp'))], '/mask': ['image/webp', () => readFileSync(join(FROM, 'vr_home_earth_mask.webp'))],
      '/coast': ['application/octet-stream', () => Buffer.from(coast.data.buffer)], '/lights': ['application/octet-stream', () => Buffer.from(lights.buffer)] }[req.url] ?? [];
  if (!type) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': type }).end(typeof body === 'function' ? body() : body);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const work = mkdtempSync(join(tmpdir(), 'earthcap-'));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
  const up = Buffer.from(await page.evaluate((job) => window.paint(job), { N: SIZE, cw: coast.w, ch: coast.h, passes: Number(process.env.EARTH_PASSES ?? 4) }), 'base64');
  // The page counts rows from the bottom; a picture starts at the top.
  const px = Buffer.alloc(SIZE * SIZE * 3);
  let white = 0, mean = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const from = ((SIZE - 1 - y) * SIZE + x) * 4, to = (y * SIZE + x) * 3;
    up.copy(px, to, from, from + 3);
    const luma = 0.2126 * px[to] + 0.7152 * px[to + 1] + 0.0722 * px[to + 2];
    mean += luma / (SIZE * SIZE);
    if (luma >= 235) white++;
  }
  const ppm = join(work, 'cap.ppm');
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${SIZE} ${SIZE}\n255\n`), px]));
  execFileSync('cwebp', ['-quiet', '-q', '86', '-m', '6', '-sharp_yuv', '-metadata', 'none', ppm, '-o', TO]);
  const bytes = readFileSync(TO);
  console.log(`earth_cap.webp ${bytes.length} B sha256 ${createHash('sha256').update(bytes).digest('hex')} mean ${mean.toFixed(1)} near-white ${((100 * white) / (SIZE * SIZE)).toFixed(3)}%`);
} finally {
  await browser.close();
  server.close();
  rmSync(work, { recursive: true, force: true });
}
