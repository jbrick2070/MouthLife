// G1: The street's city in 3D: the same models the ending flights use (finale/rideKit.ts), standing
// north of the board in place of the drawing's blocks (cabSkyline.ts). One BatchedMesh draw call,
// sharing one ref-counted GPU texture with RideWorld. The town on the other three sides (cabCityRing.ts)
// is in the same draw call.
// Windows wake district by district, spread across each district's four stepped dials (uDial[24]).

import * as THREE from 'three';
import type { WorldCartridge } from '../../engine/types';
import { skylineDistrictIndex } from '../../config/citySkylineGeometry';
import type { SharedRideKit } from '../finale/rideKit';
import { NOISE } from '../finale/rideShaders';
import { isBeside, placeRing, RING_TURN_SPEED, streetCopy } from './cabCityRing';
import { CAB_SKYLINE_PLACE, type CabSkyline, type SkylineRoof } from './cabSkyline';
import { skyMirrorUniforms } from './paintedSky';
import { CITY_SKY_LIGHT } from './skyLook';
import type { PropMesh } from './propAssets';

/** model, x (units, board is 0 to 64), z (north is minus), largest side (units), turn (degrees), optional authored district. */
export type CabCitySpot = readonly [model: string, x: number, z: number, size: number, turn?: number, district?: number];

/**
 * Hand-placed city skylines for campaign and bonus hosts (Pulp Rescue shares Toronto and shifts x by
 * `(worldWidth - 64) / 2`). Every transformed vertex sits north of `z = -2.5`, feet stand at
 * `CAB_SKYLINE_PLACE.baseY` (-0.6), no two footprints overlap by more than a sliver, and Toronto's
 * CN Tower top sits within 20 degrees of north from (32, 16).
 */
