import * as THREE from 'three';
import { ORAL_LIGHTING_GLSL, createSunUniforms } from './OralLighting';
import { buildAlleyWalls, sampleHillsHeight, sampleTerrainHeight } from '../physics/CollisionSystem';
import { distancePointToSegmentSq2D } from '../surface/OralSurfaceGrid';
import { bonusCityIndex } from '../../config/hostsAndHistory';
import { limitStageDraw, limitStageRows } from './stageDrawRange';
import { computeToothSeamsX } from './toothSeams';
import { STAGE_RIM_FLAG, buildModelCrowns, flatWallScale, stageCrownPlaces, type CrownPlace, type ToothModels } from './models/mouthTeeth';
import type { AABB2D, WorldCartridge } from '../types';

// ---------------------------------------------------------------------------------------------
// Wet stippled gingiva shader (single pass): attached-gingiva orange-peel stippling, glossy
// marginal gingiva, warm subsurface wrap and sharp saliva sparkle highlights.
// vColor.r = baked AO, vColor.g = marginal-gingiva mask (1 at the papilla/crest, 0 attached).
// ---------------------------------------------------------------------------------------------
const GINGIVA_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vColor;
  void main() {
    vColor = color;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormal = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GINGIVA_FRAG = /* glsl */ `
  ${ORAL_LIGHTING_GLSL}
  uniform vec3 uGingivaColor;
  uniform float uJawDim;
  // 1 for the web city stage's gum (SceneManager): behind the teeth, where the city stands, it is coral by
  // the teeth deepening to berry at the back, with blotches, vessels and a wet sheen (the app's Apple S2).
  uniform float uBackGum;
  // 1 for the Home and brushing mouth: its light rolls off softly and its wet glints stay small.
  uniform float uMouthLook;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vColor;

  float ghash(vec3 p) {
    p = fract(p * vec3(127.1, 311.7, 74.7));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }
  float gnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = ghash(i);
    float n100 = ghash(i + vec3(1.0, 0.0, 0.0));
    float n010 = ghash(i + vec3(0.0, 1.0, 0.0));
    float n110 = ghash(i + vec3(1.0, 1.0, 0.0));
    float n001 = ghash(i + vec3(0.0, 0.0, 1.0));
    float n101 = ghash(i + vec3(1.0, 0.0, 1.0));
    float n011 = ghash(i + vec3(0.0, 1.0, 1.0));
    float n111 = ghash(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  void main() {
    float marginal = clamp(vColor.g, 0.0, 1.0);
    float attached = 1.0 - marginal;

    // Orange-peel stippling of attached gingiva (perturbs the normal, not the silhouette)
    vec3 sp = vWorldPos * 9.5;
    float s1 = gnoise(sp);
    float s2 = uDetail > 0 ? gnoise(sp * 2.3 + 7.1) : 0.5;
    float s3 = uDetail > 1 ? gnoise(sp + 3.3) : s1;
    float stipple = s1 * 0.65 + s2 * 0.35;
    vec3 N = safeUnit(vNormal + (vec3(s1, s2, s3) - 0.5) * (0.26 * attached + 0.06));

    vec3 V = safeUnit(cameraPosition - vWorldPos);
    vec3 L = keyLightDir(normalize(vec3(0.35, 0.88, 0.35)));
    vec3 L2 = fillLightDir(normalize(vec3(-0.5, 0.55, -0.6)));
    vec3 L3 = normalize(vec3(0.16, -0.82, 0.55));
    vec3 H = safeUnit(L + V);
    float wrap = max(0.0, (dot(N, L) + 0.55) / 1.55);
    float fill = max(0.0, (dot(N, L2) + 0.4) / 1.4) * 0.3;
    // Soft underside bounce light so the inverted upper palatal gingiva stays rosy when viewed from below.
    float underBounce = max(0.0, (dot(N, L3) + 0.35) / 1.35) * 0.46 * (1.0 - smoothstep(-0.1, 0.35, N.y));

    // Coral marginal gingiva vs slightly paler, stippled attached mucosa
    vec3 albedo = mix(uGingivaColor * vec3(1.03, 0.94, 0.96), uGingivaColor * vec3(1.08, 1.02, 1.0), attached * 0.6);
    albedo *= 0.9 + 0.18 * stipple;

    // The stage's back gum (north of the teeth, z < 7, during a dive): from each city's own gum colour,
    // lighter and warmer by the teeth, deeper and cooler at the back, so it reads as gum, not a flat floor.
    float backGum = (uDiveLook > 0.5 ? uBackGum : 0.0) * (1.0 - smoothstep(2.0, 7.0, vWorldPos.z));
    if (backGum > 0.0) {
      float gumDepth = 1.0 - smoothstep(-1.0, 5.5, vWorldPos.z);
      float mottle = gnoise(vWorldPos * vec3(0.85, 0.85, 1.6) + 4.2);
      float vessel = gnoise(vWorldPos * vec3(2.6, 2.6, 5.5) + 11.0);
      vec3 coral = min(uGingivaColor * vec3(1.45, 1.25, 1.20) + vec3(0.06, 0.03, 0.03), vec3(1.0));
      vec3 berry = uGingivaColor * vec3(1.00, 0.66, 0.84);
      vec3 gummy = mix(coral, berry, gumDepth) * (0.78 + 0.44 * mottle);
      gummy *= 1.0 - 0.18 * smoothstep(0.58, 0.76, vessel) * (1.0 - smoothstep(0.76, 0.90, vessel));
      albedo = mix(albedo, gummy * (0.88 + 0.22 * stipple), backGum);
    }
    vec3 col = albedo * (0.4 + 0.58 * wrap + fill + underBounce) * clamp(vColor.r, 0.35, 1.0);
    // Healthy coral-pink mucosa: lift toward a softer, less saturated pink
    // (not on the city stage, whose gum is the palette's own deeper colour, as in the app)
    float stageGum = uDiveLook > 0.5 ? uBackGum : 0.0;
    col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))) * vec3(1.22, 0.86, 0.9), 0.3 * (1.0 - stageGum));

    // Warm subsurface scattering bleeding through thin papillae
    float back = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
    col += vec3(0.42, 0.14, 0.16) * back * (0.1 + 0.14 * marginal);

    // Crisp saliva meniscus line pooled along the gingival crest where gum meets enamel
    float meniscus = smoothstep(0.55, 1.0, marginal) * (1.0 - smoothstep(0.0, 1.0, attached));
    col += vec3(0.95, 0.98, 1.0) * meniscus * (0.1 + 0.55 * pow(max(dot(N, H), 0.0), 18.0));

    // Wet saliva film: broad sheen + sharp sparkling stipple glints
    float broad = pow(max(dot(N, H), 0.0), 24.0) * 0.22;
    float glint = uDetail > 0 ? pow(max(dot(N, H), 0.0), 140.0) : 0.0;
    float sparkle = smoothstep(0.62, 0.9, s2) * (0.6 + 0.4 * sin(uMotionTime * 2.3 + s1 * 18.0));
    float wetness = (1.0 - 0.68 * stageGum) * (1.0 - 0.62 * uMouthLook);
    col += vec3(1.0, 0.9, 0.92) * (broad + glint * (0.55 + 1.6 * sparkle)) * wetness;
    col += vec3(1.0, 0.88, 0.9) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * 0.18 * wetness;
    // A wet sheen on the back gum.
    col += vec3(1.0, 0.93, 0.96) * backGum * (pow(max(dot(N, H), 0.0), 12.0) * 0.70 + smoothstep(0.70, 0.95, s1) * 0.10) * 0.4;

    float sulcus = smoothstep(0.30, 0.72, marginal) * (1.0 - smoothstep(0.64, 0.96, marginal));
    col *= (1.0 - 0.32 * sulcus) * (1.0 + headlamp(vWorldPos, N));
    // Real shadows from the teeth, the ship and the gum's own collar (dives only; off elsewhere).
    col *= sunShade(sunVisibility(vWorldPos, safeUnit(vNormal)));
    if (uJawDim < 0.999) {
      col = mix(vec3(0.025, 0.08, 0.14), col * 0.82, clamp(uJawDim, 0.0, 1.0));
    }
    // The back gum is the city's ground: kept mostly out of the far haze, so its colour reads.
    vec3 hazed = mix(attenuateOralLight(col, vWorldPos), col, backGum * 0.75);
    if (uMouthLook > 0.5) hazed = rollOff(mix(hazed, vec3(dot(hazed, vec3(0.3, 0.55, 0.15))) * vec3(1.30, 0.92, 0.95), 0.22) * 1.02);
    // The city stage's gum rolls off as the app's does (its colour arrives as written in the palette).
    gl_FragColor = vec4(uDiveLook > 0.5 && uBackGum > 0.5 ? hazed / (1.0 + hazed * 0.36) : filmTone(hazed), 1.0);
  }
`;

export function createGingivaMaterial(hexColor = 0xe66c7e): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      uGingivaColor: { value: new THREE.Color(hexColor) },
      uJawDim: { value: 1.0 },
      uBackGum: { value: 0 },
      uMouthLook: { value: 0 },
      uMotionTime: { value: 0 },
      uHeadlamp: { value: new THREE.Vector4() },
      uDepthCue: { value: new THREE.Vector2(18, 0.085) },
      uDetail: { value: 1 },
      ...createSunUniforms(),
    },
    vertexShader: GINGIVA_VERT,
    fragmentShader: GINGIVA_FRAG,
  });
}

