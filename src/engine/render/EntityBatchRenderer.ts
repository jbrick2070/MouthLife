import {
  pickAcidPoolTint,
  pickAlleyReticleTint,
  pickBridgeTint,
  pickColonyBeaconTint,
  pickColonyRestoredTint,
  pickSpringTint,
  pickSucroseTint,
  pickSupplyBeaconTint,
} from './landmarkContrast';
import * as THREE from 'three';
import {
  BRUSH_BASE_ARC_RAD,
  BRUSH_BASE_RADIUS,
  BRUSH_BASS_ARC_RAD,
  MAX_PARTICLES_ULTRA,
  PROBE_RADIUS,
  QUALITY_TIER_SPECS,
  SITE_RESTORE_CLEAN_RATIO,
  SMOOTH_BASK_THRESHOLD,
  SURGE_MAX,
} from '../../config/gameConfig';
import type { CanvasViewport } from '../canvasViewport';
import { findNearestZipMouth, groundUnder, resolveCircleCollisions, sampleTerrainHeight, zipHeading } from '../physics/CollisionSystem';
import { showInstances } from './instanceUploads';
import { isDepthZip, zipLandingOpacity } from './brushCamera';
import type { WorldSession } from '../sim/WorldSession';
import type { AppMode, QualityTier, WorldCartridge } from '../types';
import { mergeBufferGeometriesSimple } from './CartridgeMeshBuilder';
import type { CompactShip, SpriteModels } from './models/spriteModels';
import { COLONY_TINT, COMPACT_SPRITES, type CompactSprite, GERM_CLEARANCE, GERM_RADIUS, SUGAR_TINT } from './models/spriteSizes';
import { hydraIIGeometry, hydraIIMesh, hydraInlays, type HydraInlays } from './models/hydraII';
import { NO_SUN_SHADOW, SUN_DEPTH_MATERIAL, SUN_DEPTH_MATERIAL_OPTIONS } from './SunShadowPass';
import { acidPuddleGeometry, acidPuddleMaterial, setAcidHills } from './models/acidPuddle';
import { BEACON_GEM_RADIUS, buildOrbitRing, gemGeometry, lensGeometry, lensMaterial, orbitMaterial, SITE_GEM_RADIUS, strandGeometry, whitened } from './models/stageGems';

interface ParticleSlot {
  active: boolean;
  ambient: boolean;
  /** A Reduce Motion burst: a soft glow that fades where it is, no flight and no fall. */
  still: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

interface ShardSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  spin: number;
  age: number;
  life: number;
  size: number;
  floorY: number;
}

const MAX_SHARDS = 48;

/** How far a rolling germ has turned, and where it was last drawn. */
interface GermRoll {
  x: number;
  z: number;
  angle: number;
  heading: number;
}

/** White with a little of a city's colour in it, mixed as the app mixes it (in sRGB). */
function tintOver(out: THREE.Color, hex: number, amount: number): THREE.Color {
  const part = (shift: number): number => 1 - amount + (amount * ((hex >> shift) & 0xff)) / 255;
  return out.setRGB(part(16), part(8), part(0), THREE.SRGBColorSpace);
}

// ---------------------------------------------------------------------------------------------
// Shared single-pass lit prop shader (instancing + optional vertex colors, pearlescent
// iridescence & emissive glow) — zero extra passes, zero shadow maps.
// ---------------------------------------------------------------------------------------------
const LIT_PROP_VERT = /* glsl */ `
  #ifdef HYDRA_PARTS
    attribute float aProbePart;
    uniform float uRingSpin;
    uniform float uCoreScale;
    varying float vProbePart;

    mat2 spinRing(float angle) {
      return mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
    }
  #endif

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vInstColor;
  void main() {
    vInstColor = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vInstColor *= instanceColor;
    #endif
    #ifdef USE_COLOR
      vInstColor *= color;
    #endif

    vec4 localPos = vec4(position, 1.0);
    vec3 localNorm = normal;
    #ifdef HYDRA_PARTS
      vProbePart = aProbePart;
      if (aProbePart == 3.0) {
        localPos.xyz = position * uCoreScale + vec3(0.24, 0.30, 0.0);
      } else if (aProbePart > 0.0) {
        mat2 spin = spinRing(uRingSpin * (aProbePart == 1.0 ? 1.0 : -1.35));
        localPos.yz = spin * localPos.yz;
        localNorm.yz = spin * localNorm.yz;
        localPos.xyz += vec3(-0.78, 0.02, 0.0);
      }
    #endif
    #ifdef USE_INSTANCING
      localPos = instanceMatrix * localPos;
      localNorm = mat3(instanceMatrix) * localNorm;
    #endif
    vec4 wp = modelMatrix * localPos;
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * localNorm);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const LIT_PROP_FRAG = /* glsl */ `
  #ifdef HYDRA_PARTS
    uniform vec3 uCoreColor;
    varying float vProbePart;
  #endif

  uniform vec3 uBaseColor;
  uniform float uOpacity;
  uniform float uIridescence;
  uniform float uEmissive;
  uniform float uAsWritten;
  uniform float uTime;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vInstColor;
  void main() {
    #ifdef HYDRA_PARTS
      if (vProbePart > 2.5) {
        gl_FragColor = linearToOutputTexel(vec4(uCoreColor, 1.0));
        return;
      }
    #endif

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(vec3(0.42, 0.85, 0.38));
    vec3 H = normalize(L + V);
    float NdotV = max(dot(N, V), 0.0);
    float wrap = max(0.0, (dot(N, L) + 0.5) / 1.5);
    float spec = pow(max(dot(N, H), 0.0), 46.0) * 0.65;
    float rim = pow(1.0 - NdotV, 2.5) * 0.38;
    vec3 albedo = uBaseColor * vInstColor;
    // the flat game's stages: the city's colours as written in its palette, as the app has them (this shader's
    // output is not converted, and the colours reach it as linear light: dark and over-vivid)
    if (uAsWritten > 0.5) albedo = pow(max(albedo, vec3(0.0)), vec3(1.0 / 2.2));
    vec3 col = albedo * (0.38 + 0.72 * wrap) + vec3(0.88, 0.98, 1.0) * (spec + rim);
    if (uIridescence > 0.0) {
      float f = 1.0 - NdotV;
      vec3 irid = 0.5 + 0.5 * cos(6.2831 * (f * 1.4 + vec3(0.0, 0.33, 0.67)) + uTime * 0.7);
      col = mix(col, col * 0.55 + irid * 0.75, uIridescence * (0.35 + 0.65 * f));
    }
    col += albedo * uEmissive;
    gl_FragColor = vec4(col, uOpacity);
  }
`;

export function createCrystalLitMaterial(
  colorHex = 0xffffff,
  opacity = 1.0,
  opts: { vertexColors?: boolean; iridescence?: number; emissive?: number } = {}
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: opacity < 0.999,
    vertexColors: Boolean(opts.vertexColors),
    uniforms: {
      uBaseColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uIridescence: { value: opts.iridescence ?? 0 },
      uEmissive: { value: opts.emissive ?? 0 },
      uAsWritten: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: LIT_PROP_VERT,
    fragmentShader: LIT_PROP_FRAG,
  });
}

// Faceted refractive sucrose crystal shader: flat facets, dispersion fringes & inner sparkle.
const CRYSTAL_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vInstColor;
  float h31(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(vec3(0.42, 0.85, 0.38));
    vec3 L2 = normalize(vec3(-0.52, 0.65, -0.55));
    float NdotV = max(dot(N, V), 0.0);
    float facet = h31(floor(N * 7.0));
    vec3 R = reflect(-V, N);
    vec3 T = refract(-V, N, 0.66);
    float caustic = pow(max(dot(T, L), 0.0), 5.0);
    float glint = pow(max(dot(R, L), 0.0), 42.0) + pow(max(dot(R, L2), 0.0), 36.0) * 0.65;
    vec3 disp = 0.5 + 0.5 * cos(6.2831 * (dot(T, vec3(0.3, 0.6, 0.2)) * 2.4 + vec3(0.0, 0.33, 0.67) + uTime * 0.25));
    vec3 body = vInstColor * (0.42 + 0.52 * facet);
    vec3 col = body + disp * (0.28 + 0.52 * caustic) * (1.0 - NdotV * 0.4);
    col += vec3(1.0) * glint * 2.1;
    col += vec3(1.0, 0.88, 0.96) * pow(1.0 - NdotV, 2.6) * 0.72;
    float twinkle = smoothstep(0.86, 0.98, fract(facet * 19.0 + uTime * 1.35 + dot(vWorldPos, vec3(0.7, 1.1, 0.5))));
    col += vec3(1.0, 0.98, 1.0) * twinkle * 0.85;
    gl_FragColor = vec4(col, 0.95);
  }
`;

/** What the score screen lists in place of the things it leaves off: one list for every frame. */
const NONE: readonly never[] = Object.freeze([]);

// The flat game's sparks and motes: soft round lights that face the camera. Each instance gives the middle and
// the size; its turn is ignored.
const SPARK_VERT = /* glsl */ `
  varying vec2 vQ;
  varying vec3 vCol;
  void main() {
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vQ = position.xy * 2.0;
    mv.xy += vQ * 0.3 * length(instanceMatrix[0].xyz);
    gl_Position = projectionMatrix * mv;
    #ifdef USE_INSTANCING_COLOR
      vCol = instanceColor;
    #else
      vCol = vec3(1.0);
    #endif
  }
`;

const SPARK_FRAG = /* glsl */ `
  varying vec2 vQ;
  varying vec3 vCol;
  void main() {
    float r2 = dot(vQ, vQ);
    if (r2 >= 1.0) discard;
    // A bright heart and a faint skirt, 1 at the very middle: never brighter than the spark's own colour.
    float light = 0.65 * (1.0 - smoothstep(0.2, 0.6, sqrt(r2))) + 0.35 * (1.0 - r2) * (1.0 - r2);
    // Into the screen's colours first, then dimmed: the other way round the disc comes out wide and pale.
    gl_FragColor = vec4(linearToOutputTexel(vec4(vCol, 1.0)).rgb * light, light);
  }
`;

// Taut glowing C-curve floss filament: a strip bent in the vertex shader (no per-frame geometry).
const FLOSS_VERT = /* glsl */ `
  uniform vec3 uA;
  uniform vec3 uB;
  uniform float uBend;
  uniform float uWidth;
  uniform float uTime;
  varying float vSide;
  varying float vT;
  void main() {
    float t = position.x + 0.5;
    vec3 ab = uB - uA;
    vec3 dir = normalize(ab);
    vec3 side = normalize(cross(dir, vec3(0.0, 1.0, 0.0)));
    float c = sin(3.14159 * t);
    vec3 p = uA + ab * t + side * c * uBend;
    p.y += c * 0.22 + sin(t * 46.0 - uTime * 38.0) * 0.018 * (1.0 - abs(uBend));
    vec3 tangent = normalize(dir * length(ab) + side * cos(3.14159 * t) * 3.14159 * uBend);
    vec3 toCam = normalize(cameraPosition - p);
    vec3 wdir = normalize(cross(tangent, toCam));
    p += wdir * position.y * uWidth;
    vSide = position.y * 2.0;
    vT = t;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;
const FLOSS_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;
  varying float vSide;
  varying float vT;
  void main() {
    float core = exp(-pow(vSide * 3.2, 2.0));
    float halo = exp(-pow(vSide * 1.3, 2.0)) * 0.45;
    float pulse = 0.75 + 0.25 * sin(vT * 30.0 - uTime * 24.0);
    vec3 col = mix(vec3(0.25, 0.85, 1.0), vec3(1.0), core) * (core + halo) * pulse;
    gl_FragColor = vec4(col, uOpacity * (core + halo));
  }
`;

function createRadialShadowTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const d = Math.min(1, Math.hypot(dx, dy));
      const alpha = Math.pow(1 - d, 2.2) * 0.42;
      const idx = (y * size + x) * 4;
      data[idx] = 4;
      data[idx + 1] = 18;
      data[idx + 2] = 28;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

/**
 * HYDRA-1's colours. The hull is deep blue on purpose: the ship spends its time on yellow plaque
 * and on freshly cleaned white enamel, and the old white hull vanished against both. Blue is the
 * opposite of yellow and dark against white, so it reads on either. Keep in step with
 * `buildHydraProbe` in the native app.
 */
export const HYDRA_COLORS = {
  hull: 0x1e40af,
  keel: 0x172554,
  trim: 0x67e8f9,
  pod: 0x0ea5e9,
  strut: 0x334155,
  glow: 0x5eead4,
  neck: 0x475569,
  brushHead: 0x0e7490,
  spool: 0xfbbf24,
  thread: 0x5eead4,
  collar: 0x1e293b,
} as const;

/** Detailed HYDRA-1 micro-dental craft hull merged into ONE vertex-colored geometry. */
export function buildHydraHullGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const hull = new THREE.SphereGeometry(0.6, 22, 14);
  hull.scale(1.25, 0.6, 0.92);
  parts.push(paint(hull, HYDRA_COLORS.hull));

  const keel = new THREE.SphereGeometry(0.5, 16, 10);
  keel.scale(1.1, 0.42, 0.7);
  keel.translate(-0.08, -0.16, 0);
  parts.push(paint(keel, HYDRA_COLORS.keel));

  // Canopy seat ring (the glass dome + Surge core are separate dynamic meshes)
  const seat = new THREE.TorusGeometry(0.33, 0.04, 8, 22);
  seat.rotateX(Math.PI / 2);
  seat.scale(1.25, 1, 0.92);
  seat.translate(0.24, 0.2, 0);
  parts.push(paint(seat, HYDRA_COLORS.trim));

  for (const side of [-1, 1]) {
    const pod = new THREE.CapsuleGeometry(0.15, 0.62, 4, 10);
    pod.rotateZ(Math.PI / 2);
    pod.translate(-0.24, -0.02, side * 0.66);
    parts.push(paint(pod, HYDRA_COLORS.pod));
    const strut = new THREE.BoxGeometry(0.34, 0.06, 0.32);
    strut.translate(-0.18, 0.0, side * 0.45);
    parts.push(paint(strut, HYDRA_COLORS.strut));
    const glow = new THREE.SphereGeometry(0.1, 10, 8);
    glow.translate(-0.62, -0.02, side * 0.66);
    parts.push(paint(glow, HYDRA_COLORS.glow));
  }

  // Brush-head neck & sonic head plate projecting forward-down
  const neck = new THREE.CylinderGeometry(0.07, 0.1, 0.62, 10);
  neck.rotateZ(Math.PI / 2 - 0.42);
  neck.translate(0.82, -0.2, 0);
  parts.push(paint(neck, HYDRA_COLORS.neck));
  const head = new THREE.CapsuleGeometry(0.16, 0.4, 4, 10);
  head.rotateX(Math.PI / 2);
  head.scale(1.25, 0.55, 1.0);
  head.translate(1.12, -0.36, 0);
  parts.push(paint(head, HYDRA_COLORS.brushHead));

  // Glowing floss-spool pylons: slim mast + wound spool disc + bead of thread on each pod
  for (const side of [-1, 1]) {
    const mast = new THREE.CylinderGeometry(0.035, 0.05, 0.34, 8);
    mast.translate(-0.24, 0.2, side * 0.66);
    parts.push(paint(mast, HYDRA_COLORS.strut));
    const spool = new THREE.CylinderGeometry(0.13, 0.13, 0.1, 14);
    spool.rotateX(Math.PI / 2);
    spool.translate(-0.24, 0.4, side * 0.66);
    parts.push(paint(spool, HYDRA_COLORS.spool));
    const wound = new THREE.TorusGeometry(0.11, 0.035, 6, 14);
    wound.translate(-0.24, 0.4, side * 0.66);
    parts.push(paint(wound, HYDRA_COLORS.thread));
  }
  // Rear emitter collar (static); the spinning rings are separate meshes
  const collar = new THREE.CylinderGeometry(0.1, 0.14, 0.18, 12);
  collar.rotateZ(Math.PI / 2);
  collar.translate(-0.62, 0.02, 0);
  parts.push(paint(collar, HYDRA_COLORS.collar));

  const merged = mergeBufferGeometriesSimple(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** Toothed sonic bristle ring (axis = local X) used for both counter-rotating emitter rings. */
export function buildSonicRingGeometry(radius: number, teeth: number, hex: number, toothHex: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const ring = new THREE.TorusGeometry(radius, 0.035, 6, 20);
  ring.rotateY(Math.PI / 2);
  parts.push(paint(ring, hex));
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const bristle = new THREE.BoxGeometry(0.05, 0.14, 0.035);
    bristle.translate(0, radius + 0.06, 0);
    bristle.rotateX(a);
    parts.push(paint(bristle, i % 2 === 0 ? toothHex : 0xf0fdfa));
  }
  const merged = mergeBufferGeometriesSimple(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** Short streptococcal chain of 4 cocci along a gentle arc (one instanced geometry). */
function buildStreptoChainGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const n = 4;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) - 0.5;
    const s = new THREE.SphereGeometry(0.27 + (i % 2) * 0.02, 12, 10);
    s.translate(u * 1.05, Math.cos(u * 2.2) * 0.12 - 0.06, Math.sin(u * 2.6) * 0.28);
    const shade = i % 2 === 0 ? 0xffffff : 0xe2f5c4;
    parts.push(paint(s, shade));
  }
  const merged = mergeBufferGeometriesSimple(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** Blooming pearlescent crystal halo: radial petals + thin ring (restored S. sanguinis). */
function buildCrystalHaloGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const petals = 9;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    const petal = new THREE.OctahedronGeometry(0.22, 0);
    petal.scale(0.55, 1.5, 0.55);
    petal.rotateZ(-0.6);
    petal.translate(0.95, 0.18, 0);
    petal.rotateY(a);
    parts.push(paint(petal, i % 2 === 0 ? 0xf0fdfa : 0xe9d5ff));
  }
  const ring = new THREE.TorusGeometry(0.95, 0.035, 6, 36);
  ring.rotateX(Math.PI / 2);
  parts.push(paint(ring, 0xccfbf1));
  const merged = mergeBufferGeometriesSimple(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** Multi-faceted sucrose crystal cluster (flat-shaded facets for sharp refraction). */
function buildSucroseClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const specs: Array<[number, number, number, number, number]> = [
    [0, 0, 0, 1.0, 0],
    [0.38, -0.12, 0.2, 0.62, 0.5],
    [-0.32, -0.16, -0.18, 0.55, -0.45],
    [0.05, -0.2, -0.4, 0.45, 0.9],
  ];
  for (const [x, y, z, s, tilt] of specs) {
    const prism = new THREE.CylinderGeometry(0.0, 0.34 * s, 0.5 * s, 6, 1);
    prism.translate(0, 0.25 * s, 0);
    const base = new THREE.CylinderGeometry(0.34 * s, 0.3 * s, 0.7 * s, 6, 1);
    base.translate(0, -0.1 * s, 0);
    const tip = new THREE.CylinderGeometry(0.3 * s, 0.0, 0.3 * s, 6, 1);
    tip.translate(0, -0.6 * s, 0);
    for (const g of [prism, base, tip]) {
      g.rotateZ(tilt);
      g.translate(x, y + 0.35, z);
      parts.push(paint(g.toNonIndexed(), 0xffffff));
      g.dispose();
    }
  }
  // Faceted inner glow core (bright warm-pink octahedron visible through the prism faces)
  const core = new THREE.OctahedronGeometry(0.2, 0);
  core.translate(0, 0.4, 0);
  parts.push(paint(core, 0xfff7fb));
  core.dispose();
  const merged = mergeBufferGeometriesSimple(parts);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals(); // non-indexed → crisp flat facet normals
  return merged;
}