export const CAB_CITY: Readonly<Record<string, readonly CabCitySpot[]>> = {
  toronto: [
    ['cn_tower', 22, -41, 58, 20, 1],
    ['stadium', 28, -17, 25],
    ['city_hall', 68, -33, 26],
    ['bank_tower', 4, -30, 40],
    ['glass_tower', -22, -20, 30, 10],
    ['brick_tower', 46, -50, 38, 0, 1],
    ['bank_tower', 90, -26, 44, -10],
    ['brick_tower', 108, -20, 28, -15],
    ['glass_tower', 126, -26, 36, -20],
    ['brick_tower', -38, -16, 26, 20],
    ['bank_tower', -56, -24, 42, 25],
    ['row_house', 7, -14, 13],
    ['row_house', 45.5, -29.5, 13],
    ['row_house', 73, -15, 12],
    ['glass_tower', 22, -62, 42, 0, 1],
  ],
  new_orleans: [
    ['no_cathedral', 30, -28, 38],
    ['no_superdome', 72, -47, 40],
    ['no_townhouse', 5, -16, 20],
    ['no_townhouse_teal', 55, -14, 21],
    ['no_shotgun', -14, -12, 14],
    ['no_townhouse_teal', -32, -16, 22, 12],
    ['no_townhouse', 98, -16, 21, -8],
    ['no_shotgun', 118, -13, 15, -12],
    ['no_oak', 21, -9, 12],
    ['no_oak', 42, -9, 12],
    ['no_bridge', -62, -46, 66, 20],
    ['no_townhouse', 142, -20, 24, -20],
    ['no_oak', -52, -12, 14],
  ],
  tokyo: [
    ['tk_tower', 14, -37, 52],
    ['tk_pagoda', 56, -20, 30],
    ['tk_neon_a', -2, -19, 30],
    ['tk_neon_b', 37, -24, 27],
    ['tk_clock', 74, -24, 32],
    ['tk_neon_a', 94, -22, 36, -10],
    ['ch_deco', -24, -28, 42, 10],
    ['tk_neon_b', -48, -20, 30, 12],
    ['ch_deco', 116, -28, 44, -15],
    ['tk_neon_a', -68, -24, 38, 20],
    ['tk_cherry', 14, -9, 11],
    ['tk_cherry', 42, -9, 11],
    ['tk_neon_b', 138, -22, 32, -22],
  ],
  accra: [
    ['ac_gate', 32, -26, 30],
    ['ac_lighthouse', 64, -24, 30],
    ['ac_memorial', -4, -24, 26],
    ['ac_palm', 18, -10, 17],
    ['ac_palm', 46, -10, 18],
    ['ac_miswak', -28, -12, 15],
    ['ac_lodge', 84, -20, 22, -10],
    ['ac_red_rocks', 118, -34, 40, -15],
    ['ac_lodge', -48, -18, 22, 12],
    ['ac_red_rocks', -80, -34, 42, 20],
    ['ac_palm', 64, -10, 10],
    ['ac_palm', -25, -37, 12],
    ['ac_miswak', 104, -12, 15],
  ],
  geyser_reef: [
    ['gr_vents', 6, -58, 43, 12],
    ['gr_vents', 60, -59, 38, -10],
    ['gr_crown', 34, -26, 47],
    ['gr_lodge', 8, -17, 18, 17],
    ['gr_lodge', 58, -17, 16, -13],
    ['gr_skiff', -14, -13, 15, 8],
    ['gr_skiff', 80, -14, 14, 169],
    ['gr_vents', -61, -43, 49],
    ['gr_vents', 122, -42, 46],
  ],
  lantern_canals: [
    ['lc_bridge', 32, -72, 80],
    ['lc_college', 32, -28, 31],
    ['lc_row', 2, -18, 20, 12],
    ['lc_row', 64, -18, 21, -9],
    ['lc_skipjack', -22, -14, 17, 14],
    ['lc_skipjack', 90, -14, 18, 168],
    ['lc_row', -46, -23, 22, 18],
    ['lc_row', 114, -23, 21, -20],
  ],
  prism_vault: [
    ['pv_spire', -1, -60, 46, 32],
    ['pv_spire', 69, -60, 46, -32],
    ['pv_gate', 32, -38, 46],
    ['pv_lens', -6, -16, 21, 18],
    ['pv_lens', 73, -16, 21, -18],
    ['pv_spire', -58, -41, 46, 58],
    ['pv_spire', 121, -42, 44, -58],
    ['pv_lens', 32, -126, 62],
  ],
  orbit_aurora: [
    ['au_skylab', 34, -56, 62, 15],
    ['au_module', -6, -22, 36, 70],
    ['au_cupola', 76, -17, 26],
    ['au_wing', -52, -48, 56, 15],
    ['au_wing', 122, -48, 58, -15],
    ['au_module', 173, -28, 38, -55],
    ['au_module', -102, -28, 40, 50],
    ['au_cupola', 18, -14, 18],
  ],
};

export const CAB_CITY_MAX_DISTRICTS = 6;
export const CAB_CITY_DIAL_STEPS = 4;
export const CAB_CITY_DIAL_COUNT = CAB_CITY_MAX_DISTRICTS * CAB_CITY_DIAL_STEPS;