export function mergeBufferGeometriesSimple(
  geos: THREE.BufferGeometry[],
  toothIndices?: number[]
): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const toothAttr = toothIndices ? new Float32Array(totalVerts) : null;

  let offset = 0;
  let geoIdx = 0;
  for (const g of nonIndexed) {
    const posAttr = g.attributes.position;
    const normAttr = g.attributes.normal;
    const colAttr = g.attributes.color;
    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const dst = (offset + i) * 3;
      positions[dst] = posAttr.getX(i);
      positions[dst + 1] = posAttr.getY(i);
      positions[dst + 2] = posAttr.getZ(i);
      normals[dst] = normAttr ? normAttr.getX(i) : 0;
      normals[dst + 1] = normAttr ? normAttr.getY(i) : 1;
      normals[dst + 2] = normAttr ? normAttr.getZ(i) : 0;
      colors[dst] = colAttr ? colAttr.getX(i) : 1;
      colors[dst + 1] = colAttr ? colAttr.getY(i) : 0;
      colors[dst + 2] = colAttr ? colAttr.getZ(i) : 0;
    }
    // aToothId = toothIndex + 1 (0 means "not a companion crown")
    if (toothAttr && toothIndices) toothAttr.fill(toothIndices[geoIdx] + 1, offset, offset + count);
    geoIdx++;
    offset += count;
    if (!geos.includes(g)) g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (toothAttr) merged.setAttribute('aToothId', new THREE.BufferAttribute(toothAttr, 1));
  return merged;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------------------------
// Anatomical crown sculpting
// ---------------------------------------------------------------------------------------------
export type ToothKind = 'centralIncisor' | 'lateralIncisor' | 'canine' | 'premolar' | 'molar';

export interface CrownSculptParams {
  kind: ToothKind;
  /** Mesiodistal half-width (local X, along the arch). */
  halfW: number;
  /** Labio-lingual half-depth (local Z, +Z = labial/buccal). */
  halfD: number;
  /** Crown half-height (local Y). */
  halfH: number;
  /** Encoded Brush-Along quadrant stored in vertex color G. */
  encodedQuad: number;
  seed?: number;
}

/**
 * Sculpts a single anatomical crown from a unit sphere: superellipse cross-section for broad
 * proximal contact faces, cervical (CEJ) taper, height-of-contour bulge and occlusal anatomy
 * (incisal chisel + mamelons, pointed canine cusp, bicuspid premolar, 4-cusp cruciform molar).
 * Vertex color: R = baked AO, G = quadrant code, B = cervical→incisal height fraction (0..1).
 */
