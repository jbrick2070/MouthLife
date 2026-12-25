#!/usr/bin/env node
// Paints the picture each VR ending flight arrives at: the next city, lit up across the water.
//
//   PLAYWRIGHT_DIR=<folder with playwright> node scripts/quest/paintArrivals.mjs [<city> ...]
//
// It writes src/quest/assets/ride/arrival_<city>.webp (2048 x 768, a clear sky). Everything in them comes from the
// flights' own kits (src/quest/assets/ride/<city>.mlk and .webp), set up like a postcard: the city's sign in the middle
// third, lower houses toward both ends, further rows behind in the haze. The bottom edge is the waterline: the flight
// shows the picture on a far wall and mirrors it in the sea. No text and no other picture goes in.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openKit, readMesh } from './rideFar.mjs';

const root = resolve(import.meta.dirname, '../..');
const rideDir = join(root, 'src/quest/assets/ride');
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR ?? root, '/'))('playwright');

/** The picture's size, and the metres it shows from side to side (its height is 118/330 of that). */
const SIZE = [2048, 768];
const SHAPE = 118 / 330;

/** A steady spread for repeated things: the same every time. */
const spread = (n) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * A street of houses from side to side. `tall(x)` is the height the city has there (0 to 1), `keep` lists the stretches
 * where nothing may stand higher than so many metres, so that a landmark behind stays in view.
 */
function street({ z, half, seed, kinds, tall = () => 1, keep = [], gap = 1.5 }) {
  const out = [];
  let n = seed;
  let last = '';
  for (let x = -half; x < half; ) {
    let kind = kinds[Math.floor(spread(++n) * kinds.length)];
    if (kind.model === last) kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length];
    last = kind.model;
    const size = kind.size * (0.82 + 0.4 * spread(n + 400)) * tall(x);
    const wide = size * kind.wide;
    const high = size * (kind.high ?? 1);
    const at = x + wide / 2;
    const low = keep.filter(([from, to]) => at + wide / 2 > from && at - wide / 2 < to).reduce((h, k) => Math.min(h, k[2]), Infinity);
    if (high <= low && at + wide / 2 <= half) out.push({ model: kind.model, street: kind.street, x: at, z: z - 5 * spread(n + 50), size, turn: (kind.turn ?? 90 * Math.floor(4 * spread(n + 70))) + 24 * (spread(n + 90) - 0.5) });
    // A negative gap lets trees and rocks stand into each other, but the street always goes on.
    x += high <= low ? Math.max(0.35 * wide, wide + gap * spread(n + 900)) : 4;
  }
  return out;
}

/** Highest in the middle, down to `end` at both sides. */
const hill = (half, end, power = 2) => (x) => 1 - (1 - end) * Math.min(1, Math.abs(x) / half) ** power;

const TREES = { toronto: { model: 'maple_tree', size: 8, wide: 1, high: 1 }, new_orleans: { model: 'no_oak', size: 11, wide: 1, high: 0.77 }, tokyo: { model: 'tk_cherry', size: 9, wide: 1, high: 0.92 }, accra: { model: 'ac_palm', size: 13, wide: 0.9 } };

/**
 * Each city as a list of its kit's models: x from the middle, z behind the quay's edge, `size` the largest side in metres,
 * `turn` in degrees, `flood` a floodlight's colour and `reach` how high it climbs, `street` how much lamplight the foot
 * takes (white walls little), `self` a light of its own, `sink` how deep a boat sits, `chain` the size of the lamps on a
 * string along the model's top.
 */