const VERT = /* glsl */ `
  #include <batching_pars_vertex>
  uniform vec3 uDial[${CAB_CITY_DIAL_COUNT}];
  uniform float uTurn;
  uniform vec2 uBoard;
  varying vec3 vNor;
  varying vec2 vUv;
  varying vec3 vDial;
  varying vec3 vP;
  varying vec3 vCell;
  varying vec3 vMoon;
  varying float vSeed;
  void main() {
    #include <batching_vertex>
    vSeed = fract(batchingMatrix[3].x * 0.731 + batchingMatrix[3].z * 0.417);
    vec3 at = position;
    vec3 facing = normal;
    vec3 inward = vec3(0.0, 1.0, 1.0);
    #ifdef USE_BATCHING_COLOR
      vec3 bc = getBatchingColor(getIndirectIndex(gl_DrawID));
      int stepIdx = clamp(int(floor(bc.r * 4.0)), 0, 3);
      int distIdx = clamp(int(floor(bc.g * 6.0)), 0, 5);
      vDial = uDial[distIdx * 4 + stepIdx];
      // Blue is 0 in the north. On the other sides it is 0.5 or more: the light comes from over the board
      // there too, so the walls the ride sees are the lit ones, and a quarter weaker, so the skyline
      // stays the brightest side; what is above 0.5 is how fast a floating part turns on its own axis.
      if (bc.b > 0.25) inward = vec3(normalize(uBoard - batchingMatrix[3].xz), 0.75);
      float turn = uTurn * max(0.0, bc.b * 2.0 - 1.0);
      mat2 spin = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
      at.xz = spin * at.xz;
      facing.xz = spin * facing.xz;
    #else
      vDial = uDial[0];
    #endif
    vec4 p = batchingMatrix * vec4(at, 1.0);
    vNor = normalize(mat3(batchingMatrix) * facing);
    vUv = uv;
    vP = p.xyz;
    vMoon = inward.z * normalize(vec3(0.64 * inward.x - 0.45 * inward.y, 0.62, 0.45 * inward.x + 0.64 * inward.y));
    // Each window's switch goes by where it was built, so none change as a part turns.
    vCell = (batchingMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * p;
  }
`;

/** A lit window's share of its district's light: from LOW up to LOW + SPREAD. */
const WINDOW_LOOK = '#define WINDOW_LOW 0.8\n#define WINDOW_SPREAD 0.4';