export function sculptCrownGeometry(p: CrownSculptParams): THREE.BufferGeometry {
  const widthSegs = p.kind === 'molar' || p.kind === 'premolar' ? 30 : 26;
  const geo = new THREE.SphereGeometry(1, widthSegs, 22);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const seed = p.seed ?? 0;
  const minHalf = Math.min(p.halfW, p.halfD);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    const h = (uy + 1) * 0.5;
    const rxz = Math.hypot(ux, uz);
    const theta = Math.atan2(uz, ux);

    // Superellipse (p=2.7) squares off the proximal & labial faces for tight contacts
    const c = Math.abs(Math.cos(theta));
    const s = Math.abs(Math.sin(theta));
    const pe = 2.7;
    const k = 1 / Math.pow(Math.pow(c, pe) + Math.pow(s, pe), 1 / pe);
    const radial = Math.pow(rxz, 0.42);

    // Cervical CEJ taper → height-of-contour bulge (~h 0.42) → occlusal narrowing
    const neck = 0.7 + 0.3 * smoothstep(0.02, 0.42, h);
    const topNarrowW = p.kind === 'molar' ? 0.88 : p.kind === 'premolar' ? 0.84 : 0.94;
    const topNarrowD = p.kind === 'centralIncisor' || p.kind === 'lateralIncisor' ? 0.42 : p.kind === 'canine' ? 0.62 : 0.8;
    const occl = smoothstep(0.5, 1.0, h);
    const sx = neck * (1 - (1 - topNarrowW) * occl);
    const sz = neck * (1 - (1 - topNarrowD) * occl);

    let x = Math.cos(theta) * k * radial * p.halfW * sx;
    let z = Math.sin(theta) * k * radial * p.halfD * sz;
    let y = uy * p.halfH;

    // Labial convexity: buccal faces bulge slightly outward, lingual cingulum fuller near the neck
    if (z > 0) z *= 1 + 0.06 * Math.sin(Math.PI * h);
    else z *= 1 + 0.1 * (1 - h) * (p.kind === 'molar' ? 0.4 : 1);

    const nx = x / p.halfW;
    const nz = z / p.halfD;
    const t = smoothstep(0.32, 1.0, uy);
    let fissureAo = 1.0;

    if (p.kind === 'centralIncisor' || p.kind === 'lateralIncisor') {
      // Straight incisal edge with three subtle mamelons
      y += t * 0.05 * minHalf * Math.cos(nx * Math.PI * 1.5 + seed);
      y -= t * t * 0.18 * minHalf * nx * nx;
    } else if (p.kind === 'canine') {
      // Iconic pointed cusp tip with mesial & distal slopes
      const cusp = Math.max(0, 1 - 1.25 * Math.abs(nx)) * Math.max(0, 1 - 0.6 * nz * nz);
      y += t * cusp * 0.62 * minHalf;
      y -= t * 0.12 * minHalf * Math.abs(nx);
    } else if (p.kind === 'premolar') {
      // Taller buccal cusp + lingual cusp around a central mesiodistal groove
      const buccal = Math.exp(-Math.pow(nz - 0.42, 2) / 0.09) * 0.52;
      const lingual = Math.exp(-Math.pow(nz + 0.45, 2) / 0.09) * 0.36;
      const groove = Math.exp(-(nz * nz) / 0.035) * 0.22;
      y += t * (buccal + lingual - groove - 0.1) * minHalf * (1 - 0.35 * nx * nx);
      fissureAo = 1 - groove * 1.6 * t;
    } else {
      // Four-cusp molar with cruciform central fossa & buccal groove
      let cusps = 0;
      for (const cx of [-0.46, 0.46]) {
        for (const cz of [-0.44, 0.46]) {
          const tall = cz > 0 ? 1.0 : 0.85;
          cusps += tall * Math.exp(-(Math.pow(nx - cx, 2) + Math.pow(nz - cz, 2)) / 0.075);
        }
      }
      const cross =
        Math.exp(-(nx * nx) / 0.02) * (1 - Math.abs(nz) * 0.4) +
        Math.exp(-(nz * nz) / 0.02) * (1 - Math.abs(nx) * 0.4);
      y += t * (cusps * 0.38 - cross * 0.16 - 0.08) * minHalf;
      fissureAo = 1 - Math.min(0.32, cross * 0.3) * t;
    }

    pos.setXYZ(i, x, y, z);

    const cervicalAo = h < 0.22 ? 0.6 + 0.4 * (h / 0.22) : 1.0;
    const proxAo = Math.abs(nx) > 0.82 ? 0.84 + 0.16 * (1 - (Math.abs(nx) - 0.82) / 0.4) : 1.0;
    cols[i * 3] = Math.max(0.45, cervicalAo * proxAo * fissureAo);
    cols[i * 3 + 1] = p.encodedQuad;
    cols[i * 3 + 2] = Math.max(0, Math.min(1, (h - 0.18) / 0.8));
  }

  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------------------------
// Plaque City macro-scale stage
// ---------------------------------------------------------------------------------------------
function signedDistToPlayableBoxes(boxes: readonly AABB2D[], x: number, z: number): number {
  let best = -999;
  for (const b of boxes) {
    const dx = Math.min(x - b.minX, b.maxX - x);
    const dz = Math.min(z - b.minZ, b.maxZ - z);
    const insideMargin = Math.min(dx, dz);
    if (insideMargin > best) best = insideMargin;
  }
  return best;
}

/**
 * Organically sculpted enamel cusp ridge for an interproximal contact wall (replaces boxy pillars).
 * Rounded superellipsoid body sinking into the crown, marginal-ridge crest and gentle cusp lobes.
 */
function sculptContactRidge(w: AABB2D, baseH: number, seed: number, wallScale: number): THREE.BufferGeometry {
  const halfW = Math.max(0.3, (w.maxX - w.minX) * 0.5) * 1.06;
  const halfD = Math.max(0.3, (w.maxZ - w.minZ) * 0.5) * 1.04;
  const halfH = 1.45;
  const longAxisX = halfW >= halfD;
  const geo = new THREE.SphereGeometry(1, 28, 16);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    const h = (uy + 1) * 0.5;
    const rxz = Math.hypot(ux, uz);
    const theta = Math.atan2(uz, ux);
    const c = Math.abs(Math.cos(theta));
    const s = Math.abs(Math.sin(theta));
    const pe = 3.4;
    const k = 1 / Math.pow(Math.pow(c, pe) + Math.pow(s, pe), 1 / pe);
    const radial = Math.pow(rxz, 0.38);
    const taper = 1 - 0.14 * smoothstep(0.45, 1.0, h);

    const x = Math.cos(theta) * k * radial * halfW * taper;
    const z = Math.sin(theta) * k * radial * halfD * taper;
    let y = uy * halfH;

    // Cusp lobes along the long axis + rounded marginal crest across the short axis
    const along = longAxisX ? x / halfW : z / halfD;
    const across = longAxisX ? z / halfD : x / halfW;
    const t = smoothstep(0.25, 1.0, uy);
    y += t * (0.2 * Math.sin(along * Math.PI * 1.6 + seed) + 0.16 * (1 - across * across) - 0.1);

    // Match the loaded model by scaling around the buried foot, before computing normals.
    if (wallScale !== 1) y = (y + halfH) * wallScale - halfH;
    pos.setXYZ(i, x, y, z);
    const ao = h < 0.35 ? 0.55 + 0.45 * (h / 0.35) : 0.98;
    cols[i * 3] = ao;
    cols[i * 3 + 1] = -1;
    cols[i * 3 + 2] = Math.max(0, Math.min(1, (h - 0.3) / 0.7));
  }

  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  geo.translate((w.minX + w.maxX) * 0.5, baseH + halfH * 0.42, (w.minZ + w.maxZ) * 0.5);
  return geo;
}

/** A mounted stage's enamel with another surface or teeth, made ready off the scene. */
export interface StageRestyle {
  /** The new meshes, to compile and upload before they are shown. */
  stand: THREE.Group;
  apply: () => void;
  discard: () => void;
}

export interface CartridgeStageBuild {
  /** Take a fresh copy before disposal, only for the same flat journey. */
  copyTerrain?: (next: WorldCartridge) => StageTerrain | undefined;
  readonly cartridge: WorldCartridge;
  group: THREE.Group;
  dispose: () => void;
  gingivaMaterials: THREE.ShaderMaterial[];
  /**
   * What it takes to show this stage with `material` on its enamel and, given `teeth`, the sculpted walls (and the
   * arch, when `arch`), or null when it already does. For what arrives after the stage was built.
   */
  restyle: (material: THREE.ShaderMaterial, teeth: ToothModels | null, arch: boolean) => StageRestyle | null;
}