const CITIES = {
  toronto: {
    wide: 330, low: 0x5b3a86,
    places: () => [
      { model: 'cn_tower', x: 8, z: -62, size: 125, turn: 20, flood: [0.50, 0.20, 1.25], reach: 90, street: 0.5 },
      { model: 'city_hall', x: -46, z: -22, size: 54, turn: 0, flood: [0.10, 0.13, 0.22], reach: 60, street: 0.22 },
      { model: 'stadium', x: 66, z: -34, size: 62, turn: 0, flood: [0.10, 0.24, 0.62], reach: 30, street: 0.35 },
      { model: 'toronto_watertower', x: 113, z: -16, size: 34, turn: 0, flood: [0.30, 0.25, 0.24], reach: 40, street: 0.5 },
      ...street({ z: -8, half: 158, seed: 11, keep: [[-14, 30, 9], [-76, -18, 9], [34, 98, 9], [100, 126, 12]], kinds: [{ model: 'row_house', size: 14, wide: 0.8, turn: 0 }, TREES.toronto, { model: 'row_house', size: 16, wide: 0.8, turn: 0 }, { model: 'brick_tower', size: 26, wide: 0.45 }], tall: hill(158, 0.75), gap: 1 }),
      ...street({ z: -54, half: 150, seed: 57, keep: [[-13, 29, 26]], kinds: [{ model: 'glass_tower', size: 50, wide: 0.42 }, { model: 'bank_tower', size: 62, wide: 0.38 }, { model: 'brick_tower', size: 36, wide: 0.44 }, { model: 'glass_tower', size: 66, wide: 0.42 }], tall: hill(150, 0.36), gap: 1 }),
      ...street({ z: -130, half: 186, seed: 91, keep: [[-8, 24, 40]], kinds: [{ model: 'bank_tower', size: 104, wide: 0.38 }, { model: 'glass_tower', size: 86, wide: 0.42 }, { model: 'bank_tower', size: 78, wide: 0.38 }], tall: hill(186, 0.3), gap: 4 }),
      ...street({ z: -230, half: 230, seed: 134, kinds: [{ model: 'bank_tower', size: 132, wide: 0.38 }, { model: 'glass_tower', size: 104, wide: 0.42 }, { model: 'brick_tower', size: 84, wide: 0.44 }], tall: hill(230, 0.28), gap: 3 }),
      { model: 'sailboat', x: -96, z: 7, size: 13, turn: 15, sink: 0.4, street: 0.6 }, { model: 'sailboat', x: -10, z: 6, size: 10, turn: 200, sink: 0.4, street: 0.6 }, { model: 'sailboat', x: 101, z: 8, size: 14, turn: -10, sink: 0.4, street: 0.6 },
      { model: 'streetcar', x: 25, z: -2, size: 9, turn: 0 },
    ],
  },
  new_orleans: {
    wide: 220, low: 0x7a3478,
    places: () => [
      { model: 'no_cathedral', x: -6, z: -26, size: 68, turn: 0, flood: [0.20, 0.13, 0.075], reach: 80, street: 0.16 },
      { model: 'no_bridge', x: 62, z: -120, size: 122, turn: 0, flood: [0.34, 0.20, 0.50], reach: 60, chain: 0.95 },
      { model: 'no_superdome', x: -70, z: -46, size: 62, turn: 0, flood: [0.50, 0.24, 0.85], reach: 40 },
      { model: 'neworleans_riverboat', x: 48, z: 9, size: 38, turn: 0, sink: 0.6, flood: [0.11, 0.085, 0.07], reach: 40, street: 0.25, chain: 0.5 },
      { model: 'no_oak', x: -38, z: -10, size: 17, turn: 30 }, { model: 'no_oak', x: 25, z: -10, size: 16, turn: 200 },
      ...street({ z: -8, half: 105, seed: 27, keep: [[-46, 32, 6], [-104, -46, 13]], kinds: [{ model: 'no_townhouse', size: 15, wide: 0.96, turn: 0 }, TREES.new_orleans, { model: 'no_townhouse_teal', size: 17, wide: 0.7, turn: 0 }, { model: 'no_shotgun', size: 13, wide: 1, high: 0.54, turn: 0 }], tall: hill(105, 0.85), gap: 0.4 }),
      ...street({ z: -34, half: 104, seed: 66, keep: [[-44, 30, 12], [-106, -36, 15]], kinds: [{ model: 'no_townhouse_teal', size: 27, wide: 0.7, turn: 0 }, { model: 'no_townhouse', size: 25, wide: 0.96, turn: 0 }, { ...TREES.new_orleans, size: 20 }], tall: hill(104, 0.6), gap: 0.4 }),
      ...street({ z: -88, half: 126, seed: 118, keep: [[-40, 26, 30]], kinds: [{ model: 'no_townhouse', size: 38, wide: 0.96, turn: 0 }, { model: 'no_townhouse_teal', size: 44, wide: 0.7, turn: 0 }], tall: hill(126, 0.5), gap: 1 }),
      ...street({ z: -170, half: 160, seed: 141, keep: [[-46, 34, 30]], kinds: [{ model: 'no_townhouse_teal', size: 62, wide: 0.7, turn: 0 }, { ...TREES.new_orleans, size: 46 }, { model: 'no_townhouse', size: 54, wide: 0.96, turn: 0 }], tall: hill(160, 0.42), gap: -4 }),
    ],
  },
  tokyo: {
    wide: 330, low: 0x9a2f72,
    places: () => [
      { model: 'tk_tower', x: 4, z: -70, size: 127, turn: 0, flood: [1.0, 0.62, 0.26], reach: 160, street: 0.6, self: [0.20, 0.085, 0.012] },
      { model: 'tk_pagoda', x: -52, z: -20, size: 58, turn: 0, flood: [0.62, 0.32, 0.16], reach: 60, street: 0.6 },
      { model: 'tk_bullet', x: 68, z: 0, size: 40, turn: 0, flood: [0.10, 0.13, 0.20], reach: 20, street: 0.22 },
      { model: 'ch_deco', x: 56, z: -56, size: 82, turn: 0, flood: [0.36, 0.24, 0.18], reach: 60 },
      { model: 'ch_clock', x: 92, z: -40, size: 60, turn: 0, flood: [0.30, 0.24, 0.22], reach: 60, street: 0.4 },
      { model: 'tk_clock', x: 33, z: -22, size: 34, turn: 0 },
      ...street({ z: -8, half: 156, seed: 35, keep: [[-14, 24, 10], [-70, -36, 10], [44, 92, 1]], kinds: [TREES.tokyo, { model: 'tk_neon_b', size: 18, wide: 0.78, street: 0.5 }, TREES.tokyo, { model: 'tk_neon_a', size: 24, wide: 0.46 }], tall: hill(158, 0.8), gap: 0.6 }),
      ...street({ z: -46, half: 152, seed: 75, keep: [[-20, 28, 26], [-74, -32, 34]], kinds: [{ model: 'tk_neon_a', size: 52, wide: 0.46 }, { model: 'tk_neon_b', size: 38, wide: 0.78, street: 0.5 }, { model: 'tk_clock', size: 40, wide: 0.42 }, { model: 'tk_neon_a', size: 62, wide: 0.46 }], tall: hill(152, 0.4), gap: 0.8 }),
      ...street({ z: -120, half: 184, seed: 141, kinds: [{ model: 'ch_deco', size: 96, wide: 0.42 }, { model: 'tk_neon_a', size: 82, wide: 0.46 }, { model: 'ch_clock', size: 90, wide: 0.3 }], tall: hill(190, 0.34), gap: 2 }),
      ...street({ z: -220, half: 226, seed: 181, kinds: [{ model: 'ch_deco', size: 116, wide: 0.42 }, { model: 'tk_neon_b', size: 74, wide: 0.78 }], tall: hill(235, 0.3), gap: 2 }),
      { model: 'tooth_boat', x: -104, z: 8, size: 12, turn: 10, sink: 0.4 }, { model: 'tooth_boat', x: 18, z: 7, size: 10, turn: 180, sink: 0.4 },
    ],
  },
  accra: {
    wide: 220, low: 0xc4602f,
    places: () => [
      { model: 'ac_gate', x: 0, z: -26, size: 62, turn: 0, flood: [0.27, 0.155, 0.07], reach: 300, street: 0.3, self: [0.045, 0.028, 0.008] },
      { model: 'ac_lighthouse', x: 52, z: -16, size: 45, turn: 0, flood: [0.26, 0.20, 0.18], reach: 60, street: 0.35 },
      { model: 'ac_memorial', x: -56, z: -26, size: 42, turn: 0, flood: [0.20, 0.17, 0.26], reach: 60, street: 0.25 },
      { model: 'ac_palm', x: -31, z: -6, size: 19, turn: 40 }, { model: 'ac_palm', x: 31, z: -6, size: 20, turn: 140 }, { model: 'ac_palm', x: -36, z: -14, size: 25, turn: 200 }, { model: 'ac_palm', x: 37, z: -14, size: 26, turn: 290 },
      ...street({ z: -4, half: 106, seed: 43, keep: [[-40, 40, 6], [44, 60, 6], [-74, -40, 7]], kinds: [TREES.accra, { model: 'ac_lodge', size: 13, wide: 0.9, high: 0.75, turn: 0 }, { ...TREES.accra, size: 16 }, { model: 'ac_miswak', size: 12, wide: 0.95, high: 0.91 }, { model: 'ac_lodge', size: 15, wide: 0.9, high: 0.75, turn: 0 }], tall: hill(105, 0.9), gap: -2 }),
      ...street({ z: -44, half: 108, seed: 88, keep: [[-25, 25, 6], [-76, -38, 22], [42, 64, 26]], kinds: [{ ...TREES.accra, size: 27 }, { model: 'ac_lodge', size: 24, wide: 0.9, high: 0.75 }, { model: 'ac_miswak', size: 22, wide: 0.95, high: 0.91 }, { ...TREES.accra, size: 32 }], tall: hill(108, 0.7), gap: -14 }),
      ...street({ z: -84, half: 124, seed: 109, keep: [[-30, 30, 8]], kinds: [{ ...TREES.accra, size: 40 }, { model: 'ac_miswak', size: 32, wide: 0.95, high: 0.91 }, { model: 'ac_lodge', size: 34, wide: 0.9, high: 0.75 }], tall: hill(124, 0.55), gap: -18 }),
      ...street({ z: -140, half: 142, seed: 152, keep: [[-40, 40, 62]], kinds: [{ model: 'ac_red_rocks', size: 64, wide: 1 }, { model: 'ac_red_rocks', size: 46, wide: 1 }], tall: hill(146, 0.45), gap: -22 }),
      ...street({ z: -240, half: 182, seed: 171, keep: [[-52, 52, 70]], kinds: [{ model: 'ac_red_rocks', size: 104, wide: 1 }, { model: 'ac_red_rocks', size: 74, wide: 1 }], tall: hill(194, 0.35), gap: -34 }),
      { model: 'ac_balloon', x: -84, y: 40, z: -60, size: 15 }, { model: 'ac_balloon', x: 86, y: 47, z: -80, size: 14 }, { model: 'ac_balloon', x: 40, y: 58, z: -140, size: 13 },
      { model: 'accra_canoe', x: -20, z: 8, size: 16, turn: 8, sink: 0.5 }, { model: 'accra_canoe', x: 24, z: 9, size: 13, turn: 175, sink: 0.5 }, { model: 'accra_canoe', x: 82, z: 7, size: 14, turn: 5, sink: 0.5 },
    ],
  },
  orbit_aurora: {
    wide: 330, low: 0x17397a, floats: true, eye: [0, 56, 330],
    places: () => {
      // One long station: the workshop in the middle, modules either side, the big wings on masts above and below.
      const out = [
        { model: 'au_skylab', x: 0, y: 48, z: 0, size: 78, turn: 0 },
        { model: 'au_cupola', x: 0, y: 49, z: 4, size: 26, turn: 0, pitch: 180 },
        { model: 'aurora_satellite', x: -36, y: 13, z: 30, size: 21, turn: 24 },
        { model: 'au_astronaut', x: 37, y: 20, z: 40, size: 11, turn: -24, lean: 12 },
      ];
      for (const s of [-1, 1]) {
        out.push({ model: 'au_module', x: s * 55, y: 55, z: -2, size: 34, turn: 0 }, { model: 'au_module', x: s * 88, y: 55, z: -2, size: 34, turn: 180 }, { model: 'au_cupola', x: s * 105, y: 63, z: -2, size: 20, turn: 0, lean: s * -90 });
        for (const y of [90, 30]) out.push({ model: 'au_wing', x: s * 96, y, z: -14, size: 56, turn: s < 0 ? 0 : 180, pitch: 62 });
        out.push({ beam: [s * 88, 34, -12, s * 88, 94, -12] }, { beam: [s * 30, 63, -8, s * 110, 63, -8] });
      }
      return out;
    },
  },
};