/** Zip reticle: dashed ring + twin chevrons pointing across the interdental contact. */
function buildZipReticleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const arc = new THREE.RingGeometry(0.76, 0.96, 6, 1, a0, ((Math.PI * 2) / segs) * 0.64);
    arc.rotateX(-Math.PI / 2);
    parts.push(paint(arc, 0xffffff));
  }
  for (const off of [0.55, 1.05]) {
    const chev = new THREE.BufferGeometry();
    const v = new Float32Array([
      off, 0, 0, off - 0.34, 0, -0.28, off - 0.18, 0, 0,
      off, 0, 0, off - 0.18, 0, 0, off - 0.34, 0, 0.28,
    ]);
    chev.setAttribute('position', new THREE.BufferAttribute(v, 3));
    chev.computeVertexNormals();
    parts.push(paint(chev, 0xffffff));
  }
  const merged = mergeBufferGeometriesSimple(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** How many soft contact shadows the enamel shader can draw at once. */
export const MAX_CONTACT_SHADOWS = 16;

const LANDING_OPACITY = 0.88;

export class EntityBatchRenderer {
  readonly arcadeEntitiesGroup = new THREE.Group();
  readonly sharedFxGroup = new THREE.Group();

  // HYDRA-1 articulated micro-dental craft
  private probeGroup = new THREE.Group();

  /** Includes hover on Low and clearance under the model on slopes. */
  get hullHeight(): number { return this.probeGroup.position.y; }

  /** Keep the camera independent of the fallback ship’s animated hover. */
  private sweepHeight = 0;
  get sweepHullHeight(): number { return this.sweepHeight; }

  private foilHover = 0;
  get foilHoverAllowance(): number { return this.foilHover; }

  private inlays = hydraInlays();
  private foils?: ReturnType<typeof hydraIIMesh>;
  private jetWash?: ReturnType<typeof hydraIIMesh>;
  private readonly landingRim = new THREE.Vector3();
  private readonly zipLanding = new THREE.Mesh(
    new THREE.RingGeometry(0.44, 0.54, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xfff4b0, side: THREE.DoubleSide, transparent: true, opacity: LANDING_OPACITY, depthWrite: false }),
  );

  get hasZipLanding(): boolean { return this.zipLanding.visible; }

  /** Flat screens only. Once the camera has followed the ship, project the lowest rim
   * (+Z in the fixed south view). Keep the destination anchored to the real exit. */
  fitZipLanding(camera: THREE.PerspectiveCamera, vp: Readonly<CanvasViewport>, deckTop: number): void {
    if (!this.zipLanding.visible) return;
    camera.updateMatrixWorld();
    const limit = Math.min(deckTop, vp.top + vp.height);
    let scale = 1;
    let alpha = this.landingOpacity(camera, vp, limit, scale);
    // On the Reef the two banks line up with the thumb controls. Fit a
    // smaller circle at the real exit before fading it behind the deck.
    if (alpha < 1 && vp.width > vp.height && this.trackedCartridge?.hostId === 'geyser_reef') {
      scale = 0.7 + 0.3 * alpha;
      alpha = this.landingOpacity(camera, vp, limit, scale);
    }
    if (this.zipLanding.scale.x !== scale) this.zipLanding.scale.setScalar(scale);
    this.zipLanding.material.opacity = LANDING_OPACITY * alpha;
    this.zipLanding.visible = alpha > 0;
  }

  private landingOpacity(camera: THREE.PerspectiveCamera, vp: Readonly<CanvasViewport>, limit: number, scale: number): number {
    const rim = this.landingRim.copy(this.zipLanding.position);
    rim.z += this.zipLanding.geometry.parameters.outerRadius * scale;
    rim.project(camera);
    return zipLandingOpacity(vp.top + (1 - rim.y) * 0.5 * vp.height, limit);
  }

  /** The ship's built-up parts (hull, dome, brush tufts): hidden while the 3D model stands in for them. */
  private readonly builtUpShip: THREE.Object3D[] = [];
  /** The flat game's 3D models (`setSpriteModels`); the VR edition never sets them. */
  private sprites: SpriteModels | null = null;
  private compactShip: CompactShip | null = null;
  private readonly germRolls = new Map<number, GermRoll>();
  /** Where things that never move stand, by id: the ground under their whole footprint. */
  private readonly standing = new Map<string, number>();
  private probeHullMat: THREE.ShaderMaterial;
  private probeHullShadowMat: THREE.ShaderMaterial;
  private bristleTuftInst: THREE.InstancedMesh;
  private cockpitDome: THREE.Mesh;
  private ringSpin = 0;
  private tuftRest: Array<{ x: number; z: number }> = [];
  private bristleArcMesh: THREE.Mesh;
  private wakeRingInst: THREE.InstancedMesh;
  private zipReticle: THREE.Mesh;
  private zipReticleMat: THREE.MeshBasicMaterial;

  // C-curve floss filament
  private flossMesh: THREE.Mesh;
  private flossMat: THREE.ShaderMaterial;
  private flossSegmentRef: unknown = null;
  private flossVisualAge = 99;
  private flossZipped = false;

  // Batched InstancedMeshes
  private bridgeInst: THREE.InstancedMesh;
  private mutansInst: THREE.InstancedMesh;
  private mutansAuraInst: THREE.InstancedMesh;
  private siteInst: THREE.InstancedMesh;
  private siteHaloInst: THREE.InstancedMesh;
  /** The flat game's stages, as in the app: a dark ring under each colony beacon and a light in each spring. */
  private siteRingInst: THREE.InstancedMesh | null = null;
  private springLightInst: THREE.InstancedMesh | null = null;
  private siteHaloMat: THREE.ShaderMaterial;
  private sucroseInst: THREE.InstancedMesh;
  private readonly compact: Record<CompactSprite, THREE.InstancedMesh | null> = { sugar: null, germ: null, colony: null };
  private sugarOrbits?: THREE.InstancedMesh;
  private sucroseMat: THREE.ShaderMaterial;
  private shardInst: THREE.InstancedMesh;
  private shards: ShardSlot[] = [];
  private shardCursor = 0;
  private springInst: THREE.InstancedMesh;
  private beaconInst: THREE.InstancedMesh;
  /** The flat game's gem and strand shapes, and the plain ones they stand in for (`useAppStageLook`). */
  private trinkets: Record<'plain' | 'fine', Record<'site' | 'beacon' | 'bridge', THREE.BufferGeometry>> | null = null;
  private acidPoolInst: THREE.InstancedMesh;
  private acidPuddle: THREE.ShaderMaterial | null = null;
  /** The water lens and the fizzing puddle, once `warmFineLook` has found that they run here. */
  private readonly fineLook: { lens: THREE.InstancedMesh | null; puddle: THREE.InstancedMesh | null } = { lens: null, puddle: null };
  private acidHillsFor: WorldCartridge | null = null;
  private shadowInst: THREE.InstancedMesh;
  /** Ground-contact spots (x, z, radius) for the enamel shader's soft shadows; see contactShadowCount. */
  readonly contactShadows = Array.from({ length: MAX_CONTACT_SHADOWS }, () => new THREE.Vector3());
  contactShadowCount = 0;
  private shadowTex: THREE.DataTexture;

  private siteRestoredAt = new Map<string, number>();
  private trackedCartridge: WorldCartridge | null = null;

  // Hitch-free pre-allocated particle pool
  private particleInst: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  /** The last Reduce Motion setting `update` was given (bursts are spawned between updates). */
  private reducedMotion = false;
  private particleCursor = 0;
  private activeParticleCap = QUALITY_TIER_SPECS.medium.particleCap;
  private breezeEmitTimer = 0;
  private motePhase = 0;
  private qualityTier: QualityTier = 'medium';

  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private tmpColorB = new THREE.Color();
  private activeSucroseHex = 0xf9a8d4;
  private tmpMat = new THREE.Matrix4();
  private timedMaterials: THREE.ShaderMaterial[] = [];

  /** Quest addresses particles by pool slot. Flat screens can draw and upload just the live prefix. */
  constructor(private readonly layout: 'slots' | 'packed' = 'slots') {
    // The hull, counter-rotating rings and Surge core share one opaque draw.
    const parts = [
      buildHydraHullGeometry(),
      buildSonicRingGeometry(0.27, 12, 0x22d3ee, 0x67e8f9),
      buildSonicRingGeometry(0.16, 8, 0x0ea5e9, 0xa5f3fc),
      new THREE.IcosahedronGeometry(0.11, 1),
    ];
    const hull = mergeBufferGeometriesSimple(parts);
    const partIds = new Float32Array(hull.attributes.position.count);
    let offset = 0;
    parts.forEach((geometry, id) => {
      const count = geometry.index?.count ?? geometry.attributes.position.count;
      partIds.fill(id, offset, offset + count);
      offset += count;
      geometry.dispose();
    });
    hull.setAttribute('aProbePart', new THREE.BufferAttribute(partIds, 1));
    // Keep all articulated positions inside the conservative hull bounds.
    hull.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.5);

    this.probeHullMat = createCrystalLitMaterial(0xffffff, 1, { vertexColors: true });
    this.probeHullMat.defaultAttributeValues.aProbePart = [0];
    const uniforms = this.probeHullMat.uniforms;
    uniforms.uRingSpin = { value: 0 };
    uniforms.uCoreScale = { value: 1 };
    uniforms.uCoreColor = { value: new THREE.Color(0x5eead4) };
    this.probeHullMat.defines.HYDRA_PARTS = 1;
    const hullMesh = new THREE.Mesh(hull, this.probeHullMat);
    // The rings spin and the core swells in the vertex shader. The ship's shadow is drawn with the
    // same vertex shader and the same live values, so it shows the rings where they really are.
    this.probeHullShadowMat = new THREE.ShaderMaterial({
      ...SUN_DEPTH_MATERIAL_OPTIONS,
      defines: { HYDRA_PARTS: 1 },
      uniforms,
      vertexColors: true,
      vertexShader: LIT_PROP_VERT,
      fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    });
    this.probeHullShadowMat.defaultAttributeValues.aProbePart = [0];
    hullMesh.userData[SUN_DEPTH_MATERIAL] = this.probeHullShadowMat;
    this.probeGroup.add(hullMesh);
    this.builtUpShip.push(hullMesh);

    // Translucent cockpit dome renders after the opaque core.
    const domeGeo = new THREE.SphereGeometry(0.36, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    domeGeo.scale(1.25, 0.9, 0.92);
    this.cockpitDome = new THREE.Mesh(
      domeGeo,
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      })
    );
    this.cockpitDome.position.set(0.24, 0.2, 0);
    this.probeGroup.add(this.cockpitDome);
    this.builtUpShip.push(this.cockpitDome);

    // Oscillating sonic bristle tufts under the brush head (1 instanced draw call)
    const tuftGeo = new THREE.CylinderGeometry(0.03, 0.045, 0.3, 5, 1);
    tuftGeo.translate(0, -0.15, 0);
    this.bristleTuftInst = new THREE.InstancedMesh(tuftGeo, createCrystalLitMaterial(0xffffff), 21);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 3; col++) {
        this.tuftRest.push({ x: 1.12 + (col - 1) * 0.12, z: (row - 3) * 0.085 });
      }
    }
    for (let i = 0; i < this.tuftRest.length; i++) {
      this.bristleTuftInst.setColorAt(i, this.tmpColor.setHex(i % 3 === 1 ? 0x5eead4 : 0xf0fdfa));
    }
    this.bristleTuftInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bristleTuftInst.frustumCulled = false;
    this.probeGroup.add(this.bristleTuftInst);
    this.builtUpShip.push(this.bristleTuftInst);

    // Sonic Bristle sweep arc fan
    const arcGeo = new THREE.RingGeometry(0.68, BRUSH_BASE_RADIUS, 24, 1, -0.5, 1.0);
    arcGeo.rotateX(-Math.PI / 2);
    this.bristleArcMesh = new THREE.Mesh(
      arcGeo,
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.bristleArcMesh.position.y = -0.38;
    this.probeGroup.add(this.bristleArcMesh);
    this.arcadeEntitiesGroup.add(this.probeGroup);

    // Hover wake rings (additive, faded via instance color brightness)
    const wakeGeo = new THREE.RingGeometry(0.86, 1.0, 32, 1);
    wakeGeo.rotateX(-Math.PI / 2);
    this.wakeRingInst = new THREE.InstancedMesh(
      wakeGeo,
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      3
    );
    this.wakeRingInst.frustumCulled = false;
    this.arcadeEntitiesGroup.add(this.wakeRingInst);

    // Projected aim / zip reticle at interdental alley mouths (alpha-blended so it stays legible on white enamel)
    this.zipReticleMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.zipReticle = new THREE.Mesh(buildZipReticleGeometry(), this.zipReticleMat);
    this.zipReticle.visible = false;
    this.zipReticle.frustumCulled = false;
    this.zipLanding.visible = false;
    this.zipLanding.material.forceSinglePass = true;
    this.zipLanding.userData[NO_SUN_SHADOW] = true;
    this.arcadeEntitiesGroup.add(this.zipReticle, this.zipLanding);

    // Taut glowing C-curve floss filament
    this.flossMat = new THREE.ShaderMaterial({
      uniforms: {
        uA: { value: new THREE.Vector3() },
        uB: { value: new THREE.Vector3(1, 0, 0) },
        uBend: { value: 0 },
        uWidth: { value: 0.32 },
        uTime: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: FLOSS_VERT,
      fragmentShader: FLOSS_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.flossMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 40, 1), this.flossMat);
    this.flossMesh.visible = false;
    this.flossMesh.frustumCulled = false;
    this.arcadeEntitiesGroup.add(this.flossMesh);

    // 2. World entity batches
    this.bridgeInst = this.makeInst(
      new THREE.CapsuleGeometry(0.15, 0.7, 4, 8).rotateZ(Math.PI / 2),
      createCrystalLitMaterial(0xffffff, 1, { emissive: 0.12 }),
      8
    );

    this.mutansInst = this.makeInst(buildStreptoChainGeometry(), createCrystalLitMaterial(0xffffff, 1, { vertexColors: true }), 16);

    const auraGeo = new THREE.RingGeometry(0.75, 1.0, 28, 1);
    auraGeo.rotateX(-Math.PI / 2);
    this.mutansAuraInst = this.makeInst(
      auraGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      16
    );

    this.siteInst = this.makeInst(new THREE.OctahedronGeometry(0.58, 1), createCrystalLitMaterial(0xffffff, 1, { iridescence: 0.25 }), 16);

    this.siteHaloMat = createCrystalLitMaterial(0xffffff, 0.92, { vertexColors: true, iridescence: 1.0, emissive: 0.35 });
    this.siteHaloMat.depthWrite = false;
    this.siteHaloInst = this.makeInst(buildCrystalHaloGeometry(), this.siteHaloMat, 16);

    this.sucroseMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: LIT_PROP_VERT,
      fragmentShader: CRYSTAL_FRAG,
      transparent: true,
    });
    this.sucroseInst = this.makeInst(buildSucroseClusterGeometry(), this.sucroseMat, 8);

    const shardGeo = new THREE.TetrahedronGeometry(0.2, 0);
    shardGeo.scale(0.7, 1.5, 0.6);
    shardGeo.computeVertexNormals();
    this.shardInst = this.makeInst(shardGeo, this.sucroseMat, MAX_SHARDS);
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shards.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, spin: 0, age: 0, life: 1, size: 1, floorY: 0 });
      this.shardInst.setColorAt(i, this.tmpColor.setHex(i % 2 ? 0xfbcfe8 : 0xf9a8d4));
    }

    const springGeo = new THREE.TorusGeometry(0.85, 0.14, 8, 24);
    springGeo.rotateX(Math.PI / 2);
    this.springInst = this.makeInst(springGeo, createCrystalLitMaterial(0xffffff, 1, { emissive: 0.2 }), 8);

    // White base: each beacon is tinted per city so it stands out from that city's plaque.
    this.beaconInst = this.makeInst(new THREE.OctahedronGeometry(0.62, 0), createCrystalLitMaterial(0xffffff, 1, { emissive: 0.25 }), 8);

    const poolGeo = new THREE.CircleGeometry(1.0, 20);
    poolGeo.rotateX(-Math.PI / 2);
    this.acidPoolInst = this.makeInst(
      poolGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.64, depthWrite: false }),
      12
    );

    // 3. Shared soft radial contact shadows (1 draw call)
    this.shadowTex = createRadialShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowInst = this.makeInst(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }),
      64
    );

    this.timedMaterials.push(this.siteHaloMat, this.sucroseMat, this.flossMat);

    // 4. Pre-allocated particle & mint breeze pool
    this.particleInst = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      MAX_PARTICLES_ULTRA
    );
    this.particleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleInst.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES_ULTRA; i++) {
      this.particles.push({ active: false, ambient: false, still: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 1, r: 1, g: 1, b: 1 });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.particleInst.setMatrixAt(i, this.dummy.matrix);
      this.particleInst.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    // Warm one parked spark before the first update. Three caches its centre to sort the transparent
    // batch behind the wake and shards. An empty batch would sort at the origin instead.
    this.particleInst.count = this.layout === 'packed' ? 1 : this.activeParticleCap;
    this.sharedFxGroup.add(this.particleInst);
  }

  private makeInst(geo: THREE.BufferGeometry, mat: THREE.Material, count: number): THREE.InstancedMesh {
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.count = 0;
    inst.frustumCulled = false; // instance bounds move every frame; culling is per-batch anyway
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Initialize all instanceColor slots to white so un-tinted instances never read (0,0,0)
    this.tmpColor.setHex(0xffffff);
    for (let i = 0; i < count; i++) {
      inst.setColorAt(i, this.tmpColor);
    }
    this.arcadeEntitiesGroup.add(inst);
    return inst;
  }

  setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
    this.activeParticleCap = QUALITY_TIER_SPECS[tier].particleCap;
    if (this.layout === 'slots') this.particleInst.count = this.activeParticleCap;
    this.parkParticles(this.activeParticleCap);
  }

  /** Ends the particles in slots from `from` up: past the cap they are never stepped, so they would freeze and come back. */
  private parkParticles(from: number): void {
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.setScalar(0.001);
    this.dummy.updateMatrix();
    for (let i = from; i < this.particles.length; i++) {
      if (!this.particles[i].active) continue;
      this.particles[i].active = false;
      if (this.layout === 'packed') {
        this.particleInst.count = 0; // Repack surviving slots on the next update.
        continue;
      }
      this.particleInst.setMatrixAt(i, this.dummy.matrix);
      this.particleInst.instanceMatrix.needsUpdate = true;
    }
  }

  /**
   * The flat game's own look for the particle batch (the VR edition keeps the constructor's, and swaps in its
   * own in the cab). The light covers what is behind it by its own strength, so over white enamel it keeps its
   * colour and never adds up to white. The canvas is see-through over a CSS backdrop, so its alpha rises by the
   * same strength: the light covers the backdrop just as it covers the stage.
   */
  useSoftSparks(): void {
    this.particleInst.geometry.dispose();
    this.particleInst.geometry = new THREE.PlaneGeometry(1, 1);
    (this.particleInst.material as THREE.Material).dispose();
    this.particleInst.material = new THREE.ShaderMaterial({
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
  }

  /**
   * The flat game's stages, as the app has them: beacons, springs, colonies and bridges in their colours as written
   * (`uAsWritten`), a cut gem over a dark ring for each sleeping colony and for each beacon, and a light in each
   * spring. The lens of water and the fizzing acid come with `warmFineLook`.
   */
  useAppStageLook(journey = false): void {
    // The brush sweep is one flat ring. HYDRA-II can draw both faces in a single pass.
    const sweep = this.bristleArcMesh.material as THREE.MeshBasicMaterial;
    if (sweep.forceSinglePass !== journey) {
      sweep.forceSinglePass = journey;
      sweep.needsUpdate = true;
    }
    // The zip ring and arrows are flat with white vertices. HYDRA-II can tint them
    // with the material alone and reuse the sweep's shader from the first hint.
    const vertexColors = !journey;
    if (this.zipReticleMat.forceSinglePass !== journey || this.zipReticleMat.vertexColors !== vertexColors) {
      this.zipReticleMat.forceSinglePass = journey;
      this.zipReticleMat.vertexColors = vertexColors;
      this.zipReticleMat.needsUpdate = true;
    }
    if (this.siteRingInst) return;
    this.siteInst.geometry.dispose();
    this.beaconInst.geometry.dispose();
    this.trinkets = {
      plain: {
        site: whitened(new THREE.OctahedronGeometry(0.56, 0)),
        beacon: whitened(new THREE.OctahedronGeometry(0.62, 0)),
        bridge: this.bridgeInst.geometry,
      },
      fine: { site: gemGeometry(SITE_GEM_RADIUS), beacon: gemGeometry(BEACON_GEM_RADIUS), bridge: strandGeometry() },
    };
    this.dressTrinkets(false);
    // The same program as the germs' chains (vertex and instance colours), which the prewarm already builds.
    for (const inst of [this.siteInst, this.beaconInst]) {
      const material = inst.material as THREE.ShaderMaterial;
      material.vertexColors = true;
      material.needsUpdate = true;
      material.uniforms.uIridescence.value = 0;
      material.uniforms.uEmissive.value = 0.12;
    }
    const ring = new THREE.TorusGeometry(0.96, 0.055, 8, 40);
    ring.rotateX(Math.PI / 2);
    this.siteRingInst = this.makeInst(ring, createCrystalLitMaterial(0xffffff, 1, { emissive: 0.1 }), 16);
    this.springLightInst = this.makeInst(
      new THREE.SphereGeometry(0.34, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false }),
      8
    );
    this.wearFineLook();
    this.acidPoolInst.userData[NO_SUN_SHADOW] = true;
    (this.siteRingInst.material as THREE.ShaderMaterial).uniforms.uAsWritten.value = 1;
    // The soft patch under them is their shadow; a ring's own shadow only muddies the plaque.
    for (const inst of [this.siteInst, this.siteRingInst, this.springInst, this.beaconInst]) inst.userData[NO_SUN_SHADOW] = true;
    for (const inst of [this.bridgeInst, this.siteInst, this.siteHaloInst, this.springInst, this.beaconInst]) {
      (inst.material as THREE.ShaderMaterial).uniforms.uAsWritten.value = 1;
    }
  }

  /**
   * Makes the spring's water lens and the acid's fizzing puddle ready in the background, each by itself, and puts them
   * in place of the plain light and disc. A device that cannot run one keeps the plain one: a shader that fails in a
   * drawn frame would end the 3D (`warmObject`).
   */
  async warmFineLook(warmed: (object: THREE.Object3D) => Promise<boolean>): Promise<void> {
    const make = async (part: 'lens' | 'puddle', geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial): Promise<void> => {
      // Instanced and with instance colours, as it is drawn: the shader is another one without.
      const stand = new THREE.InstancedMesh(geometry, material, 1);
      stand.setColorAt(0, this.tmpColor.setHex(0xffffff));
      if (await warmed(stand)) {
        this.fineLook[part] = stand;
        this.wearFineLook();
      } else {
        geometry.dispose();
        material.dispose();
      }
    };
    await Promise.all([make('lens', lensGeometry(), lensMaterial()), make('puddle', acidPuddleGeometry(), acidPuddleMaterial())]);
  }

  /** Puts on what `warmFineLook` has ready, once the flat game's stage look is on. */
  private wearFineLook(): void {
    const wear = (inst: THREE.InstancedMesh, stand: THREE.InstancedMesh): void => {
      if (inst.material === stand.material) return;
      inst.geometry.dispose();
      (inst.material as THREE.Material).dispose();
      inst.geometry = stand.geometry;
      inst.material = stand.material;
    };
    if (!this.springLightInst) return;
    if (this.fineLook.lens) wear(this.springLightInst, this.fineLook.lens);
    if (this.fineLook.puddle) {
      wear(this.acidPoolInst, this.fineLook.puddle);
      this.acidPuddle = this.fineLook.puddle.material as THREE.ShaderMaterial;
    }
  }

  /** The journey keeps its small cut stones on low, without the heavier strands. */
  private dressTrinkets(fine: boolean, journey = false): void {
    if (!this.trinkets) return;
    const { plain, fine: detailed } = this.trinkets;
    const stones = fine || journey ? detailed : plain;
    this.siteInst.geometry = stones.site;
    this.beaconInst.geometry = stones.beacon;
    this.bridgeInst.geometry = fine ? detailed.bridge : plain.bridge;
  }

  /**
   * Takes in the 3D ship, germs, sugar crystals and colonies (loaded and warmed). Medium and ultra draw them; the
   * low quality level can load the smaller batches independently.
   */
  setSpriteModels(models: SpriteModels): void {
    this.sprites = models;
    this.probeGroup.add(models.ship, models.core);
    this.arcadeEntitiesGroup.add(models.germs, models.sugars, models.sugarRings, models.colonies);
    // A helper on a slope would drag a long ragged shadow down the hill; its soft patch stays.
    models.colonies.userData[NO_SUN_SHADOW] = true;
    if (this.trackedCartridge) models.setStage(this.trackedCartridge.hostId);
  }

  /** A bonus victory may borrow this hull only after the stage has warmed it. */
  get compactHull(): CompactShip | null { return this.compactShip; }

  setCompactShip(ship: CompactShip | null): void {
    if (ship === this.compactShip) return;
    this.compactShip?.removeFromParent();
    this.compactShip?.dispose();
    this.compactShip = ship;
    if (ship) {
      ship.visible = false; // sync the first pose before showing it
      this.probeGroup.add(ship);
    } else if (!this.sprites) {
      for (const part of this.builtUpShip) part.visible = true;
    }
  }

  /** This warm batch owns its two textures. Never enable the full sprite pack for it. */
  setCompact(kind: CompactSprite, mesh: THREE.InstancedMesh | null): void {
    const old = this.compact[kind];
    if (mesh === old) return;
    old?.removeFromParent();
    old?.dispose();
    this.compact[kind] = mesh;
    if (mesh) {
      mesh.userData[NO_SUN_SHADOW] = true;
      this.arcadeEntitiesGroup.add(mesh);
    }
  }

  /** The ground under something that stands still, worked out once a stage. */
  private standOn(id: string, cart: WorldCartridge, x: number, z: number, radius: number): number {
    let y = this.standing.get(id);
    if (y === undefined) {
      y = groundUnder(cart, x, z, radius);
      this.standing.set(id, y);
    }
    return y;
  }

  spawnBurst(params: {
    x: number;
    y: number;
    z: number;
    count: number;
    speed: number;
    colorHex: number;
    size?: number;
    life?: number;
    upward?: number;
  }): void {
    this.tmpColor.setHex(params.colorHex);
    const cap = Math.max(1, this.activeParticleCap);
    // Reduce Motion keeps the beat but nothing flies: a few motes glow and fade in place
    // (agy review BUG-18; the app's bursts already honour it).
    const still = this.reducedMotion;
    const count = still ? Math.min(3, params.count) : params.count;
    for (let i = 0; i < count; i++) {
      const idx = this.particleCursor % cap;
      this.particleCursor = (this.particleCursor + 1) % cap;
      const slot = this.particles[idx];
      const ang = (i / Math.max(1, params.count)) * Math.PI * 2 + idx * 0.37;
      const spd = params.speed * (0.55 + ((idx * 17) % 10) * 0.08);
      slot.active = true;
      slot.ambient = false;
      slot.still = still;
      slot.x = params.x;
      slot.y = params.y;
      slot.z = params.z;
      slot.vx = still ? 0 : Math.cos(ang) * spd;
      slot.vy = still ? 0 : spd * 0.55 + (params.upward ?? 1.2);
      slot.vz = still ? 0 : Math.sin(ang) * spd;
      slot.age = 0;
      slot.life = params.life ?? 0.65;
      slot.size = params.size ?? 1.0;
      slot.r = this.tmpColor.r;
      slot.g = this.tmpColor.g;
      slot.b = this.tmpColor.b;
    }
  }

  /** Sucrose Crystal shatter: faceted refractive shards burst outward, bounce and fade. */
  spawnShatter(x: number, y: number, z: number, count = 12): void {
    // under Reduce Motion no shards fly: the burst below is a glow in place
    for (let i = 0; i < (this.reducedMotion ? 0 : count); i++) {
      const s = this.shards[this.shardCursor];
      this.shardCursor = (this.shardCursor + 1) % MAX_SHARDS;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 3.2 + Math.random() * 3.4;
      s.active = true;
      s.x = x;
      s.y = y + 0.4;
      s.z = z;
      s.vx = Math.cos(a) * spd;
      s.vz = Math.sin(a) * spd;
      s.vy = 3.5 + Math.random() * 3.0;
      s.rx = Math.random() * 6;
      s.ry = Math.random() * 6;
      s.spin = 8 + Math.random() * 10;
      s.age = 0;
      s.life = 0.9 + Math.random() * 0.4;
      s.size = 0.7 + Math.random() * 0.8;
      s.floorY = y;
    }
    this.spawnBurst({
      x,
      y: y + 0.5,
      z,
      count: 10,
      speed: 4.5,
      colorHex: this.activeSucroseHex,
      size: 0.6,
      life: 0.5,
    });
  }

  /** Returns only newly built flat-game effects for the renderer to compile. */
  update(params: {
    dt: number;
    nowSec: number;
    mode: AppMode;
    session: WorldSession;
    scrubbingActive: boolean;
    companionSmoothness: number;
    reducedMotion: boolean;
    companionVisible: boolean;
  }): THREE.Object3D[] | undefined {
    let newEffects: THREE.Object3D[] | undefined;
    const { dt, nowSec, mode, session } = params;
    this.reducedMotion = params.reducedMotion;
    for (const m of this.timedMaterials) m.uniforms.uTime.value = params.reducedMotion ? 0 : nowSec;
    const inArcade = (mode === 'ARCADE' || mode === 'PULP_RESCUE') && Boolean(session.cartridge);

    if (inArcade) {
      if (this.trackedCartridge !== session.cartridge) {
        this.trackedCartridge = session.cartridge;
        if (!session.hydraII) this.releaseFoils();
        this.siteRestoredAt.clear();
        this.standing.clear();
        this.germRolls.clear();
        if (session.cartridge) this.sprites?.setStage(session.cartridge.hostId);
      }
      newEffects = this.syncArcadeEntities(dt, nowSec, session, params.scrubbingActive, params.reducedMotion);
    } else if (mode === 'REPORT' && session.cartridge && this.trackedCartridge === session.cartridge) {
      // The score screen circles the stage just played: the ship and the colonies brought back stay on it.
      newEffects = this.syncArcadeEntities(dt, nowSec, session, false, params.reducedMotion, true);
    }

    // Cool-Mint Smooth Bask sparkle breeze ribbons around the Companion Arch
    const inCompanionShow =
      (mode === 'HUB' && params.companionSmoothness >= SMOOTH_BASK_THRESHOLD) ||
      mode === 'BRUSH_ALONG' ||
      mode === 'REPORT';

    const showMotes = !params.reducedMotion && (inArcade || params.companionVisible) && this.qualityTier !== 'low';
    if (showMotes) {
      this.breezeEmitTimer -= dt;
      if (this.breezeEmitTimer <= 0) {
        this.breezeEmitTimer = this.qualityTier === 'ultra' ? 0.12 : 0.23;
        const ang = this.motePhase;
        this.motePhase = (ang + 2.39996) % (Math.PI * 2);
        const rx = (inArcade ? session.probePos.x : 32) + Math.sin(ang) * (inArcade ? 8 : 10.4);
        const rz = (inArcade ? session.probePos.z : 14.4) + Math.cos(ang) * 8.8;
        const slotIdx = this.particleCursor % Math.max(1, this.activeParticleCap);
        this.particleCursor = (this.particleCursor + 1) % Math.max(1, this.activeParticleCap);
        const p = this.particles[slotIdx];
        p.active = true;
        p.ambient = true;
        p.still = false;
        p.x = rx;
        p.y = (inArcade ? session.probeY : 1.4) + 0.65 + Math.sin(ang) * 0.6;
        p.z = rz;
        p.vx = Math.cos(ang) * 0.38;
        p.vy = 0.27;
        p.vz = -Math.sin(ang) * 0.38;
        p.age = 0;
        p.life = 3.8;
        p.size = inCompanionShow ? 0.66 : this.siteRingInst ? 0.2 : 0.49;
        this.tmpColor.setHex(inCompanionShow ? 0x8ddacc : 0x8dafc3);
        p.r = this.tmpColor.r;
        p.g = this.tmpColor.g;
        p.b = this.tmpColor.b;
      }
    }

    this.stepParticles(dt, showMotes);
    this.stepShards(dt);
    return newEffects;
  }

  /** `report`: only HYDRA-1 and the restored colonies; everything else is left empty. */
  private syncArcadeEntities(
    dt: number, nowSec: number, session: WorldSession, scrubbingActive: boolean, reducedMotion: boolean, report = false
  ): THREE.Object3D[] | undefined {
    let newEffects: THREE.Object3D[] | undefined;
    const cart = session.cartridge;
    const models = this.qualityTier === 'low' ? null : this.sprites;
    const hull = models ?? (session.hydraII && this.qualityTier === 'low' ? this.compactShip : null);
    // Quest controls its own exterior visibility from the seat. Only flat games install replacements.
    if (this.sprites || this.compactShip) {
      if (this.compactShip) this.compactShip.visible = hull === this.compactShip;
      for (const part of this.builtUpShip) part.visible = !hull;
    }
    if (this.sprites) {
      for (const part of [this.sprites.ship, this.sprites.core, this.sprites.germs, this.sprites.sugars, this.sprites.sugarRings, this.sprites.colonies]) {
        part.visible = !!models;
      }
    }
    let shadowCount = 0;
    this.contactShadowCount = 0;
    const pushShadow = (x: number, y: number, z: number, scale: number) => {
      // The enamel shader draws the first ones on the surface itself (they follow every bump and are
      // never clipped by a slope), so a flat shadow card is only for one that did not fit.
      if (this.contactShadowCount < MAX_CONTACT_SHADOWS) {
        this.contactShadows[this.contactShadowCount++].set(x, z, scale * 0.52);
        return;
      }
      if (shadowCount >= 64) return;
      this.dummy.position.set(x, y + 0.04, z);
      this.dummy.rotation.set(-Math.PI / 2, 0, 0);
      this.dummy.scale.set(scale, scale, 1);
      this.dummy.updateMatrix();
      this.shadowInst.setMatrixAt(shadowCount++, this.dummy.matrix);
    };

    // 1. HYDRA-1 craft: hover bob, banking into turns, sonic tuft oscillation
    const zipping = Boolean(session.probeZip);
    const motionTime = reducedMotion ? 0 : nowSec;
    const hover = Math.sin(motionTime * 6.5) * 0.08;
    const bank = Math.max(-0.35, Math.min(0.35, (session.probeSpeed / 9.2) * 0.22));
    this.probeGroup.position.set(session.probePos.x, session.probeY + 0.62 + hover, session.probePos.z);
    if (hull) {
      // The model's floats rest on the tooth, over the bumps under its whole hull.
      const ground = Math.max(session.probeY, groundUnder(cart, session.probePos.x, session.probePos.z, PROBE_RADIUS));
      this.probeGroup.position.y = ground + 0.52;
    }
    // The banked wing dips under the lip halfway across. Let the
    // craft skim the floss, coming back to its usual height at either end.
    if (!report && this.trinkets && session.probeZip && !isDepthZip(session.probeZip) &&
        (cart.hostId === 'geyser_reef' || cart.hostId === 'prism_vault')) {
      const { elapsed, duration } = session.probeZip;
      const t = duration > 0 ? elapsed / duration : 1;
      this.probeGroup.position.y += 2 * t * (1 - t);
    }
    this.sweepHeight = hull ? this.probeGroup.position.y : session.probeY + 0.52;
    // The fallback can hover 0.18 higher and bank a wing up another 0.12.
    this.foilHover = hull ? 0 : 0.30;
    // Hold the foils level through the low gates. The flat game still has
    // the jet wash and squeeze. Quest keeps its usual exterior pose.
    const level = !report && this.trinkets && session.hydraII && session.probeZip && isDepthZip(session.probeZip);
    const dive = zipping && !level;
    const pitch = dive ? 0.25 : hull || level ? 0 : bank * Math.sin(motionTime * 2.0) * 0.3;
    this.probeGroup.rotation.set(pitch, -session.probeFacingRad, dive ? -0.18 : 0);
    const zipStretch = dive ? 1.25 : 1.0;
    this.probeGroup.scale.set(zipStretch, zipping ? 0.85 : 1.0, zipping ? 0.9 : 1.0);

    if (session.hydraII && !this.foils) {
      this.foils = hydraIIMesh(false, this.inlays);
      this.jetWash = hydraIIMesh(true);
      this.probeGroup.add(this.foils, this.jetWash);
      if (this.trinkets) newEffects = [this.foils, this.jetWash];
    }
    if (this.foils && this.jetWash) {
      this.foils.visible = session.hydraII;
      const charged = session.hydraCharge > 0;
      const throttle = zipping || charged ? 1 : Math.min(1, Math.abs(session.probeSpeed) / 9.2);
      this.jetWash.visible = session.hydraII && !report && !reducedMotion && dt > 0 && throttle >= 0.08;
      this.jetWash.scale.x = (charged ? 1.35 : 0.88) * throttle;
      this.jetWash.material.opacity = 0.35 + 0.6 * throttle;
    }

    // Only the fallback hull uses the individual moving bristles.
    if (!hull) {
      const sonicAmp = scrubbingActive ? 0.42 : 0.07;
      const sonicFreq = scrubbingActive ? 62 : 9;
      for (let i = 0; i < this.tuftRest.length; i++) {
        const r = this.tuftRest[i];
        const ph = motionTime * sonicFreq + i * 1.7;
        this.dummy.position.set(r.x + Math.sin(ph) * 0.02 * (scrubbingActive ? 1 : 0.3), -0.42, r.z);
        this.dummy.rotation.set(Math.sin(ph) * sonicAmp, 0, Math.cos(ph * 0.9) * sonicAmp * 0.6);
        this.dummy.scale.set(1, scrubbingActive ? 1.08 + Math.sin(ph * 1.3) * 0.08 : 1, 1);
        this.dummy.updateMatrix();
        this.bristleTuftInst.setMatrixAt(i, this.dummy.matrix);
      }
      this.bristleTuftInst.instanceMatrix.needsUpdate = true;
    }

    // Counter-rotating sonic rings (fast + blurred while scrubbing) and reactive Surge core
    if (!reducedMotion) this.ringSpin = (this.ringSpin + dt * (scrubbingActive ? 34 : 3.2)) % (Math.PI * 40);
    const hullUniforms = this.probeHullMat.uniforms;
    hullUniforms.uRingSpin.value = this.ringSpin;
    const surge01 = Math.max(0, Math.min(1, session.surgeMeter / SURGE_MAX));
    const surgeReady = surge01 >= 1;
    const corePulse = surgeReady && !reducedMotion ? 1.0 + Math.sin(nowSec * 14) * 0.28 : 0.55 + surge01 * 0.45;
    hullUniforms.uCoreScale.value = corePulse;
    (hullUniforms.uCoreColor.value as THREE.Color).setHex(0x14b8a6).lerp(this.tmpColor.setHex(surgeReady ? 0xfde047 : 0x67e8f9), surgeReady ? 1 : surge01);

    if (hull) {
      hull.core.scale.setScalar(surgeReady ? (reducedMotion ? 1.16 : 1.16 + 0.16 * Math.sin(nowSec * 8)) : 0.65 + 0.45 * surge01);
      hull.core.material.color.copy(hullUniforms.uCoreColor.value as THREE.Color);
    }

    const arcScale = session.hasBassUpgrade ? BRUSH_BASS_ARC_RAD / BRUSH_BASE_ARC_RAD : 1.0;
    const overdriveScale = session.overdriveActive ? 1.25 : 1.0;
    this.bristleArcMesh.scale.set(
      overdriveScale / zipStretch,
      1,
      overdriveScale * arcScale * (scrubbingActive ? 1.08 + Math.sin(motionTime * 36) * 0.08 : 0.92)
    );
    (this.bristleArcMesh.material as THREE.MeshBasicMaterial).opacity = zipping ? 0 : this.sprites || hull ? (scrubbingActive ? 0.35 : 0.07) : scrubbingActive ? 0.62 : 0.22;

    // Hover wake rings expanding beneath the craft
    const hydroSonic = scrubbingActive && !zipping && session.hasHydroSonicUpgrade;
    for (let i = 0; i < 3; i++) {
      const phase = (motionTime * (scrubbingActive ? 1.9 : 1.1) + i / 3) % 1;
      const scale = 0.55 + phase * (hydroSonic ? 2.8 : zipping ? 2.4 : 1.7);
      this.dummy.position.set(session.probePos.x, session.probeY + 0.07, session.probePos.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(scale, 1, scale);
      this.dummy.updateMatrix();
      this.wakeRingInst.setMatrixAt(i, this.dummy.matrix);
      const fade = (1 - phase) * (scrubbingActive ? 0.85 : 0.5);
      this.wakeRingInst.setColorAt(i, this.tmpColor.setRGB(hydroSonic ? fade : fade * 0.6, fade, fade));
    }
    // The 3D ship has its own rings and shadow; the wake then shows only a zip and the Hydro-Sonic upgrade at work.
    this.wakeRingInst.visible = !report && (!hull || zipping || hydroSonic);
    this.wakeRingInst.instanceMatrix.needsUpdate = true;
    if (this.wakeRingInst.instanceColor) this.wakeRingInst.instanceColor.needsUpdate = true;

    pushShadow(session.probePos.x, session.probeY, session.probePos.z, 1.95);

    if (scrubbingActive && !zipping && Math.random() < Math.min(1, dt * 32)) {
      this.spawnBurst({
        x: session.probePos.x + Math.cos(session.probeFacingRad) * 1.15,
        y: session.probeY + 0.22,
        z: session.probePos.z + Math.sin(session.probeFacingRad) * 1.15,
        count: 2,
        speed: 2.2,
        colorHex: Math.random() < 0.5 ? 0xa5f3fc : 0xffffff,
        size: 0.7,
        life: 0.42,
      });
    }

    // Projected aim / zip reticle when HYDRA-1 nears an interdental alley mouth
    const alleyHex = pickAlleyReticleTint(cart.palette);
    const hint = zipping || report ? null : findNearestZipMouth(session.probePos, cart.interdentalAlleys, cart.wallBoxes);
    if (this.zipLanding.scale.x !== 1) this.zipLanding.scale.setScalar(1);
    this.zipLanding.visible = session.hydraII && !!hint?.inZipRange;
    if (hint) {
      if (this.zipLanding.visible) {
        this.zipLanding.material.opacity = LANDING_OPACITY;
        const { x, z } = hint.exit;
        this.zipLanding.position.set(x, groundUnder(cart, x, z, 0.6) + 0.35, z);
      }
      const y = session.hydraII
        ? groundUnder(cart, hint.entry.x, hint.entry.z, 0.6) + 0.35
        : sampleTerrainHeight(cart, hint.entry.x, hint.entry.z) + 0.12;
      this.zipReticle.visible = true;
      this.zipReticle.position.set(hint.entry.x, y, hint.entry.z);
      this.zipReticle.rotation.set(0, -zipHeading(hint), 0);
      const pulse = hint.inZipRange ? 1.04 + Math.sin(motionTime * 10) * 0.12 : 0.88 + Math.sin(motionTime * 4) * 0.05;
      this.zipReticle.scale.setScalar(pulse);
      this.zipReticleMat.color.setHex(alleyHex);
      if (hint.inZipRange) {
        this.zipReticleMat.color.lerp(this.tmpColorB.setHex(0xffffff), 0.16);
      }
      this.zipReticleMat.opacity = hint.inZipRange ? 1.0 : 0.82;
    } else {
      this.zipReticle.visible = false;
    }

    // C-curve floss filament: wraps the contact in a C, then snaps taut
    if (session.flossBeamSegment && session.flossBeamSegment !== this.flossSegmentRef) {
      this.flossSegmentRef = session.flossBeamSegment;
      this.flossVisualAge = 0;
      this.flossZipped = Boolean(session.probeZip);
    }
    this.flossVisualAge += dt;
    const flossLife = 0.42;
    if (!report && session.flossBeamSegment && this.flossVisualAge < flossLife) {
      const { a, b } = session.flossBeamSegment;
      const u = this.flossVisualAge / flossLife;
      const ya = sampleTerrainHeight(cart, a.x, a.z) + 0.55;
      const yb = sampleTerrainHeight(cart, b.x, b.z) + 0.55;
      (this.flossMat.uniforms.uA.value as THREE.Vector3).set(a.x, ya, a.z);
      (this.flossMat.uniforms.uB.value as THREE.Vector3).set(b.x, yb, b.z);
      const cBend = (this.flossZipped ? 0.9 : 0.6) * Math.exp(-u * 7.0) * Math.cos(u * 18.0);
      this.flossMat.uniforms.uBend.value = cBend;
      this.flossMat.uniforms.uWidth.value = session.hasPtfeFlossUpgrade ? 0.46 : 0.32;
      this.flossMat.uniforms.uOpacity.value = 1 - Math.pow(u, 2.5);
      this.flossMesh.visible = true;
    } else {
      this.flossMesh.visible = false;
    }

    // Cut gems are local geometry. Keep them visible while the larger model pack downloads.
    this.dressTrinkets(this.qualityTier !== 'low', session.hydraII);

    // 2. Biofilm bridges (pulsing slime cords tinted for per-world contrast)
    const bridgeHex = pickBridgeTint(cart.palette);
    let bCount = 0;
    for (const br of report ? NONE : session.bridges) {
      if (!br.intact || bCount >= 8) continue;
      const dx = br.b.x - br.a.x;
      const dz = br.b.z - br.a.z;
      const len = Math.max(0.2, Math.hypot(dx, dz));
      const mx = (br.a.x + br.b.x) * 0.5;
      const mz = (br.a.z + br.b.z) * 0.5;
      const my = sampleTerrainHeight(cart, mx, mz) + 0.35;
      this.dummy.position.set(mx, my, mz);
      this.dummy.rotation.set(0, -Math.atan2(dz, dx), 0);
      const throb = 1 + Math.sin(motionTime * 5 + bCount) * 0.15;
      this.dummy.scale.set(len, throb, throb);
      this.dummy.updateMatrix();
      this.bridgeInst.setMatrixAt(bCount, this.dummy.matrix);
      this.bridgeInst.setColorAt(bCount, this.tmpColor.setHex(bridgeHex));
      bCount++;
    }
    this.commit(this.bridgeInst, bCount);

    // 3. S. mutans streptococcal chains: bouncy squash & stretch + acid aura rings
    const wheels = models?.germs ?? (session.hydraII && this.qualityTier === 'low' ? this.compact.germ : null);
    let mCount = 0;
    for (const m of report ? NONE : session.mutans) {
      if (mCount >= 16) break;
      if (wheels) {
        this.placeRollingGerm(wheels, mCount, m, session, reducedMotion, pushShadow);
        mCount++;
        continue;
      }
      const y = sampleTerrainHeight(cart, m.pos.x, m.pos.z);
      const stunned = m.stunRemaining > 0;
      const hopPhase = reducedMotion ? 0 : m.hopPhase;
      const hopRaw = Math.abs(Math.sin(hopPhase));
      const hop = stunned ? 0.05 : hopRaw * 0.55;
      const landing = stunned ? 0 : Math.pow(1 - hopRaw, 6);
      const squash = stunned ? 0.7 : 1.0 - 0.32 * landing + 0.18 * hopRaw;
      const stretch = 1 / Math.sqrt(Math.max(0.4, squash));
      this.dummy.position.set(m.pos.x, y + 0.36 + hop, m.pos.z);
      this.dummy.rotation.set(Math.sin(hopPhase * 0.5) * 0.25, Math.atan2(-m.vel.z, m.vel.x), Math.sin(hopPhase) * 0.18);
      const wob = stunned ? 1 : 1 + Math.sin(motionTime * 9.5 + m.id * 1.9) * 0.07;
      this.dummy.scale.set(stretch * 1.05 * wob, squash / wob, stretch * 1.05 * (2 - wob));
      this.dummy.updateMatrix();
      this.mutansInst.setMatrixAt(mCount, this.dummy.matrix);
      this.mutansInst.setColorAt(mCount, this.tmpColor.setHex(stunned ? 0x67e8f9 : 0xa3e635));

      const auraPhase = (motionTime * 1.4 + m.id * 0.31) % 1;
      this.dummy.position.set(m.pos.x, y + 0.08, m.pos.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(0.7 + auraPhase * 1.1);
      this.dummy.updateMatrix();
      this.mutansAuraInst.setMatrixAt(mCount, this.dummy.matrix);
      const af = stunned ? 0.15 : (1 - auraPhase) * 0.8;
      this.mutansAuraInst.setColorAt(mCount, this.tmpColor.setRGB(af * 0.75, af, af * 0.1));

      pushShadow(m.pos.x, y, m.pos.z, 1.2 * (1 - hop * 0.4));
      mCount++;
    }
    this.commit(this.mutansInst, wheels ? 0 : mCount);
    this.commit(this.mutansAuraInst, wheels ? 0 : mCount);
    if (this.compact.germ && wheels !== this.compact.germ) this.commit(this.compact.germ, 0);
    if (wheels) {
      this.commit(wheels, mCount);
      if (this.germRolls.size > mCount) {
        for (const id of this.germRolls.keys()) if (!session.mutans.some((m) => m.id === id)) this.germRolls.delete(id);
      }
    }

    // 4. Commensal S. sanguinis sites + blooming pearlescent crystal halos once restored
    const colonyBeaconHex = pickColonyBeaconTint(cart.palette);
    const colonyRestoredHex = pickColonyRestoredTint(cart.palette);
    let sCount = 0;
    let gemCount = 0;
    let hCount = 0;
    const flowers = models?.colonies ?? (session.hydraII && this.qualityTier === 'low' ? this.compact.colony : null);
    let flowerCount = 0;
    let ringCount = 0;
    for (const site of session.sites) {
      if (sCount >= 16) break;
      if (report && !site.restored) continue;
      const y = this.sprites || (flowers && site.restored)
        ? this.standOn(site.id, cart, site.pos.x, site.pos.z, 1.05)
        : sampleTerrainHeight(cart, site.pos.x, site.pos.z);
      const floatY = site.restored ? 0.78 + Math.sin(motionTime * 3.4 + sCount) * 0.18 : 0.38;
      // A helper that is back wears its flower, not a gem.
      if (!(flowers && site.restored)) {
        this.dummy.position.set(site.pos.x, y + floatY, site.pos.z);
        this.dummy.rotation.set(0, motionTime * (site.restored ? 1.6 : 0.35), 0);
        this.dummy.scale.setScalar(site.restored ? 1.14 : 0.9 + site.localCleanRatio * 0.22);
        this.dummy.updateMatrix();
        this.siteInst.setMatrixAt(gemCount, this.dummy.matrix);
        this.tmpColor
          .setHex(colonyBeaconHex)
          .lerp(this.tmpColorB.setHex(colonyRestoredHex), site.restored ? 1 : 0.15 + site.localCleanRatio * 0.72);
        this.siteInst.setColorAt(gemCount, this.tmpColor);
        gemCount++;
      }
      pushShadow(site.pos.x, y, site.pos.z, 1.25);
      sCount++;

      if (!site.restored && this.siteRingInst) {
        // the ring under the beacon lights up from dark as the colony's patch is scrubbed
        const frac = Math.max(0, Math.min(1, site.localCleanRatio / SITE_RESTORE_CLEAN_RATIO));
        this.dummy.position.set(site.pos.x, y + 0.08, site.pos.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.siteRingInst.setMatrixAt(ringCount, this.dummy.matrix);
        this.siteRingInst.setColorAt(ringCount, this.tmpColor.setHex(0x0f172a).lerp(this.tmpColorB.setHex(colonyBeaconHex), 0.06 + frac * 0.8));
        ringCount++;
      } else if (!site.restored && hCount < 16) {
        // Always-visible target beacon patch that expands & shifts from beacon tint toward restored hue as scrubbed
        const frac = Math.max(0, Math.min(1, site.localCleanRatio / SITE_RESTORE_CLEAN_RATIO));
        const pulse = 1 + Math.sin(motionTime * 3.0 + hCount * 1.1) * 0.06;
        const ringScale = (0.68 + frac * 0.52) * pulse;
        this.dummy.position.set(site.pos.x, y + 0.26, site.pos.z);
        this.dummy.rotation.set(0, -motionTime * 0.35 + hCount, 0);
        this.dummy.scale.set(ringScale, 0.24 + frac * 0.68, ringScale);
        this.dummy.updateMatrix();
        this.siteHaloInst.setMatrixAt(hCount, this.dummy.matrix);
        this.siteHaloInst.setColorAt(
          hCount,
          this.tmpColor.setHex(colonyBeaconHex).lerp(this.tmpColorB.setHex(colonyRestoredHex), frac * 0.65)
        );
        hCount++;
      }
      // The same city played again keeps its cartridge and site ids: a colony not back yet blooms anew.
      if (!site.restored) this.siteRestoredAt.delete(site.id);
      if (site.restored) {
        if (!this.siteRestoredAt.has(site.id)) this.siteRestoredAt.set(site.id, nowSec);
        const age = Math.max(0, nowSec - (this.siteRestoredAt.get(site.id) ?? nowSec));
        const bloom = !reducedMotion && age < 0.9 ? 1 - Math.pow(1 - age / 0.9, 3) * Math.cos(age * 9) : 1;
        if (flowers) {
          this.dummy.position.set(site.pos.x, y, site.pos.z);
          this.dummy.rotation.set(0, -motionTime * 0.95 + flowerCount, 0);
          this.dummy.scale.set(bloom, Math.max(0.05, bloom), bloom);
          this.dummy.updateMatrix();
          flowers.setMatrixAt(flowerCount, this.dummy.matrix);
          flowers.setColorAt(flowerCount, tintOver(this.tmpColor, colonyRestoredHex, COLONY_TINT));
          flowerCount++;
          continue;
        }
        const breathe = 1 + Math.sin(motionTime * 2.2 + hCount) * 0.06;
        this.dummy.position.set(site.pos.x, y + 0.32, site.pos.z);
        this.dummy.rotation.set(0, -motionTime * 0.6 + hCount, 0);
        this.dummy.scale.set(bloom * breathe * 1.25, Math.max(0.05, bloom) * 1.1, bloom * breathe * 1.25);
        this.dummy.updateMatrix();
        this.siteHaloInst.setMatrixAt(hCount, this.dummy.matrix);
        this.siteHaloInst.setColorAt(
          hCount,
          this.tmpColor.setHex(colonyRestoredHex).lerp(this.tmpColorB.setHex(0xffffff), 0.35)
        );
        hCount++;
      }
    }
    this.commit(this.siteInst, gemCount);
    this.commit(this.siteHaloInst, hCount);
    if (this.siteRingInst) this.commit(this.siteRingInst, ringCount);
    if (this.compact.colony) this.commit(this.compact.colony, flowers === this.compact.colony ? flowerCount : 0);
    if (this.sprites) this.commit(this.sprites.colonies, models ? flowerCount : 0);

    // 5. Faceted refractive Sucrose crystal clusters (cracking jitter as HP drops)
    const sucroseHex = pickSucroseTint(cart.palette);
    this.activeSucroseHex = sucroseHex;
    // In Prism Vault both uncollected sugar and sleeping colonies can be yellow.
    // Keep the model's spiked orbit around the light sugar too, as on Apple.
    const lightSugar = !models && !report && session.hydraII && !!this.trinkets;
    if (lightSugar && !this.sugarOrbits) {
      this.sugarOrbits = this.makeInst(buildOrbitRing(true), orbitMaterial(), 8);
      this.sugarOrbits.userData[NO_SUN_SHADOW] = true;
      (newEffects ??= []).push(this.sugarOrbits);
    }
    const cluster = models?.sugars ?? (lightSugar && this.qualityTier === 'low' ? this.compact.sugar : null);
    const orbit = models?.sugarRings ?? this.sugarOrbits;
    let cCount = 0;
    for (const c of report ? NONE : session.sucroseCrystals) {
      if (!c.intact || cCount >= 8) continue;
      const y = this.sprites || lightSugar
        ? this.standOn(c.id, cart, c.pos.x, c.pos.z, 0.88)
        : sampleTerrainHeight(cart, c.pos.x, c.pos.z);
      const damage = 1 - Math.max(0, Math.min(1, c.hp / 4));
      const jitter = damage > 0.05 ? Math.sin(motionTime * 60 + cCount) * 0.04 * damage : 0;
      if (cluster && orbit) {
        this.dummy.position.set(c.pos.x + jitter, y, c.pos.z);
        this.dummy.rotation.set(0, motionTime * 0.9 + cCount, 0);
        this.dummy.scale.setScalar(1 - damage * 0.22);
        this.dummy.updateMatrix();
        cluster.setMatrixAt(cCount, this.dummy.matrix);
        cluster.setColorAt(cCount, tintOver(this.tmpColor, sucroseHex, SUGAR_TINT));
        this.dummy.position.y = y + 0.58;
        this.dummy.updateMatrix();
        orbit.setMatrixAt(cCount, this.dummy.matrix);
        pushShadow(c.pos.x, y, c.pos.z, 1.7);
        cCount++;
        continue;
      }
      this.dummy.position.set(c.pos.x + jitter, y + 0.32, c.pos.z);
      this.dummy.rotation.set(0.12, motionTime * 0.6 + cCount, 0.08);
      this.dummy.scale.setScalar((1.15 - damage * 0.25) * (1 + Math.sin(motionTime * 3.1 + cCount * 1.3) * 0.03));
      this.dummy.updateMatrix();
      this.sucroseInst.setMatrixAt(cCount, this.dummy.matrix);
      this.sucroseInst.setColorAt(
        cCount,
        this.tmpColor.setHex(sucroseHex).lerp(this.tmpColorB.setHex(0xffffff), 0.25 - damage * 0.2)
      );
      if (lightSugar && this.sugarOrbits) {
        this.dummy.position.y = y + 0.58;
        this.dummy.rotation.set(0, motionTime * 0.9 + cCount, 0);
        this.dummy.scale.setScalar(1 - damage * 0.22);
        this.dummy.updateMatrix();
        this.sugarOrbits.setMatrixAt(cCount, this.dummy.matrix);
      }
      pushShadow(c.pos.x, y, c.pos.z, 1.5);
      cCount++;
    }
    this.commit(this.sucroseInst, cluster ? 0 : cCount);
    if (this.compact.sugar) this.commit(this.compact.sugar, cluster === this.compact.sugar ? cCount : 0);
    if (this.sugarOrbits) this.commit(this.sugarOrbits, lightSugar ? cCount : 0);
    if (models) {
      this.commit(models.sugars, cCount);
      this.commit(models.sugarRings, cCount);
    }

    // 6. Salivary Bicarbonate / Miswak springs
    const springHex = pickSpringTint(cart.palette);
    let spCount = 0;
    for (let i = 0; !report && i < cart.salivaSprings.length && spCount < 8; i++) {
      const sp = cart.salivaSprings[i];
      const y = this.sprites ? this.standOn(`spring${i}`, cart, sp.x, sp.z, 0.99) : sampleTerrainHeight(cart, sp.x, sp.z);
      this.dummy.position.set(sp.x, y + 0.15, sp.z);
      this.dummy.rotation.set(0, motionTime * 1.2, 0);
      const ready = (session.springCooldowns[i] ?? 0) <= 0;
      this.dummy.scale.setScalar(ready ? 1.02 + Math.sin(motionTime * 4.0 + i) * 0.12 : 0.72);
      this.dummy.updateMatrix();
      this.springInst.setMatrixAt(spCount, this.dummy.matrix);
      this.springInst.setColorAt(spCount, this.tmpColor.setHex(ready ? springHex : 0x64748b));
      if (this.springLightInst) {
        // The water lies in the ring and breathes with it; the plain light hangs over it. A spent spring is dry.
        this.dummy.position.y = y + (this.fineLook.lens ? 0.11 : 0.36);
        if (!ready) this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.springLightInst.setMatrixAt(spCount, this.dummy.matrix);
      }
      spCount++;
    }
    this.commit(this.springInst, spCount);
    if (this.springLightInst) this.commit(this.springLightInst, spCount);

    // 7. Ion relay beacons
    const beaconHex = pickSupplyBeaconTint(cart.palette);
    let bcCount = 0;
    for (const bc of report ? NONE : session.beacons) {
      if (bc.collected || bcCount >= 8) continue;
      const y = this.sprites ? this.standOn(`beacon${bc.index}`, cart, bc.pos.x, bc.pos.z, 0.5) : sampleTerrainHeight(cart, bc.pos.x, bc.pos.z);
      this.dummy.position.set(bc.pos.x, y + 0.88 + Math.sin(motionTime * 4.2 + bc.index) * 0.18, bc.pos.z);
      this.dummy.rotation.set(0, motionTime * 2.2, 0);
      this.dummy.scale.setScalar(1.05);
      this.dummy.updateMatrix();
      this.beaconInst.setMatrixAt(bcCount, this.dummy.matrix);
      this.beaconInst.setColorAt(bcCount, this.tmpColor.setHex(beaconHex));
      bcCount++;
      pushShadow(bc.pos.x, y, bc.pos.z, 1.3);
    }
    this.commit(this.beaconInst, bcCount);

    // 8. Acid pools (palette-contrasting corrosive tint)
    const acidPoolHex = pickAcidPoolTint(cart.palette);
    let apCount = 0;
    if (this.acidPuddle) {
      this.acidPuddle.uniforms.uTime.value = motionTime;
      if (this.acidHillsFor !== cart) setAcidHills(this.acidPuddle, (this.acidHillsFor = cart).heightCuspHills);
    }
    for (const ap of report ? NONE : session.acidPools) {
      if (apCount >= 12) break;
      const y = this.sprites ? groundUnder(cart, ap.pos.x, ap.pos.z, ap.radius) : sampleTerrainHeight(cart, ap.pos.x, ap.pos.z);
      this.dummy.position.set(ap.pos.x, y + 0.06, ap.pos.z);
      this.dummy.rotation.set(0, this.acidPuddle ? 0 : motionTime * 0.5, 0); // the puddle wobbles instead of turning
      this.dummy.scale.setScalar(ap.radius * (1 + Math.sin(motionTime * 3 + ap.id) * 0.05));
      this.dummy.updateMatrix();
      this.acidPoolInst.setMatrixAt(apCount, this.dummy.matrix);
      this.acidPoolInst.setColorAt(apCount, this.tmpColor.setHex(acidPoolHex));
      apCount++;
    }
    this.commit(this.acidPoolInst, apCount);

    this.commit(this.shadowInst, shadowCount);
    return newEffects;
  }

  /**
   * The germ is a wheel: it rolls along the ground, turning as far as it travels, with a face side always toward the
   * camera (the app's `syncStageEntities`). The play bounces a germ off the teeth at 0.45; the wheel is drawn wider
   * and the teeth a little fuller than their walls, so the drawn wheel keeps clear of them. Look only.
   */
  private placeRollingGerm(
    wheels: THREE.InstancedMesh,
    index: number,
    m: WorldSession['mutans'][number],
    session: WorldSession,
    reducedMotion: boolean,
    pushShadow: (x: number, y: number, z: number, scale: number) => void
  ): void {
    const cart = session.cartridge;
    const at = resolveCircleCollisions(m.pos, GERM_CLEARANCE, cart.worldWidth, cart.worldDepth, session.allCollisionWalls);
    const y = groundUnder(cart, at.x, at.z, GERM_RADIUS);
    const facingAway = m.vel.x < 0;
    let roll = this.germRolls.get(m.id);
    if (!roll) {
      roll = { x: at.x, z: at.z, angle: 0, heading: 0 };
      this.germRolls.set(m.id, roll);
    }
    if (Math.hypot(m.vel.x, m.vel.z) > 0.05) {
      roll.heading = facingAway ? Math.atan2(-m.vel.z, -m.vel.x) : Math.atan2(m.vel.z, m.vel.x);
    }
    const travelled = Math.hypot(at.x - roll.x, at.z - roll.z);
    // Reduce Motion: the germ still moves, but its wheel does not spin. A jump (a fresh germ) is not a roll.
    if (travelled < 2 && !reducedMotion) roll.angle += ((facingAway ? 1 : -1) * travelled) / GERM_RADIUS;
    roll.x = at.x;
    roll.z = at.z;
    this.dummy.position.set(at.x, y + GERM_RADIUS, at.z);
    this.dummy.rotation.set(0, -roll.heading, roll.angle, 'YXZ');
    this.dummy.scale.setScalar(1);
    this.dummy.updateMatrix();
    this.dummy.rotation.order = 'XYZ';
    wheels.setMatrixAt(index, this.dummy.matrix);
    // A germ the rinse has stopped turns icy blue, as before.
    wheels.setColorAt(index, m.stunRemaining > 0 ? this.tmpColor.setRGB(0.36, 0.85, 1.5) : this.tmpColor.setRGB(1, 1, 1));
    pushShadow(at.x, y, at.z, 1.2);
  }

  private commit(inst: THREE.InstancedMesh, count: number): void {
    if (this.layout === 'packed') return showInstances(inst, count);
    // An empty batch that was empty already has nothing to send to the graphics card.
    if (count === 0 && inst.count === 0) return;
    inst.count = count;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }

  private stepShards(dt: number): void {
    let live = 0;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = this.shards[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }
      s.vy -= 14 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < s.floorY + 0.1) {
        s.y = s.floorY + 0.1;
        s.vy = Math.abs(s.vy) * 0.35;
        s.vx *= 0.6;
        s.vz *= 0.6;
      }
      s.rx += s.spin * dt;
      s.ry += s.spin * 0.7 * dt;
      const u = s.age / s.life;
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.rotation.set(s.rx, s.ry, 0);
      this.dummy.scale.setScalar(Math.max(0.01, s.size * (1 - u * u)));
      this.dummy.updateMatrix();
      this.tmpMat.copy(this.dummy.matrix);
      const tint = (i & 1) === 1 ? this.activeSucroseHex : (i & 3) === 0 ? 0xffffff : 0xe0f2fe;
      this.shardInst.setMatrixAt(live, this.tmpMat);
      const flash = 1.0 + 0.35 * (1.0 - u);
      this.tmpColor.setHex(tint).multiplyScalar(flash);
      this.shardInst.setColorAt(live, this.tmpColor);
      live++;
    }
    if (this.layout === 'packed') return showInstances(this.shardInst, live);
    this.shardInst.count = live;
    if (live > 0) {
      this.shardInst.instanceMatrix.needsUpdate = true;
      if (this.shardInst.instanceColor) this.shardInst.instanceColor.needsUpdate = true;
    }
  }

  private stepParticles(dt: number, showMotes: boolean): void {
    const cap = this.activeParticleCap;
    let dirty = false;
    const packed = this.layout === 'packed';
    let live = 0;
    for (let i = 0; i < cap; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life || (p.ambient && !showMotes)) {
        p.active = false;
        if (packed) continue;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.particleInst.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      // Keep pool indices for simulation and slot order for alpha blending, even across a cursor wrap.
      const index = packed ? live : i;
      live++;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (!p.ambient && !p.still) p.vy -= 1.8 * dt;
      const u = p.age / p.life;
      const fade = p.ambient ? Math.min(1, u * 6, (1 - u) * 4) : 1 - u * 0.85;
      const s = Math.max(0.01, p.size * fade);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.age * 3, p.age * 2, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.particleInst.setMatrixAt(index, this.dummy.matrix);
      this.tmpColor.setRGB(p.r, p.g, p.b);
      this.particleInst.setColorAt(index, this.tmpColor);
    }
    this.particleInst.visible = live > 0;
    if (packed) return showInstances(this.particleInst, live);
    if (dirty) {
      this.particleInst.instanceMatrix.needsUpdate = true;
      if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
    }
  }

  markTexturesNeedsUpdate(): void {
    this.shadowTex.needsUpdate = true;
  }

  /** A launch or a win can change the paint even on the same cartridge. Keep the rig and jets. */
  setHydraInlays(marks: HydraInlays): void {
    const old = this.inlays;
    if (old.reef === marks.reef && old.vault === marks.vault && old.baltimore === marks.baltimore) return;
    this.inlays = marks;
    if (this.foils) {
      const last = this.foils.geometry;
      this.foils.geometry = hydraIIGeometry(false, marks);
      last.dispose();
    }
  }

  /** The renderer lives across city changes. Give the campaign its original GPU footprint back. */
  private releaseFoils(): void {
    if (this.sugarOrbits) {
      this.sugarOrbits.removeFromParent();
      this.sugarOrbits.geometry.dispose();
      (this.sugarOrbits.material as THREE.Material).dispose();
      this.sugarOrbits.dispose();
      this.sugarOrbits = undefined;
    }
    if (!this.foils && !this.jetWash) return;
    for (const mesh of [this.foils, this.jetWash]) {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
      mesh?.material.dispose();
    }
    this.foils = undefined;
    this.jetWash = undefined;
    this.zipLanding.visible = false;
    // Three uploads the same ring again on the next journey's first in-range approach.
    this.zipLanding.geometry.dispose();
    this.zipLanding.material.dispose();
  }

  dispose(): void {
    this.releaseFoils();
    this.setCompactShip(null);
    for (const kind of COMPACT_SPRITES) this.setCompact(kind, null);
    this.probeHullShadowMat.dispose();
    this.shadowTex.dispose();
  }
}