/** A rotated plane repeats the same x coordinates in every row. Keep full precision until the final
 * vertex write. The gum has its own width and column count, so sample each plane separately. */
function seamProfile(plane: THREE.PlaneGeometry, seams: readonly number[], width: number): Float64Array {
  const weights = new Float64Array(plane.parameters.widthSegments + 1);
  for (let col = 0; col < weights.length; col++) {
    const x = plane.attributes.position.getX(col);
    for (const sx of seams) weights[col] = Math.max(weights[col], Math.exp(-Math.pow((x - sx) / width, 2)));
  }
  return weights;
}

const WALL_SHADE_REACH = 1.3;

/** Horizontal distances for the walls that can shade this column, including
 * the two sides of a floss gap. Vertical distance still varies down the column. */
function nearbyWalls(walls: readonly AABB2D[], x: number) {
  const nearby: { dx: number; minZ: number; maxZ: number }[] = [];
  for (const w of walls) {
    const dx = x - Math.max(w.minX, Math.min(x, w.maxX));
    if (Math.abs(dx) <= WALL_SHADE_REACH) nearby.push({ dx, minZ: w.minZ, maxZ: w.maxZ });
  }
  return nearby;
}

/** Both planes are sculpted before their first upload. Turn XY into XZ and centre
 * it in one pass. The heights and normals of the blank plane are overwritten. */
function placeStagePlane(plane: THREE.PlaneGeometry, city: WorldCartridge, journey: boolean): void {
  const cx = city.worldWidth * 0.5, cz = city.worldDepth * 0.5;
  if (!journey) {
    plane.rotateX(-Math.PI / 2);
    plane.translate(cx, 0, cz);
    return;
  }
  const p = plane.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    p[i] += cx;
    p[i + 2] = cz - p[i + 1];
  }
}

/** The floor and gum have packed Float32 attributes and indexed triangles.
 * Accumulate area-weighted normals in index order, rounding into the shared
 * vertices after each face just as Three does. Keep its final normalization. */
function shadeStagePlane(plane: THREE.PlaneGeometry, journey: boolean): void {
  if (!journey || !plane.index) {
    plane.computeVertexNormals();
    return;
  }
  const indices = plane.index.array;
  const p = plane.attributes.position.array;
  const n = plane.attributes.normal.array;
  n.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2];
    const vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  plane.normalizeNormals();
  plane.attributes.normal.needsUpdate = true;
}

/** Only these two surfaces survive a replay as independent CPU copies. The
 * session grid, materials, wall models and visibility callbacks are rebuilt. */
export interface StageTerrain {
  readonly cartridge: WorldCartridge;
  readonly floor: THREE.PlaneGeometry;
  readonly gum: THREE.PlaneGeometry;
}

// All inputs to the static surfaces. Map IDs alone don't catch an edited hill,
// a district edge moving the gum seam or an alley changing the wall shading.
function terrainKey(city: WorldCartridge, seams = computeToothSeamsX(city)): string {
  return JSON.stringify([
    city.id, city.hostId, city.worldWidth, city.worldDepth, city.playableMaskBoxes,
    city.wallBoxes, city.interdentalAlleys, city.heightCuspHills, city.marginBands,
    seams,
  ]);
}

function buildStageFloor(cartridge: WorldCartridge, journey: boolean, allWalls: AABB2D[], seams: number[]): THREE.PlaneGeometry {
  const segX = Math.min(144, Math.round(cartridge.worldWidth * 2));
  const segZ = Math.min(96, Math.round(cartridge.worldDepth * 2));

  const crownGeo = new THREE.PlaneGeometry(cartridge.worldWidth, cartridge.worldDepth, segX, segZ);
  placeStagePlane(crownGeo, cartridge, journey);

  const pos = crownGeo.attributes.position;
  const vertCount = pos.count;
  const colors = new Float32Array(vertCount * 3);

  const { heightCuspHills, marginBands } = cartridge;
  let maxHill = 0.25;
  for (const h of heightCuspHills) maxHill = Math.max(maxHill, 0.25 + h.height);

  const crownSeams = seamProfile(crownGeo, seams, 1.5);

  // All vertices in a column share x. On HYDRA-II stages, keep only hills and
  // fissures that can reach it. Filter in map order so overlapping heights add
  // up exactly as they do under the ship.
  crownSeams.forEach((seam, col) => {
    const x = pos.getX(col);
    const walls = nearbyWalls(allWalls, x);
    const hills = journey ? heightCuspHills.filter(h => Math.abs(x - h.cx) <= h.radius) : heightCuspHills;
    const bands = journey
      ? marginBands.filter(({ a, b, radius }) => x >= Math.min(a.x, b.x) - radius && x <= Math.max(a.x, b.x) + radius)
      : marginBands;

    for (let i = col; i < vertCount; i += crownSeams.length) {
      const z = pos.getZ(i);

      let marginDist = signedDistToPlayableBoxes(cartridge.playableMaskBoxes, x, z);
      let y = sampleHillsHeight(hills, x, z);

      // Embrasure pinch: the crown outline necks in at each interproximal seam (scalloped arch)
      if (marginDist < 2.2) marginDist -= 0.95 * seam;

      // Carve anatomical fissure grooves along marginBands
      let fissureAo = 1.0;
      for (let j = 0; j < bands.length; j++) {
        const band = bands[j];
        const dSq = distancePointToSegmentSq2D(x, z, band.a.x, band.a.z, band.b.x, band.b.z);
        const rSq = band.radius * band.radius;
        if (dSq < rSq) {
          const k = 1 - dSq / rSq;
          y -= 0.18 * k;
          fissureAo = Math.min(fissureAo, 1.0 - 0.37 * k);
        }
      }

      // Rounded cervical bevel below the gingiva outside playable boxes
      let edgeAo = 1.0;
      if (marginDist < 0.8) {
        const t = Math.max(0, Math.min(1, (0.8 - marginDist) / 2.2));
        y -= t * t * 2.1;
        edgeAo = 1.0 - 0.32 * t;
      }
      // The crease where the crown tucks under the gum collar gathers shade: a soft band along the rim.
      edgeAo *= 1.0 - 0.3 * (1 - smoothstep(0.5, 1.8, marginDist));

      // Cavity AO near interproximal enamel walls
      let wallAo = 1.0;
      for (let j = 0; j < walls.length; j++) {
        const w = walls[j];
        const dz = z - Math.max(w.minZ, Math.min(z, w.maxZ));
        if (Math.abs(dz) > WALL_SHADE_REACH) continue;
        const d = Math.hypot(w.dx, dz);
        if (d < WALL_SHADE_REACH) wallAo = Math.min(wallAo, 0.46 + 0.54 * (d / WALL_SHADE_REACH));
      }

      pos.setY(i, y);
      const ao = Math.max(0.33, fissureAo * edgeAo * wallAo);
      colors[i * 3] = ao;
      colors[i * 3 + 1] = -1; // not a Brush-Along quadrant tooth
      // Height fraction: cusp tips read pearly-translucent, fissures & cervical bevel dentin-warm
      colors[i * 3 + 2] = Math.max(0, Math.min(1, (y + 0.4) / (maxHill + 0.4)));
    }
  });

  crownGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  shadeStagePlane(crownGeo, journey);
  return crownGeo;
}