// ---------------------------------------------------------------- the page that paints

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas>
<script type="importmap">{"imports":{"three":"/three/three.module.js"}}</script>
<script type="module">
import * as THREE from 'three';
const VERT = \`
  varying vec3 vPos; varying vec3 vNor; varying vec2 vUv;
  void main() {
    vec4 p = modelMatrix * vec4(position, 1.0);
    vPos = p.xyz; vNor = normalize(mat3(modelMatrix) * normal); vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * p;
  }\`;
// The flights' own night (rideShaders.ts CITY_FRAG) seen from far off, with a floodlight for the landmarks.
const FRAG = \`
  uniform sampler2D uPicture; uniform vec3 uHaze; uniform vec3 uRim; uniform vec3 uFlood; uniform float uReach; uniform float uStreet; uniform vec3 uSelf; uniform float uSeed; uniform vec3 uEye; uniform float uSpace;
  varying vec3 vPos; varying vec3 vNor; varying vec2 vUv;
  float hash1(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  void main() {
    vec4 tex = texture2D(uPicture, vUv);
    float glow = max(0.0, tex.a * 2.0 - 1.0);
    vec3 n = normalize(vNor);
    vec3 v = normalize(uEye - vPos);
    vec3 moon = normalize(vec3(-0.62, 0.50, 0.60));
    vec3 light = mix(vec3(0.03, 0.035, 0.10), vec3(0.06, 0.08, 0.20), n.y * 0.5 + 0.5);
    light += vec3(0.52, 0.60, 0.88) * pow(max(0.0, dot(n, moon)), 1.6) * 0.30;
    float up = max(0.0, vPos.y);
    light += mix(vec3(1.0, 0.52, 0.22) * uStreet * (0.80 * exp(-up * 0.10) + 0.10 * exp(-up * 0.03)) * (0.8 + 0.3 * n.z), vec3(0.08, 0.20, 0.42) * max(0.0, -n.y) + vec3(0.9, 0.84, 0.74) * max(0.0, dot(n, normalize(vec3(-0.75, 0.55, 0.35)))) * 0.5, uSpace);
    light += uFlood * (0.25 + 0.75 * max(0.0, n.z)) * (0.2 + 0.8 * exp(-up / uReach));
    // No two towers in quite the same stone.
    vec3 stone = mix(vec3(1.06, 0.94, 0.88), vec3(0.84, 0.96, 1.10), fract(uSeed * 7.0)) * (0.78 + 0.34 * fract(uSeed * 13.0));
    vec3 col = tex.rgb * light * stone;
    vec3 cell = floor(vPos * vec3(0.40, 0.45, 0.40) + uSeed * 31.0);
    float own = hash1(cell);
    float on = step(0.28, own) * (0.38 + 0.62 * fract(own * 3.7));
    vec3 lamp = mix(vec3(1.0, 0.68, 0.28), mix(vec3(1.0, 0.80, 0.46), vec3(0.46, 0.86, 1.0), step(0.70, fract(own * 7.3))), smoothstep(0.0, 0.08, tex.b - tex.r));
    float vivid = max(tex.r, max(tex.g, tex.b)) - min(tex.r, min(tex.g, tex.b));
    float sign1 = smoothstep(0.28, 0.5, vivid);
    col = mix(col, mix(lamp * (0.62 + 0.16 * tex.g), tex.rgb * 0.95 + 0.02, sign1), glow * mix(on, 1.0, sign1));
    col += uSelf * (0.45 + 0.55 * max(0.0, n.z));
    col += uRim * pow(1.0 - max(0.0, dot(n, v)), 2.6) * 0.42;
    float far = 1.0 - exp(min(0.0, vPos.z + 12.0) * 0.0068);
    // Lit windows carry further through haze than walls do.
    col = mix(col, uHaze, far * (1.0 - 0.5 * glow * mix(on, 1.0, sign1)) * (1.0 - uSpace));
    // Nothing burns out: from 0.42 up the brightness bends toward 0.72.
    float top = max(col.r, max(col.g, col.b));
    if (top > 0.42) col *= (0.42 + 0.30 * (1.0 - exp((0.42 - top) / 0.30))) / top;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }\`;
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
const shapes = new Map();
async function shape(kit, name) {
  const key = kit + '/' + name;
  if (!shapes.has(key)) {
    const b = await (await fetch('/model/' + key)).arrayBuffer();
    const [n, count] = new Uint32Array(b, 0, 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b, 8, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b, 8 + n * 12, n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b, 8 + n * 24, n * 2), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(b, 8 + n * 32, count), 1));
    shapes.set(key, g);
  }
  return shapes.get(key);
}
window.paint = async ({ kit, W, H, wide, tall, haze, rim, places, floats, eye }) => {
  const bitmap = await createImageBitmap(await (await fetch('/picture/' + kit)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const picture = new THREE.Texture(bitmap);
  picture.colorSpace = THREE.SRGBColorSpace; picture.flipY = false; picture.anisotropy = 8; picture.needsUpdate = true;
  renderer.setSize(W * 2, H * 2, false);
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const eyeAt = new THREE.Vector3(...eye);
  const lamps = [];
  const metal = new THREE.MeshBasicMaterial({ color: floats ? new THREE.Color(0.16, 0.19, 0.27) : new THREE.Color(...haze).multiplyScalar(0.35) });
  const bar = (x0, y0, z0, x1, y1, z1, thick) => {
    const it = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0) + thick, Math.abs(y1 - y0) + thick, thick), metal);
    it.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); scene.add(it);
  };
  for (const p of places) {
    if (p.beam) { bar(...p.beam, 2.4); continue; }
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: {
      uPicture: { value: picture }, uHaze: { value: new THREE.Color(...haze) }, uRim: { value: new THREE.Color(...rim) }, uFlood: { value: new THREE.Color(...(p.flood ?? [0, 0, 0])) }, uReach: { value: p.reach ?? 20 }, uStreet: { value: p.street ?? 1 }, uSelf: { value: new THREE.Color(...(p.self ?? [0, 0, 0])) },
      uSeed: { value: Math.abs(p.x * 0.731 + p.z * 0.417) % 1 }, uEye: { value: eyeAt }, uSpace: { value: floats ? 1 : 0 } } });
    const it = new THREE.Mesh(await shape(kit, p.model), m);
    it.position.set(p.x, floats ? p.y : (p.y ?? 1.2) - (p.sink ? 1.2 + p.sink : 0), p.z);
    it.rotation.set((p.pitch ?? 0) * Math.PI / 180, (p.turn ?? 0) * Math.PI / 180, (p.lean ?? 0) * Math.PI / 180, 'ZXY');
    it.scale.setScalar(p.size);
    scene.add(it);
    if (p.chain) {
      // A string of lights along the model's own top line.
      it.updateMatrixWorld();
      const at = it.geometry.getAttribute('position'), ix = it.geometry.getIndex(), step = p.size / 44, tops = new Map(), v = new THREE.Vector3();
      const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < ix.count; i++) {
        a.fromBufferAttribute(at, ix.getX(i)).applyMatrix4(it.matrixWorld); b.fromBufferAttribute(at, ix.getX(i % 3 === 2 ? i - 2 : i + 1)).applyMatrix4(it.matrixWorld);
        for (let j = 0; j <= 12; j++) { v.lerpVectors(a, b, j / 12); const k = Math.round(v.x / step); if (Math.abs(v.x / step - k) < 0.12 && (!tops.has(k) || tops.get(k).y < v.y)) tops.set(k, v.clone()); }
      }
      for (const t of tops.values()) lamps.push([t.x, t.y - 0.35, t.z + p.size * 0.02, p.chain]);
    }
  }
  if (!floats) {
    const count = Math.round(wide / 8.7);
    for (let i = 2; i < count - 2; i++) { const at = ((i + 0.5) / count - 0.5) * wide; lamps.push([at, 6, 0.6, 1]); bar(at, 1, 0.6, at, 5.7, 0.6, 0.22); }
  }
  // Each lamp: a small bright globe and its glow, which only falls on what stands behind it, never on the clear sky.
  const round = new THREE.PlaneGeometry(1, 1);
  const lit = (power, colour, plain) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: plain ? THREE.NormalBlending : THREE.CustomBlending, blendSrc: THREE.DstAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uColour: { value: new THREE.Color(...colour) } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColour; varying vec2 vUv; void main() { float d = length(vUv); ' + (plain ? 'if (d > 1.0) discard; gl_FragColor = vec4(uColour, 1.0);' : 'float g = pow(max(0.0, 1.0 - d), ' + power + '); gl_FragColor = vec4(uColour * g, 1.0);') + ' }' });
  const globe = lit(0, [1.0, 0.84, 0.56], true), glow = lit('2.4', [0.40, 0.20, 0.065]);
  for (const [x, y, z, k] of lamps) for (const [mat, size, front] of [[globe, 0.75, 0], [glow, 9, 0.1]]) { const it = new THREE.Mesh(round, mat); it.position.set(x, y, z + front); it.scale.setScalar(size * k); it.renderOrder = front ? 2 : 1; scene.add(it); }
  // From the ship, far out and a little above the water; the frame is exactly the stretch of quay the picture shows.
  const cam = new THREE.PerspectiveCamera();
  const near = 50, k = near / eye[2];
  cam.projectionMatrix.makePerspective((-wide / 2 - eye[0]) * k, (wide / 2 - eye[0]) * k, (tall - eye[1]) * k, -eye[1] * k, near, 2000);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  cam.position.copy(eyeAt);
  cam.updateMatrixWorld();
  renderer.render(scene, cam);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const x = out.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(canvas, 0, 0, W, H);
  if (!floats) {
    // The quay, behind the boats and under the houses; it melts away at both ends.
    const top = H - 2.3 * (H / tall), stone = x.createLinearGradient(0, 0, W, 0);
    for (const [at, a] of [[0, 0], [0.035, 1], [0.965, 1], [1, 0]]) stone.addColorStop(at, 'rgba(38,32,50,' + a + ')');
    x.globalCompositeOperation = 'destination-over'; x.fillStyle = stone; x.fillRect(0, top, W, H - top); x.globalCompositeOperation = 'source-over';
  }
  shine(x, W, H);
  const d = x.getImageData(0, 0, W, H);
  bleed(d);
  // Raw bytes: a canvas would throw away the colours beside the clear parts again.
  let s = '';
  for (let i = 0; i < d.data.length; i += 32768) s += String.fromCharCode.apply(null, d.data.subarray(i, i + 32768));
  return btoa(s);
};
// Lit windows and lamps glow a little into the walls beside them, never into the clear sky.
function shine(x, W, H) {
  const d = x.getImageData(0, 0, W, H);
  for (let i = 0; i < d.data.length; i += 4) {
    const lum = 0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2], k = Math.min(1, Math.max(0, (lum - 120) / 90));
    for (let c = 0; c < 3; c++) d.data[i + c] *= k;
  }
  const [bright, glow] = [0, 0].map(() => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); });
  bright.putImageData(d, 0, 0);
  for (const [r, a] of [[3, 0.30], [12, 0.34]]) { glow.globalAlpha = a; glow.globalCompositeOperation = 'lighter'; glow.filter = 'blur(' + r + 'px)'; glow.drawImage(bright.canvas, 0, 0); }
  glow.filter = 'none'; glow.globalAlpha = 1; glow.globalCompositeOperation = 'destination-in'; glow.drawImage(x.canvas, 0, 0);
  x.globalCompositeOperation = 'lighter'; x.drawImage(glow.canvas, 0, 0); x.globalCompositeOperation = 'source-over';
  // The added glow must not burn out either.
  const all = x.getImageData(0, 0, W, H);
  for (let i = 0; i < all.data.length; i += 4) {
    const top = Math.max(all.data[i], all.data[i + 1], all.data[i + 2]);
    if (top > 205) { const k = (205 + (top - 205) * 0.5) / top; for (let c = 0; c < 3; c++) all.data[i + c] *= k; }
  }
  x.putImageData(all, 0, 0);
}
// The clear sky takes the colour of the nearest roof, so no light or dark rim shows when the headset blends across the edge.
function bleed({ data, width, height }) {
  let w = width, h = height;
  let level = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { const a = data[i * 4 + 3] / 255, solid = a > 0.6 ? 1 : 0; for (let k = 0; k < 3; k++) level[i * 4 + k] = data[i * 4 + k] * solid; level[i * 4 + 3] = solid; }
  const pyramid = [{ w, h, level }];
  while (w > 1 || h > 1) {
    const W2 = Math.max(1, w >> 1), H2 = Math.max(1, h >> 1), up = pyramid[pyramid.length - 1], next = new Float32Array(W2 * H2 * 4);
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) for (let k = 0; k < 4; k++) {
      const x1 = Math.min(w - 1, x * 2 + 1), y1 = Math.min(h - 1, y * 2 + 1);
      next[(y * W2 + x) * 4 + k] = (up.level[(y * 2 * w + x * 2) * 4 + k] + up.level[(y * 2 * w + x1) * 4 + k] + up.level[(y1 * w + x * 2) * 4 + k] + up.level[(y1 * w + x1) * 4 + k]) / 4;
    }
    pyramid.push({ w: W2, h: H2, level: next }); w = W2; h = H2;
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, a = data[i + 3] / 255;
    if (a > 0.6) continue;
    let px = x, py = y;
    for (const { w: lw, h: lh, level: l } of pyramid) {
      const j = (Math.min(lh - 1, py) * lw + Math.min(lw - 1, px)) * 4;
      if (l[j + 3] > 0.02) { for (let k = 0; k < 3; k++) data[i + k] = l[j + k] / l[j + 3]; break; }
      px >>= 1; py >>= 1;
    }
  }
}
window.ready = true;
</script>`;