const FRAG = /* glsl */ `
  ${WINDOW_LOOK}
  ${NOISE}
  uniform sampler2D uPicture;
  uniform vec3 uHaze;
  uniform vec3 uSky;
  uniform vec3 uPaintedHaze;
  uniform vec3 uPaintedSky;
  uniform float uQuestMirrorOn;
  uniform vec3 uEye;
  varying vec3 vNor;
  varying vec2 vUv;
  varying vec3 vDial;
  varying vec3 vP;
  varying vec3 vCell;
  varying vec3 vMoon;
  varying float vSeed;
  void main() {
    vec4 tex = texture2D(uPicture, vUv);
    float glow = max(0.0, tex.a * 2.0 - 1.0);
    vec3 n = normalize(vNor);
    vec3 v = normalize(uEye - vP);
    vec3 moon = vMoon;
    float awake = max(vDial.r, max(vDial.g, vDial.b));
    vec3 light = mix(vec3(0.10, 0.12, 0.22), vec3(0.20, 0.26, 0.44), n.y * 0.5 + 0.5);
    light += vec3(0.62, 0.70, 0.95) * max(0.0, dot(n, moon)) * 0.42;
    light += vec3(1.0, 0.62, 0.30) * exp(-max(0.0, vP.y) * 0.07) * (0.14 + 0.48 * awake);
    vec3 col = tex.rgb * light;
    float vivid = max(tex.r, max(tex.g, tex.b)) - min(tex.r, min(tex.g, tex.b));
    vec3 lamp = mix(vec3(1.0, 0.72, 0.34), vec3(0.50, 0.86, 1.0), smoothstep(0.0, 0.08, tex.b - tex.r));
    vec3 win = mix(lamp * (0.9 + 0.4 * tex.g), tex.rgb * 1.25, smoothstep(0.28, 0.5, vivid));
    // Each window on its own switch, as in the flight (rideShaders.ts CITY_FRAG): a few stay dark, the rest differ.
    // Still, with no flicker. Where a window is down to a few pixels the block goes back to the average, so none shimmer.
    vec3 at = vCell * vec3(0.55, 0.62, 0.55);
    float own = hash1(floor(at + vSeed * 31.0));
    float each = step(0.16, own) * (WINDOW_LOW + WINDOW_SPREAD * fract(own * 7.3));
    float far = smoothstep(0.25, 0.6, length(fwidth(at)));
    float on = mix(mix(each, 0.84 * (WINDOW_LOW + 0.5 * WINDOW_SPREAD), far), 1.0, smoothstep(0.28, 0.5, vivid));
    col = mix(col, win, glow * min(1.0, 0.12 + 0.88 * awake * on));
    // The moon catches the glass as the head turns.
    col += vec3(0.75, 0.85, 1.0) * pow(max(0.0, dot(n, normalize(v + moon))), 42.0) * (0.06 + 0.24 * glow);
    col += mix(uSky, uPaintedSky, uQuestMirrorOn) * pow(1.0 - max(0.0, dot(n, v)), 3.0) * 0.16;
    // The far rows and the feet sit back in the city's haze, on every side of the board.
    col = mix(col, mix(uHaze, uPaintedHaze, uQuestMirrorOn), clamp((distance(vP.xz, uEye.xz) - 28.0) * 0.008, 0.0, 0.28) + 0.24 * exp(-max(0.0, vP.y) * 0.16));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface CabCityBlock {
  readonly district: number;
  readonly min: { x: number; y: number; z: number };
  readonly max: { x: number; y: number; z: number };
  readonly top: { x: number; y: number; z: number };
}

export interface CabCityWindowGroup {
  readonly district: number;
  readonly step: number;
  readonly level: number;
  readonly points: { x: number; y: number; z: number }[];
}

export interface CabCity {
  readonly mesh: THREE.BatchedMesh;
  readonly triangles: number;
  readonly rearZ: number;
  readonly footFaces: ReadonlyArray<{ x0: number; x1: number; z: number }>;
  readonly roofs: readonly SkylineRoof[];
  readonly blocks: readonly CabCityBlock[];
  /** The buildings on the other three sides (cabCityRing.ts), at rest. Nothing is built from these. */
  readonly ringBlocks: readonly CabCityBlock[];
  readonly dials: readonly THREE.Color[];
  setCulling(on: boolean): void;
  /** Each frame: the eye, and the clock the floating parts turn by (they stand still under Reduce Motion). */
  update(eye: THREE.Vector3, nowSec: number, reducedMotion: boolean): void;
  windowPoints(maxPerGroup?: number): CabCityWindowGroup[];
  dispose(): void;
}

interface GlowLookup {
  w: number;
  h: number;
  alpha: Uint8Array;
}

function buildGlowLookup(picture: ImageBitmap): GlowLookup | null {
  if (typeof document === 'undefined' || !picture || !(picture.width > 0) || !(picture.height > 0)) return null;
  try {
    const w = 256;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (!g) return null;
    g.drawImage(picture, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h).data;
    const alpha = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) alpha[i] = data[i * 4 + 3];
    return { w, h, alpha };
  } catch {
    return null;
  }
}

/** Pure assignment of each city spot to its authored district and 0..3 stepped dial spread left-to-right. */
export function assignCityDials(
  cartridge: WorldCartridge,
  spots: readonly CabCitySpot[],
): { xShift: number; assignments: Array<{ spotIndex: number; x: number; district: number; step: number }> } {
  const xShift = (cartridge.worldWidth - 64) * 0.5;
  const byDistrict = new Map<number, Array<{ spotIndex: number; x: number }>>();
  for (let i = 0; i < spots.length; i++) {
    const x = spots[i][1] + xShift;
    const authoredD = spots[i][5];
    const rawD = authoredD !== undefined ? authoredD : skylineDistrictIndex(cartridge.districts, x);
    const maxD = Math.max(0, Math.min(CAB_CITY_MAX_DISTRICTS, cartridge.districts.length) - 1);
    const d = Math.max(0, Math.min(maxD, rawD));
    let arr = byDistrict.get(d);
    if (!arr) {
      arr = [];
      byDistrict.set(d, arr);
    }
    arr.push({ spotIndex: i, x });
  }
  const assignments: Array<{ spotIndex: number; x: number; district: number; step: number }> = new Array(spots.length);
  for (const [district, arr] of byDistrict) {
    arr.sort((a, b) => a.x - b.x || a.spotIndex - b.spotIndex);
    const n = arr.length;
    for (let i = 0; i < n; i++) {
      const step = Math.min(CAB_CITY_DIAL_STEPS - 1, Math.floor((i * CAB_CITY_DIAL_STEPS) / Math.max(1, n)));
      assignments[arr[i].spotIndex] = { spotIndex: arr[i].spotIndex, x: arr[i].x, district, step };
    }
  }
  return { xShift, assignments };
}

/**
 * Builds the 3D city skyline mesh from a shared `SharedRideKit`. Does NOT dispose `kit.texture` or
 * close `kit.picture` (the ref-counted store in `rideKit.ts` owns them).
 */
export function buildCabCity(cartridge: WorldCartridge, kit: SharedRideKit, skyline: CabSkyline): CabCity {
  const spots = CAB_CITY[cartridge.hostId];
  if (!spots || spots.length === 0) {
    throw new Error(`cab city: no placement list for ${cartridge.hostId}`);
  }
  const ring = placeRing(cartridge, CAB_CITY_MAX_DISTRICTS, CAB_CITY_DIAL_STEPS);
  const geos = new Map<PropMesh, THREE.BufferGeometry>();
  let totalVerts = 0;
  let totalIdx = 0;
  const drawn = (model: string, beside: boolean) => {
    const copies = kit.models.get(model);
    if (!copies) throw new Error(`cab city: ${cartridge.hostId} has no model ${model}`);
    return streetCopy(model, copies, beside);
  };
  for (const m of new Set([...spots.map((s) => drawn(s[0], false)), ...ring.map((r) => drawn(r.spot[0], isBeside(r.spot, cartridge.worldDepth)))])) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(m.positions), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(m.normals), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(m.uvs!), 2));
    g.setIndex(new THREE.BufferAttribute(Uint16Array.from(m.indices), 1));
    geos.set(m, g);
    totalVerts += g.getAttribute('position').count;
    totalIdx += g.getIndex()!.count;
  }

  const dark = new THREE.Color(0, 0, 0);
  const dials: THREE.Color[] = new Array(CAB_CITY_DIAL_COUNT);
  for (let d = 0; d < CAB_CITY_MAX_DISTRICTS; d++) {
    const anyStep = skyline.lights.find((l) => l.district === d && l.step >= 0);
    for (let s = 0; s < CAB_CITY_DIAL_STEPS; s++) {
      const exact = skyline.lights.find((l) => l.district === d && l.step === s);
      const src = exact ?? anyStep;
      dials[d * CAB_CITY_DIAL_STEPS + s] = src ? (src.mesh.material as THREE.MeshBasicMaterial).color : dark;
    }
  }

  const eye = new THREE.Vector3();
  const uTurn = { value: 0 };
  // The far rows and the feet fade into the painted sky's own horizon once it is up.
  const light = CITY_SKY_LIGHT[cartridge.hostId];
  const material = new THREE.ShaderMaterial({
    name: 'quest-cab-city',
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uPicture: { value: kit.texture },
      uDial: { value: dials },
      uEye: { value: eye },
      uTurn,
      uBoard: { value: new THREE.Vector2(cartridge.worldWidth / 2, cartridge.worldDepth / 2) },
      uHaze: { value: new THREE.Color(cartridge.palette.skyHorizonHex) },
      uSky: { value: new THREE.Color(cartridge.palette.skyHorizonHex) },
      uPaintedHaze: { value: new THREE.Color(light?.horizon ?? cartridge.palette.skyHorizonHex) },
      uPaintedSky: { value: new THREE.Color(light?.up ?? cartridge.palette.skyHorizonHex) },
      uQuestMirrorOn: skyMirrorUniforms.uQuestMirrorOn,
    },
  });

  const mesh = new THREE.BatchedMesh(spots.length + ring.length, totalVerts, totalIdx, material);
  mesh.name = 'cab-skyline-city';
  mesh.sortObjects = false;
  mesh.perObjectFrustumCulled = false;

  const geoIds = new Map<PropMesh, number>();
  for (const [m, g] of geos) geoIds.set(m, mesh.addGeometry(g));

  const { assignments } = assignCityDials(cartridge, spots);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const posV = new THREE.Vector3();
  const sclV = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const tmpP = new THREE.Vector3();

  let triangles = 0;
  let rearZ = Infinity;
  const footFaces: Array<{ x0: number; x1: number; z: number }> = [];
  const roofs: SkylineRoof[] = [];
  const blocks: CabCityBlock[] = [];
  const instanceMeta: Array<{ model: string; matrix: THREE.Matrix4; district: number; step: number }> = [];

  for (let i = 0; i < spots.length; i++) {
    const [model, _rawX, z, size, turn = 0] = spots[i];
    const assign = assignments[i];
    const rm = kit.models.get(model)!;
    // The feet, the roofs and the lamps on them are measured on the full copy, whatever is drawn.
    const near = rm.near;
    const shape = drawn(model, false);
    triangles += shape.indices.length / 3;

    const footOffsetY = CAB_SKYLINE_PLACE.baseY - near.min[1] * size;
    posV.set(assign.x, footOffsetY, z);
    q.setFromAxisAngle(up, (turn * Math.PI) / 180);
    sclV.set(size, size, size);
    m4.compose(posV, q, sclV);

    const instId = mesh.addInstance(geoIds.get(shape)!);
    mesh.setMatrixAt(instId, m4);
    tmpColor.setRGB((assign.step + 0.5) / CAB_CITY_DIAL_STEPS, (assign.district + 0.5) / CAB_CITY_MAX_DISTRICTS, 0);
    mesh.setColorAt(instId, tmpColor);

    const matCopy = m4.clone();
    instanceMeta.push({ model, matrix: matCopy, district: assign.district, step: assign.step });

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let topX = assign.x;
    let topY = -Infinity;
    let topZ = z;
    const p = near.positions;
    const worldX = new Float32Array(p.length / 3);
    const worldY = new Float32Array(p.length / 3);
    const worldZ = new Float32Array(p.length / 3);
    for (let v = 0; v < p.length; v += 3) {
      tmpP.set(p[v], p[v + 1], p[v + 2]).applyMatrix4(matCopy);
      const vi = v / 3;
      worldX[vi] = tmpP.x;
      worldY[vi] = tmpP.y;
      worldZ[vi] = tmpP.z;
      if (tmpP.x < minX) minX = tmpP.x;
      if (tmpP.x > maxX) maxX = tmpP.x;
      if (tmpP.y < minY) minY = tmpP.y;
      if (tmpP.y > maxY) {
        maxY = tmpP.y;
        topX = tmpP.x;
        topY = tmpP.y;
        topZ = tmpP.z;
      }
      if (tmpP.z < minZ) minZ = tmpP.z;
      if (tmpP.z > maxZ) maxZ = tmpP.z;
    }
    let sumTopX = 0;
    let topCount = 0;
    let frontTopZ = -Infinity;
    for (let vi = 0; vi < worldY.length; vi++) {
      if (worldY[vi] >= maxY - 0.15) {
        sumTopX += worldX[vi];
        topCount++;
        if (worldZ[vi] > frontTopZ) frontTopZ = worldZ[vi];
      }
    }
    if (topCount > 0) {
      topX = sumTopX / topCount;
      topY = maxY;
      topZ = frontTopZ;
    }
    if (minZ < rearZ) rearZ = minZ;
    // Slice every triangle that meets the ground band (baseY .. baseY + 3.5) across x-bins, so wide
    // flat wall quads never leave holes between their corner vertices.
    const footTopY = CAB_SKYLINE_PLACE.baseY + 2.5;
    const span = maxX - minX;
    const binCount = span > 0 ? Math.max(1, Math.ceil(span / 1.5)) : 0;
    let emitted = false;
    if (binCount > 0) {
      const binW = span / binCount;
      const binMaxZ = new Float64Array(binCount).fill(-Infinity);
      const idx = near.indices;
      for (let t = 0; t + 2 < idx.length; t += 3) {
        const i0 = idx[t];
        const i1 = idx[t + 1];
        const i2 = idx[t + 2];
        const y0 = worldY[i0];
        const y1 = worldY[i1];
        const y2 = worldY[i2];
        if (Math.min(y0, y1, y2) > footTopY) continue;
        const tx0 = Math.min(worldX[i0], worldX[i1], worldX[i2]);
        const tx1 = Math.max(worldX[i0], worldX[i1], worldX[i2]);
        const tz = Math.max(worldZ[i0], worldZ[i1], worldZ[i2]);
        const b0 = Math.min(binCount - 1, Math.max(0, Math.floor((tx0 - minX) / binW)));
        const b1 = Math.min(binCount - 1, Math.max(0, Math.floor((tx1 - minX) / binW)));
        for (let bi = b0; bi <= b1; bi++) {
          if (tz > binMaxZ[bi]) binMaxZ[bi] = tz;
        }
      }
      for (let bi = 1; bi < binCount - 1; bi++) {
        const left = binMaxZ[bi - 1];
        const right = binMaxZ[bi + 1];
        if (left > -Infinity && right > -Infinity) {
          const bridge = Math.min(left, right);
          if (binMaxZ[bi] < bridge) binMaxZ[bi] = bridge;
        }
      }
      for (let bi = 0; bi < binCount; bi++) {
        if (binMaxZ[bi] > -Infinity) {
          footFaces.push({ x0: minX + bi * binW, x1: minX + (bi + 1) * binW, z: binMaxZ[bi] });
          emitted = true;
        }
      }
    }
    if (!emitted) footFaces.push({ x0: minX, x1: maxX, z: maxZ });
    roofs.push({ x: topX, y: topY, z: topZ, district: assign.district, order: i });
    blocks.push({
      district: assign.district,
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
      top: { x: topX, y: topY, z: topZ },
    });
  }

  const ringBlocks: CabCityBlock[] = [];
  const lean3 = new THREE.Quaternion();
  const ahead = new THREE.Vector3(0, 0, 1);
  ring.forEach(({ spot, x, district, step }, i) => {
    const [model, , z, size, turn = 0, lift = 0, lean = 0] = spot;
    const shape = drawn(model, isBeside(spot, cartridge.worldDepth));
    triangles += shape.indices.length / 3;
    // A reduced mesh can lose its lowest vertex while retaining the original quantisation bounds.
    // Stand it on its actual foot. Floating models rotate around their authored origin.
    const geometry = geos.get(shape)!;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const foot = lift > 0 ? shape.min[1] : geometry.boundingBox!.min.y;
    posV.set(x, CAB_SKYLINE_PLACE.baseY + lift - foot * size, z);
    q.setFromAxisAngle(up, (turn * Math.PI) / 180).multiply(lean3.setFromAxisAngle(ahead, (lean * Math.PI) / 180));
    m4.compose(posV, q, sclV.set(size, size, size));
    const instId = mesh.addInstance(geoIds.get(shape)!);
    mesh.setMatrixAt(instId, m4);
    // Floating parts turn at speeds of their own (0.6 to 1 of RING_TURN_SPEED), so they never move as one.
    const speed = lift > 0 ? 0.6 + 0.4 * ((i * 0.37) % 1) : 0;
    mesh.setColorAt(instId, tmpColor.setRGB((step + 0.5) / CAB_CITY_DIAL_STEPS, (district + 0.5) / CAB_CITY_MAX_DISTRICTS, 0.5 + 0.5 * speed));
    const box = new THREE.Box3();
    let top = { x, y: -Infinity, z };
    for (let v = 0; v < shape.positions.length; v += 3) {
      box.expandByPoint(tmpP.set(shape.positions[v], shape.positions[v + 1], shape.positions[v + 2]).applyMatrix4(m4));
      if (tmpP.y > top.y) top = { x: tmpP.x, y: tmpP.y, z: tmpP.z };
    }
    ringBlocks.push({ district, min: { ...box.min }, max: { ...box.max }, top });
  });

  for (const g of geos.values()) g.dispose();
  mesh.computeBoundingSphere();

  let glowCache: GlowLookup | null | undefined;
  const getGlow = () => {
    if (glowCache === undefined) glowCache = buildGlowLookup(kit.picture);
    return glowCache;
  };

  return {
    mesh,
    triangles,
    rearZ: Number.isFinite(rearZ) ? rearZ : -20,
    footFaces,
    roofs,
    blocks,
    ringBlocks,
    dials,
    setCulling(on: boolean) {
      mesh.perObjectFrustumCulled = on;
    },
    update(e: THREE.Vector3, nowSec: number, reducedMotion: boolean) {
      eye.copy(e);
      uTurn.value = reducedMotion ? 0 : nowSec * RING_TURN_SPEED;
    },
    windowPoints(maxPerGroup = 120): CabCityWindowGroup[] {
      const lookup = getGlow();
      const grouped = new Map<string, { district: number; step: number; pts: { x: number; y: number; z: number }[] }>();
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const nMat = new THREE.Matrix3();
      const nor = new THREE.Vector3();
      for (const inst of instanceMeta) {
        const key = `${inst.district}:${inst.step}`;
        let bucket = grouped.get(key);
        if (!bucket) {
          bucket = { district: inst.district, step: inst.step, pts: [] };
          grouped.set(key, bucket);
        }
        const near = kit.models.get(inst.model)!.near;
        const pos = near.positions;
        const nrm = near.normals;
        const uv = near.uvs;
        const idx = near.indices;
        nMat.getNormalMatrix(inst.matrix);
        const triCount = Math.floor(idx.length / 3);
        const stride = Math.max(1, Math.floor(triCount / Math.max(12, maxPerGroup * 2)));
        for (let t = 0; t < triCount && bucket.pts.length < maxPerGroup; t += stride) {
          const i0 = idx[t * 3];
          const i1 = idx[t * 3 + 1];
          const i2 = idx[t * 3 + 2];
          nor.set(nrm[i0 * 3] + nrm[i1 * 3] + nrm[i2 * 3], nrm[i0 * 3 + 1] + nrm[i1 * 3 + 1] + nrm[i2 * 3 + 1], nrm[i0 * 3 + 2] + nrm[i1 * 3 + 2] + nrm[i2 * 3 + 2]).applyMatrix3(nMat).normalize();
          if (nor.z <= 0.15) continue;
          a.set(pos[i0 * 3], pos[i0 * 3 + 1], pos[i0 * 3 + 2]).applyMatrix4(inst.matrix);
          b.set(pos[i1 * 3], pos[i1 * 3 + 1], pos[i1 * 3 + 2]).applyMatrix4(inst.matrix);
          c.set(pos[i2 * 3], pos[i2 * 3 + 1], pos[i2 * 3 + 2]).applyMatrix4(inst.matrix);
          const cy = (a.y + b.y + c.y) / 3;
          if (cy <= 1.5) continue;
          if (lookup && uv) {
            const u = Math.max(0, Math.min(1, (uv[i0 * 2] + uv[i1 * 2] + uv[i2 * 2]) / 3));
            const v = Math.max(0, Math.min(1, (uv[i0 * 2 + 1] + uv[i1 * 2 + 1] + uv[i2 * 2 + 1]) / 3));
            const px = Math.min(lookup.w - 1, Math.floor(u * lookup.w));
            const py = Math.min(lookup.h - 1, Math.floor(v * lookup.h));
            if (lookup.alpha[py * lookup.w + px] < 170) continue;
          }
          bucket.pts.push({ x: (a.x + b.x + c.x) / 3, y: cy, z: (a.z + b.z + c.z) / 3 });
        }
      }
      return [...grouped.values()].map((g) => ({
        district: g.district,
        step: g.step,
        level: dials[g.district * CAB_CITY_DIAL_STEPS + g.step].r,
        points: g.pts,
      }));
    },
    dispose() {
      mesh.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}