function buildStageGum(cartridge: WorldCartridge, flat: boolean, journey: boolean, seams: number[]): THREE.PlaneGeometry {
  // Scalloped coral gingiva bed with interdental papillae at each tooth seam (1 draw call)
  const gumGeo = new THREE.PlaneGeometry(cartridge.worldWidth + 14, cartridge.worldDepth + 14, 96, 48);
  placeStagePlane(gumGeo, cartridge, journey);
  const gumSeams = seamProfile(gumGeo, seams, 1.35);
  const gPos = gumGeo.attributes.position;
  const gCols = new Float32Array(gPos.count * 3);
  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i);
    const z = gPos.getZ(i);
    const marginDist = signedDistToPlayableBoxes(cartridge.playableMaskBoxes, x, z);
    const papilla = gumSeams[i % gumSeams.length];
    const collar = Math.exp(-Math.pow((marginDist + 0.5) / 1.6, 2));
    const collarWave = collar * (0.62 + 0.75 * papilla);
    const outerFalloff = marginDist < -2.0 ? Math.max(-2.6, (marginDist + 2.0) * 0.28) : 0;
    const insideDip = marginDist > 0.6 ? -1.4 : 0;
    let crest = -0.15 + collarWave + outerFalloff + insideDip;
    // Adjoining masks put a second gum crest across east–west bridges.
    // Dip the seam under the floss, leaving the outer collar alone.
    if (flat && (cartridge.hostId === 'geyser_reef' || cartridge.hostId === 'prism_vault') && crest > 0.1) {
      for (const { endpointA: a, endpointB: b } of cartridge.interdentalAlleys) {
        if (a.z !== b.z) continue;
        const dz = Math.abs(z - a.z);
        if (dz < 4.6 && Math.abs(x - (a.x + b.x) / 2) < 1) {
          // Rise again under the tall divider, past the two low teeth.
          crest = 0.1 + (crest - 0.1) * smoothstep(3.4, 4.6, dz);
          break;
        }
      }
    }
    gPos.setY(i, crest);
    // Shade deepens down the collar's inner slope, darkest in the crease where it meets the crown.
    gCols[i * 3] = 0.96 - 0.44 * smoothstep(-0.45, 0.6, marginDist);
    gCols[i * 3 + 1] = Math.min(1, collar * (0.6 + 0.4 * papilla));
    gCols[i * 3 + 2] = 0;
  }
  gumGeo.setAttribute('color', new THREE.BufferAttribute(gCols, 3));
  shadeStagePlane(gumGeo, journey);
  return gumGeo;
}