// ---------------------------------------------------------------- one picture after the other

const kits = new Map();
const kit = (city) => {
  if (!kits.has(city)) kits.set(city, new Map(openKit(readFileSync(join(rideDir, `${city}.mlk`))).map((f) => [f.name, f.data])));
  return kits.get(city);
};
/** One model as the page reads it: two counts, positions, light directions, places in the picture, triangles. */
function model(city, name) {
  const m = readMesh(kit(city).get(name), name);
  const head = Uint32Array.of(m.n, m.index.length);
  const uv = Float32Array.from(m.uv, (v) => v / 65535);
  return Buffer.concat([head, m.pos, m.nor, uv, m.index].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)));
}

const server = createServer((req, res) => {
  const [, what, a, b] = decodeURIComponent(req.url).split('/');
  try {
    const [type, body] =
      what === '' ? ['text/html', PAGE]
      : what === 'three' && /^three\.[a-z.]+$/.test(a) ? ['text/javascript', readFileSync(join(root, 'node_modules/three/build', a))]
      : what === 'model' ? ['application/octet-stream', model(a, b)]
      : what === 'picture' && /^[a-z_]+$/.test(a) ? ['image/webp', readFileSync(join(rideDir, `${a}.webp`))]
      : [];
    if (!type) throw new Error('no such thing');
    res.writeHead(200, { 'Content-Type': type }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));

const wanted = process.argv.slice(2);
const outDir = process.env.ARRIVALS_OUT ?? rideDir;
const work = mkdtempSync(join(tmpdir(), 'arrivals-'));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  page.on('console', (m) => m.type() === 'error' && console.error('page:', m.text().slice(0, 400)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
  for (const [city, look] of Object.entries(CITIES)) {
    // No flight ends on Toronto, the first city: it is painted only when asked for by name.
    if (wanted.length ? !wanted.includes(city) : city === 'toronto') continue;
    const [W, H] = SIZE;
    // The haze is the arriving sky's own colour near the horizon, darker: far rows sink into it.
    const sky = [16, 8, 0].map((s) => (((look.low >> s) & 255) / 255) ** 2.2);
    const haze = sky.map((v) => v * (look.dim ?? 0.5));
    const rim = sky.map((v) => v * 1.3 + 0.03);
    const b64 = await page.evaluate((job) => window.paint(job), { kit: city, W, H, wide: look.wide, tall: look.wide * SHAPE, haze, rim, places: look.places(), floats: !!look.floats, eye: look.eye ?? [0, 12, look.wide] });
    const raw = Buffer.from(b64, 'base64');
    let white = 0;
    let solid = 0;
    for (let i = 0; i < raw.length; i += 4) {
      if (raw[i + 3] < 128) continue;
      solid++;
      if (0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2] >= 235) white++;
    }
    // Nothing may be cut off: the top row and both side columns stay clear (the quay melts away before it gets there).
    for (let x = 0; x < W; x++) if (raw[x * 4 + 3]) throw new Error(`${city}: the picture is cut off at the top, column ${x}`);
    for (let y = 0; y < H * 0.95; y++) if (raw[y * W * 4 + 3] || raw[(y * W + W - 1) * 4 + 3]) throw new Error(`${city}: the picture is cut off at the side, row ${y}`);
    const pam = join(work, `${city}.pam`);
    writeFileSync(pam, Buffer.concat([Buffer.from(`P7\nWIDTH ${W}\nHEIGHT ${H}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), raw]));
    const file = join(outDir, `arrival_${city}.webp`);
    execFileSync('cwebp', ['-quiet', '-q', '88', '-alpha_q', '100', '-m', '6', '-sharp_yuv', '-exact', '-metadata', 'none', pam, '-o', file]);
    const bytes = readFileSync(file);
    console.log(`arrival_${city}.webp ${bytes.length} B sha256 ${createHash('sha256').update(bytes).digest('hex')} near-white ${((100 * white) / solid).toFixed(3)}% of the city`);
  }
} finally {
  await browser.close();
  server.close();
  rmSync(work, { recursive: true, force: true });
}