export function buildCartridgeStageGroup(
  cartridge: WorldCartridge,
  enamelMaterial: THREE.ShaderMaterial,
  /** The flat game's sculpted teeth, for the walls and the arch round the board; without them, the drawn ridges. */
  teeth: ToothModels | null = null,
  /** The arch round the board needs the stage's own shader: the shared one would show the board's plaque on it. */
  arch = true,
  view: 'flat' | 'quest' = 'quest',
  /** A single-use copy from the stage leaving the scene. */
  replay?: StageTerrain
): CartridgeStageBuild {
  // Frame the canal lanes only in the flat game. Quest has its own viewpoint.
  const flat = view === 'flat';
  const journey = flat && bonusCityIndex(cartridge.id) >= 0;
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];

  const previous = journey && replay?.cartridge === cartridge ? replay : null;
  const allWalls = [...cartridge.wallBoxes, ...buildAlleyWalls(cartridge)];
  const seams = computeToothSeamsX(cartridge);
  const crownGeo = previous?.floor ?? buildStageFloor(cartridge, journey, allWalls, seams);
  disposables.push(crownGeo);
  const floor = new THREE.Mesh(crownGeo, enamelMaterial);
  if (journey) limitStageRows(floor);
  group.add(floor);

  // Sculpted rounded enamel contact ridges merged into 1 draw call
  const sculpted = (models: ToothModels, withArch: boolean) => {
    const places = stageCrownPlaces(cartridge, flat).filter((p) => withArch || p.encodedQuad !== STAGE_RIM_FLAG);
    if (!journey) return { geometry: buildModelCrowns(places, models), parts: null };
    const ordered = places.map((p, i) => ({ ...p, toothId: i + 1 })).sort((a, b) => a.x - b.x);
    const geometry = buildModelCrowns(ordered, models);
    const parts = ordered.map((p) => {
      const half = new THREE.Vector3(p.halfW, p.halfH, p.halfD);
      const bounds = new THREE.Box3(half.clone().negate(), half);
      bounds.applyMatrix4(new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z));
      return { bounds, count: models.get(p.model)!.indices.length };
    });
    return { geometry, parts };
  };
  const initial = teeth && sculpted(teeth, arch);
  let wallGeo = initial?.geometry ?? null;
  if (!wallGeo && allWalls.length > 0) {
    const ridgeGeos = allWalls.map((w, idx) =>
      sculptContactRidge(w, sampleTerrainHeight(cartridge, (w.minX + w.maxX) * 0.5, (w.minZ + w.maxZ) * 0.5),
        idx * 1.7, flat ? flatWallScale(cartridge, w) : 1)
    );
    // Numbered like the sculpted crowns, so the stage's own surface draws them as teeth, not as gum under the rows.
    wallGeo = mergeBufferGeometriesSimple(ridgeGeos, ridgeGeos.map((_g, i) => i));
    for (const g of ridgeGeos) g.dispose();
  }
  let walls = wallGeo ? new THREE.Mesh(wallGeo, enamelMaterial) : null;
  if (walls && initial?.parts) limitStageDraw(walls, initial.parts);
  if (walls) group.add(walls);
  /** What the walls are drawn from now: the teeth (null: drawn ridges) and whether the arch is among them. */
  let worn = { teeth, arch: !!teeth && arch };

  const restyle = (material: THREE.ShaderMaterial, models: ToothModels | null, withArch: boolean): StageRestyle | null => {
    const next = models ? { teeth: models, arch: withArch } : worn;
    const newGeometry = next.teeth !== worn.teeth || next.arch !== worn.arch;
    if (!newGeometry && floor.material === material) return null;
    const replacement = newGeometry && next.teeth ? sculpted(next.teeth, next.arch) : null;
    const geometry = replacement?.geometry ?? walls?.geometry ?? null;
    const stand = new THREE.Group();
    stand.add(new THREE.Mesh(crownGeo, material));
    if (geometry) stand.add(new THREE.Mesh(geometry, material));
    return {
      stand,
      apply: () => {
        floor.material = material;
        if (geometry) {
          if (!walls) group.add((walls = new THREE.Mesh(geometry, material)));
          if (walls.geometry !== geometry) walls.geometry.dispose();
          walls.geometry = geometry;
          walls.material = material;
          if (replacement?.parts) limitStageDraw(walls, replacement.parts);
        }
        worn = next;
      },
      discard: () => {
        if (newGeometry) geometry?.dispose();
      },
    };
  };

  const gumGeo = previous?.gum ?? buildStageGum(cartridge, flat, journey, seams);
  const gumMat = createGingivaMaterial(cartridge.palette.gingivaHex);
  disposables.push(gumGeo, gumMat);
  // The walls' geometry can be swapped by `restyle`, so the one worn at the end is the one to free.
  disposables.push({ dispose: () => walls?.geometry.dispose() });
  const gum = new THREE.Mesh(gumGeo, gumMat);
  if (journey) limitStageRows(gum);
  group.add(gum);

  const key = journey ? terrainKey(cartridge, seams) : null;
  return {
    group,
    cartridge,
    copyTerrain: key === null ? undefined : (next) => {
      if (next !== cartridge || terrainKey(next) !== key) return;
      const floor = crownGeo.clone();
      const gum = gumGeo.clone();
      // A camera pass can temporarily narrow either draw range.
      floor.setDrawRange(0, Infinity);
      gum.setDrawRange(0, Infinity);
      return { cartridge, floor, gum };
    },
    gingivaMaterials: [gumMat],
    restyle,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Pocket Smooth Bask Companion Arch
// ---------------------------------------------------------------------------------------------
export interface CompanionToothFrame {
  index: number;
  kind: ToothKind;
  /** Crown center in WORLD space. */
  center: THREE.Vector3;
  halfW: number;
  halfD: number;
  halfH: number;
  /** Rotation about +Y mapping local X → arch tangent and local +Z → labial normal. */
  yaw: number;
}

/**
 * Vertical mirror plane (arch-local Y) used to invert the lower arch into the upper maxillary arch,
 * matching `CompanionArchNodes.upperMirrorY` in the native Apple renderer.
 */
export const COMPANION_UPPER_MIRROR_Y = 3.2;

/** Base world origin of the Companion Arch (matches `ProceduralMeshBuilder` `rootOrigin`). */
export const COMPANION_ARCH_ORIGIN = { x: 32, y: 0.4, z: 16 } as const;

export interface CompanionArchBuild {
  group: THREE.Group;
  /** True 3D inverted maxillary upper arch for Brush-Along cutaway views & full-mouth orientation. */
  upperGroup: THREE.Group;
  /** World-space point the mouth "opens" around: just above and behind the lower molars. */
  jawHinge: THREE.Vector3;
  /** Vertical jaw separation that clears the central incisal edges with a clean open-mouth gap. */
  incisorClearanceY: number;
  teethMesh: THREE.Mesh;
  gingivaMaterial: THREE.ShaderMaterial;
  upperEnamelMaterial: THREE.ShaderMaterial;
  upperGingivaMaterial: THREE.ShaderMaterial;
  teeth: CompanionToothFrame[];
  /** Puts the sculpted teeth in place of the built-up crowns, in both jaws, at the same places and sizes. */
  setToothModels: (models: ToothModels) => void;
  dispose: () => void;
}

/**
 * Mirrors a BufferGeometry vertically across `y = mirrorY`, flipping normal Y and reversing
 * triangle winding so front faces remain outward-facing CCW for accurate 3D cutaway shading.
 */
function mirrorGeometryVertically(source: THREE.BufferGeometry, mirrorY: number): THREE.BufferGeometry {
  const geo = source.clone();
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, mirrorY - pos.getY(i));
  }
  pos.needsUpdate = true;

  const norm = geo.getAttribute('normal');
  if (norm) {
    for (let i = 0; i < norm.count; i++) {
      norm.setY(i, -norm.getY(i));
    }
    norm.needsUpdate = true;
  }

  if (geo.index) {
    const idx = geo.index;
    for (let t = 0; t + 2 < idx.count; t += 3) {
      const b = idx.getX(t + 1);
      const c = idx.getX(t + 2);
      idx.setX(t + 1, c);
      idx.setX(t + 2, b);
    }
    idx.needsUpdate = true;
  } else {
    const attrs = Object.values(geo.attributes);
    for (const attr of attrs) {
      const itemSize = attr.itemSize;
      const arr = attr.array as Float32Array;
      for (let t = 0; t + 2 < attr.count; t += 3) {
        const o1 = (t + 1) * itemSize;
        const o2 = (t + 2) * itemSize;
        for (let k = 0; k < itemSize; k++) {
          const tmp = arr[o1 + k];
          arr[o1 + k] = arr[o2 + k];
          arr[o2 + k] = tmp;
        }
      }
      attr.needsUpdate = true;
    }
  }
  return geo;
}

/** The upper jaw's crowns: the lower ones mirrored, their quadrants swapped to upper left (1) and upper right (0). */
function upperCrowns(lower: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = mirrorGeometryVertically(lower, COMPANION_UPPER_MIRROR_Y);
  const colors = geo.getAttribute('color');
  for (let i = 0; i < colors.count; i++) {
    const lowerQuad = Math.floor(colors.getY(i) * 4.0 + 0.01);
    if (lowerQuad === 2) colors.setY(i, (1 + 0.5) / 4.0);
    else if (lowerQuad === 3) colors.setY(i, (0 + 0.5) / 4.0);
  }
  colors.needsUpdate = true;
  return geo;
}

const ARCH_RX = 9.6;
const ARCH_RZ = 8.4;
const ARCH_Z_OFFSET = -1.6;
const ARCH_T_MAX = Math.PI * 0.62;

function archPoint(t: number): { x: number; z: number; tx: number; tz: number } {
  const x = Math.sin(t) * ARCH_RX;
  const z = Math.cos(t) * ARCH_RZ + ARCH_Z_OFFSET;
  const dx = Math.cos(t) * ARCH_RX;
  const dz = -Math.sin(t) * ARCH_RZ;
  const len = Math.hypot(dx, dz) || 1;
  return { x, z, tx: dx / len, tz: dz / len };
}

/** Builds a dense arc-length table so crowns can be packed contiguously along the arch. */
function buildArcTable(samples = 720): { ts: Float64Array; lens: Float64Array; total: number } {
  const ts = new Float64Array(samples + 1);
  const lens = new Float64Array(samples + 1);
  let acc = 0;
  let prev = archPoint(-ARCH_T_MAX);
  for (let i = 0; i <= samples; i++) {
    const t = -ARCH_T_MAX + (2 * ARCH_T_MAX * i) / samples;
    const p = archPoint(t);
    if (i > 0) acc += Math.hypot(p.x - prev.x, p.z - prev.z);
    ts[i] = t;
    lens[i] = acc;
    prev = p;
  }
  return { ts, lens, total: acc };
}

function tAtArcLength(table: ReturnType<typeof buildArcTable>, s: number): number {
  const { ts, lens } = table;
  if (s <= 0) return ts[0];
  if (s >= table.total) return ts[ts.length - 1];
  let lo = 0;
  let hi = lens.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lens[mid] < s) lo = mid;
    else hi = mid;
  }
  const u = (s - lens[lo]) / Math.max(1e-9, lens[hi] - lens[lo]);
  return ts[lo] + (ts[hi] - ts[lo]) * u;
}

/**
 * Builds the curved 14-tooth anatomical Companion Arch: contiguous incisors, canines, bicuspid
 * premolars and 4-cusp molars packed by arc length with tight proximal contacts, rising from a
 * scalloped gingival collar with pointed interdental papillae.
 * 1 merged enamel draw call + 1 sculpted gingiva draw call.
 */
export function buildCompanionArchGroup(
  enamelMaterial: THREE.ShaderMaterial,
  upperEnamelMaterial?: THREE.ShaderMaterial
): CompanionArchBuild {
  const group = new THREE.Group();
  group.position.set(COMPANION_ARCH_ORIGIN.x, COMPANION_ARCH_ORIGIN.y, COMPANION_ARCH_ORIGIN.z);
  group.updateMatrixWorld(true);

  // Relative real-world crown proportions (mm), from midline → distal on each side
  const halfArchKinds: Array<{ kind: ToothKind; w: number; d: number; h: number }> = [
    { kind: 'centralIncisor', w: 8.6, d: 7.0, h: 10.4 },
    { kind: 'lateralIncisor', w: 6.6, d: 6.2, h: 9.2 },
    { kind: 'canine', w: 7.6, d: 8.0, h: 10.2 },
    { kind: 'premolar', w: 7.0, d: 9.0, h: 8.4 },
    { kind: 'premolar', w: 6.6, d: 9.0, h: 7.8 },
    { kind: 'molar', w: 10.2, d: 11.0, h: 7.4 },
    { kind: 'molar', w: 9.2, d: 10.6, h: 7.0 },
  ];
  const ordered = [...halfArchKinds].reverse().concat(halfArchKinds); // left molar (screen left, as in a mirror) → right molar
  const totalMm = ordered.reduce((acc, t) => acc + t.w, 0);
  const table = buildArcTable();
  const contactGap = 0.015;
  const mmToU = (table.total - contactGap * ordered.length) / totalMm;

  const toothGeos: THREE.BufferGeometry[] = [];
  const teeth: CompanionToothFrame[] = [];
  const places: CrownPlace[] = [];
  const contactArcPositions: number[] = [];
  const toothArcSpans: Array<{ s0: number; s1: number; halfD: number }> = [];

  let cursor = contactGap * 0.5;
  for (let ti = 0; ti < ordered.length; ti++) {
    const spec = ordered[ti];
    const width = spec.w * mmToU;
    const sCenter = cursor + width * 0.5;
    const t = tAtArcLength(table, sCenter);
    const ap = archPoint(t);

    const halfW = width * 0.5 * 1.02; // slight overlap → tight proximal contacts
    const halfD = spec.d * mmToU * 0.5 * 0.92;
    const halfH = spec.h * mmToU * 0.5 * 1.05;

    // Bathroom-mirror convention: screen-left is the patient's left. The first half of the arch
    // sits on screen-left, so on this lower arch it is quadrant 2 (lower-left), the rest quadrant 3.
    const quadIdx = ti < ordered.length / 2 ? 2 : 3;
    const geo = sculptCrownGeometry({
      kind: spec.kind,
      halfW,
      halfD,
      halfH,
      encodedQuad: (quadIdx + 0.5) / 4.0,
      seed: ti * 0.37,
    });

    const yaw = Math.atan2(-ap.tz, ap.tx);
    geo.rotateY(yaw);
    // Neck (h≈0.18 → y≈-0.64·halfH) sits at the gingival zenith (~0.62)
    const centerY = 0.62 + 0.64 * halfH;
    geo.translate(ap.x, centerY, ap.z);
    toothGeos.push(geo);
    places.push({
      model: spec.kind === 'centralIncisor' || spec.kind === 'lateralIncisor' ? 'incisor' : spec.kind,
      x: ap.x,
      y: centerY,
      z: ap.z,
      halfW,
      halfD,
      halfH,
      yaw,
      encodedQuad: (quadIdx + 0.5) / 4.0,
    });

    teeth.push({
      index: ti,
      kind: spec.kind,
      center: new THREE.Vector3(ap.x, centerY, ap.z).applyMatrix4(group.matrixWorld),
      halfW,
      halfD,
      halfH,
      yaw,
    });

    toothArcSpans.push({ s0: cursor, s1: cursor + width, halfD });
    if (ti > 0) contactArcPositions.push(cursor - contactGap * 0.5);
    cursor += width + contactGap;
  }

  const mergedTeeth = mergeBufferGeometriesSimple(
    toothGeos,
    toothGeos.map((_, i) => i)
  );
  for (const tg of toothGeos) tg.dispose();
  const teethMesh = new THREE.Mesh(mergedTeeth, enamelMaterial);
  group.add(teethMesh);

  const gumGeo = buildScallopedGingivaCollar(table, toothArcSpans, contactArcPositions);
  const gumMat = createGingivaMaterial(0xe7858f);
  gumMat.uniforms.uMouthLook.value = 1;
  group.add(new THREE.Mesh(gumGeo, gumMat));

  // Upper arch: true 3D inverted crowns (mirrored across COMPANION_UPPER_MIRROR_Y) with
  // quadrant codes swapped to upper-left (1) / upper-right (0), enabling full cutaway angles.
  const upperTeethMesh = new THREE.Mesh(upperCrowns(mergedTeeth));
  const upperGumGeo = mirrorGeometryVertically(gumGeo, COMPANION_UPPER_MIRROR_Y);
  const ownedUpperEnamel = !upperEnamelMaterial;
  const upperEnamelMat =
    upperEnamelMaterial ??
    new THREE.ShaderMaterial({
      vertexColors: true,
      uniforms: { ...enamelMaterial.uniforms, uJawDim: { value: 1.0 } },
      vertexShader: enamelMaterial.vertexShader,
      fragmentShader: enamelMaterial.fragmentShader,
    });
  const upperGumMat = new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: { ...gumMat.uniforms, uJawDim: { value: 1.0 } },
    vertexShader: GINGIVA_VERT,
    fragmentShader: GINGIVA_FRAG,
  });

  const upperGroup = new THREE.Group();
  upperGroup.position.set(COMPANION_ARCH_ORIGIN.x, COMPANION_ARCH_ORIGIN.y, COMPANION_ARCH_ORIGIN.z);
  upperGroup.visible = false;
  upperTeethMesh.material = upperEnamelMat;
  upperGroup.add(upperTeethMesh);
  upperGroup.add(new THREE.Mesh(upperGumGeo, upperGumMat));

  mergedTeeth.computeBoundingBox();
  const bb = mergedTeeth.boundingBox!;
  const jawHinge = new THREE.Vector3(0, bb.max.y, bb.min.z + 0.7).applyMatrix4(group.matrixWorld);
  const incisorClearanceY = Math.max(3.9, 2 * bb.max.y - COMPANION_UPPER_MIRROR_Y + 0.75);

  return {
    group,
    upperGroup,
    jawHinge,
    incisorClearanceY,
    teethMesh,
    gingivaMaterial: gumMat,
    upperEnamelMaterial: upperEnamelMat,
    upperGingivaMaterial: upperGumMat,
    teeth,
    setToothModels: (models) => {
      const lower = buildModelCrowns(places, models);
      const upper = upperCrowns(lower);
      teethMesh.geometry.dispose();
      upperTeethMesh.geometry.dispose();
      teethMesh.geometry = lower;
      upperTeethMesh.geometry = upper;
    },
    dispose: () => {
      teethMesh.geometry.dispose();
      upperTeethMesh.geometry.dispose();
      gumGeo.dispose();
      upperGumGeo.dispose();
      gumMat.dispose();
      upperGumMat.dispose();
      if (ownedUpperEnamel) upperEnamelMat.dispose();
    },
  };
}

/**
 * Sweeps a gingival cross-section along the arch. The crest rises into pointed interdental papillae
 * at every proximal contact and dips to a rounded zenith over each crown's labial center, hugging
 * the cervical necks; the collar tapers closed behind the last molars.
 */
function buildScallopedGingivaCollar(
  table: ReturnType<typeof buildArcTable>,
  spans: Array<{ s0: number; s1: number; halfD: number }>,
  contacts: number[]
): THREE.BufferGeometry {
  const along = 220;
  // Cross-section: [outward offset factor (relative to local neck depth), height key]
  const profile: Array<[number, 'base' | 'mid' | 'crestOuter' | 'crest' | 'inner']> = [
    [2.35, 'base'],
    [2.0, 'mid'],
    [1.42, 'crestOuter'],
    [1.06, 'crest'],
    [0.7, 'inner'],
    [0.0, 'inner'],
    [-0.7, 'inner'],
    [-1.06, 'crest'],
    [-1.42, 'crestOuter'],
    [-2.0, 'mid'],
    [-2.35, 'base'],
  ];
  const rows = profile.length;
  const extra = 1.6; // collar continues past the last molars and closes
  const sStart = -extra;
  const sEnd = table.total + extra;

  const positions = new Float32Array((along + 1) * rows * 3);
  const colors = new Float32Array((along + 1) * rows * 3);

  for (let a = 0; a <= along; a++) {
    const s = sStart + ((sEnd - sStart) * a) / along;
    const sClamped = Math.max(0, Math.min(table.total, s));
    const t = tAtArcLength(table, sClamped);
    const ap = archPoint(t);
    const nx = -ap.tz;
    const nz = ap.tx;

    // Half the gap between two teeth, so a slice that falls into it (or just past the last tooth) still has a tooth:
    // without this it took the default depth and stuck out as a pointed tip.
    const reach = 0.0076;

    // Local neck depth (eased from tooth to tooth, so the ridge's edge has no steps) & distance to nearest contact (papilla) vs crown center (zenith)
    let neckD = 0.9;
    let zenith = 0;
    for (const sp of spans) {
      if (sClamped >= sp.s0 - reach && sClamped <= sp.s1 + reach) {
        const u = Math.max(0, Math.min(1, (sClamped - sp.s0) / Math.max(1e-6, sp.s1 - sp.s0)));
        const next = spans[spans.indexOf(sp) + (u < 0.5 ? -1 : 1)] ?? sp;
        const away = Math.abs(u - 0.5); // 0 at the middle of the tooth, 0.5 where it meets the next
        neckD = (sp.halfD + (next.halfD - sp.halfD) * smoothstep(0, 1, away)) * 0.78;
        zenith = Math.sin(Math.PI * u);
        break;
      }
    }
    let rootU = 0;
    for (const sp of spans) {
      if (sClamped >= sp.s0 - reach && sClamped <= sp.s1 + reach) {
        rootU = Math.max(0, Math.min(1, (sClamped - sp.s0) / Math.max(1e-6, sp.s1 - sp.s0)));
        break;
      }
    }
    let papilla = 0;
    for (const cs of contacts) papilla = Math.max(papilla, Math.exp(-Math.pow((sClamped - cs) / 0.32, 2)));

    // Behind the last molars the ridge runs on along the arch and rounds off to a closed end.
    const past = s < 0 ? s : s > table.total ? s - table.total : 0;
    const endShare = Math.min(1, Math.abs(past) / extra);
    const endFade = Math.sqrt(Math.max(0, 1 - endShare * endShare));
    const endScale = endFade;
    const px = ap.x + ap.tx * past;
    const pz = ap.z + ap.tz * past;

    const crestY = 0.66 + 0.5 * papilla - 0.08 * zenith;
    for (let r = 0; r < rows; r++) {
      const [factor, key] = profile[r];
      const rootOut = key === 'mid' ? 1 + 0.07 * Math.sin(Math.PI * rootU) : 1;
      const off = factor * neckD * endScale * rootOut;
      let y: number;
      let ao = 0.95;
      let marginal = 0;
      if (key === 'base') {
        y = -0.55;
        ao = 0.78;
      } else if (key === 'mid') {
        y = 0.05 + 0.1 * papilla;
      } else if (key === 'crestOuter') {
        y = crestY - 0.32;
        marginal = 0.45;
      } else if (key === 'crest') {
        y = crestY;
        marginal = 1;
      } else {
        y = crestY - 0.06;
        ao = 0.48; // sulcus shadow where enamel emerges
        marginal = 1;
      }
      // Jugae alveolares: gentle root-eminence bulges over each root, shallow grooves between roots
      if (key === 'mid' || key === 'base') {
        const rootBulge = 0.5 + 0.5 * Math.sin(Math.PI * rootU);
        if (key === 'mid') y += 0.07 * rootBulge * endFade - 0.03 * papilla;
      }
      y = -0.55 + (y + 0.55) * endFade;
      const idx = (a * rows + r) * 3;
      positions[idx] = px + nx * off;
      positions[idx + 1] = y;
      positions[idx + 2] = pz + nz * off;
      colors[idx] = ao;
      colors[idx + 1] = marginal;
      colors[idx + 2] = 0;
    }
  }

  const indices: number[] = [];
  for (let a = 0; a < along; a++) {
    for (let r = 0; r < rows - 1; r++) {
      const i0 = a * rows + r;
      const i1 = i0 + 1;
      const i2 = i0 + rows;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
